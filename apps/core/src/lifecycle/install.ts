import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { PrismaClient } from '@prisma/client';

import type { ProvisionedAppDatabase } from '../app-database/app-database-service.js';
import { redactDatabaseSecrets, runAppMigrations } from '../app-database/migration-runner.js';
import { isReservedAppSlug } from '../pm2-wrapper/ecosystem-builder.js';
import { engineLabel, type PlayDatabaseTarget } from '../app-database/server-provisioner.js';
import type { ProvisionedAppRedis } from '../app-redis/app-redis-service.js';
import { parseManifest, ManifestError, type ParsedManifest } from './manifest.js';
import { RollbackStack } from './rollback.js';
import { probeHealth } from './healthcheck.js';
import type {
  Downloader,
  Extractor,
  EnvWriter,
  PortAllocatorLike,
  ScriptRunner,
} from './ports.js';
import type { AuditLogger } from '../audit/index.js';
import type { DockerLifecycle } from '../docker/lifecycle.js';
import type { AppWorkerControl } from './restart.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { CaddyProxy } from '../caddy/proxy.js';
import type { CertJobStoreLike } from '../cert-jobs/prisma-adapter.js';
import { backgroundEnvEntries, PLAY_BACKGROUND_SECRET } from '../background/app-secret.js';
import type { DeclarationSync } from '../background/declarations.js';

// First CertJob retry slot per BR-CP-04 (slice 18 policy[0]). Initial enqueue
// schedules the first probe 1min after bind so Caddy has a window to finish
// the ACME dance before we mark the cert pending-with-retry.
const INITIAL_CERT_RETRY_MS = 60_000;

export interface LifecycleCaddyDeps {
  proxy: CaddyProxy;
  certJobStore: CertJobStoreLike;
}

/**
 * banco-do-app (CAP-bda-provision, IF-bda-08) — what the install needs from
 * `AppDatabaseService`. A port, like every other side effect of this file.
 */
export interface AppDatabaseInstaller {
  /** The Play's own database — a migrate aimed at it is refused (RULE-bda-01). */
  playTarget(): PlayDatabaseTarget | null;
  /** The name the Play would give the app, when it already exists on the planned server (BR-bda-11). */
  detectInstallConflict(slug: string, plan?: { plan: 'play_server' | 'managed_server'; serverKey?: 'postgresql' | 'mysql' }): Promise<string | null>;
  provisionForInstall(input: {
    appId: bigint;
    slug: string;
    actorUserId: string;
    plan?: 'play_server' | 'managed_server';
    serverKey?: 'postgresql' | 'mysql';
  }): Promise<ProvisionedAppDatabase>;
  /** The tested external connection the wizard brought (CAP-bda-external). */
  recordExternalForInstall(input: { appId: bigint; databaseUrl: string; engine: string | null }): Promise<{ host: string; databaseName: string }>;
}

/**
 * banco-do-app — the database the wizard planned for this install (IF-bda-08).
 * bancos-gerenciados (CAP-bgr-assistente-instala): `managed_server` creates it
 * on the server of the app's engine the Play installed (`serverKey`).
 */
export interface InstallDatabasePlan {
  plan: 'play_server' | 'managed_server' | 'external';
  engine: string | null;
  serverKey?: 'postgresql' | 'mysql';
}

/**
 * bancos-gerenciados (CAP-bgr-redis-app, IF-bgr-11) — what the install needs
 * from `AppRedisService`: the app's user on the two managed servers, or the
 * external URL the wizard validated, each turned into the four variables.
 */
export interface AppRedisInstaller {
  provisionForInstall(input: { appId: bigint; slug: string; actorUserId: string }): Promise<ProvisionedAppRedis>;
  recordExternalForInstall(input: { appId: bigint; slug: string; actorUserId: string; url: string }): Promise<{ variables: Record<string, string>; host: string }>;
}

/** bancos-gerenciados — the Redis the wizard planned: the managed servers, or the external URL already in `env.REDIS_URL`. */
export interface InstallRedisPlan {
  plan: 'managed' | 'external';
}

