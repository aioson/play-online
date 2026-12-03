import { DatabaseAccess } from '../play-channel/database-access.js';
import { ContainerCopies } from '../app-database/container-copies.js';
import { RemovedCopies } from '../app-database/removed-copies.js';
import { DownloadGrants } from '../dumps/download-grants.js';
import { join } from 'node:path';
import type { AppRuntimeClient } from '../app-runtime/client.js';
import { RepositorySource } from '../app-runtime/repository-source.js';
import { protectLifecycleServices } from '../app-runtime/operation-guard.js';

import type { PrismaClient } from '@prisma/client';

import { AppDatabaseService } from '../app-database/app-database-service.js';
import { AppRedisService } from '../app-redis/app-redis-service.js';
import { RedisWorkbench } from '../redis-workbench/redis-workbench-service.js';
import { PlayServerProvisioner } from '../app-database/server-provisioner.js';
import { postgresAdminClient, prismaAdminClient, urlForDatabase } from '../db-servers/admin-client.js';
import { buildDbServers, managedServersOf, redisServersOf, type DbServersServices } from '../db-servers/db-servers.js';
import { DumpService } from '../dumps/dump-service.js';
import { DatabaseAdmin } from '../server-admin/database-admin.js';
import { ServerDirectory } from '../server-admin/server-directory.js';
import { ServerView } from '../server-admin/server-view.js';
import { UserAdmin } from '../server-admin/user-admin.js';
import { ConnectionResolver } from '../sql-workbench/connection-resolver.js';
import { DatabaseCatalog } from '../sql-workbench/database-catalog.js';
import { mysqlDriver } from '../sql-workbench/drivers/mysql-session.js';
import { postgresDriver } from '../sql-workbench/drivers/postgres-session.js';
import type { SqlDriver } from '../sql-workbench/drivers/session.js';
import { QueryRunner } from '../sql-workbench/query-runner.js';
import { SavedQueries } from '../sql-workbench/saved-queries.js';
import { systemObjectsFor } from '../sql-workbench/system-objects.js';
import { WorkbenchUsers } from '../sql-workbench/workbench-users.js';
import { WriteGrants } from '../sql-workbench/write-grants.js';
import { ConfirmTokens } from '../sql-workbench/write-preview.js';
import { AuditLogger, PrismaAuditAdapter, RetentionCron, RetentionPolicy } from '../audit/index.js';
import {
  AuthServiceMonitor,
  type AuthServiceCaddyDeps,
  type FailedBindingLookup,
} from '../auth-service/monitor.js';
import {
  DEFAULT_AUTH_RESTART_SOCKET,
  SocketRestartTrigger,
  type RestartTrigger,
} from '../auth-service/restart-trigger.js';
import {
  CaddyProxy,
  HostnameLock,
  PrismaAppDomainStore,
  listCertificatesFromState,
  type AppDomainStoreLike,
  type AppLookupLike,
  type CaddyAdminClient,
  type CaddyCertificate,
} from '../caddy/index.js';
import {
  CertJobScheduler,
  CertWatcher,
  DefaultRetryPolicy,
  PrismaCertJobStore,
  type CertIssueOutcome,
  type CertJobExecutor,
  type CertJobRecord,
  type CertJobStoreLike,
  type CertLister,
} from '../cert-jobs/index.js';
import { ArtifactFetcher } from '../delivery/artifact-fetcher.js';
import { DockerClient, DockerRuntimeChecker, type DockerCommandRunner } from '../docker/index.js';
import { MetricsHistory, ProcHostMetricsReader, type HostMetricsReader } from '../maintenance/metrics-history.js';
import { ReleaseManifestReader } from '../maintenance/release-manifest.js';
import type { PlayDesktopServices, PlayDockerServices } from './routers/play-desktop.js';
import { AppImageBuilder } from '../docker/app-image.js';
import { DockerBackingServices } from '../docker/app-backing-services.js';
import { ContainerDatabase } from '../app-database/container-database.js';
import { AppCredential } from '../app-database/app-credential.js';
import { ContainerWorkbenchUsers } from '../app-database/container-workbench-users.js';
import { DockerAppEngine } from '../docker/app-engine.js';
import { DockerLifecycle } from '../docker/lifecycle.js';
import { DockerImagePruner } from '../docker/image-prune.js';
import { DockerLifecycleBacking } from '../docker/lifecycle-backing.js';
import { DockerWorkerEngine } from '../docker/worker-engine.js';
import { BackgroundGateway, BACKGROUND_LISTENER_PORT } from '../caddy/background-gateway.js';
import { AppDataVolumes } from '../docker/data-volumes.js';
import { ContainerScriptRunner } from '../docker/container-script-runner.js';
import { DockerStateReconciler } from '../docker/state-reconciler.js';
import { probeHealth } from '../lifecycle/healthcheck.js';
import { holdVpsLock, OperationBusyError, OperationStore } from '../operations/operation-store.js';
import { AppsView } from '../play-channel/apps-view.js';
import { ContainerRestore } from '../app-database/container-restore.js';
import { PlayChannel } from '../play-channel/publish.js';
import { AppRemoval } from '../play-channel/remove.js';
import { routePlayAppsToEngine } from '../play-channel/panel-actions.js';
import { AppDomains } from '../play-channel/domain.js';
import { PanelInternet } from '../caddy/panel-internet.js';
import { PlatformAddresses, platformHostOwner } from '../caddy/platform-addresses.js';
import { DockerServicesView } from '../docker/services-view.js';
import {
  PrismaLogEmitter,
  PrismaWizardSessionStore,
  type LogEmitterLike,
  type SessionStoreLike,
} from '../install-wizard/index.js';
import { DeployPipeline } from '../lifecycle/deploy.js';
import { RepositoryInstall } from '../lifecycle/repository-install.js';
import { GitSourceProvider } from '../lifecycle/runners/git-source-provider.js';
import { SshKeyManager } from '../ssh/index.js';
import {
  LifecycleInstall,
  LifecycleResurrect,
  LifecycleRestart,
  LifecycleUninstall,
  LifecycleUpdate,
  type Downloader,
  type Extractor,
  type EnvWriter,
  type ScriptRunner,
} from '../lifecycle/index.js';
import {
  AiCredentialRevoker,
  PendingAiRevocationWorker,
  PrismaPendingAiRevocationStore,
} from '../ai-platform/revocation.js';
import type { CallOptions } from '../ai-platform/credential-client.js';
import { FsEnvWriter } from '../lifecycle/runners/env-writer.js';
import { ExecFileScriptRunner } from '../lifecycle/runners/script-runner.js';
import {
  Pm2AppWrapper,
  type Pm2ClientLike,
} from '../pm2-wrapper/index.js';
import { PortAllocator } from '../port-allocator/index.js';
import { PrismaAllocationAdapter } from '../port-allocator/prisma-adapter.js';
import type { CertJobMaintenanceLike } from '../cert-jobs/prisma-adapter.js';
import { AppRouteCaller, prismaAppPortResolver } from '../background/app-route-caller.js';
import { AppSecretReader, DOCKER_BACKGROUND_URL, prismaEnvPathResolver } from '../background/app-secret.js';
import { AttentionService } from '../background/attention.js';
import { DeclarationSync, PrismaDeclarationStore } from '../background/declarations.js';
import { BackgroundEngine } from '../background/engine.js';
import { HeartbeatService, PrismaHeartbeatStore } from '../background/heartbeat.js';
import { AppLimitsService, createConcurrencyLimitLoader, PrismaAppLimitsStore } from '../background/limits.js';
import { RunQueries } from '../background/run-queries.js';
import { PrismaBackgroundRunStore, type BackgroundRunStore } from '../background/run-store.js';
import { RunsRetention } from '../background/runs-retention.js';
import { ScheduleService } from '../background/schedule-service.js';
import { PrismaQueueStore, QueueService, RouteQueueDeliverer } from '../background/queue-service.js';
import { PrismaStaffStore, StaffService } from '../background/staff.js';
import { WorkerSupervisor } from '../background/worker-supervisor.js';
import {
  createSystemTaskExecutor,
  systemTaskProbes,
  withSystemTaskProbes,
  type SystemTaskDeps,
} from '../background/system-tasks.js';

