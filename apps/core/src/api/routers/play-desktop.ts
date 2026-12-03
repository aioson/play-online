import { resolve, sep } from 'node:path';

import { playDatabaseAccessInputSchema, type PlayErrorCode, type PlayStatusResponse } from '@aioson-play-online/shared';
import { z } from 'zod';

import { CopyRefused } from '../../app-database/container-copies.js';
import type { DockerStateReconciler } from '../../docker/state-reconciler.js';
import { OperationBusyError, operationView, type OperationStore } from '../../operations/operation-store.js';
import { AppNotFoundError, type AppsView } from '../../play-channel/apps-view.js';
import { precheckInputSchema } from '../../play-channel/needs.js';
import { PlayChannelRefusal, type PlayChannel } from '../../play-channel/publish.js';
import type { AppRemoval } from '../../play-channel/remove.js';
import type { AppDomains } from '../../play-channel/domain.js';
import type { PanelInternet } from '../../caddy/panel-internet.js';
import type { PlatformAddresses } from '../../caddy/platform-addresses.js';
import { requestUpdate } from '../../play-api/update-request.js';

import type { HostMetricsReader, MetricsHistory } from '../../maintenance/metrics-history.js';
import type { ReleaseManifestReader } from '../../maintenance/release-manifest.js';
import { resolveVersion } from '../installation-health.js';
import type { AppServices } from '../services.js';
import { protectedProcedure, router } from '../trpc.js';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api) — what the Play API asks of the
// core. The Play API runs in its own container and owns the contract's shape
// (`schema`, the error codes, the credential); the core owns the facts.
// `protectedProcedure` is the whole authorization: the Play API calls with the
// installation's shared secret, the same way the panel does.

export interface PlayDesktopServices {
  metrics: MetricsHistory;
  host: HostMetricsReader;
  releases: ReleaseManifestReader;
  /** `/var/lib/aioson-play-online`: uploads, operations, prechecks. */
  stateDir: string;
  /** Only on the Docker engine (a VPS installed by the Play desktop). */
  docker: PlayDockerServices | null;
}

export interface PlayDockerServices {
  servicesView: import('../../docker/services-view.js').DockerServicesView;
  pruneImages?: () => Promise<void>;
  imageCleanup?: import('../../background/system-tasks.js').SystemTaskDeps['imageCleanup'];
  lifecycle?: import('../../docker/lifecycle.js').DockerLifecycle;
  backing?: import('../../docker/lifecycle-backing.js').DockerLifecycleBacking;
  backgroundGateway?: import('../../caddy/background-gateway.js').BackgroundGateway;
  channel: PlayChannel;
  apps: AppsView;
  operations: OperationStore;
  reconciler: DockerStateReconciler;
  removal: AppRemoval;
  /** Null when this core has no proxy to put an address on. */
  domains: AppDomains | null;
  panelInternet: PanelInternet | null;
  /** AC-pdvb-37: the Auth and the portal on demand; null without a proxy. */
  platformAddresses: PlatformAddresses | null;
}

export type PlayDesktopStatus = Omit<PlayStatusResponse, 'schema'>;