/** A line for the install log the owner watches (the wizard's SSE stream). */
export interface InstallProgressEvent {
  step: InstallStep;
  status: 'progress' | 'done';
  message: string;
}

// BR-RC-14 — 12-step install lifecycle, transactional best-effort. Step
// numbers in comments map to the spec table.
//
// The orchestrator owns the ordering and rollback registration; everything
// it does on the outside world goes through a port (downloader / extractor /
// scripts / env-writer / pm2 / port-allocator) so this file stays
// unit-testable end-to-end without ever touching the network or a real PM2
// daemon.

export interface InstallDeps {
  runtime?: import('../app-runtime/client.js').AppRuntimeClient;
  prisma: PrismaClient;
  portAllocator: PortAllocatorLike;
  pm2: Pm2AppWrapper;
  docker?: DockerLifecycle;
  workers?: AppWorkerControl;
  audit: AuditLogger;
  downloader: Downloader;
  extractor: Extractor;
  scripts: ScriptRunner;
  envWriter: EnvWriter;
  /**
   * Phase 2 optional wiring. When absent OR when `input.hostname` is
   * absent, the install skips the Caddy bind step entirely (pre-Phase-2
   * compatibility). When both are present, step 11.5 runs.
   */
  caddy?: LifecycleCaddyDeps;
  /**
   * banco-do-app — creates the app's database on the Play's server when the
   * wizard planned `play_server`. Absent, a `play_server` plan fails at
   * `provision_database` instead of installing an app without its database.
   */
  appDatabases?: AppDatabaseInstaller;
  /** bancos-gerenciados — the app's Redis (a planned Redis without it fails at `provision_redis`). */
  appRedis?: AppRedisInstaller;
  /**
   * play-vivo (CAP-pv-manifest-declarations, CAP-pv-app-schedules) — registers
   * the declared schedules and injects the app's background secret. Absent in
   * compositions that predate the background engine: the install then
   * behaves as before.
   */
  background?: LifecycleBackgroundDeps;
}

/** play-vivo — what install and update need from the background engine. */
export interface LifecycleBackgroundDeps {
  declarations: Pick<DeclarationSync, 'sync'>;
  /** The core's own port: `PLAY_BACKGROUND_URL` points the app back at it. */
  corePort: number;
  appUrl?: string;
}

export interface InstallInput {
  /** Raw manifest JSON string OR an already-parsed object. */
  manifest: string | Record<string, unknown>;
  /** What the downloader receives: marketplace slug, URL, or local tarball path. */
  source: string;
  /** Owner user id (recorded on every audit row). */
  actorUserId: string;
  /** Env values written verbatim into the app's .env. */
  env: Record<string, string>;
  /** Filesystem root — /opt/aioson/play-online in prod. */
  installRoot: string;
  /** Optional: how long to wait for the app to answer /api/health (default 30s, AC-RC-04). */
  readyTimeoutMs?: number;
  /** Optional: PM2 entry script (relative to installDir). Default 'npm' + ['start']. */
  pm2Script?: { command: string; args: string[] };
  /**
   * Phase 2 — optional public hostname to bind via Caddy. Requires deps.caddy
   * to be wired in `buildServices`. When the bind succeeds, a CertJob is
   * enqueued so CertJobScheduler can promote `app_domains.cert_status` from
   * pending → issued as Caddy completes ACME.
   */
  hostname?: string;
  /** Opt out of HSTS for this hostname (AC-CP-06). */
  disableHsts?: boolean;
  /**
   * play-online-cloud Phase 1 (CAP-cloud-catalog-free-account, AC-cloud-04) —
   * how the catalog priced this app on the card the owner clicked. Optional
   * because an install that did not come from the catalog (repository channel,
   * local tarball, CLI) has nothing to say here, and because the listing is
   * free to answer without the field.
   *
   * Recording it is the whole of what this pipeline does with it. It is never
   * an entitlement: the right to a paid app is the aioson.com's answer, asked
   * for before the download ever reaches step 5 (RULE-cloud-01), so no step
   * below branches on this value.
   */
  catalogPricing?: 'free' | 'paid';
  /**
   * banco-do-app (IF-bda-08) — the database the wizard planned. `play_server`:
   * the pipeline creates the app's database and user on the Play's server and
   * writes `DATABASE_URL`. `external`: the tested connection is already in
   * `env`. Absent: the build needs no database and nothing below changes.
   */
  database?: InstallDatabasePlan;
  /** bancos-gerenciados (CAP-bgr-redis-app): the Redis the wizard planned. Absent: the build declares none. */
  redis?: InstallRedisPlan;
  /** Lines for the install log: "criar banco" and "migrations" (AC-bda-07). */
  onProgress?: (event: InstallProgressEvent) => void | Promise<void>;
}