// Bundled services consumed by the tRPC context. Built once at server boot
// and reused across all requests.

export interface CaddyServices {
  admin: CaddyAdminClient;
  appDomainStore: AppDomainStoreLike;
  hostnameLock: HostnameLock;
  proxy: CaddyProxy;
  certJobStore: CertJobStoreLike;
  /** play-vivo — the same store, seen by the `cert_retry` system task. */
  certJobMaintenance: CertJobMaintenanceLike;
  certJobScheduler: CertJobScheduler;
  certWatcher: CertWatcher;
}

/**
 * play-vivo (CAP-pv-run-engine, CAP-pv-heartbeat, CAP-pv-system-tasks) — the
 * background engine and what reads it. Nothing here runs a loop: every tick
 * comes from a beat (`background.beat`), and the system tasks that used to
 * be in-memory timers are engine schedules.
 */
export interface BackgroundServices {
  engine: BackgroundEngine;
  runStore: BackgroundRunStore;
  heartbeat: HeartbeatService;
  staff: StaffService;
  /** The Runs screen: list, newer count and detail (CAP-pv-runs-screen). */
  runQueries: RunQueries;
  /** "Precisa de você" (CAP-pv-attention). */
  attention: AttentionService;
  /** Certificate tasks exist only with Caddy configured. */
  certificates: boolean;
  /** The owner's actions on an app's declared schedules (CAP-pv-app-schedules). */
  scheduleService: ScheduleService;
  /** The app's background limits (CAP-pv-app-limits). */
  limits: AppLimitsService;
  /** App queues: the app's local API and the owner's actions (CAP-pv-app-queues). */
  queueService: QueueService;
  /** Resolves a presented `PLAY_BACKGROUND_SECRET` to its app (RULE-pv-13). */
  appSecrets: AppSecretReader;
}

export interface AppServices {
  /** Finite, scoped privileged boundary; absent only in injected unit compositions. */
  runtime?: AppRuntimeClient;
  prisma: PrismaClient;
  audit: AuditLogger;
  retentionCron: RetentionCron;
  pm2: Pm2AppWrapper;
  portAllocator: PortAllocator;
  install: LifecycleInstall;
  uninstall: LifecycleUninstall;
  repositoryInstall: RepositoryInstall;
  restart: LifecycleRestart;
  update: LifecycleUpdate;
  resurrect: LifecycleResurrect;
  /**
   * play-vivo (CAP-pv-app-workers) — the apps' declared workers: crash-loop
   * policy over the PM2 bus (`watch()` at boot), the owner's actions and the
   * worker side of the lifecycle restart.
   */
  workerSupervisor: WorkerSupervisor;
  /**
   * Phase 3 slice 34 — exposed on the bundle so the apps.env.set tRPC
   * procedure can overwrite an installed app's `.env`. Same instance the
   * install/update orchestrators use.
   */
  envWriter: EnvWriter;
  /** Filesystem root for installs + ecosystem + logs. */
  installRoot: string;
  /**
   * Phase 2 wiring — present only when `admin` is supplied in buildServices.
   * Consumers (CLI cert-refresh, tRPC proxy/certs routers) check this for
   * null and surface a clear "Caddy not configured" error to the operator.
   */
  caddy: CaddyServices | null;
  /** Phase 4 — wizard session CRUD. */
  wizardSessionStore: SessionStoreLike;
  /** Phase 4 — wizard SSE log emitter. */
  wizardLogEmitter: LogEmitterLike;
  /** Phase 8 — deploy pipeline (git pull + build + restart). */
  deploy: DeployPipeline | null;
  /** Phase 8 — SSH key management for git operations. */
  sshKeyManager: SshKeyManager | null;
  /** Dokploy-inspired PaaS — Docker command adapter and runtime health checks. */
  dockerRunner: DockerCommandRunner;
  dockerRuntime: DockerRuntimeChecker;
  /**
   * auth-servico-embarcado Phase 1 — the bundled Auth service as seen by the
   * Serviços page. Never null: `install.sh` always installs the service, so a
   * missing `AIOSON_AUTH_URL` means "probe the loopback default", not "there is
   * no Auth".
   */
  authService: AuthServiceMonitor;
  /**
   * gateway-ia-central Phase 2 (RULE-gic-09) — revokes an app's platform AI
   * credential, or queues the revocation when the gateway does not answer.
   * The same instance the uninstall, the wizard cancel and the failed install
   * use.
   */
  aiRevoker: AiCredentialRevoker;
  /** Retries the queued revocations every 10 min for up to 24 h. */
  aiRevocationWorker: PendingAiRevocationWorker;
  /** Call options for the AI gateway (tests shorten the 10 s deadline). */
  aiPlatformCallOptions?: CallOptions;
  /**
   * banco-do-app — the app's own database on the Play's server: the plan the
   * wizard offers, the provisioning the install runs and, later, the card on
   * the app page and the uninstall. The same instance everywhere.
   */
  appDatabases: AppDatabaseService;
  appCopies?: ContainerCopies | null;
  appRestore?: ContainerRestore | null;
  removedCopies?: RemovedCopies | null;
  /** bancos-gerenciados (CAP-bgr-redis-app): the app's own Redis. */
  appRedis: AppRedisService;
  dockerInstallDatabase?: ReturnType<DockerLifecycleBacking['database']>;
  dockerInstallRedis?: ReturnType<DockerLifecycleBacking['redis']>;
  /** play-vivo — the background engine, the heartbeat and the staff. */
  background: BackgroundServices;
  /** bancos-gerenciados — Dados › Bancada: the databases the Play knows and the command runner. */
  sqlWorkbench: SqlWorkbenchServices;
  /** bancos-gerenciados Phase 7 — Dados › Redis (CAP-bgr-bancada-redis). */
  redisWorkbench: RedisWorkbench;
  /** bancos-gerenciados Phase 3 — the dumps under `<root>/dumps` (RULE-bgr-08). */
  dumps: DumpService;
  /** bancos-gerenciados Phase 3 — Dados › Visão do servidor (AC-bgr-14). */
  serverView: ServerView;
  /** bancos-gerenciados Phase 4 — the database servers of Serviços (CAP-bgr-servidores). */
  dbServers: DbServersServices;
  /** play-desktop-vps-bridge (CAP-pdvb-tunnel-api): the facts behind the Play's `GET /status`. */
  playDesktop: PlayDesktopServices;
}

