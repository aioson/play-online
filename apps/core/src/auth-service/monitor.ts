import type { CaddyAdminClient, CaddyCertificate, FetchLike } from '../caddy/admin-client.js';
import type { CaddyRoute } from '../caddy/types.js';
import type { ScriptRunner } from '../lifecycle/ports.js';
import type { RestartTrigger } from './restart-trigger.js';

// AuthServiceMonitor — the core's read/act surface over the bundled
// `aioson-auth` service (CAP-ase-services-surface, CAP-ase-service-restart).
//
// The Auth is not a PM2 app: `scripts/install.sh` runs it as the systemd unit
// `aioson-auth.service`, publishes `auth.<domain>` through Caddy and announces
// the public URL in `AIOSON_AUTH_URL`. So none of the app lifecycle machinery
// applies — this monitor reads the service's own `/health` and `/ready`, asks
// Caddy about the auth route and its certificate, and restarts the unit through
// the socket unit the installer enables (`RestartTrigger`, ADR-ase-04). The
// core runs under `NoNewPrivileges=true` and never elevates (RULE-ase-14): the
// only `systemctl` it runs itself are unprivileged reads.
//
// Contract (IF-ase-01): `status()` never throws. Every probe failure becomes a
// state plus a cause, because the Serviços page has to render exactly when the
// service is down (AC-ase-02).

/** systemd unit installed by `install_auth_systemd`. */
export const AUTH_SERVICE_UNIT = 'aioson-auth.service';

/** Caddy `@id` published by `setup_caddy_auth_route` for `auth.<domain>`. */
export const AUTH_SERVICE_ROUTE_ID = 'aioson-auth-route';

/** Slug the audit trail uses for the service (it has no `apps` row). */
export const AUTH_SERVICE_SLUG = 'aioson-auth';

export type AuthServiceState =
  | 'active'
  | 'restarting'
  | 'stopped'
  | 'error'
  | 'awaiting_setup';

/**
 * The three attention signals of AC-ase-03, in the vocabulary the Serviços page
 * consumes (`apps/panel/lib/auth-service-actions.ts`). An absent signal is
 * simply absent from the array — the page gives it no room.
 */
export type AuthServiceSignal =
  /** The service is silent, or it answers but cannot reach its database. */
  | { kind: 'service_down'; cause: 'service_unreachable' | 'database_unreachable' }
  /** Installed apps whose Auth binding failed, with the slugs behind the count. */
  | { kind: 'binding_failed'; count: number; apps: string[] }
  /** The auth domain is not on HTTPS — `no_domain` or `certificate_pending`. */
  | { kind: 'domain_insecure'; cause?: 'no_domain' | 'certificate_pending' };

/**
 * Failure reasons of IF-ase-02, closed on purpose so the panel can branch.
 * `restart_unavailable` is BR-ase-17: the privilege path (the socket unit) is
 * not there — the installer has to run again — and the unit is not to blame.
 */
export type AuthServiceFailureReason = 'restart_unavailable' | 'unit_failed' | 'caddy_unavailable';

export interface AuthServiceStatus {
  state: AuthServiceState;
  /** Read from `/health`; null while the service does not answer. */
  version: string | null;
  /**
   * `AIOSON_AUTH_URL` when it names a real domain; null when the Auth only
   * answers on the loopback, because there is no public address to show.
   */
  publicUrl: string | null;
  /** True only when the public URL is HTTPS *and* the certificate is real. */
  https: boolean;
  /** Read from `/ready` — the engine the Auth actually connected to. */
  databaseProvider: string | null;
  /** Whether Caddy still holds the auth route; null when Caddy is not wired. */
  routePublished: boolean | null;
  /** Stable token explaining a non-active state; null when active. */
  cause: string | null;
  signals: AuthServiceSignal[];
}

export interface AuthServiceActionResult {
  ok: boolean;
  state: AuthServiceState;
  reason?: AuthServiceFailureReason;
  /** Operator-facing detail (first line of stderr, Caddy error). Never a stack. */
  message?: string;
}

