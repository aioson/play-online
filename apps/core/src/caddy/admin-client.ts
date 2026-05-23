import type { CaddyRoute, CaddyRouteMatch, CaddyRouteHandler } from './types.js';

export type { CaddyRoute, CaddyRouteMatch, CaddyRouteHandler };

// Live cert metadata as returned by listCertificates(). Slice 14 ships the
// shape; slice 19 (CertWatcher) refines parsing once we wire against a real
// Caddy endpoint with known JSON structure.
export interface CaddyCertificate {
  subjects: string[];
  notAfter: Date;
  issuer?: string;
}

export interface CaddyAdminClient {
  /** Append a route to a configured HTTP server. Returns the route's @id. */
  postRoute(route: CaddyRoute, opts?: { server?: string }): Promise<{ routeId: string }>;
  /** Remove a route by its @id. Idempotent if 404. */
  deleteRoute(routeId: string): Promise<void>;
  /** Fetch a route by its @id, or null if absent. */
  getRoute(routeId: string): Promise<CaddyRoute | null>;
  /** List active certificates known to Caddy. */
  listCertificates(): Promise<CaddyCertificate[]>;
  /** Atomic full-config replace via POST /load. */
  reloadConfig(config: unknown): Promise<void>;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface HttpCaddyAdminClientOptions {
  /** Default: http://127.0.0.1:2019 (admin API bind, never exposed externally). */
  baseURL?: string;
  /** Server name used by postRoute when opts.server is absent. Default 'srv0'. */
  defaultServer?: string;
  /** Per-request timeout in ms. Default 5000. */
  timeoutMs?: number;
  /** Injectable fetch (defaults to globalThis.fetch — Node 22+). */
  fetch?: FetchLike;
}

export class CaddyUnreachableError extends Error {
  readonly url: string;
  readonly reason: 'network' | 'timeout';
  constructor(url: string, reason: 'network' | 'timeout', cause?: unknown) {
    super(`Caddy admin unreachable (${reason}) at ${url}`);
    this.name = 'CaddyUnreachableError';
    this.url = url;
    this.reason = reason;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

export class CaddyApiError extends Error {
  readonly url: string;
  readonly method: string;
  readonly status: number;
  readonly body: string;
  constructor(method: string, url: string, status: number, body: string) {
    super(
      `Caddy admin ${method} ${url} → ${status}${body ? `: ${truncate(body)}` : ''}`,
    );
    this.name = 'CaddyApiError';
    this.url = url;
    this.method = method;
    this.status = status;
    this.body = body;
  }
}

export class HttpCaddyAdminClient implements CaddyAdminClient {
  private readonly baseURL: string;
  private readonly defaultServer: string;
  private readonly timeoutMs: number;
  private readonly doFetch: FetchLike;

  constructor(opts: HttpCaddyAdminClientOptions = {}) {
    this.baseURL = (opts.baseURL ?? 'http://127.0.0.1:2019').replace(/\/+$/, '');
    this.defaultServer = opts.defaultServer ?? 'srv0';
    this.timeoutMs = opts.timeoutMs ?? 5_000;
    this.doFetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  async postRoute(
    route: CaddyRoute,
    opts: { server?: string } = {},
  ): Promise<{ routeId: string }> {
    if (typeof route['@id'] !== 'string' || route['@id'].length === 0) {
      throw new TypeError('CaddyAdminClient.postRoute: route must include @id');
    }
    const server = opts.server ?? this.defaultServer;
    const path = `/config/apps/http/servers/${encodeURIComponent(server)}/routes`;
    const res = await this.request('POST', path, route);
    await discardBody(res);
    return { routeId: route['@id'] };
  }

  async deleteRoute(routeId: string): Promise<void> {
    requireId(routeId);
    const path = `/id/${encodeURIComponent(routeId)}`;
    const res = await this.requestAllow404('DELETE', path);
    await discardBody(res);
  }

  async getRoute(routeId: string): Promise<CaddyRoute | null> {
    requireId(routeId);
    const path = `/id/${encodeURIComponent(routeId)}`;
    const res = await this.requestAllow404('GET', path);
    if (res.status === 404) {
      await discardBody(res);
      return null;
    }
    const body = await safeText(res);
    if (!body) return null;
    try {
      return JSON.parse(body) as CaddyRoute;
    } catch (err) {
      throw new CaddyApiError(
        'GET',
        `${this.baseURL}${path}`,
        res.status,
        `invalid JSON: ${describe(err)}`,
      );
    }
  }

  async listCertificates(): Promise<CaddyCertificate[]> {
    const path = `/config/apps/tls/certificates`;
    const res = await this.requestAllow404('GET', path);
    if (res.status === 404) {
      await discardBody(res);
      return [];
    }
    const body = await safeText(res);
    if (!body) return [];
    try {
      const parsed = JSON.parse(body) as unknown;
      return normalizeCertificates(parsed);
    } catch {
      // Treat unparseable Caddy response as "no certs"; slice 19 will harden.
      return [];
    }
  }

  async reloadConfig(config: unknown): Promise<void> {
    const res = await this.request('POST', '/load', config);
    await discardBody(res);
  }

  private async request(method: string, path: string, body?: unknown): Promise<Response> {
    const url = `${this.baseURL}${path}`;
    const res = await this.doFetchWithTimeout(method, url, body);
    if (!res.ok) {
      const text = await safeText(res);
      throw new CaddyApiError(method, url, res.status, text);
    }
    return res;
  }

  private async requestAllow404(method: string, path: string): Promise<Response> {
    const url = `${this.baseURL}${path}`;
    const res = await this.doFetchWithTimeout(method, url, undefined);
    if (res.status === 404) return res;
    if (!res.ok) {
      const text = await safeText(res);
      throw new CaddyApiError(method, url, res.status, text);
    }
    return res;
  }

  private async doFetchWithTimeout(
    method: string,
    url: string,
    body: unknown,
  ): Promise<Response> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    const init: RequestInit = {
      method,
      signal: ctl.signal,
    };
    if (body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    try {
      return await this.doFetch(url, init);
    } catch (err) {
      if (isAbort(err)) {
        throw new CaddyUnreachableError(url, 'timeout', err);
      }
      throw new CaddyUnreachableError(url, 'network', err);
    } finally {
      clearTimeout(timer);
    }
  }
}

function requireId(routeId: string): void {
  if (typeof routeId !== 'string' || routeId.length === 0) {
    throw new TypeError('CaddyAdminClient: routeId must be a non-empty string');
  }
}

function isAbort(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  ) {
    return true;
  }
  return false;
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}

async function discardBody(res: Response): Promise<void> {
  try {
    await res.text();
  } catch {
    /* ignore */
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function truncate(s: string, max = 200): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function normalizeCertificates(raw: unknown): CaddyCertificate[] {
  if (!Array.isArray(raw)) return [];
  const out: CaddyCertificate[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as Record<string, unknown>;
    const subjects = Array.isArray(e.subjects)
      ? e.subjects.filter((s): s is string => typeof s === 'string')
      : [];
    const notAfterRaw = e.notAfter ?? e.not_after ?? e.expires_at;
    let notAfter: Date | undefined;
    if (typeof notAfterRaw === 'string') {
      const d = new Date(notAfterRaw);
      if (!Number.isNaN(d.getTime())) notAfter = d;
    } else if (notAfterRaw instanceof Date && !Number.isNaN(notAfterRaw.getTime())) {
      notAfter = notAfterRaw;
    }
    if (subjects.length === 0 || !notAfter) continue;
    const issuer = typeof e.issuer === 'string' ? e.issuer : undefined;
    out.push(issuer !== undefined ? { subjects, notAfter, issuer } : { subjects, notAfter });
  }
  return out;
}