export interface SqlWorkbenchServices {
  appCredential?: AppCredential;
  databaseAccess?: DatabaseAccess;
  catalog: DatabaseCatalog;
  runner: QueryRunner;
  /** Phase 2 — the write seal of each session (RULE-bgr-04). */
  grants: WriteGrants;
  /** Phase 2 — the library of saved queries (AC-bgr-13). */
  savedQueries: SavedQueries;
}

export interface BuildServicesOptions {
  internalApiSecret?: string;
  runtime?: AppRuntimeClient;
  prisma: PrismaClient;
  /** Inject the PM2 client (real or fake). Production wires createPm2Client(). */
  pm2Client: Pm2ClientLike;
  /** Where installs live — defaults to /opt/aioson/play-online in prod. */
  installRoot: string;
  /** Path to the port-allocator file lock. */
  portLockPath?: string;
  /** Optional retention override. Default 90 days (BR-RC-09). */
  retentionDays?: number;
  /** Side-effect ports that the install/update orchestrators need. Production
   *  wiring (downloader + extractor) lands with slice 11 / Phase 5. */
  downloader: Downloader;
  extractor: Extractor;
  /** Defaults provided so callers can omit them in prod (or override in tests). */
  envWriter?: EnvWriter;
  scripts?: ScriptRunner;
  /**
   * Phase 2 — Caddy admin client. When omitted, `services.caddy` is null and
   * the proxy/certs routers + cert workers stay dormant. Production wiring
   * passes a `HttpCaddyAdminClient`. Tests can pass a fake/mock for E2E.
   */
  caddyAdmin?: CaddyAdminClient;
  /** Override the hostname-lock directory (default per-OS). */
  hostnameLockDir?: string;
  /** Override the CertJobScheduler polling interval (default 30s). */
  certJobIntervalMs?: number;
  /** Override the CertWatcher polling interval (default 6h). */
  certWatchIntervalMs?: number;
  /**
   * Override the CertJobScheduler executor. Default uses the cert-lister
   * (see `caddyStateDir`); a slice-24 E2E test can swap in a deterministic
   * implementation.
   */
  certJobExecutor?: CertJobExecutor;
  /**
   * Caddy's persisted state directory. When set, CertWatcher and the
   * default CertJobExecutor read cert metadata from
   * `<caddyStateDir>/certificates/<ca>/<hostname>/<hostname>.crt` instead
   * of the admin API (which returns config-shape, not live state — C-02
   * slice 26). Defaults: install.sh writes `/var/lib/caddy/.local/share/caddy`
   * into CADDY_STATE_DIR; unset → falls back to admin.listCertificates
   * (works fine in tests with mock admin clients).
   */
  caddyStateDir?: string;
  /** Test override for Docker runtime checks. Production uses the docker CLI. */
  dockerRunner?: DockerCommandRunner;
  /**
   * auth-servico-embarcado Phase 1 — where the bundled Auth answers.
   * `authPublicUrl` is `AIOSON_AUTH_URL` (what apps and operators reach) and
   * `authInternalUrl` is the loopback the core probes for `/health` and
   * `/ready`. Both default to the installer's loopback port so a host that
   * predates the backfill still reports a real state.
   */
  authPublicUrl?: string;
  authInternalUrl?: string;
  /**
   * `AIOSON_AUTH_RESTART_SOCKET` — the socket unit the installer enables so the
   * core can restart the Auth without ever elevating (ADR-ase-04, RULE-ase-14).
   * Defaults to the installer's path; a host that predates the backfill still
   * finds the socket where `install_auth_restart_units` put it.
   */
  authRestartSocketPath?: string;
  /** Test override for the restart boundary. Production connects to the socket unit. */
  authRestartTrigger?: RestartTrigger;
  /**
   * banco-do-app — the Play's own `DATABASE_URL`: the server the apps'
   * databases are created on (with the Play's connection) and the one database
   * no app command may reach. Defaults to `process.env.DATABASE_URL`.
   */
  playDatabaseUrl?: string;
  /**
   * play-desktop-vps-bridge — the platform state directory on the VPS
   * (`/var/lib/aioson-play-online`): the metrics history, and the operations
   * from Phase 2. Defaults to `AIOSON_PLAY_STATE_DIR`, then that path.
   */
  playStateDir?: string;
  /** The release manifest the Play Online consults for `update` (`PLAY_RELEASE_MANIFEST_URL`). */
  releaseManifestUrl?: string;
  /** Test override for the VPS disk and memory reader. */
  hostMetrics?: HostMetricsReader;
  /** play-desktop-vps-bridge — `AIOSON_RUNTIME_ENGINE`: `docker` composes the Docker engine of the apps. */
  runtimeEngine?: 'pm2' | 'docker';
  /**
   * play-vivo — what the heartbeat status needs to tell the owner: the
   * `PLAY_HEARTBEAT_SOURCE` (`operator` = hosted) and the paths of the
   * repair command. Default to the environment and the installer's paths.
   */
  heartbeat?: { source?: string | null; rootDir?: string; srcDir?: string; user?: string };
  /** Test clock for the background engine and the heartbeat. */
  now?: () => Date;
  /**
   * play-vivo — the core's own API port (`INTERNAL_API_PORT`): the app's
   * `PLAY_BACKGROUND_URL` points back at it and the scheduled call never
   * reaches it (AC-pv-31). Defaults to the environment, then 5181.
   */
  corePort?: number;
  /** Test override for the scheduled route call's HTTP client. */
  appRouteFetch?: typeof fetch;
  /** bancos-gerenciados — test override for the workbench's engine drivers. */
  workbenchDrivers?: { mysql: SqlDriver; postgresql: SqlDriver };
}

/** `DEFAULT_INTERNAL_API_PORT` in `cli/config.ts`. */
const DEFAULT_CORE_PORT = 5181;
/** Caddy's admin API: never a scheduled call's target. */
const CADDY_ADMIN_PORT = 2019;

/** Default `AUTH_PORT` in `scripts/install.sh`. */
const DEFAULT_AUTH_INTERNAL_URL = 'http://127.0.0.1:3001';