export interface InstallSuccess {
  ok: true;
  appId: bigint;
  slug: string;
  port: number;
  installDir: string;
  pm2ProcessName: string;
}

export interface InstallFailure {
  ok: false;
  failedStep: InstallStep;
  errorMessage: string;
  /** Names of rollback handlers that ran (in reverse order). */
  rolledBack: string[];
}

export type InstallResult = InstallSuccess | InstallFailure;

export type InstallStep =
  | 'validate_manifest'
  | 'create_app_row'
  | 'create_runtime_row'
  | 'allocate_port'
  | 'download'
  | 'extract'
  | 'npm_ci'
  | 'auth_embedded'
  | 'npm_build'
  | 'provision_database'
  | 'provision_redis'
  | 'prisma_migrate'
  | 'write_env'
  | 'pm2_start'
  | 'caddy_bind'
  | 'healthcheck'
  | 'finalize';

export class LifecycleInstall {
  constructor(private readonly deps: InstallDeps) {}

  async install(rawInput: InstallInput): Promise<InstallResult> {
    // The pipeline adds keys to the env it writes (JWT_SECRET, the auth
    // variables); the caller's object stays as it was handed in.
    const input: InstallInput = { ...rawInput, env: { ...rawInput.env } };
    const rollback = new RollbackStack();
    let currentStep: InstallStep = 'validate_manifest';
    let appId: bigint | null = null;
    let runtimeReleased = true;
    let appRowDeleted = false;
    let slug = 'unknown';
    // Nothing exists yet while this holds: a failure is `fail`, not `partial`.
    let preflightOnly = true;
    // RULE-bda-04: values no error message may carry out of this pipeline.
    const secrets: string[] = input.env['DATABASE_URL'] ? [input.env['DATABASE_URL']] : [];

    try {
      // Step 1 — validate manifest. Pre-everything; failure here doesn't
      // touch DB or filesystem so we skip rollback entirely.
      currentStep = 'validate_manifest';
      const manifest = parseManifest(input.manifest);
      slug = manifest.parsed.slug;
      if (isReservedAppSlug(slug)) throw new Error(`the app name '${slug}' is reserved`);
      const installDir = join(input.installRoot, 'apps', slug);

      // banco-do-app (BR-bda-11, AC-bda-03): a database or user already named
      // the way the Play would name this app's stops the install here, before
      // the app row, the port or a single file exists. Nothing is reused and
      // nothing is dropped.
      const playServerDatabase = input.database?.plan === 'play_server' || input.database?.plan === 'managed_server';
      const databaseTarget =
        input.database?.plan === 'managed_server'
          ? { plan: 'managed_server' as const, ...(input.database.serverKey ? { serverKey: input.database.serverKey } : {}) }
          : { plan: 'play_server' as const };
      if (playServerDatabase) {
        currentStep = 'provision_database';
        const appDatabases = this.requireAppDatabases();
        const conflict = await appDatabases.detectInstallConflict(slug, databaseTarget);
        if (conflict) {
          throw new Error(
            `a database or user named '${conflict}' already exists on the Play's database server; nothing was created, reused or dropped`,
          );
        }
      }
      preflightOnly = false;

      // auth-servico-embarcado (AC-ase-10, RULE-ase-06): the binding the
      // wizard created travels in the env; the row is born knowing it, so the
      // detail page never depends on a second write racing the install.
      const requiresAuthEmbedded = Boolean(manifest.snapshot['requires_auth_embedded']);
      const wizardBindingId = requiresAuthEmbedded ? null : (input.env['VITE_AIOSON_AUTH_BINDING_ID'] || null);
      const authBinding = requiresAuthEmbedded
        ? { authBindingId: null, authBindingStatus: 'embedded' as const }
        : wizardBindingId
          ? { authBindingId: wizardBindingId, authBindingStatus: (input.hostname ? 'active' : 'origin_pending') as 'active' | 'origin_pending' }
          : {};

      // play-online-cloud (AC-cloud-04): the FREE/PAID marking the catalog put
      // on the card travels with the wizard session, so the row is born
      // knowing it. Absent stays absent — a row without the column never means
      // "free", it means this install had no catalog listing behind it.
      const catalogPricing = input.catalogPricing
        ? { catalogPricing: input.catalogPricing }
        : {};

      // Step 2 — create apps row (status=installing).
      currentStep = 'create_app_row';
      const app = await this.deps.prisma.app.create({
        data: {
          slug,
          version: manifest.parsed.version,
          manifestSchemaVersion: manifest.schemaVersion,
          installDir,
          manifestSnapshot: manifest.snapshot as object,
          status: 'installing',
          ...authBinding,
          ...catalogPricing,
        },
        select: { id: true },
      });
      appId = app.id;
      rollback.push('delete_app_row', async () => {
        if (!runtimeReleased) {
          await this.deps.prisma.app.update({ where: { id: app.id }, data: { status: 'error' } });
          return;
        }
        // CASCADE removes app_ports, app_runtimes; install_audit_log keeps
        // app_id NULL with app_slug snapshot (BR-RC-04).
        await this.deps.prisma.app.delete({ where: { id: app.id } });
        appRowDeleted = true;
      });

      // Step 2.5 — play-vivo (AC-pv-24, AC-pv-26): the declared background work
      // becomes rows of this app. No rollback of its own: deleting the app row
      // cascades to them, and they never ran.
      if (this.deps.background && (
        manifest.declarations.schedules.length > 0 ||
        manifest.declarations.workers.length > 0 ||
        manifest.declarations.queues.length > 0
      )) {
        await this.deps.background.declarations.sync({ id: app.id.toString(), slug }, manifest.declarations);
      }

      // Step 3 — create app_runtimes row (crash_state=ok).
      currentStep = 'create_runtime_row';
      await this.deps.prisma.appRuntime.create({
        data: {
          appId: app.id,
          crashState: 'ok',
          restartCount60s: 0,
        },
      });

      // Step 4 — allocate port (file-lock + bind-check + UNIQUE).
      currentStep = 'allocate_port';
      const { port } = await this.deps.portAllocator.allocate({
        pool: 'marketplace',
        appId: app.id,
      });

      // Step 5 — download tarball into tarballs/<slug>-<version>.tgz.
      currentStep = 'download';
      const tarballPath = join(
        input.installRoot,
        'tarballs',
        `${slug}-${manifest.parsed.version}.tgz`,
      );
      await this.deps.downloader.download({ source: input.source, tarballPath });
      // banco-do-app (AC-bda-07): the wizard's verified build already lives at
      // this path and is the source itself. Deleting it on rollback left the
      // error card's "Tentar de novo" with no build to install and no identity
      // to download one again — a copy of our own is the only thing to delete.
      if (resolve(input.source) !== resolve(tarballPath)) {
        rollback.push('delete_tarball', async () => {
          await rm(tarballPath, { force: true }).catch(() => undefined);
        });
      }

      // Step 6 — extract tarball into install_dir.
      currentStep = 'extract';
      if (this.deps.runtime) {
        const runtime = this.deps.runtime;
        runtimeReleased = false;
        // Prepare can allocate an identity before tar reports a corrupt
        // archive. Register cleanup first so retry can reserve a new id.
        rollback.push('rm_install_dir', async () => {
          try { await runtime.request('purge', {}, { appId: app.id.toString(), slug }, { timeoutMs: 60000 }); }
          catch (error) { if ((error as { code?: string }).code !== 'unknown_app') throw error; }
          runtimeReleased = true;
        });
      }
      await this.deps.extractor.extract({ tarballPath, targetDir: installDir });
      if (!this.deps.runtime) rollback.push('rm_install_dir', async () => { await rm(installDir, { recursive: true, force: true }); });

      // Step 7 — npm ci (gated on package.json existence, not on the `start`
      // script — apps may run via a custom pm2Script and have no `start`).
      currentStep = 'npm_ci';
      if (!this.deps.docker && await this.deps.scripts.hasPackageJson(installDir).catch(() => false)) {
        const result = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['ci'],
          env: input.env,
        });
        if (result.exitCode !== 0) {
          throw new Error(`npm ci failed (exit=${result.exitCode}): ${truncate(result.stderr)}`);
        }
      }

