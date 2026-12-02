import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

import type { AppDatabaseService } from '../app-database/app-database-service.js';
import type { PortAllocator } from '../port-allocator/index.js';
import { isReservedAppSlug } from '../pm2-wrapper/ecosystem-builder.js';
import type { DockerLifecycle } from '../docker/lifecycle.js';
import type { OperationStore } from '../operations/operation-store.js';
import type { AppWorkerControl } from './restart.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import { readEnvFile } from './runners/env-reader.js';
import type { LifecycleUninstall } from './uninstall.js';
import type { AppRuntimeClient } from '../app-runtime/client.js';
import type { ScriptRunner, EnvWriter } from './ports.js';
import type { GitSourceProviderLike } from './runners/git-source-provider.js';
import { openGitHubToken } from './github-token-crypto.js';
import { parseManifest } from './manifest.js';
import { backgroundEnvEntries } from '../background/app-secret.js';
import type { LifecycleBackgroundDeps } from './install.js';

// SF-canal-repositorio-07, -11, -15, -17 — the Repository channel. The panel still
// drives the install, because the auth binding needs the owner's session, and it
// asks the core for what the core already does for every other app:
//   - a row and a port reserved under the allocator's lock, before the clone;
//   - a database with a user of its own, never the Play's credentials;
//   - a process under PM2, so stop, uninstall, redeploy and a reboot all reach it.
// A failure undoes everything through the uninstall, so a new attempt starts clean.

/**
 * The only repositories this channel installs. The screen only offers these, and
 * the Server Action accepts anything, so the check lives on both sides of the call.
 * No userinfo, no port, no other scheme: the token goes only to github.com, and what
 * is installed is exactly what the owner's account can see there.
 */
export const GITHUB_REPO_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export const GIT_BRANCH = /^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]+$/;

export interface RepositoryInstallDeps {
  runtime?: AppRuntimeClient;
  docker?: DockerLifecycle;
  operations?: OperationStore;
  workers?: AppWorkerControl;
  scripts?: ScriptRunner;
  envWriter?: EnvWriter;
  git?: GitSourceProviderLike;
  instanceSecret?: string;
  background?: LifecycleBackgroundDeps;
  prisma: Pick<PrismaClient, 'app' | 'appRuntime' | 'gitHubConnection'>;
  pm2: Pick<Pm2AppWrapper, 'start'>;
  ports: Pick<PortAllocator, 'allocate'>;
  appDatabases: Pick<AppDatabaseService, 'provisionForRepository'>;
  uninstall: Pick<LifecycleUninstall, 'uninstall'>;
  installRoot: string;
}

export class RepositorySlugTakenError extends Error {
  constructor(slug: string) {
    super(`an app named '${slug}' is already installed`);
    this.name = 'RepositorySlugTakenError';
  }
}

/** A repository's name is the app's slug, and PM2 would read some names as more than one process. */
export class RepositoryReservedSlugError extends Error {
  constructor(slug: string) {
    super(`the app name '${slug}' is reserved, rename the repository to install it`);
    this.name = 'RepositoryReservedSlugError';
  }
}

/** A call for an app that is not a Repository install in progress: it must not touch a live app. */
export class RepositoryInstallStateError extends Error {
  constructor(slug: string) {
    super(`'${slug}' is not a Repository install in progress`);
    this.name = 'RepositoryInstallStateError';
  }
}

/** What the app runs with: `start` when the repository has it, `dev` otherwise. */
export async function repositoryStartArgs(installDir: string): Promise<string[]> {
  const raw = await readFile(join(installDir, 'package.json'), 'utf8').catch(() => null);
  if (raw === null) return ['start'];
  try {
    const pkg = JSON.parse(raw) as { scripts?: Record<string, unknown> };
    return pkg.scripts?.start ? ['start'] : ['run', 'dev'];
  } catch {
    return ['start'];
  }
}

export class RepositoryInstall {
  constructor(private readonly deps: RepositoryInstallDeps) {}