export function buildServices(opts: BuildServicesOptions): AppServices {
  const audit = new AuditLogger({ adapter: new PrismaAuditAdapter(opts.prisma) });
  const retentionPolicy = new RetentionPolicy({
    adapter: new PrismaAuditAdapter(opts.prisma),
    retentionDays: opts.retentionDays,
  });
  const retentionCron = new RetentionCron({ policy: retentionPolicy });
  const pm2 = new Pm2AppWrapper({ client: opts.pm2Client });
  const portAllocator = new PortAllocator({
    adapter: new PrismaAllocationAdapter(opts.prisma),
    lockPath: opts.portLockPath,
  });
  const envWriter = opts.envWriter ?? new FsEnvWriter();
  const scripts = opts.scripts ?? new ExecFileScriptRunner();

  // Phase 2 — build the Caddy bundle first so lifecycle orchestrators can
  // receive `{ proxy, certJobStore }` at construction time.
  const caddy = opts.caddyAdmin
    ? buildCaddyServices({
        admin: opts.caddyAdmin,
        prisma: opts.prisma,
        audit,
        hostnameLockDir: opts.hostnameLockDir,
        certJobIntervalMs: opts.certJobIntervalMs,
        certWatchIntervalMs: opts.certWatchIntervalMs,
        certJobExecutor: opts.certJobExecutor,
        caddyStateDir: opts.caddyStateDir,
      })
    : null;
  const caddyLifecycleDeps = caddy
    ? { proxy: caddy.proxy, certJobStore: caddy.certJobStore }
    : undefined;

  const dockerRunner = opts.dockerRunner ?? new DockerClient();
  const dockerRuntime = new DockerRuntimeChecker(dockerRunner);
  const dockerWorkers = opts.runtimeEngine === 'docker' ? new DockerWorkerEngine(dockerRunner) : undefined;
  const workerSupervisor = new WorkerSupervisor({
    prisma: opts.prisma,
    pm2: dockerWorkers ?? pm2,
    audit,
    installRoot: opts.installRoot,
    ...(dockerWorkers ? {
      containerLogs: dockerWorkers.logs.bind(dockerWorkers),
      containerMemory: dockerWorkers.memory.bind(dockerWorkers),
    } : {}),
    ...(opts.now ? { now: opts.now } : {}),
  });

  // banco-do-app (CAP-bda-provision): the administration connection is the
  // core's own — no new credential lives in any process.
  const playDatabaseUrl = opts.playDatabaseUrl ?? process.env['DATABASE_URL'];
  const playServer = new PlayServerProvisioner({ sql: opts.prisma, playDatabaseUrl });
  // bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08): every dump lands in <root>/dumps.
  const dumps = new DumpService({ prisma: opts.prisma, audit, dir: join(opts.installRoot, 'dumps') });
  // bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-assistente-instala): the
  // servers the Play installs, which the app database also uses.
  const dbServers = buildDbServers({ prisma: opts.prisma, audit, dumps, playServer, playDatabaseUrl });
  // bancos-gerenciados (CAP-bgr-redis-app): a user per app on the two Redis
  // servers the Play installs, or an external URL where it installs none.
  const appRedis = new AppRedisService({ prisma: opts.prisma, audit, servers: redisServersOf(dbServers), dumps });


  // play-vivo (CAP-pv-app-schedules, CAP-pv-app-limits): install and update
  // sync the declared schedules and inject the app's background secret; the
  // sync re-pauses the schedules under the app's limits.
  const corePort = opts.corePort ?? (Number(process.env['INTERNAL_API_PORT'] ?? '') || DEFAULT_CORE_PORT);
  const appLimitsStore = new PrismaAppLimitsStore(opts.prisma);
  const appLimits = new AppLimitsService(appLimitsStore);
  const lifecycleBackground = {
    declarations: new DeclarationSync({
      store: new PrismaDeclarationStore(opts.prisma),
      recalculateLimits: (slug) => appLimits.recalculate(slug),
      ...(opts.now ? { now: opts.now } : {}),
    }),
    corePort,
    ...(dockerWorkers ? { appUrl: DOCKER_BACKGROUND_URL } : {}),
  };

  const playDesktop = buildPlayDesktopServices(opts, { audit, portAllocator, dockerRunner, caddy, lifecycleBackground, workerSupervisor });
  const grants = new DownloadGrants(audit);
  const appCopies = playDesktop.docker ? new ContainerCopies(opts.prisma, new ContainerDatabase(dockerRunner), dumps, playDesktop.docker.operations, playDesktop.host, grants) : null;
  const removedCopies = playDesktop.docker ? new RemovedCopies(playDesktop.docker.removal.backupRoot, grants, audit) : null;
  if (removedCopies && playDesktop.docker) {
    holdVpsLock(playDesktop.docker.operations, removedCopies, [{ name: 'delete', kind: 'remove' }]);
  }
  const appDatabases = new AppDatabaseService({
    runtime: opts.runtime,
    servers: managedServersOf(dbServers),
    prisma: opts.prisma,
    provisioner: playServer,
    audit,
    dumps,
    playDatabaseUrl,
    envWriter,
    pm2,
    scripts,
    installRoot: opts.installRoot,
    dockerRunner,
    ...(appCopies ? { containerCopies: appCopies } : {}),
  });
  const dockerLifecycle = playDesktop.docker?.lifecycle;
  const dockerInstallDatabase = playDesktop.docker?.backing?.database(appDatabases);
  const dockerInstallRedis = playDesktop.docker?.backing?.redis(appRedis);

  const install = new LifecycleInstall({
    ...(dockerLifecycle ? { docker: dockerLifecycle, workers: workerSupervisor } : {}),
    runtime: opts.runtime,
    prisma: opts.prisma,
    portAllocator,
    pm2,
    audit,
    downloader: opts.downloader,
    extractor: opts.extractor,
    scripts,
    envWriter,
    appDatabases: dockerInstallDatabase ?? appDatabases,
    appRedis: dockerInstallRedis ?? appRedis,
    background: lifecycleBackground,
    ...(caddyLifecycleDeps ? { caddy: caddyLifecycleDeps } : {}),
  });
  // gateway-ia-central Phase 2 (RULE-gic-09): one revoker for every path that
  // retires an app's platform AI credential, and the worker that keeps
  // retrying what the gateway did not confirm.
  const aiRevocationStore = new PrismaPendingAiRevocationStore(opts.prisma);
  const aiRevoker = new AiCredentialRevoker({ store: aiRevocationStore, audit });
  const aiRevocationWorker = new PendingAiRevocationWorker({ store: aiRevocationStore, audit });

  const uninstall = new LifecycleUninstall({
    runtime: opts.runtime,
    envWriter,
    prisma: opts.prisma,
    pm2,
    audit,
    aiRevoker,
    appDatabases,
    appRedis,
    ...(caddyLifecycleDeps ? { caddy: caddyLifecycleDeps } : {}),
  });
  const gitProvider = opts.runtime ? new RepositorySource(opts.runtime, async (slug) => {
    const app = await opts.prisma.app.findUnique({ where: { slug }, select: { gitRepoUrl: true, gitBranch: true, gitLastCommit: true } });
    if (!app?.gitRepoUrl) throw new Error('app has no repository');
    return { repoUrl: app.gitRepoUrl, branch: app.gitBranch ?? 'main', commit: app.gitLastCommit };
  }) : new GitSourceProvider(scripts);
  const repositoryInstall = new RepositoryInstall({
    ...(dockerLifecycle && playDesktop.docker ? { docker: dockerLifecycle, operations: playDesktop.docker.operations, workers: workerSupervisor } : {}),
    git: gitProvider,
    runtime: opts.runtime,
    scripts,
    envWriter,
    background: lifecycleBackground,
    instanceSecret: opts.internalApiSecret,
    prisma: opts.prisma,
    pm2,
    ports: portAllocator,
    appDatabases: dockerInstallDatabase ?? appDatabases,
    uninstall,
    installRoot: opts.installRoot,
  });
  const restart = new LifecycleRestart({
    prisma: opts.prisma,
    pm2,
    audit,
    workers: workerSupervisor,
    installRoot: opts.installRoot,
  });
  const update = new LifecycleUpdate({
    ...(dockerLifecycle ? { docker: dockerLifecycle } : {}),
    workers: workerSupervisor,
    runtime: opts.runtime,
    prisma: opts.prisma,
    pm2,
    audit,
    downloader: opts.downloader,
    extractor: opts.extractor,
    scripts,
    envWriter,
    background: lifecycleBackground,
  });
  const resurrect = new LifecycleResurrect({
    prisma: opts.prisma, pm2, audit, runtime: opts.runtime,
    ...(dockerLifecycle && playDesktop.docker ? {
      docker: { engine: dockerLifecycle.engine, workers: workerSupervisor, isCrashed: playDesktop.docker.reconciler.isCrashed.bind(playDesktop.docker.reconciler) },
    } : {}),
  });

  const wizardSessionStore = new PrismaWizardSessionStore(opts.prisma);
  const wizardLogEmitter = new PrismaLogEmitter(opts.prisma);

  const sshKeyManager = new SshKeyManager(opts.prisma);
  // project-deploy-channel (CAP-pdc-staged-deploy) — the two sources the deploy
  // pipeline publishes from. `git` is the Repository channel; `artifacts` is the
  // Projects channel, which downloads the build aioson.com serves and verifies
  // its checksum before extracting (RULE-pdc-09, AC-pdc-14). Without this
  // second one wired here, `publishPending` refuses every delivery at
  // `artifact_fetch` and the channel cannot publish at all.
  const artifactFetcher = new ArtifactFetcher({ extractor: opts.extractor, runtime: opts.runtime });
  const deploy = new DeployPipeline({
    ...(dockerLifecycle ? { docker: dockerLifecycle, background: lifecycleBackground } : {}),
    workers: workerSupervisor,
    prisma: opts.prisma,
    pm2,
    audit,
    scripts,
    git: gitProvider,
    artifacts: artifactFetcher,
  });

  // auth-servico-embarcado Phase 1 — the Auth answers on the loopback port the
  // installer chose; the public URL is only what the page shows and what the
  // HTTPS verdict is measured against.
  const authInternalUrl = opts.authInternalUrl ?? DEFAULT_AUTH_INTERNAL_URL;
  const authServiceCaddy: AuthServiceCaddyDeps | null = caddy
    ? { admin: caddy.admin, certLister: resolveCertLister(caddy.admin, opts.caddyStateDir) }
    : null;
  const authService = new AuthServiceMonitor({
    publicUrl: opts.authPublicUrl ?? authInternalUrl,
    internalUrl: authInternalUrl,
    scripts: new ExecFileScriptRunner(),
    restartTrigger:
      opts.authRestartTrigger ??
      new SocketRestartTrigger({
        socketPath: opts.authRestartSocketPath ?? DEFAULT_AUTH_RESTART_SOCKET,
      }),
    caddy: authServiceCaddy,
    failedBindings: buildFailedBindingLookup(opts.prisma),
  });

  const background = buildBackgroundServices({
    runtime: opts.runtime,
    prisma: opts.prisma,
    caddy,
    auditRetention: retentionPolicy,
    aiRevocation: { worker: aiRevocationWorker, store: aiRevocationStore },
    heartbeat: opts.heartbeat,
    now: opts.now,
    audit,
    appLimits,
    appLimitsStore,
    corePort,
    dumps,
    imageCleanup: playDesktop.docker?.imageCleanup,
    ...(opts.appRouteFetch ? { appRouteFetch: opts.appRouteFetch } : {}),
  });

  const containerUsers = playDesktop.docker ? new ContainerWorkbenchUsers(opts.prisma, dockerRunner) : undefined;
  const sqlWorkbench = buildSqlWorkbench({
    prisma: opts.prisma, audit, playServer, playDatabaseUrl, drivers: opts.workbenchDrivers,
    ...(opts.runtimeEngine === 'docker' ? { dockerRunner, containerUsers } : {}),
  });
  const appRestore = appCopies && playDesktop.docker && containerUsers ? new ContainerRestore({
    copies: appCopies, dumps, apps: playDesktop.docker.apps, operations: playDesktop.docker.operations,
    docker: dockerRunner, audit, prisma: opts.prisma, users: containerUsers,
    clearCrash: (slug) => playDesktop.docker!.reconciler.clear(slug),
  }) : null;

  if (opts.runtime) {
    protectLifecycleServices(opts.runtime, { pm2, install, uninstall, restart, update, deploy, workerSupervisor, appDatabases });
  }

  // RULE-pdvb-22: on a VPS of the Play, the panel's installs, updates and
  // removals share the VPS lock with the Play's publications.
  if (playDesktop.docker) {
    const { operations, pruneImages } = playDesktop.docker;
    holdVpsLock(operations, install, [{ name: 'install', kind: 'install' }], pruneImages);
    holdVpsLock(operations, update, [{ name: 'update', kind: 'app_update' }], pruneImages);
    holdVpsLock(operations, uninstall, [{ name: 'uninstall', kind: 'remove' }]);
    if (deploy) holdVpsLock(operations, deploy, [{ name: 'deploy', kind: 'app_update' }], pruneImages);
    // An app "Do Play" runs in a container: the panel's start, stop, restart
    // and saved variables reach the Docker engine instead of PM2.
    const { apps, channel, removal, reconciler } = playDesktop.docker;
    routePlayAppsToEngine({
      prisma: opts.prisma, audit, apps, channel, removal, dockerLifecycle, workers: workerSupervisor, operations,
      clearCrash: (slug) => reconciler.clear(slug),
    }, { restart, pm2, uninstall });
  }

  return {
    ...(opts.runtime ? { runtime: opts.runtime } : {}),
    prisma: opts.prisma,
    audit,
    retentionCron,
    appCopies,
    appRestore,
    removedCopies,
    pm2,
    portAllocator,
    install,
    uninstall,
    repositoryInstall,
    restart,
    update,
    resurrect,
    workerSupervisor,
    envWriter,
    installRoot: opts.installRoot,
    caddy,
    wizardSessionStore,
    wizardLogEmitter,
    deploy,
    sshKeyManager,
    dockerRunner,
    dockerRuntime,
    authService,
    aiRevoker,
    aiRevocationWorker,
    appDatabases,
    appRedis,
    dockerInstallDatabase,
    dockerInstallRedis,
    background,
    sqlWorkbench,
    redisWorkbench: new RedisWorkbench({ prisma: opts.prisma, audit, grants: sqlWorkbench.grants, servers: redisServersOf(dbServers), dumps }),
    dumps,
    serverView: buildServerView({ prisma: opts.prisma, audit, playServer, playDatabaseUrl, dumps, grants: sqlWorkbench.grants, dbServers }),
    dbServers,
    playDesktop,
  };
}