/**
 * Apps whose Auth binding is in a failed state (AC-ase-03, second signal).
 *
 * A port rather than a Prisma call inside the monitor because the column that
 * answers it — `App.authBindingStatus` — arrives with migration `0019` in
 * Phase 3. The lookup wired in `api/services.ts` already issues the real query
 * and stays silent until the column exists, so the signal lights up on its own
 * once the migration lands.
 */
export interface FailedBindingLookup {
  /** App slugs with a failed Auth binding. Never throws. */
  listFailedBindings(): Promise<string[]>;
}

/** Live certificates known to Caddy — the same port `CertWatcher` consumes. */
export type CertLister = () => Promise<CaddyCertificate[]>;

export interface AuthServiceCaddyDeps {
  admin: CaddyAdminClient;
  certLister: CertLister;
}

export interface AuthServiceMonitorOptions {
  /** `AIOSON_AUTH_URL` — `https://auth.<domain>` or the loopback fallback. */
  publicUrl: string;
  /** `AIOSON_AUTH_INTERNAL_URL` — the loopback the core probes directly. */
  internalUrl: string;
  /** Unprivileged `systemctl` reads (`show`, `is-active`) — never a verb that acts. */
  scripts: ScriptRunner;
  /** The socket unit that restarts the Auth as root (ADR-ase-04). */
  restartTrigger: RestartTrigger;
  /** Null when `CADDY_ADMIN_URL` is empty: route and cert checks go quiet. */
  caddy?: AuthServiceCaddyDeps | null;
  failedBindings?: FailedBindingLookup;
  unitName?: string;
  /** Injectable fetch (defaults to globalThis.fetch — Node 22+). */
  fetch?: FetchLike;
  /** Per-probe timeout. Default 3s — the page must not hang on a dead service. */
  probeTimeoutMs?: number;
  /** Bounded wait for `/ready` after a restart (AC-ase-04). Default 30s. */
  readyTimeoutMs?: number;
  readyIntervalMs?: number;
  /** Timeout of the unprivileged systemctl reads. Default 30s. */
  commandTimeoutMs?: number;
}

interface ProbeOutcome {
  ok: boolean;
  version: string | null;
  databaseProvider: string | null;
  setupRequired: boolean;
  error: string | null;
}

const DEFAULT_PROBE_TIMEOUT_MS = 3_000;
const DEFAULT_READY_TIMEOUT_MS = 30_000;
const DEFAULT_READY_INTERVAL_MS = 1_000;
const DEFAULT_COMMAND_TIMEOUT_MS = 30_000;

export class AuthServiceMonitor {
  private readonly publicUrl: string;
  private readonly internalUrl: string;
  private readonly scripts: ScriptRunner;
  private readonly restartTrigger: RestartTrigger;
  private readonly caddy: AuthServiceCaddyDeps | null;
  private readonly failedBindings: FailedBindingLookup | null;
  private readonly unitName: string;
  private readonly doFetch: FetchLike;
  private readonly probeTimeoutMs: number;
  private readonly readyTimeoutMs: number;
  private readonly readyIntervalMs: number;
  private readonly commandTimeoutMs: number;

  constructor(opts: AuthServiceMonitorOptions) {
    this.publicUrl = opts.publicUrl;
    this.internalUrl = opts.internalUrl.replace(/\/+$/, '');
    this.scripts = opts.scripts;
    this.restartTrigger = opts.restartTrigger;
    this.caddy = opts.caddy ?? null;
    this.failedBindings = opts.failedBindings ?? null;
    this.unitName = opts.unitName ?? AUTH_SERVICE_UNIT;
    this.doFetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.probeTimeoutMs = opts.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
    this.readyTimeoutMs = opts.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
    this.readyIntervalMs = opts.readyIntervalMs ?? DEFAULT_READY_INTERVAL_MS;
    this.commandTimeoutMs = opts.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;
  }

