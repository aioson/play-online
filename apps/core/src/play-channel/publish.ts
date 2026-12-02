import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';
import { appDataPathSchema, type PlayErrorCode } from '@aioson-play-online/shared';
import { z } from 'zod';

import type { AuditLogger } from '../audit/index.js';
import type { AppImageBuilder } from '../docker/app-image.js';
import { PackageInvalidError, readPackageFacts } from '../docker/app-image.js';
import type { DockerBackingServices } from '../docker/app-backing-services.js';
import { DEFAULT_APP_MEMORY_MB } from '../docker/app-engine.js';
import { APP_WORK_DIR, appDataMounts, type AppDataRecord, type AppDataVolumes } from '../docker/data-volumes.js';
import type { ContainerScriptRunner } from '../docker/container-script-runner.js';
import type { AppProcessEngine, PortAllocatorLike } from '../lifecycle/ports.js';
import type { LifecycleBackgroundDeps } from '../lifecycle/install.js';
import type { AppWorkerControl } from '../lifecycle/restart.js';
import { parseManifest, type ManifestDeclarations } from '../lifecycle/manifest.js';
import { backgroundEnvEntries, PLAY_BACKGROUND_SECRET } from '../background/app-secret.js';
import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import { FsEnvWriter } from '../lifecycle/runners/env-writer.js';
import type { HostMetricsReader } from '../maintenance/metrics-history.js';
import { appImageHistoryFile } from '../docker/image-prune.js';
import { isReservedAppSlug } from '../pm2-wrapper/ecosystem-builder.js';
import { OperationBusyError, type OperationStore } from '../operations/operation-store.js';
import { computeNeeds, isProjectKey, type ExistingApp, type NeedItem, type PrecheckInput, type PublishPlan } from './needs.js';
import { appDataFile, nameOf, readAppData } from './apps-view.js';
import { ArchiveInvalidError, extractPackageZip } from './package-archive.js';

// play-desktop-vps-bridge (CAP-pdvb-do-play-channel, AC-pdvb-30 to 33,
// RULE-pdvb-05/06/07, BR-pdvb-07 to 10, BR-pdvb-18, BR-pdvb-21) — the "Do Play"
// channel. The Play desktop sends a project's Catálogo package and its meta;
// the VPS builds the image, creates what the app needs, runs the migrations
// (and the seed, only on the first publication), and swaps the app to the new
// version. The project key (`draft:{uuid}`) is the app's identity: the same key
// on the same VPS is a new version of the same app.
//
// Every refusal that needs no build happens before the operation answers, so
// the Play gets the code on the upload itself: `project_key_invalid`,
// `app_name_conflict`, `seed_not_first_publication`, `needs_unsupported`,
// `resources_low`, `operation_busy`, `package_invalid`. From the build on, the
// operation's steps carry the code, and the version that was online stays
// online until the new one passes its health check — a new version that does
// not is replaced by the previous image again.
//
// The channel never asks the aioson.com anything: the Pro plan is the Play
// desktop's to check (RULE-pdvb-09, AC-pdvb-40).

export class PlayChannelRefusal extends Error {
  constructor(readonly code: PlayErrorCode, readonly detail: string, readonly status = 409) {
    super(`${code}: ${detail}`);
    this.name = 'PlayChannelRefusal';
  }
}

export interface PublishMeta {
  project_key: string;
  project_label: string;
  app_name: string;
  seed: boolean;
}

export interface PlayChannelDeps {
  prisma: PrismaClient;
  audit: AuditLogger;
  operations: OperationStore;
  engine: AppProcessEngine;
  images: Pick<AppImageBuilder, 'build'>;
  backing: Pick<DockerBackingServices, 'ensureDatabase' | 'ensureRedis'>;
  scripts: Pick<ContainerScriptRunner, 'run'>;
  dataVolumes: Pick<AppDataVolumes, 'prepare'>;
  ports: PortAllocatorLike;
  host: HostMetricsReader;
  /** `/opt/aioson/play-online`: the apps' folders and `.env` live under `apps/`. */
  installRoot: string;
  /** `/var/lib/aioson-play-online`: uploads, prechecks, image history. */
  stateDir: string;
  pruneImages?: () => Promise<void>;
  /** The platform Auth's address, once chosen (BR-pdvb-16). */
  authAddress?: () => Promise<string | null>;
  /** Clears a crash-loop mark when a new version starts. */
  clearCrash?: (slug: string) => Promise<void>;
  /** Health of the new version, beyond the port answering. */
  probeHealth?: (port: number) => Promise<boolean>;
  log?: (line: string) => void;
  background?: LifecycleBackgroundDeps;
  workers?: AppWorkerControl;
}