/** play-desktop-vps-bridge (CAP-pdvb-tunnel-api, AC-pdvb-21). */
function buildPlayDesktopServices(
  opts: BuildServicesOptions,
  shared: PlayDockerShared,
): PlayDesktopServices {
  const stateDir = opts.playStateDir ?? process.env['AIOSON_PLAY_STATE_DIR'] ?? '/var/lib/aioson-play-online';
  const manifestUrl = opts.releaseManifestUrl ?? process.env['PLAY_RELEASE_MANIFEST_URL'];
  const host = opts.hostMetrics ?? new ProcHostMetricsReader({ diskPath: opts.installRoot });
  return {
    stateDir,
    docker: opts.runtimeEngine === 'docker' ? buildPlayDockerServices(opts, shared, stateDir, host) : null,
    metrics: new MetricsHistory({ file: join(stateDir, 'metrics', 'history.json') }),
    host,
    releases: new ReleaseManifestReader({
      ...(manifestUrl ? { url: manifestUrl } : {}),
      onRefused: (reason) => console.warn(`[play-desktop] ${reason}`),
    }),
  };
}

/**
 * play-desktop-vps-bridge (CAP-pdvb-engine, CAP-pdvb-do-play-channel) — the
 * Docker engine of a VPS installed by the Play desktop: the apps' containers,
 * the reconciler of their crashes, the operation store and the "Do Play" channel.
 */