  /**
   * IF-ase-01. Reads `/health` (version) and `/ready` (database engine) on the
   * loopback URL, asks Caddy for the auth route and the certificate of the auth
   * hostname, and composes the three attention signals. Never throws.
   */
  async status(): Promise<AuthServiceStatus> {
    const [health, ready] = await Promise.all([this.probe('/health'), this.probe('/ready')]);

    const { state, cause } = deriveState(health, ready);
    // Independent reads: the page waits for the slowest, not for their sum.
    const [https, routePublished, failedApps] = await Promise.all([
      this.resolveHttps(),
      this.readRoutePublished(),
      this.readFailedBindings(),
    ]);

    return {
      state,
      version: health.version ?? ready.version,
      publicUrl: https.hostname ? this.publicUrl : null,
      https: https.enabled,
      databaseProvider: ready.databaseProvider,
      routePublished,
      cause,
      signals: buildSignals({ state, https, failedApps }),
    };
  }

  /**
   * IF-ase-02 / AC-ase-04. Fires the socket unit the installer enabled — the
   * core never elevates (RULE-ase-14) — proves the unit really cycled by
   * reading its activation instant before and after (an unprivileged
   * `systemctl show`), then waits on `/ready`, so the state this returns is
   * the one the operator is about to see on the page.
   */
  async restart(): Promise<AuthServiceActionResult> {
    const before = await this.readActivation();
    const fired = await this.restartTrigger.trigger();
    if (!fired.ok) {
      return {
        ok: false,
        state: (await this.status()).state,
        // BR-ase-17: no privilege path is not a broken unit — the page asks for
        // the installer instead of blaming the service.
        reason: fired.reason === 'unavailable' ? 'restart_unavailable' : 'unit_failed',
        message: fired.message,
      };
    }
    const after = await this.readActivation();
    if (before !== null && after !== null && before === after) {
      // The connection completed but the unit never re-entered active: what a
      // dropped connection (MaxConnections) or a failed start job look like.
      // QA-ASE-401 was exactly a 200 with the unit untouched; never again.
      return {
        ok: false,
        state: (await this.status()).state,
        reason: 'unit_failed',
        message: `${this.unitName} did not restart (activation instant unchanged)`,
      };
    }
    return { ok: true, state: await this.waitForReady() };
  }

  /**
   * IF-ase-02. Republishes the Caddy route for `auth.<domain>` — the recovery
   * for a route the operator lost (a Caddy reload, a hand-edited config). Phase
   * 3 adds the app-origin backfill on top of this same action.
   */
  async recover(): Promise<AuthServiceActionResult> {
    const caddy = this.caddy;
    if (!caddy) {
      return this.recoverFailure('Caddy admin is not configured (CADDY_ADMIN_URL empty)');
    }
    const hostname = this.publicHostname();
    if (!hostname) {
      return this.recoverFailure(
        `no auth domain to republish: AIOSON_AUTH_URL is '${this.publicUrl}'`,
      );
    }
    const upstream = this.internalUpstream();
    if (!upstream) {
      return this.recoverFailure(
        `cannot derive the auth upstream from AIOSON_AUTH_INTERNAL_URL '${this.internalUrl}'`,
      );
    }

    try {
      // Delete-then-post rather than a blind post: the route carries a fixed
      // `@id` and Caddy refuses a duplicate, so republishing an existing route
      // means removing it first. deleteRoute tolerates a 404, which is exactly
      // the case this action exists for.
      await caddy.admin.deleteRoute(AUTH_SERVICE_ROUTE_ID);
      await caddy.admin.postRoute(buildAuthServiceRoute(hostname, upstream));
    } catch (err) {
      return this.recoverFailure(describe(err));
    }
    return { ok: true, state: (await this.status()).state };
  }

  private async recoverFailure(message: string): Promise<AuthServiceActionResult> {
    return {
      ok: false,
      state: (await this.status()).state,
      reason: 'caddy_unavailable',
      message,
    };
  }