  /** Holds the app lease while the panel creates the owner's Auth binding. */
  async begin(input: { slug: string; repoUrl: string; branch: string; actorUserId: string }) {
    this.validateInput(input);
    const runtime = this.deps.runtime;
    const operations = this.deps.operations;
    const lease = operations
      ? (await operations.begin({ kind: 'install', appId: input.slug, steps: [{ id: 'run', name: 'Repository installation' }] })).id
      : await this.requireRuntime().operations.acquire(input.slug);
    const begin = async () => {
      let registered = false;
      try {
        const registration = await this.register(input);
        registered = true;
        if (runtime) await runtime.prepare(await runtime.app(input.slug));
        const row = await this.installing(input.slug);
        const installer = (row.manifestSnapshot as { githubLogin?: string } | null)?.githubLogin;
        const connection = (installer ? await this.deps.prisma.gitHubConnection.findFirst({ where: { githubLogin: installer } }) : null)
          ?? await this.deps.prisma.gitHubConnection.findFirst({ where: { isActive: true }, orderBy: { connectedAt: 'desc' } });
        const accessToken = connection ? openGitHubToken(connection.accessToken, this.deps.instanceSecret ?? process.env['INTERNAL_API_SECRET']) : null;
        if (!accessToken) throw new Error('GitHub is not connected');
        if (!this.deps.git) throw new Error('isolated repository source is unavailable');
        const source = await this.deps.git.clone({ repoUrl: input.repoUrl, branch: input.branch, targetDir: registration.installDir, accessToken });
        const manifest = await this.readManifest(input.slug);
        const parsed = parseManifest({ ...manifest, slug: input.slug, version: source.commitHash.slice(0, 7) });
        await this.deps.prisma.app.update({ where: { id: row.id }, data: {
          gitLastCommit: source.commitHash,
          manifestSchemaVersion: parsed.schemaVersion,
          manifestSnapshot: { ...parsed.snapshot, slug: input.slug, git: true, ...(installer ? { githubLogin: installer } : {}) },
        } });
        return { ...registration, lease, commit: source.commitHash, facts: this.manifestFacts(manifest) };
      } catch (error) {
        try {
          if (registered) {
            const cleanup = await this.cleanup(input, Boolean(operations));
            if (!cleanup.ok) throw new Error('repository preparation failed; cleanup is pending');
          }
        } finally {
          if (operations) await operations.fail(lease, 'unknown', 'repository preparation failed');
          else await runtime!.operations.release(input.slug, lease);
        }
        throw error;
      }
    };
    if (operations) await operations.step(lease, 'run', 'running');
    return runtime ? runtime.operations.withLease(input.slug, lease, begin) : begin();
  }