interface PlayDockerShared {
  audit: AuditLogger;
  portAllocator: PortAllocator;
  dockerRunner: DockerCommandRunner;
  caddy: CaddyServices | null;
  lifecycleBackground: import('../lifecycle/install.js').LifecycleBackgroundDeps;
  workerSupervisor: WorkerSupervisor;
}

function buildPlayDockerServices(
  opts: BuildServicesOptions,
  shared: PlayDockerShared,
  stateDir: string,
  host: HostMetricsReader,
): PlayDockerServices {
  const reconciler = new DockerStateReconciler({ docker: shared.dockerRunner, prisma: opts.prisma, audit: shared.audit });
  const backgroundGateway = shared.caddy ? new BackgroundGateway(shared.dockerRunner, shared.caddy.admin) : undefined;
  const engine = new DockerAppEngine(shared.dockerRunner, {
    isCrashed: (slug) => reconciler.isCrashed(slug), backgroundGateway,
    expectStop: (id) => reconciler.expectStop(id),
  });
  const images = new AppImageBuilder(shared.dockerRunner);
  const scripts = new ContainerScriptRunner(shared.dockerRunner);
  const operations = new OperationStore(join(stateDir, 'operations'));
  const pruner = new DockerImagePruner(shared.dockerRunner, stateDir);
  const pruneImages = async () => {
    try {
      const report = await pruner.prune();
      console.info('[docker] image cleanup after publish', report);
    } catch (err) {
      console.warn('[docker] image cleanup after publish failed', err);
    }
  };
  const imageCleanup: NonNullable<SystemTaskDeps['imageCleanup']> = async () => {
    const op = await operations.begin({ kind: 'image_cleanup', steps: [] }).catch((err: unknown) => {
      if (err instanceof OperationBusyError) return null;
      throw err;
    });
    if (!op) return null;
    try {
      const report = await pruner.prune();
      await operations.succeed(op.id, { ...report });
      return report;
    } catch (err) {
      await operations.fail(op.id, 'unknown', 'Docker image cleanup failed');
      throw err;
    }
  };
  const lifecycle = new DockerLifecycle(engine, shared.dockerRunner, images, scripts, operations);
  const backing = new DockerBackingServices(shared.dockerRunner);
  const dataVolumes = new AppDataVolumes(shared.dockerRunner);
  const channel = new PlayChannel({
    prisma: opts.prisma,
    audit: shared.audit,
    operations,
    engine,
    images,
    backing,
    scripts,
    dataVolumes,
    ports: shared.portAllocator,
    host,
    installRoot: opts.installRoot,
    stateDir,
    pruneImages,
    clearCrash: (slug) => reconciler.clear(slug),
    background: shared.lifecycleBackground,
    workers: shared.workerSupervisor,
    // The port answering is the health; a status from /api/health is the app's call.
    probeHealth: async (port) => (await probeHealth(port, { timeoutMs: 30_000 })).lastStatus !== undefined,
    // BR-pdvb-16: the precheck lists `auth_address` missing until one is chosen.
    authAddress: async () => (await opts.prisma.installation.findFirst({ select: { authHost: true } }))?.authHost ?? null,
  });
  const apps = new AppsView({ prisma: opts.prisma, engine, installRoot: opts.installRoot, stateDir, volumes: dataVolumes, operations,
    playDatabaseUrl: opts.playDatabaseUrl ?? process.env.DATABASE_URL, databases: new ContainerDatabase(shared.dockerRunner), workers: shared.workerSupervisor });
  const caddy = shared.caddy;
  const removal = new AppRemoval({
    prisma: opts.prisma,
    docker: shared.dockerRunner,
    audit: shared.audit,
    operations,
    stateDir,
    installRoot: opts.installRoot,
    ...(backgroundGateway ? { revokeBackgroundRoute: (slug: string) => backgroundGateway.sync(slug) } : {}),
    ...(caddy ? { unbindDomain: async (slug: string, hostname: string) => {
      const result = await caddy.proxy.unbind({ slug, hostname, actorUserId: 'play-desktop' });
      if (!result.ok) throw new Error(result.errorMessage);
    } } : {}),
  });
  const domains = caddy ? new AppDomains({ prisma: opts.prisma, proxy: caddy.proxy, certJobs: caddy.certJobStore }) : null;
  const panelInternet = caddy
    ? new PanelInternet({ prisma: opts.prisma, admin: caddy.admin, certificates: resolveCertLister(caddy.admin, opts.caddyStateDir) })
    : null;
  // AC-pdvb-37: the Auth and the portal, born only with a chosen address.
  const databaseUrl = opts.playDatabaseUrl ?? process.env['DATABASE_URL'];
  const platformAddresses = caddy && databaseUrl
    ? new PlatformAddresses({
        prisma: opts.prisma,
        admin: caddy.admin,
        docker: shared.dockerRunner,
        images: { auth: process.env['PLAY_IMAGE_AUTH'] || null, portal: process.env['PLAY_IMAGE_PORTAL'] || null },
        root: opts.installRoot,
        databaseUrl,
        certificates: resolveCertLister(caddy.admin, opts.caddyStateDir),
      })
    : null;
  return {
    channel, apps, operations, reconciler, removal, domains, panelInternet, platformAddresses, lifecycle, backgroundGateway,
    servicesView: new DockerServicesView(shared.dockerRunner, host, opts.prisma),
    imageCleanup, pruneImages,
    backing: new DockerLifecycleBacking(opts.prisma, backing),
  };
}

/**
 * bancos-gerenciados (CAP-bgr-visao-servidor) — the server view over the
 * Play's own server; the servers the Play installs join the directory in Phase 4.
 */
