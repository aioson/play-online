import { normalizeDnsName } from '../install-wizard/index.js';
import type { AppServices } from './services.js';
import type { RuntimeStatus } from '../app-runtime/client.js';

// play-online-cloud Phase 2 (CAP-cloud-health-version, AC-cloud-14, IF-cloud-05)
// — what an installation answers to an authenticated probe: which version it is
// running, whether each of its components is serving, whether it is in the
// middle of an install, and which hostnames it currently answers on.
//
// The probe exists for whoever operates the installation from outside (the
// hosting mode of Phase 4, an operator's monitoring), so the contract here is
// "never let one dead component take the answer down": every check is
// independent and every failure becomes a status, never a thrown error. A
// caller that gets `{}` learns nothing; a caller that gets
// `caddy: 'down'` knows exactly what to look at.
//
// The unauthenticated `/health` of the core (`api/server.ts`) is untouched: it
// stays the loopback liveness ping it always was (AC-cloud-14).

export type ComponentHealth = 'ok' | 'degraded' | 'down';

export type HealthComponent = 'database' | 'pm2' | 'docker' | 'caddy' | 'auth_service';

/**
 * play-desktop-vps-bridge (D2): the engine the apps run on. A Docker installation
 * reports `docker` and the `docker` component where a PM2 one reports `pm2` — never both,
 * because only one of them runs apps (RULE-pdvb-18).
 */
export type HealthEngine = 'pm2' | 'docker';

export interface InstallationHealth {
  version: string;
  aiosonPlayId: string | null;
  /** Present on the Docker engine only; a PM2 answer stays the shape the hosting probe reads today. */
  engine?: HealthEngine;
  /** True while an app install is in flight — the suspend gate of BR-cloud-17. */
  busy: boolean;
  components: Partial<Record<HealthComponent, ComponentHealth>>;
  /** Active app hostnames plus the panel's own, lowercase and sorted. */
  hostnames: string[];
  isolation?: RuntimeStatus;
}

/** IF-cloud-07: no `PLAY_RELEASE_VERSION` and no installation row yet. */
export const DEV_VERSION = '0.0.0-dev';

const RELEASE_VERSION_ENV = 'PLAY_RELEASE_VERSION';

/** Written by `install.sh` as `--domain`; the panel answers on `play.<domain>`. */
const PANEL_DOMAIN_ENV = 'PLAY_ONLINE_DOMAIN';

/**
 * The wizard steps that are over. Same list `PrismaWizardSessionStore
 * .findActiveBySlug` uses, so "active session" means here exactly what it means
 * when the wizard refuses a second install of the same app — including `error`,
 * which is finished for this purpose even though the state machine lets it
 * retry: a session parked on a failure must not keep an installation busy
 * forever.
 */
const FINISHED_WIZARD_STEPS = ['done', 'cancelled', 'error'] as const;

/**
 * The slice of the service bundle the probe reads. Narrow on purpose: the
 * aggregator is a reader, so it never receives the lifecycle orchestrators it
 * has no business calling.
 */
export type InstallationHealthDeps = Pick<AppServices, 'prisma' | 'pm2' | 'caddy' | 'authService' | 'runtime'>
  & Partial<Pick<AppServices, 'dockerRunner'>>;

const RUNTIME_ENGINE_ENV = 'AIOSON_RUNTIME_ENGINE';

/** Everything the database answers, or null when it did not answer at all. */
interface DatabaseFacts {
  aiosonPlayId: string | null;
  installedVersion: string | null;
  busy: boolean;
  hostnames: string[];
  /** Slugs the database says should be up — what the PM2 check is measured against. */
  runningSlugs: string[];
}

export async function buildInstallationHealth(
  services: InstallationHealthDeps,
  env: NodeJS.ProcessEnv = process.env,
): Promise<InstallationHealth> {
  const facts = await readDatabaseFacts(services.prisma);
  if (env[RUNTIME_ENGINE_ENV] === 'docker') return buildDockerHealth(services, env, facts);
  const isolation = services.runtime ? await services.runtime.status().catch(() => ({ version: 1, ready: false, phase: 'unavailable', reasons: ['runtime_unavailable'], apps: [] } satisfies RuntimeStatus)) : undefined;

  const [pm2, caddy, authService] = await Promise.all([
    probePm2(services.pm2, facts?.runningSlugs ?? null),
    probeCaddy(services.caddy),
    probeAuthService(services.authService),
  ]);

  return {
    version: resolveVersion(env, facts?.installedVersion ?? null),
    aiosonPlayId: facts?.aiosonPlayId ?? null,
    // No database means no way to tell an idle installation from one halfway
    // through an install. "Unknown" must not read as "safe to stop" for the
    // suspend gate (BR-cloud-17), so it reads as busy and `database: 'down'`
    // tells the caller why.
    busy: (facts ? facts.busy : true) || !!(isolation && (!isolation.ready || isolation.operations?.length)),
    ...(isolation ? { isolation } : {}),
    components: {
      database: facts ? 'ok' : 'down',
      pm2,
      caddy,
      auth_service: authService,
    },
    hostnames: collectHostnames(facts?.hostnames ?? [], env),
  };
}

/**
 * The Docker engine (play-desktop-vps-bridge): no PM2 and no app-runtime
 * broker, so neither is probed; the daemon the core drives through the socket
 * is. The app processes are measured against the daemon from Phase 2 on, when
 * the engine runs them.
 */