      // Step 7.5 — auth embedded: install SDK + generate JWT_SECRET.
      // When manifest.requires_auth_embedded is true, inject auth deps and
      // env vars so the app boots with embedded auth ready (Phase 6).
      currentStep = 'auth_embedded';
      const requiresAuth = Boolean(manifest.snapshot['requires_auth_embedded']);
      if (requiresAuth && !this.deps.docker && await this.deps.scripts.hasPackageJson(installDir).catch(() => false)) {
        const authResult = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['install', '@aioson/auth-sdk', 'bcryptjs'],
          env: input.env,
        });
        if (authResult.exitCode !== 0) {
          throw new Error(`npm install @aioson/auth-sdk failed (exit=${authResult.exitCode}): ${truncate(authResult.stderr)}`);
        }
      }
      if (requiresAuth) {
        if (!input.env['JWT_SECRET']) {
          input.env['JWT_SECRET'] = randomBytes(32).toString('hex');
        }
        input.env['VITE_AIOSON_AUTH_EMBEDDED'] = 'true';
        input.env['VITE_AIOSON_AUTH_BINDING_ID'] = input.env['VITE_AIOSON_AUTH_BINDING_ID'] ?? slug;
      }

      // Step 8 — npm run build (AC-RC-13: skip silently when script missing).
      currentStep = 'npm_build';
      if (!this.deps.docker && await this.deps.scripts.hasNpmScript(installDir, 'build')) {
        const result = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['run', 'build'],
          env: input.env,
        });
        if (result.exitCode !== 0) {
          throw new Error(`npm run build failed (exit=${result.exitCode}): ${truncate(result.stderr)}`);
        }
      }

      const built = await this.deps.docker?.build({
        slug, contextDir: installDir, embeddedAuth: requiresAuth,
        publicEnv: input.env, allowNoStart: Boolean(input.pm2Script),
      });
      if (built) rollback.push('remove_docker_resources', () => this.deps.docker!.removeResources(slug));

      // Step 8.5 — banco-do-app (CAP-bda-provision, AC-bda-03): the app's own
      // database and user on the Play's server, right before its migrations.
      // The rollback drops both, so a failure from here on leaves no database
      // behind (RULE-bda-06).
      // bancos-gerenciados (AC-bgr-26): on a server the Play installed, the log
      // names its engine; a failure from here on rolls back the app's database
      // and user only — the server stays (RULE-bgr-20).
      if (playServerDatabase) {
        currentStep = 'provision_database';
        const where =
          databaseTarget.plan === 'managed_server'
            ? `no ${engineLabel(input.database?.engine ?? databaseTarget.serverKey ?? '')} deste Play`
            : 'no servidor do Play';
        await this.progress(input, 'provision_database', 'progress', `Criando o banco do app ${where}…`);
        const provisioned = await this.requireAppDatabases().provisionForInstall({
          appId: app.id,
          slug,
          actorUserId: input.actorUserId,
          ...databaseTarget,
        });
        secrets.push(...provisioned.secrets);
        rollback.push('drop_app_database', async () => {
          await provisioned.remove().catch(() => undefined);
        });
        input.env['DATABASE_URL'] = provisioned.databaseUrl;
        await this.progress(
          input,
          'provision_database',
          'done',
          `Banco ${provisioned.databaseName} criado (${engineLabel(provisioned.engine)})`,
        );
      }

      // banco-do-app (CAP-bda-external, Fluxo 2): the connection the owner
      // tested in the wizard is already in the env. The Play records it and
      // creates nothing; it goes with the app row and is never dropped.
      if (input.database?.plan === 'external') {
        currentStep = 'provision_database';
        const databaseUrl = input.env['DATABASE_URL'];
        if (!databaseUrl) throw new Error('this build needs a database and the install received no DATABASE_URL');
        const external = await this.requireAppDatabases().recordExternalForInstall({
          appId: app.id,
          databaseUrl,
          engine: input.database.engine,
        });
        await this.progress(input, 'provision_database', 'done', `Usando o banco externo ${external.databaseName} em ${external.host}`);
      }

      // Step 8.6 — bancos-gerenciados (CAP-bgr-redis-app, RULE-bgr-13): the
      // app's user on the cache and queue servers, or the external URL the
      // wizard validated — the four variables go to the app's .env. The
      // rollback removes the user from both servers; the row goes with the app.
      if (input.redis) {
        currentStep = 'provision_redis';
        const appRedis = this.requireAppRedis();
        if (input.redis.plan === 'managed') {
          await this.progress(input, 'provision_redis', 'progress', 'Criando o usuário Redis do app nos servidores de cache e fila…');
          const provisioned = await appRedis.provisionForInstall({ appId: app.id, slug, actorUserId: input.actorUserId });
          secrets.push(...provisioned.secrets);
          rollback.push('drop_app_redis', async () => {
            await provisioned.remove().catch(() => undefined);
          });
          Object.assign(input.env, provisioned.variables);
          await this.progress(input, 'provision_redis', 'done', `Usuário Redis ${slug} criado, só com as chaves ${slug}:*`);
        } else {
          const url = input.env['REDIS_URL'];
          if (!url) throw new Error('this build needs Redis and the install received no REDIS_URL');
          secrets.push(url);
          const external = await appRedis.recordExternalForInstall({ appId: app.id, slug, actorUserId: input.actorUserId, url });
          Object.assign(input.env, external.variables);
          await this.progress(input, 'provision_redis', 'done', `Usando o Redis externo em ${external.host}, prefixo ${slug}:`);
        }
      }

      // Step 9 — prisma migrate deploy (skip when no schema). The migrate gets
      // the app's DATABASE_URL and never the core's (RULE-bda-01): the runner
      // no longer passes the Play's own down, and a URL aimed at the Play's
      // database is refused before Prisma runs.
      currentStep = 'prisma_migrate';
      if (built && this.deps.docker) {
        if (input.database && !input.env['DATABASE_URL']) throw new Error('this build needs a database and the install received no DATABASE_URL');
        await this.deps.docker.migrate({
          slug, built, dir: installDir, env: input.env,
          playTarget: this.deps.appDatabases?.playTarget() ?? null,
        });
      } else if (await this.deps.scripts.hasPrismaSchema(installDir)) {
        if (input.database && !input.env['DATABASE_URL']) {
          throw new Error('this build needs a database and the install received no DATABASE_URL');
        }
        await this.progress(input, 'prisma_migrate', 'progress', 'Aplicando as migrations do app…');
        const migrated = await runAppMigrations({
          scripts: this.deps.scripts,
          installDir,
          env: input.env,
          playTarget: this.deps.appDatabases?.playTarget() ?? null,
        });
        if (!migrated.ok) throw new Error(migrated.message);
        await this.progress(
          input,
          'prisma_migrate',
          'done',
          migrated.applied > 0 ? `${migrated.applied} migration(s) aplicada(s)` : 'Nenhuma migration pendente',
        );
      }

      // Step 10 — write .env.
      //
      // O endereço do aioson-auth entra como variável de ambiente, não como
      // campo de formulário: o serviço é instalado pelo mesmo install.sh que
      // instalou o Play Online e anunciado em AIOSON_AUTH_URL, então o operador
      // não tem o que decidir. O canal Repositório já entrega esta variável ao
      // app (`install-actions.ts`); sem ela aqui, um app publicado no Catálogo
      // não tem como descobrir o auth deste VPS — o build dele foi congelado
      // antes de o VPS existir. Um valor vindo do wizard vence, porque aí o
      // operador apontou para outro lugar de propósito.
      currentStep = 'write_env';
      const ambientAuthUrl = process.env['AIOSON_AUTH_URL'];
      if (ambientAuthUrl && !input.env['VITE_AIOSON_AUTH_URL']) {
        input.env['VITE_AIOSON_AUTH_URL'] = ambientAuthUrl;
      }
      // play-vivo (AC-pv-27, RULE-pv-13): every app gets its own background
      // secret and the address of the local background API, on the VPS and
      // on the hosted Play alike. Always fresh — a value handed in by the
      // caller never becomes an app's credential.
      if (this.deps.background) {
        Object.assign(input.env, backgroundEnvEntries(slug, this.deps.background.corePort, undefined, this.deps.background.appUrl));
        secrets.push(input.env[PLAY_BACKGROUND_SECRET]!);
      }
      await this.deps.envWriter.write({
        path: join(installDir, '.env'),
        values: input.env,
      });

      // Step 11 — pm2 start + wait for TCP ready.
      currentStep = 'pm2_start';
      const pm2Script = input.pm2Script ?? { command: 'npm', args: ['start'] };
      const startInput = {
        slug,
        port,
        rootDir: input.installRoot,
        readyTimeoutMs: input.readyTimeoutMs ?? 30_000,
        ...(this.deps.background && manifest.declarations.workers.length > 0 ? {
          workers: manifest.declarations.workers.map(({ name, command, memory }) => ({ name, command, memory })),
        } : {}),
        ecosystem: {
          cwd: installDir,
          script: pm2Script.command,
          args: pm2Script.args,
          env: input.env,
        },
      };
      if (!built) rollback.push('pm2_remove', async () => {
        await this.deps.pm2.remove(slug).catch(() => undefined);
      });
      const startResult = built && this.deps.docker
        ? await this.deps.docker.start(built, startInput)
        : await this.deps.pm2.start(startInput);
      if (!startResult.ready) {
        throw new Error('app did not bind the allocated port within readyTimeoutMs');
      }

      if (built && this.deps.workers) await this.deps.workers.startWorkers(slug);

      // Step 11.5 — Caddy bind (Phase 2). Skipped silently when either
      // deps.caddy or input.hostname is absent (pre-Phase-2 hosts; install
      // without public domain).
      //
      // Failure handling per BR-CP-03 (HTTPS fail doesn't abort install):
      //   - invalid_hostname / hostname_taken / app_not_found → fatal, full
      //     rollback (these are operator-input errors, not infra glitches).
      //   - caddy_unreachable → log + audit + continue (install ends in
      //     "degraded": app runs on internal port, no public route; operator
      //     re-runs `domain-add` once Caddy is reachable).
      if (input.hostname && this.deps.caddy) {
        currentStep = 'caddy_bind';
        const caddy = this.deps.caddy;
        const hostname = input.hostname;
        const bindResult = await caddy.proxy.bind({
          slug,
          hostname,
          port,
          ...(input.disableHsts !== undefined ? { disableHsts: input.disableHsts } : {}),
          actorUserId: input.actorUserId,
        });
        if (bindResult.ok) {
          rollback.push('caddy_unbind', async () => {
            await caddy.proxy
              .unbind({ slug, hostname, actorUserId: input.actorUserId })
              .catch(() => undefined);
          });
          // Enqueue initial CertJob so CertJobScheduler can promote cert_status
          // pending → issued/fallback as Caddy completes ACME. Failure here
          // is non-fatal — CertWatcher 6h polling eventually catches the cert.
          try {
            const nextRetryAt = new Date(Date.now() + INITIAL_CERT_RETRY_MS);
            await caddy.certJobStore.enqueue({
              appId: app.id,
              appDomainId: bindResult.appDomainId,
              hostname,
              challenge: 'http_01',
              nextRetryAt,
            });
          } catch {
            /* swallowed — CertWatcher will reconcile */
          }
        } else if (bindResult.reason === 'caddy_unreachable') {
          // Degraded install — app is running, route is missing.
          this.deps.audit.log({
            appId: app.id,
            appSlug: slug,
            action: 'domain_bind',
            actorUserId: input.actorUserId,
            result: 'fail',
            errorMessage: bindResult.errorMessage,
            metadata: {
              reason: 'caddy_unreachable',
              degraded_install: true,
              hostname,
            },
          });
        } else {
          throw new Error(
            `caddy bind failed (${bindResult.reason}): ${bindResult.errorMessage}`,
          );
        }
      }

      // Step 12 — HTTP healthcheck (/api/health). Not strictly required by
      // BR-RC-14 but the architecture explicitly lists it; if the app
      // doesn't expose /api/health a TCP-only bind already satisfied step 11.
      currentStep = 'healthcheck';
      const health = await probeHealth(port, {
        timeoutMs: Math.min(input.readyTimeoutMs ?? 30_000, 30_000),
      });
      // We log the result but only fail if the app refused connections
      // entirely (step 11 already validated TCP-bind). 4xx/5xx is the app's
      // call — could mean "endpoint not implemented", which is allowed.

      // Step 13 — finalize: mark apps.status=running, set last_started_at,
      // persist pm2_process_id, audit success.
      currentStep = 'finalize';
      const now = new Date();
      await this.deps.prisma.$transaction([
        this.deps.prisma.app.update({
          where: { id: app.id },
          data: { status: 'running', lastStartedAt: now },
        }),
        this.deps.prisma.appRuntime.update({
          where: { appId: app.id },
          data: { pm2ProcessId: startResult.pm2ProcessName, lastSeen: now },
        }),
      ]);

      this.deps.audit.log({
        appId: app.id,
        appSlug: slug,
        action: 'install',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: {
          port,
          installDir,
          version: manifest.parsed.version,
          healthcheck_status: health.lastStatus ?? null,
          healthcheck_healthy: health.healthy,
        },
      });

      rollback.commit();
      return {
        ok: true,
        appId: app.id,
        slug,
        port,
        installDir,
        pm2ProcessName: startResult.pm2ProcessName,
      };
    } catch (err) {
      // RULE-bda-04: the message goes to the install log, the session and the
      // audit — none of them may carry the database password.
      const errorMessage = redactSecrets(err instanceof Error ? err.message : String(err), secrets);
      const rb = await rollback.rollback();

      // Audit row: result=fail when nothing got created (validation, the
      // database-name check), result=partial otherwise per BR-RC-14. When the
      // rollback deleted the app row, pointing at it would violate the foreign
      // key and lose the row; the slug snapshot carries the identity, as in
      // the uninstall.
      this.deps.audit.log({
        appId: appRowDeleted ? null : appId,
        appSlug: slug,
        action: 'install',
        actorUserId: input.actorUserId,
        result: preflightOnly ? 'fail' : 'partial',
        errorMessage,
        metadata: {
          failed_step: currentStep,
          runtime_cleanup_pending: !runtimeReleased,
          rolled_back: rb.ran,
          rollback_errors: rb.errors.map((e) => ({
            name: e.name,
            error: redactSecrets(String(e.error), secrets),
          })),
          manifest_error: err instanceof ManifestError ? true : undefined,
        },
      });

      return {
        ok: false,
        failedStep: currentStep,
        errorMessage,
        rolledBack: rb.ran,
      };
    }
  }

  private requireAppRedis(): AppRedisInstaller {
    if (!this.deps.appRedis) throw new Error("this core cannot create an app's Redis, and the install planned one");
    return this.deps.appRedis;
  }

  private requireAppDatabases(): AppDatabaseInstaller {
    if (!this.deps.appDatabases) {
      throw new Error("this core cannot create app databases, and the install planned one on the Play's server");
    }
    return this.deps.appDatabases;
  }

  /** A log line never fails the install it describes. */
  private async progress(
    input: InstallInput,
    step: InstallStep,
    status: InstallProgressEvent['status'],
    message: string,
  ): Promise<void> {
    try {
      await input.onProgress?.({ step, status, message });
    } catch {
      /* the log is best-effort; the pipeline is not */
    }
  }
}

function truncate(s: string): string {
  if (s.length <= 4096) return s;
  return s.slice(0, 4096) + '\n…(truncated)';
}

function redactSecrets(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret) continue;
    out = /^[a-z][a-z0-9+.-]*:\/\//i.test(secret) ? redactDatabaseSecrets(out, secret) : out.split(secret).join('***');
  }
  return out;
}

export type { ParsedManifest };