function buildServerView(opts: {
  prisma: PrismaClient;
  audit: AuditLogger;
  playServer: PlayServerProvisioner;
  playDatabaseUrl: string | undefined;
  dumps: DumpService;
  grants: WriteGrants;
  dbServers: DbServersServices;
}): ServerView {
  const system = systemObjectsFor({ playDatabaseUrl: opts.playDatabaseUrl ?? null });
  const directory = new ServerDirectory({
    prisma: opts.prisma,
    provisioner: opts.playServer,
    sql: opts.prisma,
    playDatabaseUrl: opts.playDatabaseUrl,
    installed: { registry: opts.dbServers.registry, access: opts.dbServers.access },
  });
  const databases = new DatabaseAdmin({ prisma: opts.prisma, audit: opts.audit, dumps: opts.dumps, system });
  const users = new UserAdmin({ audit: opts.audit, system, databases });
  const playUser = playUserOf(opts.playDatabaseUrl) ?? 'aioson';
  return new ServerView({ directory, databases, users, grants: opts.grants, audit: opts.audit, hidden: { databases: system.hidden, users: [playUser, 'aioson_auth'] } });
}

/**
 * bancos-gerenciados (CAP-bgr-bancada-sql, RULE-bgr-26) — the workbench over
 * the Play's own server: the administrator connection is the core's (it only
 * creates the workbench's own users), and every database opens with a user
 * limited to it.
 */
function buildSqlWorkbench(opts: {
  prisma: PrismaClient;
  audit: AuditLogger;
  playServer: PlayServerProvisioner;
  playDatabaseUrl: string | undefined;
  drivers?: { mysql: SqlDriver; postgresql: SqlDriver };
  dockerRunner?: DockerCommandRunner;
  containerUsers?: ContainerWorkbenchUsers;
}): SqlWorkbenchServices {
  const system = systemObjectsFor({ playDatabaseUrl: opts.playDatabaseUrl ?? null });
  const playTarget = () => opts.playServer.playTarget();
  const adminEngine = playTarget()?.provider === 'postgresql' ? 'postgresql' : 'mysql';
  const playAdmin = () => prismaAdminClient(opts.prisma, adminEngine);
  const appContainers = opts.dockerRunner ? new ContainerDatabase(opts.dockerRunner) : undefined;
  const catalog = new DatabaseCatalog({
    prisma: opts.prisma,
    playTarget,
    playEngine: async () => (await opts.playServer.checkPlayServerCapability()).engine,
    playAdmin,
    system,
    ...(appContainers ? { appContainers } : {}),
  });
  const workbenchUsers = new WorkbenchUsers({
    prisma: opts.prisma,
    admin: playAdmin,
    adminForDatabase: async (database) => {
      if (!opts.playDatabaseUrl) throw new Error("the Play's own DATABASE_URL is not known to the core");
      return postgresAdminClient(urlForDatabase(opts.playDatabaseUrl, database));
    },
    playTarget,
  });
  const users = opts.containerUsers;
  const resolver = new ConnectionResolver({
    prisma: opts.prisma,
    playTarget,
    playUser: playUserOf(opts.playDatabaseUrl),
    system,
    workbenchUsers,
    ...(appContainers && users ? {
      appContainers: { databases: appContainers, users },
    } : {}),
  });
  const grants = new WriteGrants({ prisma: opts.prisma });
  const drivers = opts.drivers ?? { mysql: mysqlDriver, postgresql: postgresDriver };
  const runner = new QueryRunner({
    catalog,
    resolver,
    drivers,
    system,
    audit: opts.audit,
    grants,
    tokens: new ConfirmTokens(),
  });
  return { catalog, runner, grants, savedQueries: new SavedQueries(opts.prisma),
    ...(appContainers && users ? { appCredential: new AppCredential(catalog, appContainers, users, opts.audit),
      databaseAccess: new DatabaseAccess(catalog, opts.prisma, resolver, drivers, opts.audit) } : {}),
  };
}

function playUserOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return decodeURIComponent(new URL(url).username) || null;
  } catch {
    return null;
  }
}

interface BackgroundWireOptions {
  runtime?: AppRuntimeClient;
  prisma: PrismaClient;
  caddy: CaddyServices | null;
  auditRetention: SystemTaskDeps['auditRetention'];
  aiRevocation: SystemTaskDeps['aiRevocation'];
  heartbeat?: BuildServicesOptions['heartbeat'];
  now?: () => Date;
  audit: AuditLogger;
  appLimits: AppLimitsService;
  appLimitsStore: PrismaAppLimitsStore;
  corePort: number;
  /** bancos-gerenciados: the 7-day retention of the dumps. */
  dumps: SystemTaskDeps['dumpsRetention'];
  imageCleanup?: SystemTaskDeps['imageCleanup'];
  appRouteFetch?: typeof fetch;
}

/**
 * The engine with the `system` executor over the existing services (unchanged)
 * and the probes that keep `cert_retry` / `ai_revocation` quiet until a job is
 * due. App schedules call the app's route on its own port with its
 * background secret (AC-pv-27); queued runs past the app's simultaneous
 * limit wait (AC-pv-41).
 */
function buildBackgroundServices(opts: BackgroundWireOptions): BackgroundServices {
  const now = opts.now ?? (() => new Date());
  const deps: SystemTaskDeps = {
    certificates: opts.caddy
      ? {
          scheduler: opts.caddy.certJobScheduler,
          jobs: opts.caddy.certJobMaintenance,
          watcher: opts.caddy.certWatcher,
        }
      : null,
    auditRetention: opts.auditRetention,
    aiRevocation: opts.aiRevocation,
    runsRetention: new RunsRetention({ prisma: opts.prisma }),
    dumpsRetention: opts.dumps,
    imageCleanup: opts.imageCleanup,
    now,
  };
  const runtime = opts.runtime;
  const appSecrets = new AppSecretReader({
    resolveEnvPath: prismaEnvPathResolver(opts.prisma),
    ...(runtime ? { fs: {
      stat: async (path: string) => { const scope = await runtime.scope(path); return runtime.file<{ mtimeMs: number; size: number }>(scope.app, 'stat', scope.path); },
      readFile: async (path: string) => { const scope = await runtime.scope(path); return runtime.file<string>(scope.app, 'read', scope.path); },
    } } : {}),
  });
  const appRouteCaller = new AppRouteCaller({
    resolvePort: prismaAppPortResolver(opts.prisma),
    secrets: appSecrets,
    reservedPorts: [opts.corePort, CADDY_ADMIN_PORT, BACKGROUND_LISTENER_PORT],
    ...(opts.appRouteFetch ? { fetch: opts.appRouteFetch } : {}),
  });
  // Route consumers are called like a scheduled route: the app's own port, its secret.
  const queueService = new QueueService({
    store: new PrismaQueueStore(opts.prisma),
    deliverer: new RouteQueueDeliverer({
      resolvePort: prismaAppPortResolver(opts.prisma),
      secrets: appSecrets,
      reservedPorts: [opts.corePort, CADDY_ADMIN_PORT, BACKGROUND_LISTENER_PORT],
      ...(opts.appRouteFetch ? { fetch: opts.appRouteFetch } : {}),
    }),
    audit: opts.audit,
    now,
  });
  const runStore = withSystemTaskProbes(new PrismaBackgroundRunStore(opts.prisma), systemTaskProbes(deps));
  const engine = new BackgroundEngine({
    store: runStore,
    executors: { system: createSystemTaskExecutor(deps), app: appRouteCaller.executor() },
    loadMaxConcurrentRuns: createConcurrencyLimitLoader(opts.appLimitsStore),
    now,
    onError: (err, context) => console.error(`[background] ${context}:`, err),
    queues: queueService,
  });
  const beats = new PrismaHeartbeatStore(opts.prisma);
  const heartbeat = new HeartbeatService({
    store: beats,
    runStore,
    engine,
    now,
    heartbeatSource: opts.heartbeat?.source ?? process.env.PLAY_HEARTBEAT_SOURCE ?? null,
    rootDir: opts.heartbeat?.rootDir ?? process.env.AIOSON_PLAY_ONLINE_ROOT,
    ...(opts.heartbeat?.srcDir ? { srcDir: opts.heartbeat.srcDir } : {}),
    ...(opts.heartbeat?.user ? { user: opts.heartbeat.user } : {}),
  });
  const staff = new StaffService({ beats, runs: new PrismaStaffStore(opts.prisma), now });
  const runQueries = new RunQueries(opts.prisma);
  const attention = new AttentionService(opts.prisma);
  const scheduleService = new ScheduleService({ prisma: opts.prisma, engine, audit: opts.audit, now });
  return {
    engine,
    runStore,
    heartbeat,
    staff,
    runQueries,
    attention,
    certificates: opts.caddy !== null,
    scheduleService,
    limits: opts.appLimits,
    queueService,
    appSecrets,
  };
}

