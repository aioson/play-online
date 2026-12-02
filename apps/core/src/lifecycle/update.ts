import { rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';

import { parseManifest, ManifestError, type ManifestDeclarations } from './manifest.js';
import { probeHealth } from './healthcheck.js';
import { RollbackStack } from './rollback.js';
import { readEnvFile } from './runners/env-reader.js';
import type { LifecycleBackgroundDeps } from './install.js';
import { backgroundApiUrl, generateBackgroundSecret, PLAY_BACKGROUND_SECRET, PLAY_BACKGROUND_URL } from '../background/app-secret.js';
import type {
  Downloader,
  Extractor,
  EnvWriter,
  ScriptRunner,
} from './ports.js';
import type { AuditLogger } from '../audit/index.js';
import type { DockerLifecycle } from '../docker/lifecycle.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';

// Update flow with backup-rollback. Strategy: move the current install_dir
// to install_dir.backup, run a fresh install into install_dir, then on
// success drop the backup. On failure: rm the partial new dir, rename the
// backup back, restart PM2 against the old binary, audit partial.
//
// This is intentionally simpler than install: no port reallocation (port
// stays the same), no apps row creation (only an UPDATE), and the rollback
// surface is narrower because we can lean on the filesystem rename.

export interface UpdateDeps {
  workers?: import('./restart.js').AppWorkerControl;
  runtime?: import('../app-runtime/client.js').AppRuntimeClient;
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  docker?: DockerLifecycle;
  audit: AuditLogger;
  downloader: Downloader;
  extractor: Extractor;
  scripts: ScriptRunner;
  envWriter: EnvWriter;
  /**
   * play-vivo (AC-pv-25, AC-pv-26, AC-pv-27) — applies the declaration diff
   * in `finalize` and keeps the app's background secret. Absent in
   * compositions that predate the background engine.
   */
  background?: LifecycleBackgroundDeps;
}

export interface UpdateInput {
  slug: string;
  /** New manifest (already fetched by the caller). */
  manifest: string | Record<string, unknown>;
  /** Source descriptor consumed by the downloader. */
  source: string;
  actorUserId: string;
  /** Env merged into the new .env. */
  env: Record<string, string>;
  installRoot: string;
  readyTimeoutMs?: number;
  pm2Script?: { command: string; args: string[] };
}

export type UpdateStep =
  | 'lookup_app'
  | 'validate_manifest'
  | 'pm2_stop'
  | 'backup_install_dir'
  | 'download'
  | 'extract'
  | 'npm_ci'
  | 'npm_build'
  | 'prisma_migrate'
  | 'write_env'
  | 'pm2_start'
  | 'healthcheck'
  | 'finalize';

export interface UpdateSuccess {
  ok: true;
  slug: string;
  fromVersion: string;
  toVersion: string;
}

export interface UpdateFailure {
  ok: false;
  slug: string;
  failedStep: UpdateStep;
  errorMessage: string;
  /** True when the backup was successfully restored and the old version is running again. */
  restored: boolean;
}

export type UpdateResult = UpdateSuccess | UpdateFailure;

export class LifecycleUpdate {
  constructor(private readonly deps: UpdateDeps) {}

  async update(rawInput: UpdateInput): Promise<UpdateResult> {
    // The pipeline may add the background secret; the caller's env object
    // stays as it was handed in.
    const input: UpdateInput = { ...rawInput, env: { ...rawInput.env } };
    const slug = input.slug;
    let currentStep: UpdateStep = 'lookup_app';
    const rollback = new RollbackStack();
    let installDir = '';
    let backupDir = '';
    let fromVersion = 'unknown';
    let toVersion = 'unknown';
    let appId: bigint | null = null;
    let port: number | null = null;

    try {
      // 1 — lookup app
      currentStep = 'lookup_app';
      const app = await this.deps.prisma.app.findUnique({
        where: { slug },
        select: {
          id: true,
          version: true,
          installDir: true,
          manifestSnapshot: true,
          ports: { select: { port: true }, where: { processName: 'default' } },
        },
      });
      if (!app) {
        const msg = `app '${slug}' not found`;
        this.deps.audit.log({
          appId: null,
          appSlug: slug,
          action: 'update',
          actorUserId: input.actorUserId,
          result: 'fail',
          errorMessage: msg,
        });
        return { ok: false, slug, failedStep: 'lookup_app', errorMessage: msg, restored: false };
      }
      appId = app.id;
      fromVersion = app.version;
      installDir = app.installDir;
      backupDir = `${installDir}.backup`;
      port = app.ports[0]?.port ?? null;

      // 2 — validate new manifest. play-vivo (AC-pv-25): an invalid
      // declaration is refused here, naming the field, before `pm2_stop` —
      // the previous version never stops running.
      currentStep = 'validate_manifest';
      const manifest = parseManifest(input.manifest);
      toVersion = manifest.parsed.version;
      if (manifest.parsed.slug !== slug) {
        throw new ManifestError(
          `manifest slug '${manifest.parsed.slug}' does not match installed slug '${slug}'`,
        );
      }

      // 3 — pm2 stop
      currentStep = 'pm2_stop';
      if (!this.deps.docker) {
        if (this.deps.runtime) await this.deps.pm2.stop(slug);
        else await this.deps.pm2.stop(slug).catch(() => undefined);
      }
      let replacement: Awaited<ReturnType<DockerLifecycle['stageReplacement']>> | undefined;
      rollback.push('pm2_start_old', async () => {
        if (this.deps.docker) {
          if (!replacement) return;
          await replacement.restore();
          if (await this.deps.docker.engine.state(slug) !== 'running') return;
        } else await this.deps.pm2.restart(slug);
        await this.deps.workers?.startWorkers(slug);
      });

      // 4 — backup current install_dir
      currentStep = 'backup_install_dir';
      if (this.deps.runtime) {
        const scope = await this.deps.runtime.scope(backupDir);
        if (await this.deps.runtime.file(scope.app, 'exists', scope.path)) await this.deps.runtime.file(scope.app, 'remove', scope.path);
        await this.deps.runtime.file(scope.app, 'snapshot', scope.path);
        rollback.push('restore_backup', async () => { await this.deps.runtime!.file(scope.app, 'restore', scope.path); });
      } else if (await pathExists(backupDir)) {
        // Leftover from a prior aborted update — clean it.
        await rm(backupDir, { recursive: true, force: true });
      }
      if (!this.deps.runtime && await pathExists(installDir)) {
        await rename(installDir, backupDir);
        rollback.push('restore_backup', async () => {
          await rm(installDir, { recursive: true, force: true }).catch(() => undefined);
          await rename(backupDir, installDir).catch(() => undefined);
        });
      }

      // 5-6 — download + extract new into install_dir
      currentStep = 'download';
      const tarballPath = join(
        input.installRoot,
        'tarballs',
        `${slug}-${toVersion}.tgz`,
      );
      await this.deps.downloader.download({ source: input.source, tarballPath });
      rollback.push('delete_new_tarball', async () => {
        await rm(tarballPath, { force: true }).catch(() => undefined);
      });

      currentStep = 'extract';
      await this.deps.extractor.extract({ tarballPath, targetDir: installDir });

      // 7 — npm ci (gated on package.json existence, matching install step 7).
      currentStep = 'npm_ci';
      if (this.deps.docker) {
        const previous = await readEnvFile(join(backupDir, '.env'), this.deps.envWriter);
        input.env = { ...previous?.values, ...input.env };
      }
      const built = await this.deps.docker?.build({
        slug, contextDir: installDir, publicEnv: input.env, allowNoStart: Boolean(input.pm2Script),
        embeddedAuth: Boolean(manifest.snapshot['requires_auth_embedded']),
      });
      if (!built && await this.deps.scripts.hasPackageJson(installDir).catch(() => false)) {
        const r = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['ci'],
          env: input.env,
        });
        if (r.exitCode !== 0) {
          throw new Error(`npm ci failed (exit=${r.exitCode}): ${truncate(r.stderr)}`);
        }
      }

      // 8 — npm run build
      currentStep = 'npm_build';
      if (!built && await this.deps.scripts.hasNpmScript(installDir, 'build')) {
        const r = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['run', 'build'],
          env: input.env,
        });
        if (r.exitCode !== 0) {
          throw new Error(`npm run build failed (exit=${r.exitCode}): ${truncate(r.stderr)}`);
        }
      }

      // 9 — prisma migrate deploy
      currentStep = 'prisma_migrate';
      if (built && this.deps.docker) await this.deps.docker.migrate({ slug, built, dir: installDir, env: input.env });
      else if (await this.deps.scripts.hasPrismaSchema(installDir)) {
        const r = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npx',
          args: ['prisma', 'migrate', 'deploy'],
          env: input.env,
        });
        if (r.exitCode !== 0) {
          throw new Error(`prisma migrate deploy failed (exit=${r.exitCode}): ${truncate(r.stderr)}`);
        }
      }

      // 10 — write .env. play-vivo (AC-pv-27): the app keeps the background
      // secret it already had — from the env handed in or, when the caller
      // did not pass it, from the previous `.env` now in the backup. An app
      // installed before the background engine receives one here.
      currentStep = 'write_env';
      if (this.deps.background) {
        if (!input.env[PLAY_BACKGROUND_SECRET]) {
          const previousEnv = await readEnvFile(join(backupDir, '.env'), this.deps.envWriter).catch(() => null);
          input.env[PLAY_BACKGROUND_SECRET] =
            previousEnv?.values[PLAY_BACKGROUND_SECRET] || generateBackgroundSecret(slug);
        }
        input.env[PLAY_BACKGROUND_URL] = this.deps.background.appUrl ?? backgroundApiUrl(this.deps.background.corePort);
      }
      await this.deps.envWriter.write({
        path: join(installDir, '.env'),
        values: input.env,
      });

      // 11 — pm2 start (new binary)
      currentStep = 'pm2_start';
      if (port === null) {
        throw new Error('app has no port row for processName=default — cannot start');
      }
      const pm2Script = input.pm2Script ?? { command: 'npm', args: ['start'] };
      if (built && this.deps.docker) {
        await this.deps.workers?.stopWorkers(slug);
        replacement = await this.deps.docker.stageReplacement(slug);
      }
      const startInput = {
        slug,
        port,
        rootDir: input.installRoot,
        readyTimeoutMs: input.readyTimeoutMs ?? 30_000,
        ecosystem: {
          cwd: installDir,
          script: pm2Script.command,
          args: pm2Script.args,
          env: input.env,
        },
      };
      const startResult = built && this.deps.docker
        ? await this.deps.docker.start(built, startInput)
        : await this.deps.pm2.start(startInput);
      if (!startResult.ready) {
        throw new Error('new version did not bind the port within readyTimeoutMs');
      }

      // 12 — healthcheck (soft)
      currentStep = 'healthcheck';
      const health = await probeHealth(port, {
        timeoutMs: Math.min(input.readyTimeoutMs ?? 30_000, 30_000),
      });

      // 13 — finalize: apply the declaration diff, update apps row + drop
      // backup. play-vivo (AC-pv-26): the schedules follow the new manifest
      // (new appears, removed goes with its runs kept, changed changes) in
      // one transaction, before the row says the new version is live — a
      // failure here restores the backup with the old schedules intact.
      currentStep = 'finalize';
      if (this.deps.background) {
        await this.deps.background.declarations.sync({ id: app.id.toString(), slug }, manifest.declarations, {
          previous: previousDeclarations(app.manifestSnapshot),
        });
      }
      await this.deps.workers?.startWorkers(slug);
      await this.deps.prisma.app.update({
        where: { id: app.id },
        data: {
          version: toVersion,
          manifestSchemaVersion: manifest.schemaVersion,
          manifestSnapshot: manifest.snapshot as object,
          status: 'running',
          lastStartedAt: new Date(),
        },
      });
      if (this.deps.runtime) {
        const scope = await this.deps.runtime.scope(backupDir);
        await this.deps.runtime.file(scope.app, 'remove', scope.path);
      } else await rm(backupDir, { recursive: true, force: true }).catch(() => undefined);

      rollback.commit();
      await replacement?.discard().catch(() => undefined);
      this.deps.audit.log({
        appId: app.id,
        appSlug: slug,
        action: 'update',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: {
          from_version: fromVersion,
          to_version: toVersion,
          healthcheck_healthy: health.healthy,
          healthcheck_status: health.lastStatus ?? null,
        },
      });
      return { ok: true, slug, fromVersion, toVersion };
    } catch (err) {
      const backgroundSecret = input.env[PLAY_BACKGROUND_SECRET];
      const errorMessage = redactBackgroundSecret(
        err instanceof Error ? err.message : String(err),
        backgroundSecret,
      );
      const rb = await rollback.rollback();
      const restored = rb.ran.includes('restore_backup') && rb.errors.every((e) => e.name !== 'restore_backup');
      // A refused manifest changed nothing: the previous version kept running.
      const refused = currentStep === 'validate_manifest';

      this.deps.audit.log({
        appId,
        appSlug: slug,
        action: 'update',
        actorUserId: input.actorUserId,
        result: refused ? 'fail' : 'partial',
        errorMessage,
        metadata: {
          failed_step: currentStep,
          from_version: fromVersion,
          attempted_to_version: toVersion,
          rolled_back: rb.ran,
          rollback_errors: rb.errors.map((e) => ({
            name: e.name,
            error: redactBackgroundSecret(String(e.error), backgroundSecret),
          })),
          restored,
        },
      });

      return {
        ok: false,
        slug,
        failedStep: currentStep,
        errorMessage,
        restored,
      };
    }
  }
}

/** The declarations of the version being replaced, or null when its snapshot no longer parses. */
function previousDeclarations(snapshot: unknown): ManifestDeclarations | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  try {
    return parseManifest(snapshot as Record<string, unknown>).declarations;
  } catch {
    return null;
  }
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

function truncate(s: string): string {
  if (s.length <= 4096) return s;
  return s.slice(0, 4096) + '\n…(truncated)';
}

function redactBackgroundSecret(text: string, secret: string | undefined): string {
  return secret ? text.split(secret).join('***') : text;
}