  async finish(input: { slug: string; lease: string; actorUserId: string; bindingId: string | null; bindingStatus: 'origin_pending' | 'embedded'; authUrl: string | null }) {
    const runtime = this.deps.runtime;
    const operations = this.deps.operations;
    if (operations) await this.checkLease(input.slug, input.lease);
    const finish = async () => {
      if (runtime) await runtime.request('describe', { name: input.slug }, await runtime.app(input.slug));
      try {
        const app = await this.installing(input.slug);
        const facts = this.manifestFacts(app.manifestSnapshot as Record<string, unknown> ?? {});
        const port = app.ports[0]?.port;
        if (!port) throw new Error('repository has no allocated port');
        if (!facts.requiresAuthEmbedded && (!input.bindingId || !input.authUrl || input.bindingStatus !== 'origin_pending')) throw new Error('repository requires its Auth binding');
        const scripts = this.deps.scripts;
        const envWriter = this.deps.envWriter;
        if (!scripts || !envWriter) throw new Error('isolated lifecycle adapters are unavailable');
        const { databaseUrl } = await this.provisionDatabase(input);
        const env: Record<string, string> = { PORT: String(port), NODE_ENV: 'production', ...(databaseUrl ? { DATABASE_URL: databaseUrl } : {}) };
        if (facts.requiresAuthEmbedded) Object.assign(env, { VITE_AIOSON_AUTH_EMBEDDED: 'true', VITE_AIOSON_AUTH_BINDING_ID: input.slug, JWT_SECRET: randomBytes(32).toString('hex') });
        else Object.assign(env, { VITE_AIOSON_AUTH_URL: input.authUrl!, VITE_AIOSON_AUTH_BINDING_ID: input.bindingId! });
        if (this.deps.background) Object.assign(env, backgroundEnvEntries(input.slug, this.deps.background.corePort, undefined, this.deps.background.appUrl));
        await envWriter.write({ path: join(app.installDir, '.env'), values: env });
        const command = async (name: string, args: string[]) => {
          const result = await scripts.run({ cwd: app.installDir, command: name, args, env });
          if (result.exitCode !== 0) throw new Error(`${name} ${args.join(' ')} failed (${result.exitCode})`);
        };
        const built = await this.deps.docker?.build({
          slug: app.slug, contextDir: app.installDir, repository: true,
          embeddedAuth: facts.requiresAuthEmbedded, publicEnv: env,
        }, input.lease);
        if (!built && await scripts.hasPackageJson(app.installDir)) {
          await command('npm', [await runtime!.file(await runtime!.app(input.slug), 'exists', 'package-lock.json') ? 'ci' : 'install']);
          if (facts.requiresAuthEmbedded) await command('npm', ['install', '@aioson/auth-sdk', 'bcryptjs']);
        }
        if (built && this.deps.docker) await this.deps.docker.migrate({
          slug: app.slug, built, dir: app.installDir, env, pushWithoutMigrations: true,
        });
        else if (await scripts.hasPrismaSchema(app.installDir)) {
          await command('npx', ['prisma', 'generate']);
          const migrations = await runtime!.file(await runtime!.app(input.slug), 'exists', 'prisma/migrations');
          await command('npx', migrations ? ['prisma', 'migrate', 'deploy'] : ['prisma', 'db', 'push', '--skip-generate']);
        }
        if (!built && await scripts.hasNpmScript(app.installDir, 'build')) await command('npm', ['run', 'build']);
        await this.deps.prisma.app.update({ where: { id: app.id }, data: { authBindingId: facts.requiresAuthEmbedded ? null : input.bindingId, authBindingStatus: facts.requiresAuthEmbedded ? 'embedded' : input.bindingStatus } });
        if (this.deps.background) {
          const manifest = parseManifest({ ...(app.manifestSnapshot as Record<string, unknown>), slug: app.slug, version: app.gitLastCommit?.slice(0, 7) ?? 'pending' });
          await this.deps.background.declarations.sync({ id: app.id.toString(), slug: app.slug }, manifest.declarations);
        }
        if (!app.gitLastCommit) throw new Error('repository commit is missing');
        const result = await this.start({ slug: input.slug, commit: app.gitLastCommit }, built);
        if (!result.ready) throw new Error('repository app did not become ready');
        if (operations) {
          await operations.succeed(input.lease);
        }
        return result;
      } catch (error) {
        try {
          const cleanup = await this.cleanup(input, Boolean(operations));
          if (!cleanup.ok) throw new Error('repository install failed; cleanup is pending');
        } finally {
          await operations?.fail(input.lease, 'unknown', 'repository install failed');
        }
        throw error;
      } finally { if (runtime) await runtime.operations.release(input.slug, input.lease); }
    };
    return runtime ? runtime.operations.withLease(input.slug, input.lease, finish) : finish();
  }

  async authFacts(slug: string) { return this.manifestFacts(await this.readManifest(slug)); }

  private manifestFacts(manifest: Record<string, unknown>) {
    return { requiresAuthEmbedded: manifest.requires_auth_embedded === true, name: typeof manifest.name === 'string' && manifest.name.trim() ? manifest.name.trim() : null };
  }