  /** Polls `/ready` until the service answers or the deadline passes. */
  private async waitForReady(): Promise<AuthServiceState> {
    const deadline = Date.now() + this.readyTimeoutMs;
    for (;;) {
      const ready = await this.probe('/ready');
      if (ready.ok) return ready.setupRequired ? 'awaiting_setup' : 'active';
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      await sleep(Math.min(this.readyIntervalMs, remaining));
    }
    // Still silent past the deadline: `systemctl is-active` — an unprivileged
    // read — separates "running but not ready" from "the unit is down".
    const active = await this.systemctl(['is-active', this.unitName]);
    return active.exitCode === 0 ? 'error' : 'stopped';
  }

  /**
   * `ActiveEnterTimestampMonotonic` of the unit — the instant it last became
   * active, readable by any user. Null where systemd is not there to answer
   * (a dev box), in which case the restart is trusted to the trigger alone.
   */
  private async readActivation(): Promise<string | null> {
    const run = await this.systemctl([
      'show',
      '-p',
      'ActiveEnterTimestampMonotonic',
      '--value',
      this.unitName,
    ]);
    if (run.exitCode !== 0) return null;
    const value = firstLine(run.stdout);
    return value.length > 0 ? value : null;
  }

  /** Unprivileged `systemctl` reads only — never `sudo`, never a verb that acts (RULE-ase-14). */
  private async systemctl(args: string[]): Promise<{ exitCode: number; stdout: string }> {
    try {
      const result = await this.scripts.run({
        cwd: '/',
        command: 'systemctl',
        args,
        timeoutMs: this.commandTimeoutMs,
      });
      return { exitCode: result.exitCode, stdout: result.stdout };
    } catch {
      return { exitCode: 1, stdout: '' };
    }
  }

  private async probe(path: '/health' | '/ready'): Promise<ProbeOutcome> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.probeTimeoutMs);
    try {
      const res = await this.doFetch(`${this.internalUrl}${path}`, {
        method: 'GET',
        signal: ctl.signal,
      });
      const payload = pickPayload(await readJson(res));
      if (!res.ok) {
        return { ...emptyProbe(), ...payload, ok: false, error: `${path} answered ${res.status}` };
      }
      return { ...emptyProbe(), ...payload, ok: true, error: null };
    } catch (err) {
      return { ...emptyProbe(), error: describe(err) };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * HTTPS is a claim the URL alone cannot make (RULE-ase-13, AC-ase-30). With
   * Caddy wired we require a certificate covering the auth hostname; without it
   * — an operator terminating TLS elsewhere — the scheme is all there is.
   */
  private async resolveHttps(): Promise<HttpsVerdict> {
    const hostname = this.publicHostname();
    if (!hostname) return { enabled: false, hostname: null };
    if (!this.publicUrl.toLowerCase().startsWith('https:')) return { enabled: false, hostname };
    if (!this.caddy) return { enabled: true, hostname };
    try {
      const certs = await this.caddy.certLister();
      if (certs.some((cert) => certCovers(cert, hostname))) return { enabled: true, hostname };
    } catch {
      // Caddy being unreachable is no proof of a missing certificate — but it
      // is no proof of a valid one either, and RULE-ase-13 only opens the
      // manager on a certificate we can actually see.
      return { enabled: false, hostname };
    }
    return { enabled: false, hostname };
  }

  private async readRoutePublished(): Promise<boolean | null> {
    if (!this.caddy) return null;
    try {
      return (await this.caddy.admin.getRoute(AUTH_SERVICE_ROUTE_ID)) !== null;
    } catch {
      return null;
    }
  }

  private async readFailedBindings(): Promise<string[]> {
    if (!this.failedBindings) return [];
    try {
      return await this.failedBindings.listFailedBindings();
    } catch {
      return [];
    }
  }

  /** The auth hostname, or null when the URL is loopback / unparseable. */
  private publicHostname(): string | null {
    const url = parseUrl(this.publicUrl);
    if (!url) return null;
    const hostname = url.hostname.toLowerCase();
    return isLoopback(hostname) ? null : hostname;
  }

  /** The `host:port` Caddy dials for the auth service. */
  private internalUpstream(): string | null {
    const url = parseUrl(this.internalUrl);
    if (!url) return null;
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    return `${url.hostname}:${port}`;
  }
}