async function buildDockerHealth(
  services: InstallationHealthDeps,
  env: NodeJS.ProcessEnv,
  facts: DatabaseFacts | null,
): Promise<InstallationHealth> {
  const [docker, caddy, authService] = await Promise.all([
    probeDocker(services.dockerRunner),
    probeCaddy(services.caddy),
    probeAuthService(services.authService),
  ]);
  return {
    version: resolveVersion(env, facts?.installedVersion ?? null),
    aiosonPlayId: facts?.aiosonPlayId ?? null,
    engine: 'docker',
    busy: facts ? facts.busy : true,
    components: { database: facts ? 'ok' : 'down', docker, caddy, auth_service: authService },
    hostnames: collectHostnames(facts?.hostnames ?? [], env),
  };
}

async function probeDocker(runner: InstallationHealthDeps['dockerRunner']): Promise<ComponentHealth> {
  if (!runner) return 'down';
  try {
    const result = await runner.run(['version', '--format', '{{.Server.Version}}'], { timeoutMs: 10_000 });
    return result.stdout.trim() ? 'ok' : 'degraded';
  } catch {
    return 'down';
  }
}

/** `PLAY_RELEASE_VERSION` wins because it is what the release artifact stamped. */
export function resolveVersion(env: NodeJS.ProcessEnv, installedVersion: string | null): string {
  const fromEnv = env[RELEASE_VERSION_ENV]?.trim();
  if (fromEnv) return fromEnv;
  return installedVersion?.trim() || DEV_VERSION;
}

async function readDatabaseFacts(
  prisma: InstallationHealthDeps['prisma'],
): Promise<DatabaseFacts | null> {
  try {
    const [installation, installingApps, activeSessions, domains, runningApps] = await Promise.all([
      prisma.installation.findFirst({
        orderBy: { installedAt: 'asc' },
        select: { aiosonPlayId: true, version: true },
      }),
      prisma.app.count({ where: { status: 'installing' } }),
      prisma.installSession.count({ where: { step: { notIn: [...FINISHED_WIZARD_STEPS] } } }),
      prisma.appDomain.findMany({ where: { removedAt: null }, select: { hostname: true } }),
      prisma.app.findMany({ where: { status: 'running' }, select: { slug: true } }),
    ]);

    return {
      aiosonPlayId: installation?.aiosonPlayId ?? null,
      installedVersion: installation?.version ?? null,
      busy: installingApps > 0 || activeSessions > 0,
      hostnames: domains.map((row) => row.hostname),
      runningSlugs: runningApps.map((row) => row.slug),
    };
  } catch {
    return null;
  }
}

/**
 * PM2 is measured against what the database says should be up: a rejected read
 * means the daemon is not answering (`down`), a running app that PM2 does not
 * know or does not report as `online` means the runtime is serving less than it
 * should (`degraded`). With nothing expected to be running there is nothing to
 * contradict, so the component is `ok` — an installation with no apps is not a
 * degraded installation.
 */
async function probePm2(
  pm2: InstallationHealthDeps['pm2'],
  runningSlugs: string[] | null,
): Promise<ComponentHealth> {
  // The database did not answer, so the expected process list is unknown and
  // this check could not run.
  if (runningSlugs === null) return 'degraded';
  if (runningSlugs.length === 0) return 'ok';

  const results = await Promise.allSettled(runningSlugs.map((slug) => pm2.describe(slug)));
  if (results.some((result) => result.status === 'rejected')) return 'down';

  const allOnline = results.every(
    (result) => result.status === 'fulfilled' && result.value?.status === 'online',
  );
  return allOnline ? 'ok' : 'degraded';
}

/**
 * `caddy: null` is an installation deliberately running without the admin API
 * (`CADDY_ADMIN_URL` empty): HTTPS and domain binding are unavailable, but
 * nothing is broken — that is `degraded`, not `down`. `down` is reserved for a
 * Caddy that is configured and does not answer.
 */
async function probeCaddy(caddy: InstallationHealthDeps['caddy']): Promise<ComponentHealth> {
  if (!caddy) return 'degraded';
  try {
    await caddy.admin.listCertificates();
    return 'ok';
  } catch {
    return 'down';
  }
}

/**
 * `AuthServiceMonitor.status()` contracts never to throw (IF-ase-01); the catch
 * is here so a future regression there degrades this probe instead of taking
 * the whole answer down.
 */
async function probeAuthService(
  authService: InstallationHealthDeps['authService'],
): Promise<ComponentHealth> {
  try {
    const { state } = await authService.status();
    if (state === 'active') return 'ok';
    // Mid-restart, or waiting for the operator to finish setup: the service is
    // there and answering, it is just not serving yet.
    if (state === 'restarting' || state === 'awaiting_setup') return 'degraded';
    return 'down';
  } catch {
    return 'down';
  }
}

function collectHostnames(appHostnames: string[], env: NodeJS.ProcessEnv): string[] {
  const all = appHostnames.map(normalizeDnsName);

  const domain = env[PANEL_DOMAIN_ENV]?.trim();
  if (domain) {
    // Same host `install.sh` publishes for the panel route (`play.<domain>`).
    all.push(`play.${normalizeDnsName(domain)}`);
  }

  return [...new Set(all.filter((hostname) => hostname.length > 0))].sort();
}