export interface PrecheckResult {
  app_id: string | null;
  first_publication: boolean;
  needs: NeedItem[];
}

export interface PublishStarted {
  operation_id: string;
  app_id: string;
  /** Settles when the operation ends; the API never waits on it. */
  done: Promise<void>;
}

/** What a publication needs free, beyond what the VPS already uses. */
export const PUBLISH_MIN_FREE_MEMORY_MB = 600;
export const PUBLISH_MIN_FREE_DISK_MB = 2048;
const PRECHECK_TTL_MS = 6 * 60 * 60 * 1000;
const DATA_DIRS = z.array(appDataPathSchema).max(32).optional();
const PRISMA_SEED = ['npx', '--no-install', 'prisma', 'db', 'seed'];

const STEP_NAMES: Record<string, string> = {
  receive: 'Recebendo o pacote',
  build: 'Construindo o app',
  database: 'Preparando o banco',
  redis: 'Preparando o Redis',
  env: 'Aplicando as variáveis',
  migrate: 'Rodando as migrações',
  seed: 'Colocando os dados iniciais',
  start: 'Subindo a versão nova',
  health: 'Conferindo o app',
};

interface ImageHistory {
  current: string | null;
  previous: string | null;
}

export class PlayChannel {
  private readonly envWriter = new FsEnvWriter();

  constructor(private readonly deps: PlayChannelDeps) {}

  // ---------------------------------------------------------------------------
  // Precheck
  // ---------------------------------------------------------------------------

  async precheck(input: PrecheckInput): Promise<PrecheckResult> {
    if (!isProjectKey(input.project_key)) throw new PlayChannelRefusal('project_key_invalid', 'the project key is not draft:{uuid}', 400);
    const app = await this.findByProjectKey(input.project_key);
    // What the Play said of the project is kept for the publication: the
    // upload carries only the package, and the links say the versions.
    const hasFiles = Object.values(input.files).some((value) => typeof value === 'string');
    if (hasFiles || input.links.length > 0) await this.savePrecheck(input);
    const saved = hasFiles || input.links.length > 0 ? input : await this.loadPrecheck(input.project_key);
    const existing = app ? await this.existing(app.id, app.slug) : null;
    const { needs } = computeNeeds({
      files: saved?.files ?? {},
      links: saved?.links ?? [],
      existing,
      authAddress: (await this.deps.authAddress?.()) ?? null,
    });
    return { app_id: app?.slug ?? null, first_publication: !app, needs };
  }

  // ---------------------------------------------------------------------------
  // Publish
  // ---------------------------------------------------------------------------