interface HttpsVerdict {
  enabled: boolean;
  /** The auth hostname, or null when the Auth has no public domain at all. */
  hostname: string | null;
}

/**
 * The same route `setup_caddy_auth_route` publishes in `scripts/install.sh` —
 * host matcher plus a bare reverse proxy. Republishing must not quietly change
 * the shape the installer owns.
 */
export function buildAuthServiceRoute(hostname: string, upstream: string): CaddyRoute {
  return {
    '@id': AUTH_SERVICE_ROUTE_ID,
    match: [{ host: [hostname.toLowerCase()] }],
    handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: upstream }] }],
  };
}

function deriveState(
  health: ProbeOutcome,
  ready: ProbeOutcome,
): { state: AuthServiceState; cause: string | null } {
  if (ready.ok) {
    return ready.setupRequired
      ? { state: 'awaiting_setup', cause: 'setup_required' }
      : { state: 'active', cause: null };
  }
  if (health.ok) {
    // The process answers but readiness does not: either the Auth could not
    // reach its database, or it is still waiting for the owner bootstrap.
    return health.setupRequired || ready.setupRequired
      ? { state: 'awaiting_setup', cause: 'setup_required' }
      : { state: 'error', cause: ready.error ?? 'not_ready' };
  }
  return { state: 'stopped', cause: health.error ?? 'unreachable' };
}

function buildSignals(input: {
  state: AuthServiceState;
  https: HttpsVerdict;
  failedApps: string[];
}): AuthServiceSignal[] {
  const signals: AuthServiceSignal[] = [];

  // "Serviço ou banco fora": a silent process and a database the process cannot
  // reach are one signal with two causes, not two signals.
  if (input.state === 'stopped' || input.state === 'error') {
    signals.push({
      kind: 'service_down',
      cause: input.state === 'stopped' ? 'service_unreachable' : 'database_unreachable',
    });
  }
  if (input.failedApps.length > 0) {
    signals.push({
      kind: 'binding_failed',
      count: input.failedApps.length,
      apps: input.failedApps,
    });
  }
  if (!input.https.enabled) {
    // The card reads the hostname off `publicUrl`, which is null in exactly the
    // `no_domain` case — the two fields say the same thing and never disagree.
    signals.push({
      kind: 'domain_insecure',
      cause: input.https.hostname ? 'certificate_pending' : 'no_domain',
    });
  }
  return signals;
}

/** Exact host, or a one-level wildcard certificate that covers it. */
function certCovers(cert: CaddyCertificate, hostname: string): boolean {
  return cert.subjects.some((raw) => {
    const subject = raw.toLowerCase();
    if (subject === hostname) return true;
    if (!subject.startsWith('*.')) return false;
    const suffix = subject.slice(1); // '.example.com'
    return hostname.endsWith(suffix) && !hostname.slice(0, -suffix.length).includes('.');
  });
}

function emptyProbe(): ProbeOutcome {
  return { ok: false, version: null, databaseProvider: null, setupRequired: false, error: null };
}

/**
 * The two payloads the Auth serves: `/health` → `{status, version}` and
 * `/ready` → `{status, version, databaseProvider}`. `setupRequired` is the
 * marker the owner bootstrap of Phase 2 raises before an owner exists — read
 * here so the page can show "aguardando setup" the moment the Auth reports it.
 */
function pickPayload(body: unknown): Partial<ProbeOutcome> {
  if (typeof body !== 'object' || body === null) return {};
  const payload = body as Record<string, unknown>;
  const out: Partial<ProbeOutcome> = {};
  if (typeof payload['version'] === 'string') out.version = payload['version'];
  if (typeof payload['databaseProvider'] === 'string') {
    out.databaseProvider = payload['databaseProvider'];
  }
  if (payload['setupRequired'] === true || payload['status'] === 'setup_required') {
    out.setupRequired = true;
  }
  return out;
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function firstLine(text: string): string {
  return (text ?? '').split('\n')[0]?.trim() ?? '';
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