/**
 * Second attention signal of AC-ase-03 — the apps whose Auth binding failed.
 *
 * `App.authBindingStatus` is added by migration `0019` in Phase 3. Until it
 * exists Prisma rejects the filter before touching the database, the monitor
 * treats the rejection as "nothing to report", and the signal stays quiet; once
 * the column lands the same query starts answering with no rewiring here.
 */
function buildFailedBindingLookup(prisma: PrismaClient): FailedBindingLookup {
  return {
    async listFailedBindings(): Promise<string[]> {
      const findMany = prisma.app.findMany as unknown as (
        args: unknown,
      ) => Promise<Array<{ slug: string }>>;
      const rows = await findMany({
        where: { authBindingStatus: 'failed' },
        select: { slug: true },
        orderBy: { slug: 'asc' },
      });
      return rows.map((row) => row.slug);
    },
  };
}

/**
 * C-02 (slice 26): with CADDY_STATE_DIR set, live certificates come from
 * Caddy's persisted state; the admin endpoint only returns config-shape. Shared
 * by the cert workers and by the HTTPS verdict of the Auth domain (AC-ase-30).
 */
function resolveCertLister(admin: CaddyAdminClient, caddyStateDir?: string): CertLister {
  return caddyStateDir
    ? () => listCertificatesFromState(caddyStateDir)
    : () => admin.listCertificates();
}

interface CaddyWireOptions {
  admin: CaddyAdminClient;
  prisma: PrismaClient;
  audit: AuditLogger;
  hostnameLockDir?: string;
  certJobIntervalMs?: number;
  certWatchIntervalMs?: number;
  certJobExecutor?: CertJobExecutor;
  caddyStateDir?: string;
}

function buildCaddyServices(opts: CaddyWireOptions): CaddyServices {
  const appDomainStore = new PrismaAppDomainStore(opts.prisma);
  const certJobStore = new PrismaCertJobStore(opts.prisma);
  const appLookup: AppLookupLike = {
    async bySlug(slug) {
      const row = await opts.prisma.app.findUnique({
        where: { slug },
        select: { id: true, slug: true },
      });
      return row ? { id: row.id, slug: row.slug } : null;
    },
  };
  const lockOpts: ConstructorParameters<typeof HostnameLock>[0] = {};
  if (opts.hostnameLockDir !== undefined) lockOpts.lockDir = opts.hostnameLockDir;
  const hostnameLock = new HostnameLock(lockOpts);

  const proxy = new CaddyProxy({
    admin: opts.admin,
    store: appDomainStore,
    appLookup,
    hostnameLock,
    audit: opts.audit,
    certJobStore, // BR-CP-05 — unbind cancels pending cert-jobs (C-01 slice 26).
    // BR-pdvb-22: a site never takes the panel's, the Auth's or the portal's address.
    reservedHost: (hostname) => platformHostOwner(opts.prisma, hostname),
  });

  const slugForApp = async (appId: bigint | null): Promise<string | null> => {
    if (appId === null) return null;
    const row = await opts.prisma.app.findUnique({
      where: { id: appId },
      select: { slug: true },
    });
    return row?.slug ?? null;
  };

  // C-02 (slice 26): swap in filesystem-based cert reader when the operator
  // pointed CADDY_STATE_DIR at Caddy's persisted state. The admin endpoint
  // `/config/apps/tls/certificates` returns config-shape (cert sources, not
  // live state) so without this swap CertWatcher + the default executor
  // always see 0 certs and every CertJob abandons after 24h.
  const certLister: CertLister = resolveCertLister(opts.admin, opts.caddyStateDir);

  const executor =
    opts.certJobExecutor ?? buildCaddyProbeExecutor(certLister);

  const certJobScheduler = new CertJobScheduler({
    store: certJobStore,
    appDomainStore,
    executor,
    audit: opts.audit,
    policy: new DefaultRetryPolicy(),
    slugForApp,
    ...(opts.certJobIntervalMs !== undefined
      ? { intervalMs: opts.certJobIntervalMs }
      : {}),
  });

  const certWatcher = new CertWatcher({
    admin: opts.admin,
    appDomainStore,
    audit: opts.audit,
    slugForApp,
    certLister,
    ...(opts.certWatchIntervalMs !== undefined
      ? { intervalMs: opts.certWatchIntervalMs }
      : {}),
  });

  return {
    admin: opts.admin,
    appDomainStore,
    hostnameLock,
    proxy,
    certJobStore,
    certJobMaintenance: certJobStore,
    certJobScheduler,
    certWatcher,
  };
}

/**
 * Default cert-job executor: polls the configured cert lister looking for a
 * cert whose subjects include the job's hostname. If found, reports
 * `issued`; otherwise `failed` so the scheduler retries via the policy
 * backoff. Re-binding the route to coax Caddy into re-issuing is a Phase 2
 * E2E (slice 24) refinement.
 *
 * Cert source: when CADDY_STATE_DIR is set, this reads Caddy's persisted
 * state directly (filesystem walk); otherwise falls back to
 * admin.listCertificates() which currently returns config-shape and
 * therefore always misses live certs (see docs/installation.md § Cert
 * detection — C-02 slice 26).
 */
function buildCaddyProbeExecutor(certLister: CertLister): CertJobExecutor {
  return async (job: CertJobRecord): Promise<CertIssueOutcome> => {
    const target = job.hostname.toLowerCase();
    let certs: CaddyCertificate[];
    try {
      certs = await certLister();
    } catch (err) {
      return {
        kind: 'failed',
        lastError: err instanceof Error ? err.message : String(err),
      };
    }
    for (const cert of certs) {
      for (const subject of cert.subjects) {
        if (subject.toLowerCase() === target) {
          const out: CertIssueOutcome = {
            kind: 'issued',
            certIssuer: cert.issuer ?? 'unknown',
            expiresAt: cert.notAfter,
            challenge: job.challenge,
          };
          return out;
        }
      }
    }
    return { kind: 'failed', lastError: 'cert not yet present in Caddy state' };
  };
}