  private async readManifest(slug: string): Promise<Record<string, unknown>> {
    if (this.deps.docker) {
      const app = await this.installing(slug);
      const raw = await readFile(join(app.installDir, 'manifest.json'), 'utf8').catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err;
        return '{}';
      });
      return JSON.parse(raw) as Record<string, unknown>;
    }
    const runtime = this.requireRuntime();
    const app = await runtime.app(slug);
    if (!await runtime.file(app, 'exists', 'manifest.json')) return {};
    return JSON.parse(await runtime.file<string>(app, 'read', 'manifest.json')) as Record<string, unknown>;
  }

  private requireRuntime(): AppRuntimeClient {
    if (!this.deps.runtime) throw new Error('isolated app runtime is unavailable');
    return this.deps.runtime;
  }

  private validateInput(input: { slug: string; repoUrl: string; branch: string }): void {
    if (isReservedAppSlug(input.slug)) throw new RepositoryReservedSlugError(input.slug);
    if (!/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/.test(input.slug) || input.slug.length > 64) throw new Error('invalid repository slug');
    if (!GITHUB_REPO_URL.test(input.repoUrl) || !GIT_BRANCH.test(input.branch) || input.branch.length > 128) throw new Error('invalid GitHub repository or branch');
  }

  /** The slug and the port, reserved before the clone touches the disk (SF-canal-repositorio-17). */
  async register(input: { slug: string; repoUrl: string; branch: string }): Promise<{ appId: string; installDir: string; port: number }> {
    this.validateInput(input);
    if (isReservedAppSlug(input.slug)) throw new RepositoryReservedSlugError(input.slug);
    const installDir = join(this.deps.installRoot, 'apps', input.slug);
    // The account that sees this repository: the redeploy keeps using it, whichever
    // account is active by then.
    const installedBy = await this.deps.prisma.gitHubConnection.findFirst({
      where: { isActive: true },
      orderBy: { connectedAt: 'desc' },
      select: { githubLogin: true },
    });
    let appId: bigint;
    try {
      const app = await this.deps.prisma.app.create({
        data: {
          slug: input.slug,
          version: 'pending',
          manifestSchemaVersion: '2.0',
          installDir,
          manifestSnapshot: { slug: input.slug, git: true, ...(installedBy ? { githubLogin: installedBy.githubLogin } : {}) },
          status: 'installing',
          installSource: 'github',
          gitRepoUrl: input.repoUrl,
          gitBranch: input.branch,
        },
        select: { id: true },
      });
      appId = app.id;
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw new RepositorySlugTakenError(input.slug);
      throw err;
    }
    try {
      await this.deps.prisma.appRuntime.create({ data: { appId, crashState: 'ok', restartCount60s: 0 } });
      const { port } = await this.deps.ports.allocate({ pool: 'marketplace', appId });
      return { appId: appId.toString(), installDir, port };
    } catch (err) {
      await this.deps.prisma.app.delete({ where: { id: appId } }).catch(() => undefined);
      throw err;
    }
  }

  /** The app's database and user (SF-canal-repositorio-07), or `null` when the Play cannot hold it here. */
  async provisionDatabase(input: { slug: string; actorUserId: string }): Promise<{ databaseUrl: string | null }> {
    const app = await this.installing(input.slug);
    const provisioned = await this.deps.appDatabases.provisionForRepository({
      appId: app.id,
      slug: app.slug,
      installDir: app.installDir,
      actorUserId: input.actorUserId,
    });
    return { databaseUrl: provisioned?.databaseUrl ?? null };
  }

  /** Under PM2, with the `.env` the panel wrote (SF-canal-repositorio-11). */
  async start(input: { slug: string; commit: string }, built?: Awaited<ReturnType<DockerLifecycle['build']>>): Promise<{ ready: boolean }> {
    const app = await this.installing(input.slug);
    const port = app.ports[0]?.port;
    if (!port) throw new Error(`'${input.slug}' has no port`);

    const env = (await readEnvFile(join(app.installDir, '.env'), this.deps.envWriter).catch(() => null))?.values ?? {};
    const manifest = parseManifest({ ...(app.manifestSnapshot as Record<string, unknown> ?? {}), slug: app.slug, version: input.commit.slice(0, 7) });
    const startInput = {
      slug: app.slug,
      port,
      rootDir: this.deps.installRoot,
      readyTimeoutMs: 30_000,
      ...(this.deps.background ? { workers: manifest.declarations.workers.map(({ name, command, memory }) => ({ name, command, memory })) } : {}),
      ecosystem: { cwd: app.installDir, script: 'npm', args: this.deps.scripts ? await this.deps.scripts.hasNpmScript(app.installDir, 'start') ? ['start'] : ['run', 'dev'] : await repositoryStartArgs(app.installDir), env },
    };
    const started = built && this.deps.docker
      ? await this.deps.docker.start(built, { ...startInput, ecosystem: { ...startInput.ecosystem, args: ['start'] } })
      : await this.deps.pm2.start(startInput);
    if (built && started.ready) await this.deps.workers?.startWorkers(input.slug);

    const now = new Date();
    await this.deps.prisma.app.update({
      where: { id: app.id },
      data: {
        version: input.commit.slice(0, 7),
        gitLastCommit: input.commit,
        status: started.ready ? 'running' : 'error',
        ...(started.ready ? { lastStartedAt: now } : {}),
      },
    });
    await this.deps.prisma.appRuntime.update({
      where: { appId: app.id },
      data: { pm2ProcessId: started.pm2ProcessName, lastSeen: now },
    });
    return { ready: started.ready };
  }

  /** Row, port, database, process and directory: the retry finds nothing in its way. */
  async abort(input: { slug: string; actorUserId: string; lease?: string }): Promise<{ ok: boolean }> {
    if (this.deps.operations) {
      if (!input.lease) throw new RepositoryInstallStateError(input.slug);
      await this.checkLease(input.slug, input.lease);
      try { return await this.cleanup(input, true); }
      finally { await this.deps.operations.fail(input.lease, 'unknown', 'repository install cancelled'); }
    }
    if (input.lease && this.deps.runtime && !this.deps.runtime.operations.tokenFor(input.slug)) {
      const runtime = this.deps.runtime;
      return runtime.operations.withLease(input.slug, input.lease, async () => {
        await runtime.request('describe', { name: input.slug }, await runtime.app(input.slug));
        try { return await this.abort({ slug: input.slug, actorUserId: input.actorUserId }); }
        finally { await runtime.operations.release(input.slug, input.lease!); }
      });
    }
    return this.cleanup(input, false);
  }

  private async checkLease(slug: string, lease: string): Promise<void> {
    const op = await this.deps.operations?.get(lease);
    if (op?.kind !== 'install' || op.state !== 'running' || op.app_id !== slug || op.boot_id !== this.deps.operations?.bootId) {
      throw new RepositoryInstallStateError(slug);
    }
  }

  private async cleanup(input: { slug: string; actorUserId: string }, docker: boolean): Promise<{ ok: boolean }> {
    if (docker && this.deps.docker) {
      const app = await this.installing(input.slug, true);
      await this.deps.docker.removeResources(input.slug);
      await rm(app.installDir, { recursive: true, force: true });
      await this.deps.prisma.app.delete({ where: { id: app.id } });
      return { ok: true };
    }
    await this.installing(input.slug, Boolean(this.deps.runtime?.operations.tokenFor(input.slug)));
    const result = await this.deps.uninstall.uninstall({ slug: input.slug, actorUserId: input.actorUserId });
    return { ok: result.ok };
  }

  private async installing(slug: string, allowFailed = false) {
    const app = await this.deps.prisma.app.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        status: true,
        installSource: true,
        installDir: true,
        gitLastCommit: true,
        manifestSnapshot: true,
        ports: { select: { port: true }, where: { processName: 'default' } },
      },
    });
    if (!app || (app.status !== 'installing' && !(allowFailed && app.status === 'error')) || app.installSource !== 'github') {
      throw new RepositoryInstallStateError(slug);
    }
    return app;
  }
}