/** AC-pdvb-21: version, update, owner, disk and memory with their 7-day figures, apps. */
export async function buildPlayDesktopStatus(
  services: Pick<AppServices, 'prisma' | 'playDesktop'>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PlayDesktopStatus> {
  const { metrics, host, releases } = services.playDesktop;
  const [installation, appsTotal, appsRunning, current] = await Promise.all([
    services.prisma.installation.findFirst({ orderBy: { installedAt: 'asc' }, select: { ownerUserId: true, version: true } }),
    services.prisma.app.count(),
    // RULE-pdvb-21: on the Docker engine the running count is the engine's.
    services.playDesktop.docker
      ? services.playDesktop.docker.apps.list().then((apps) => apps.filter((app) => app.state === 'running').length)
      : services.prisma.app.count({ where: { status: 'running' } }),
    host.read(),
  ]);
  const version = resolveVersion(env, installation?.version ?? null);
  // Summarized over the history as it was, then `current` joins it: summarizing
  // after the write would count the reading of now twice.
  const summary = metrics.summarize(await metrics.load(), current);
  await metrics.record(current).catch((err: unknown) => {
    console.warn(`[play-desktop] metrics history not written: ${err instanceof Error ? err.message : String(err)}`);
  });
  return {
    version,
    update: await releases.updateFor(version),
    owner_user_id: installation?.ownerUserId ?? null,
    disk: { used_mb: current.disk.usedMb, total_mb: current.disk.totalMb, change_7d_mb: summary.change7dMb },
    memory: { used_mb: current.memory.usedMb, total_mb: current.memory.totalMb, avg_7d_mb: summary.avg7dMb },
    apps_running: appsRunning,
    apps_total: appsTotal,
  };
}



// ---------------------------------------------------------------------------
// Phase 2 — the apps, the data, the "Do Play" channel and the operations.
// Each procedure answers a result, never throws a contract refusal: the Play
// API turns `{ok: false, code, status}` into the §6 answer as it is.
// ---------------------------------------------------------------------------

export type PlayResult<T> = { ok: true; data: T } | { ok: false; code: PlayErrorCode; detail: string; status: number };

async function guard<T>(services: Pick<AppServices, 'playDesktop'>, run: (docker: PlayDockerServices) => Promise<T>): Promise<PlayResult<T>> {
  const docker = services.playDesktop.docker;
  if (!docker) return { ok: false, code: 'unknown', detail: 'this Play Online does not run the Docker engine', status: 501 };
  try {
    return { ok: true, data: await run(docker) };
  } catch (err) {
    if (err instanceof CopyRefused) {
      const cause = err.refusal;
      if (cause.reason === 'operation_busy') return { ok: false, code: cause.reason, detail: cause.operation, status: 409 };
      if (cause.reason === 'disk_low') return { ok: false, code: cause.reason, detail: `needed=${cause.needed} available=${cause.available}`, status: 507 };
      if (cause.reason === 'memory_low') return { ok: false, code: cause.reason, detail: 'insufficient memory', status: 503 };
      return cause.state === 'stopped'
        ? { ok: false, code: 'database_stopped', detail: 'the database is stopped', status: 409 }
        : { ok: false, code: 'database_unreachable', detail: 'the database could not be reached', status: 503 };
    }
    if (err instanceof AppNotFoundError) return { ok: false, code: 'app_not_found', detail: err.message, status: 404 };
    if (err instanceof PlayChannelRefusal) return { ok: false, code: err.code, detail: err.detail, status: err.status };
    if (err instanceof OperationBusyError) return { ok: false, code: 'operation_busy', detail: err.message, status: 409 };
    return { ok: false, code: 'unknown', detail: (err instanceof Error ? err.message : String(err)).slice(0, 2000), status: 500 };
  }
}

const appId = z.string().min(1).max(128).regex(/^[A-Za-z0-9._-]+$/);

const databaseKey = z.object({ key: z.string().max(128) });
const backupId = z.object({ id: z.string().min(1).max(128) });

async function tunnelActor(services: AppServices) {
  const owner = await services.prisma.installation.findFirst({ select: { ownerUserId: true } });
  return owner?.ownerUserId ?? 'play-desktop';
}

function databaseServices(services: AppServices) {
  const { appCopies, removedCopies, sqlWorkbench: { databaseAccess } } = services;
  if (!appCopies || !removedCopies || !databaseAccess) throw new PlayChannelRefusal('database_not_found', 'database service unavailable', 404);
  return { appCopies, removedCopies, databaseAccess };
}

function requireBackup<T>(value: T | null) {
  if (!value) throw new PlayChannelRefusal('backup_not_found', 'the backup is unavailable', 404);
  return value;
}

const publishMetaSchema = z.object({
  project_key: z.string().max(80),
  project_label: z.string().max(200).default(''),
  app_name: z.string().max(200),
  seed: z.boolean().default(false),
});

/** An upload the Play API wrote: only inside `{stateDir}/uploads/`. */
function isUpload(stateDir: string, path: string): boolean {
  const root = resolve(stateDir, 'uploads') + sep;
  return resolve(path).startsWith(root);
}

export const playDesktopRouter = router({
  status: protectedProcedure.query(({ ctx }) => buildPlayDesktopStatus(ctx.services)),

  apps: protectedProcedure.query(({ ctx }) => guard(ctx.services, (docker) => docker.apps.list())),

  appAction: protectedProcedure
    .input(z.object({ id: appId, action: z.enum(['start', 'stop', 'restart']) }))
    .mutation(({ ctx, input }) =>
      guard(ctx.services, async (docker) => ({
        state: await docker.apps.action(input.id, input.action, (slug) => docker.reconciler.clear(slug)),
      })),
    ),

  appLog: protectedProcedure
    .input(z.object({ id: appId, lines: z.number().int().min(1).max(2000).default(200) }))
    .query(({ ctx, input }) => guard(ctx.services, async (docker) => ({ lines: await docker.apps.log(input.id, input.lines) }))),

  data: protectedProcedure.query(({ ctx }) => guard(ctx.services, (docker) => docker.apps.data())),

  databaseAccess: protectedProcedure.input(databaseKey.merge(playDatabaseAccessInputSchema)).mutation(({ ctx, input }) =>
    guard(ctx.services, async () => databaseServices(ctx.services).databaseAccess.grant(input.key, await tunnelActor(ctx.services), input.known_credential_id))),

  databaseBackups: protectedProcedure.input(databaseKey).query(({ ctx, input }) =>
    guard(ctx.services, async () => {
      const { appCopies, databaseAccess } = databaseServices(ctx.services);
      const ref = await databaseAccess.ref(input.key);
      return (await appCopies.list(ref.slug)).map(row => ({ id: row.id, created_at: row.createdAt, size_bytes: row.bytes, reason: row.reason }));
    })),

  startDatabaseBackup: protectedProcedure.input(databaseKey).mutation(({ ctx, input }) =>
    guard(ctx.services, async () => {
      const { appCopies, databaseAccess } = databaseServices(ctx.services);
      const ref = await databaseAccess.ref(input.key);
      const started = await appCopies.start(ref.slug, await tunnelActor(ctx.services));
      started.done.catch(() => undefined); // The operation store records the final outcome.
      return { operation_id: started.operationId };
    })),

  backupFile: protectedProcedure.input(backupId).mutation(({ ctx, input }) =>
    guard(ctx.services, async () => requireBackup(await databaseServices(ctx.services).appCopies.linkById(input.id, await tunnelActor(ctx.services))))),

  removedBackups: protectedProcedure.query(({ ctx }) =>
    guard(ctx.services, async () => (await databaseServices(ctx.services).removedCopies.list()).map(row => ({
      id: row.id, app_id: row.slug, name: row.label, created_at: row.createdAt, size_bytes: row.bytes,
      files: row.files.map(file => ({ name: file.name, size_bytes: file.bytes })),
    })))),

  removedBackupFile: protectedProcedure.input(backupId.extend({ name: z.string().max(132) })).mutation(({ ctx, input }) =>
    guard(ctx.services, async () => requireBackup(await databaseServices(ctx.services).removedCopies.link(input.id, input.name, await tunnelActor(ctx.services), 'tunnel')))),

  /** AC-pdvb-36: the address of the app's site; another app's host is host_in_use. */
  setDomain: protectedProcedure
    .input(z.object({ id: appId, host: z.string().max(253) }))
    .mutation(({ ctx, input }) =>
      guard(ctx.services, async (docker) => {
        if (!docker.domains) throw new PlayChannelRefusal('unknown', 'this Play Online has no proxy to put the address on', 503);
        const owner = await ctx.services.prisma.installation.findFirst({ select: { ownerUserId: true } });
        return docker.domains.set(input.id, input.host, owner?.ownerUserId ?? 'play-desktop');
      }),
    ),

  /** AC-pdvb-27: the update is asked of the host; the operation is the host's. */
  requestUpdate: protectedProcedure
    .input(z.object({ version: z.string().min(1).max(64) }))
    .mutation(({ ctx, input }) =>
      guard(ctx.services, async (docker) => {
        const installation = await ctx.services.prisma.installation.findFirst({ select: { version: true } });
        return requestUpdate({
          operations: docker.operations,
          releases: ctx.services.playDesktop.releases,
          stateDir: ctx.services.playDesktop.stateDir,
          currentVersion: () => resolveVersion(process.env, installation?.version ?? null),
          ...(process.env['PLAY_RELEASE_MANIFEST_URL'] ? { manifestUrl: process.env['PLAY_RELEASE_MANIFEST_URL'] } : {}),
        }, input.version);
      }),
    ),

  /** AC-pdvb-39, BR-pdvb-15: the panel on the internet only with a padlock. */
  panelInternet: protectedProcedure
    .input(z.object({ host: z.string().max(253).nullable() }))
    .mutation(({ ctx, input }) =>
      guard(ctx.services, async (docker) => {
        if (!docker.panelInternet) throw new PlayChannelRefusal('unknown', 'this Play Online has no proxy', 503);
        const result = input.host === null ? await docker.panelInternet.close() : await docker.panelInternet.open(input.host);
        if (!result.ok) throw new PlayChannelRefusal(result.code, result.detail, result.code === 'certificate_missing' ? 409 : 400);
        return { host: result.host, open: result.open };
      }),
    ),

  /** AC-pdvb-26: the app's data copied first; nothing is deleted when a copy fails. */
  removeApp: protectedProcedure
    .input(z.object({ id: appId }))
    .mutation(({ ctx, input }) =>
      guard(ctx.services, async (docker) => {
        const owner = await ctx.services.prisma.installation.findFirst({ select: { ownerUserId: true } });
        return docker.removal.remove(input.id, owner?.ownerUserId ?? 'play-desktop');
      }),
    ),

  precheck: protectedProcedure
    .input(precheckInputSchema)
    .mutation(({ ctx, input }) => guard(ctx.services, (docker) => docker.channel.precheck(input))),

  publish: protectedProcedure
    .input(z.object({ meta: publishMetaSchema, artifactPath: z.string().max(1024) }))
    .mutation(({ ctx, input }) =>
      guard(ctx.services, async (docker) => {
        if (!isUpload(ctx.services.playDesktop.stateDir, input.artifactPath)) {
          throw new PlayChannelRefusal('package_invalid', 'the package is not an upload of the Play API', 400);
        }
        const owner = await ctx.services.prisma.installation.findFirst({ select: { ownerUserId: true } });
        const started = await docker.channel.publish({ meta: input.meta, artifactPath: input.artifactPath, actorUserId: owner?.ownerUserId ?? 'play-desktop' });
        started.done.catch(() => undefined);
        return { operation_id: started.operation_id, app_id: started.app_id };
      }),
    ),

  operation: protectedProcedure
    .input(z.object({ id: z.string().max(64) }))
    .query(({ ctx, input }) =>
      guard(ctx.services, async (docker) => {
        const record = await docker.operations.get(input.id);
        if (!record) throw new PlayChannelRefusal('unknown', `no operation ${input.id}`, 404);
        return operationView(record);
      }),
    ),
});