  async publish(input: { meta: PublishMeta; artifactPath: string; actorUserId: string }): Promise<PublishStarted> {
    const { meta } = input;
    if (!isProjectKey(meta.project_key)) throw new PlayChannelRefusal('project_key_invalid', 'the project key is not draft:{uuid}', 400);
    const appName = meta.app_name.trim();
    if (!appName || appName.length > 128) throw new PlayChannelRefusal('package_invalid', 'app_name must have 1 to 128 characters', 400);
    const label = meta.project_label.trim().slice(0, 120);

    const operation = await this.beginOperation();
    const opId = operation.id;
    const staging = join(this.deps.stateDir, 'uploads', opId);
    try {
      const app = await this.findByProjectKey(meta.project_key);
      const firstPublication = !app;
      if (meta.seed && !firstPublication) {
        throw new PlayChannelRefusal('seed_not_first_publication', 'seed data runs only on the first publication of an app');
      }
      // BR-pdvb-21: another app already has this name.
      const others = await this.deps.prisma.app.findMany({
        where: app ? { id: { not: app.id } } : {},
        select: { slug: true, manifestSnapshot: true },
      });
      if (others.some((other) => nameOf(other.manifestSnapshot)?.toLowerCase() === appName.toLowerCase())) {
        throw new PlayChannelRefusal('app_name_conflict', `another app of this VPS is already called "${appName}"`);
      }

      await this.checkResources();

      const pkgDir = join(staging, 'pkg');
      try {
        await extractPackageZip(input.artifactPath, pkgDir);
      } catch (err) {
        throw new PlayChannelRefusal('package_invalid', err instanceof ArchiveInvalidError ? err.message : 'the package did not open', 400);
      }
      const manifestText = await readFile(join(pkgDir, 'manifest.json'), 'utf8').catch(() => null);
      const manifest = parseJson(manifestText);
      if (!manifest || typeof manifest['slug'] !== 'string' || typeof manifest['version'] !== 'string') {
        throw new PlayChannelRefusal('package_invalid', 'the package has no manifest.json with slug and version', 400);
      }
      try {
        readPackageFacts(pkgDir);
      } catch (err) {
        throw new PlayChannelRefusal('package_invalid', err instanceof Error ? err.message : String(err), 400);
      }
      if (!DATA_DIRS.safeParse(manifest['data_dirs']).success) {
        throw new PlayChannelRefusal('package_invalid', 'manifest data_dirs must contain relative paths inside the app', 400);
      }
      if (meta.seed && !(await hasPrismaSeed(pkgDir))) {
        throw new PlayChannelRefusal('package_invalid', 'seed requested but package.json has no prisma.seed or the package has no Prisma schema', 400);
      }

      const saved = await this.loadPrecheck(meta.project_key);
      const existing = app ? await this.existing(app.id, app.slug) : null;
      const { plan } = computeNeeds({
        files: {
          manifest: manifestText,
          app_config: await readFile(join(pkgDir, 'app-config.yaml'), 'utf8').catch(() => saved?.files.app_config ?? null),
          prisma_schema: await readFile(join(pkgDir, 'prisma', 'schema.prisma'), 'utf8').catch(() => saved?.files.prisma_schema ?? null),
          env_example: await readFile(join(pkgDir, '.env.example'), 'utf8').catch(() => saved?.files.env_example ?? null),
        },
        links: saved?.links ?? [],
        existing,
        authAddress: null,
      });
      if (plan.unsupported.length > 0) {
        throw new PlayChannelRefusal('needs_unsupported', `this VPS does not offer ${plan.unsupported.join(', ')}`);
      }

      const slug = app?.slug ?? (await this.freeSlug(String(manifest['slug'])));
      let declarations: ManifestDeclarations | undefined;
      if (this.deps.background) {
        try { declarations = parseManifest({ ...manifest, slug }).declarations; }
        catch (err) { throw new PlayChannelRefusal('package_invalid', String(err), 400); }
      }
      const previous = await readAppData(this.deps.stateDir, slug);
      const data: AppDataRecord = {
        sqlite: previous.sqlite ?? plan.sqlite?.path ?? null,
        folders: [...new Set([...previous.folders, ...plan.folders])],
        legacyFolders: previous.legacyFolders ?? previous.folders,
      };
      for (const folder of data.folders) {
        await mkdir(join(pkgDir, folder), { recursive: true }).catch(() => {
          throw new PlayChannelRefusal('package_invalid', `the data folder ${folder} could not be created inside the package`, 400);
        });
      }
      await this.deps.operations.setAppId(opId, slug);
      // Only the steps this publication runs: a step that never runs is not shown.
      const hasPrisma = existsSync(join(pkgDir, 'prisma', 'schema.prisma'));
      await this.deps.operations.setSteps(opId, Object.entries(STEP_NAMES)
        .filter(([id]) => (id !== 'database' || plan.database) && (id !== 'redis' || plan.redis) && (id !== 'migrate' || hasPrisma) && (id !== 'seed' || meta.seed))
        .map(([id, name]) => ({ id, name })));
      await this.deps.operations.step(opId, 'receive', 'done');
      const done = this.run({
        opId, slug, appId: app?.id ?? null, meta: { ...meta, app_name: appName, project_label: label },
        manifest, declarations, pkgDir, plan, data, previous, staging, actorUserId: input.actorUserId,
      });
      return { operation_id: opId, app_id: slug, done };
    } catch (err) {
      const refusal = err instanceof PlayChannelRefusal ? err : new PlayChannelRefusal('unknown', err instanceof Error ? err.message : String(err), 500);
      await this.deps.operations.fail(opId, refusal.code, refusal.detail).catch(() => undefined);
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      throw refusal;
    }
  }

