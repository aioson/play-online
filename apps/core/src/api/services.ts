import type { PrismaClient } from '@prisma/client';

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
import {
  PrismaLogEmitter,
  PrismaWizardSessionStore,
  type LogEmitterLike,
  type SessionStoreLike,
} from '../install-wizard/index.js';
import { DeployPipeline } from '../lifecycle/deploy.js';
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
import { FsEnvWriter } from '../lifecycle/runners/env-writer.js';
import { ExecFileScriptRunner } from '../lifecycle/runners/script-runner.js';
import {
  Pm2AppWrapper,
  type Pm2ClientLike,
} from '../pm2-wrapper/index.js';
import { PortAllocator } from '../port-allocator/index.js';
import { PrismaAllocationAdapter } from '../port-allocator/prisma-adapter.js';

// Bundled services consumed by the tRPC context. Built once at server boot
// and reused across all requests.

export interface CaddyServices {
  admin: CaddyAdminClient;
  appDomainStore: AppDomainStoreLike;
  hostnameLock: HostnameLock;
  proxy: CaddyProxy;
  certJobStore: CertJobStoreLike;
  certJobScheduler: CertJobScheduler;
  certWatcher: CertWatcher;
}

export interface AppServices {
  prisma: PrismaClient;
  audit: AuditLogger;
  retentionCron: RetentionCron;
  pm2: Pm2AppWrapper;
  portAllocator: PortAllocator;
  install: LifecycleInstall;
  uninstall: LifecycleUninstall;
  restart: LifecycleRestart;
  update: LifecycleUpdate;
  resurrect: LifecycleResurrect;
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
}

export interface BuildServicesOptions {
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
}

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

  const install = new LifecycleInstall({
    prisma: opts.prisma,
    portAllocator,
    pm2,
    audit,
    downloader: opts.downloader,
    extractor: opts.extractor,
    scripts,
    envWriter,
    ...(caddyLifecycleDeps ? { caddy: caddyLifecycleDeps } : {}),
  });
  const uninstall = new LifecycleUninstall({
    prisma: opts.prisma,
    pm2,
    audit,
    ...(caddyLifecycleDeps ? { caddy: caddyLifecycleDeps } : {}),
  });
  const restart = new LifecycleRestart({ prisma: opts.prisma, pm2, audit });
  const update = new LifecycleUpdate({
    prisma: opts.prisma,
    pm2,
    audit,
    downloader: opts.downloader,
    extractor: opts.extractor,
    scripts,
    envWriter,
  });
  const resurrect = new LifecycleResurrect({ prisma: opts.prisma, pm2, audit });

  const wizardSessionStore = new PrismaWizardSessionStore(opts.prisma);
  const wizardLogEmitter = new PrismaLogEmitter(opts.prisma);

  const sshKeyManager = new SshKeyManager(opts.prisma);
  const gitProvider = new GitSourceProvider(scripts);
  // project-deploy-channel (CAP-pdc-staged-deploy) — the two sources the deploy
  // pipeline publishes from. `git` is the Repository channel; `artifacts` is the
  // Projects channel, which downloads the build aioson.com serves and verifies
  // its checksum before extracting (RULE-pdc-09, AC-pdc-14). Without this
  // second one wired here, `publishPending` refuses every delivery at
  // `artifact_fetch` and the channel cannot publish at all.
  const artifactFetcher = new ArtifactFetcher({ extractor: opts.extractor });
  const deploy = new DeployPipeline({
    prisma: opts.prisma,
    pm2,
    audit,
    scripts,
    git: gitProvider,
    artifacts: artifactFetcher,
  });
  const dockerRunner = opts.dockerRunner ?? new DockerClient();
  const dockerRuntime = new DockerRuntimeChecker(dockerRunner);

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
    scripts,
    restartTrigger:
      opts.authRestartTrigger ??
      new SocketRestartTrigger({
        socketPath: opts.authRestartSocketPath ?? DEFAULT_AUTH_RESTART_SOCKET,
      }),
    caddy: authServiceCaddy,
    failedBindings: buildFailedBindingLookup(opts.prisma),
  });

  return {
    prisma: opts.prisma,
    audit,
    retentionCron,
    pm2,
    portAllocator,
    install,
    uninstall,
    restart,
    update,
    resurrect,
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