  private async run(ctx: {
    opId: string;
    slug: string;
    appId: bigint | null;
    meta: PublishMeta;
    manifest: Record<string, unknown>;
    declarations?: ManifestDeclarations;
    pkgDir: string;
    plan: PublishPlan;
    data: AppDataRecord;
    previous: AppDataRecord;
    staging: string;
    actorUserId: string;
  }): Promise<void> {
    const { opId, slug } = ctx;
    const ops = this.deps.operations;
    const secrets: string[] = [];
    let current = 'build';
    let appId = ctx.appId;
    let swapped = false;
    let stoppedForMigration = false;
    const history = await this.readHistory(slug);
    const appDir = join(this.deps.installRoot, 'apps', slug);
    const version = String(ctx.manifest['version']);
    let previousEnv: Record<string, string> = {};
    let workersStopped = false;
    let previousDeclarations: ManifestDeclarations | undefined;
    try {
      // Build first: a failed build changes nothing of the app online.
      await ops.step(opId, 'build', 'running');
      let image: string;
      try {
        image = (await this.deps.images.build({ slug, contextDir: ctx.pkgDir, tag: `${tagSafe(version)}-${opId.slice(0, 8)}` })).image;
      } catch (err) {
        throw new StepFailure('package_invalid', err instanceof PackageInvalidError ? `${err.message}\n${err.buildLog.slice(-4000)}` : String(err));
      }
      await ops.step(opId, 'build', 'done');

      if (!appId) {
        const created = await this.deps.prisma.app.create({
          data: {
            slug,
            version,
            manifestSchemaVersion: String(ctx.manifest['manifest_schema_version'] ?? '1.0').slice(0, 8),
            installDir: appDir,
            manifestSnapshot: { ...ctx.manifest, name: ctx.meta.app_name } as object,
            status: 'installing',
            installSource: 'play',
            projectKey: ctx.meta.project_key,
            projectLabel: ctx.meta.project_label,
          },
          select: { id: true },
        });
        appId = created.id;
        await this.deps.prisma.appRuntime.create({ data: { appId, crashState: 'ok', restartCount60s: 0 } });
        await this.deps.ports.allocate({ pool: 'marketplace', appId });
      }
      const port = await this.portOf(appId);

      previousEnv = (await readEnvFile(join(appDir, '.env')))?.values ?? {};
      const env = { ...previousEnv };
      if (this.deps.background) {
        Object.assign(env, backgroundEnvEntries(slug, this.deps.background.corePort, env[PLAY_BACKGROUND_SECRET], this.deps.background.appUrl));
        secrets.push(env[PLAY_BACKGROUND_SECRET]!);
      }
      const volumes = appDataMounts(slug, ctx.data);
      await this.deps.dataVolumes.prepare(slug, volumes);
      if (!ctx.appId && volumes.length > 0) {
        // A first attempt can write data before its health check fails. Keep
        // the mapping available so a retry or uninstall can find those files.
        const file = appDataFile(this.deps.stateDir, slug);
        await mkdir(join(file, '..'), { recursive: true });
        await writeFile(file, JSON.stringify(ctx.data), { mode: 0o640 });
      }
      if (ctx.plan.database) {
        current = 'database';
        await ops.step(opId, 'database', 'running');
        const db = await this.deps.backing.ensureDatabase({ slug, engine: ctx.plan.database.engine, version: ctx.plan.database.version });
        secrets.push(...db.secrets);
        // The new database's URL; for one that exists, only when the app has none.
        if (db.databaseUrl && (db.created || !env['DATABASE_URL'])) env['DATABASE_URL'] = db.databaseUrl;
        await this.deps.prisma.appDatabase.upsert({
          where: { appId },
          create: { appId, kind: 'container', engine: db.engine, databaseName: db.databaseName, username: db.username, host: db.host, port: db.port, ...db.admin },
          update: db.admin ?? {},
        });
        await ops.step(opId, 'database', 'done');
      }
      if (ctx.data.sqlite && !ctx.plan.database) env['DATABASE_URL'] = `file:${APP_WORK_DIR}/${ctx.data.sqlite}`;
      if (ctx.plan.redis) {
        current = 'redis';
        await ops.step(opId, 'redis', 'running');
        const redis = await this.deps.backing.ensureRedis({ slug });
        secrets.push(...redis.secrets);
        if (redis.variables && (redis.created || !env['REDIS_URL'])) Object.assign(env, redis.variables);
        await this.deps.prisma.appRedis.upsert({
          where: { appId },
          create: { appId, kind: 'container', prefix: '', username: 'default', host: redis.host },
          update: {},
        });
        await ops.step(opId, 'redis', 'done');
      }
      if (env['DATABASE_URL']) secrets.push(env['DATABASE_URL']);

      // RULE-pdvb-07: the variables set in the panel stay; only what the
      // platform owns is written over.
      current = 'env';
      await ops.step(opId, 'env', 'running');
      env['NODE_ENV'] = env['NODE_ENV'] ?? 'production';
      await this.envWriter.write({ path: join(appDir, '.env'), values: env });
      await ops.step(opId, 'env', 'done');

      if (existsSync(join(ctx.pkgDir, 'prisma', 'schema.prisma'))) {
        current = 'migrate';
        await ops.step(opId, 'migrate', 'running');
        if (ctx.appId && ctx.data.sqlite && !ctx.plan.database) {
          const state = await this.deps.engine.state(slug);
          if (state === 'running' || state === 'starting') {
            // Prisma needs the SQLite file free of the previous app's writer.
            await this.deps.engine.stop(slug);
            stoppedForMigration = true;
          }
        }
        const migrated = await this.deps.scripts.run({ slug, image, env, volumes, command: ['npx', '--no-install', 'prisma', 'migrate', 'deploy'] });
        if (migrated.exitCode !== 0) throw new StepFailure('app_failed_to_start', `the migrations failed:\n${(migrated.stderr || migrated.stdout).slice(-4000)}`);
        await ops.step(opId, 'migrate', 'done');
      }

      if (ctx.meta.seed) {
        current = 'seed';
        await ops.step(opId, 'seed', 'running');
        const seeded = await this.deps.scripts.run({ slug, image, env, volumes, command: PRISMA_SEED });
        if (seeded.exitCode !== 0) throw new StepFailure('app_failed_to_start', `the seed failed:\n${(seeded.stderr || seeded.stdout).slice(-4000)}`);
        await ops.step(opId, 'seed', 'done');
      }

      // The swap: the new image replaces the container; the volumes stay.
      current = 'start';
      await ops.step(opId, 'start', 'running');
      const app = await this.deps.prisma.app.findUniqueOrThrow({ where: { id: appId }, select: { manifestSnapshot: true } });
      if (this.deps.background && app.manifestSnapshot) {
        previousDeclarations = parseManifest({ ...(app.manifestSnapshot as Record<string, unknown>), slug }).declarations;
      }
      if (history.current && previousDeclarations?.workers.length) {
        await this.deps.workers?.stopWorkers(slug);
        workersStopped = true;
      }
      swapped = true;
      const started = await this.startVersion(slug, appId, image, env, ctx.data);
      await this.deps.clearCrash?.(slug);
      await ops.step(opId, 'start', 'done');

      current = 'health';
      await ops.step(opId, 'health', 'running');
      const healthy = started.ready && (await (this.deps.probeHealth?.(port) ?? Promise.resolve(true)));
      if (!healthy) throw new StepFailure('app_failed_to_start', 'the new version did not answer on its port');
      await ops.step(opId, 'health', 'done');

      if (this.deps.background && ctx.declarations) {
        const declared = ctx.declarations;
        if ([declared, previousDeclarations].some((entry) => entry && (entry.workers.length || entry.queues.length || entry.schedules.length))) {
          await this.deps.background.declarations.sync({ id: appId.toString(), slug }, declared, { previous: previousDeclarations });
          if (declared.workers.length) await this.deps.workers?.startWorkers(slug);
        }
      }
      await this.writeHistory(slug, { current: image, previous: history.current });
      await writeFile(appDataFile(this.deps.stateDir, slug), JSON.stringify(ctx.data), { mode: 0o640 });
      await this.deps.prisma.app.update({
        where: { id: appId },
        data: {
          status: 'running',
          version,
          lastStartedAt: new Date(),
          projectLabel: ctx.meta.project_label,
          manifestSnapshot: { ...ctx.manifest, name: ctx.meta.app_name, ...memoryField(app.manifestSnapshot) } as object,
        },
      });
      this.deps.audit.log({
        appId, appSlug: slug, action: ctx.appId ? 'update' : 'install', actorUserId: ctx.actorUserId, result: 'success',
        metadata: { channel: 'play', version, image, operation_id: opId },
      });
      await this.deps.pruneImages?.().catch((err: unknown) => this.log(`could not clean old images: ${String(err)}`));
      await ops.succeed(opId, { app_id: slug, version });
    } catch (err) {
      const failure = err instanceof StepFailure ? err : new StepFailure('unknown', err instanceof Error ? err.message : String(err));
      const detail = redactAll(failure.detail, secrets);
      this.log(`publication ${opId} of ${slug} failed at ${current} (${failure.code}): ${detail.slice(-1500)}`);
      // The version that was online comes back when the swap had started.
      if (swapped && history.current && appId) {
        await this.startVersion(slug, appId, history.current, previousEnv, ctx.previous).catch((e: unknown) => this.log(`previous version did not come back: ${String(e)}`));
      } else if (stoppedForMigration) {
        await this.deps.engine.resume(slug).catch((e: unknown) => this.log(`previous version did not resume: ${String(e)}`));
      }
      if (workersStopped) await this.deps.workers?.startWorkers(slug).catch((e: unknown) => this.log(`previous workers did not resume: ${String(e)}`));
      if (appId && !ctx.appId && !history.current) {
        // A first publication that failed leaves the app recorded as failed, with its log readable.
        await this.deps.prisma.app.update({ where: { id: appId }, data: { status: 'error' } }).catch(() => undefined);
      }
      if (appId) {
        this.deps.audit.log({
          appId, appSlug: slug, action: ctx.appId ? 'update' : 'install', actorUserId: ctx.actorUserId, result: 'fail',
          errorMessage: detail.slice(0, 2000), metadata: { channel: 'play', failed_step: current, operation_id: opId },
        });
      }
      await ops.fail(opId, failure.code, detail.slice(-8000)).catch(() => undefined);
    } finally {
      await rm(ctx.staging, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  // ---------------------------------------------------------------------------

  private async beginOperation() {
    try {
      return await this.deps.operations.begin({
        kind: 'publish',
        steps: Object.entries(STEP_NAMES).map(([id, name]) => ({ id, name })),
      });
    } catch (err) {
      if (err instanceof OperationBusyError) throw new PlayChannelRefusal('operation_busy', err.message);
      throw err;
    }
  }

  private async checkResources(): Promise<void> {
    const host = await this.deps.host.read();
    // Free swap counts: the manifest's minimum is about 1 GB with swap (owner,
    // 2026-11-29), and on such a VPS the platform alone leaves ~400 MB of RAM.
    const freeRam = host.memory.totalMb - host.memory.usedMb;
    const freeSwap = host.memory.swapFreeMb ?? 0;
    const freeMemory = freeRam + freeSwap;
    const freeDisk = host.disk.totalMb - host.disk.usedMb;
    if (freeMemory < PUBLISH_MIN_FREE_MEMORY_MB || freeDisk < PUBLISH_MIN_FREE_DISK_MB) {
      throw new PlayChannelRefusal(
        'resources_low',
        `free memory ${freeRam} MB + swap ${freeSwap} MB (needs ${PUBLISH_MIN_FREE_MEMORY_MB}), free disk ${freeDisk} MB (needs ${PUBLISH_MIN_FREE_DISK_MB})`,
      );
    }
  }

  private async findByProjectKey(projectKey: string) {
    return this.deps.prisma.app.findUnique({ where: { projectKey }, select: { id: true, slug: true } });
  }

  private async existing(appId: bigint, slug: string): Promise<ExistingApp> {
    const [database, redis, env] = await Promise.all([
      this.deps.prisma.appDatabase.findUnique({ where: { appId }, select: { engine: true, databaseName: true } }),
      this.deps.prisma.appRedis.findUnique({ where: { appId }, select: { id: true } }),
      readEnvFile(join(this.deps.installRoot, 'apps', slug, '.env')).catch(() => null),
    ]);
    const engine = database?.engine === 'postgresql' || database?.engine === 'mysql' ? database.engine : null;
    return {
      slug,
      database: engine && database ? { engine, name: database.databaseName } : null,
      redis: Boolean(redis),
      envKeys: Object.keys(env?.values ?? {}),
    };
  }

  /** The manifest's slug, or the first `{slug}-{n}` no app of this VPS has. */
  private async freeSlug(wanted: string): Promise<string> {
    const base = wanted.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 56) || 'app';
    for (let n = 1; n < 100; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (isReservedAppSlug(slug)) continue;
      if (!(await this.deps.prisma.app.findUnique({ where: { slug }, select: { id: true } }))) return slug;
    }
    throw new PlayChannelRefusal('app_name_conflict', `no free name for ${base}`);
  }

  /**
   * RULE-pdvb-07 — the variables saved in the panel reach an app "Do Play":
   * its container is created again from the image online, with the new
   * environment, its memory limit and its data volumes.
   */
  async applyEnv(slug: string, env: Record<string, string>): Promise<{ ok: boolean; ready?: boolean; errorMessage?: string }> {
    const app = await this.deps.prisma.app.findUnique({ where: { slug }, select: { id: true } });
    const history = await this.readHistory(slug);
    if (!app || !history.current) return { ok: false, errorMessage: `no version of ${slug} is online` };
    const data = await readAppData(this.deps.stateDir, slug);
    const { ready } = await this.startVersion(slug, app.id, history.current, env, data);
    return { ok: true, ready };
  }

  /** One version of the app in its container: its port, its limit and one volume per data folder. */
  private async startVersion(slug: string, appId: bigint, image: string, env: Record<string, string>, data: AppDataRecord) {
    const port = await this.portOf(appId);
    const app = await this.deps.prisma.app.findUniqueOrThrow({ where: { id: appId }, select: { manifestSnapshot: true } });
    const volumes = appDataMounts(slug, data);
    return this.deps.engine.start({ slug, image, port, env, memoryMb: memoryOf(app.manifestSnapshot), volumes, readyTimeoutMs: 60_000 });
  }

  private async portOf(appId: bigint): Promise<number> {
    const row = await this.deps.prisma.appPort.findFirst({ where: { appId }, select: { port: true }, orderBy: { id: 'asc' } });
    if (!row) throw new Error('the app has no port');
    return row.port;
  }

  private precheckFile(projectKey: string): string {
    return join(this.deps.stateDir, 'play-channel', 'prechecks', `${createHash('sha256').update(projectKey).digest('hex').slice(0, 32)}.json`);
  }

  private async savePrecheck(input: PrecheckInput): Promise<void> {
    const file = this.precheckFile(input.project_key);
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, JSON.stringify({ at: Date.now(), input }), { mode: 0o600 });
  }

  private async loadPrecheck(projectKey: string): Promise<PrecheckInput | null> {
    try {
      const saved = JSON.parse(await readFile(this.precheckFile(projectKey), 'utf8')) as { at: number; input: PrecheckInput };
      return Date.now() - saved.at < PRECHECK_TTL_MS ? saved.input : null;
    } catch {
      return null;
    }
  }

  private historyFile(slug: string): string {
    return appImageHistoryFile(this.deps.stateDir, slug);
  }

  private async readHistory(slug: string): Promise<ImageHistory> {
    try {
      return JSON.parse(await readFile(this.historyFile(slug), 'utf8')) as ImageHistory;
    } catch {
      return { current: null, previous: null };
    }
  }

  private async writeHistory(slug: string, history: ImageHistory): Promise<void> {
    await mkdir(join(this.historyFile(slug), '..'), { recursive: true });
    await writeFile(this.historyFile(slug), JSON.stringify(history), { mode: 0o640 });
  }

  private log(line: string): void {
    (this.deps.log ?? ((text: string) => console.warn(`[play-channel] ${text}`)))(line);
  }
}

class StepFailure extends Error {
  constructor(readonly code: PlayErrorCode, readonly detail: string) {
    super(detail);
  }
}

function parseJson(text: string | null): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The limit set in the panel (`resource_limit_mb`), or the default. */
function memoryOf(snapshot: unknown): number {
  const value = (snapshot as { resource_limit_mb?: unknown } | null)?.resource_limit_mb;
  return typeof value === 'number' && value >= 128 && value <= 16384 ? value : DEFAULT_APP_MEMORY_MB;
}

function memoryField(snapshot: unknown): Record<string, unknown> {
  const value = (snapshot as { resource_limit_mb?: unknown } | null)?.resource_limit_mb;
  return typeof value === 'number' ? { resource_limit_mb: value } : {};
}

async function hasPrismaSeed(dir: string): Promise<boolean> {
  try {
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as { prisma?: { seed?: unknown } };
    return typeof pkg.prisma?.seed === 'string' && pkg.prisma.seed.trim().length > 0 && existsSync(join(dir, 'prisma', 'schema.prisma'));
  } catch {
    return false;
  }
}

function tagSafe(version: string): string {
  return version.replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 60) || 'v';
}

function redactAll(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) if (secret) out = out.split(secret).join('***');
  return out;
}

