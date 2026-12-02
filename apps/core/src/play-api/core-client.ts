import type { PlayDesktopStatus, PlayResult } from '../api/routers/play-desktop.js';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api) — the Play API calls the core
// over its tRPC on the loopback, exactly the way the panel does
// (`apps/panel/lib/internal-api.ts`): `x-internal-auth` with the installation's
// shared secret, the procedure in the path; a query's input in the query
// string, a mutation's in the JSON body.

export class CoreUnavailableError extends Error {}

export interface PlayCoreClient {
  status(): Promise<PlayDesktopStatus>;
  downloadCopy(token: string, signal?: AbortSignal): Promise<Response>;
  /** A Phase 2 procedure: its result carries the §6 code of a refusal. */
  call<T>(procedure: string, input: unknown, kind: 'query' | 'mutation'): Promise<PlayResult<T>>;
}

export class HttpPlayCoreClient implements PlayCoreClient {
  constructor(
    private readonly opts: {
      baseUrl: string;
      sharedSecret: string;
      fetch?: typeof fetch;
      timeoutMs?: number;
    },
  ) {}

  status(): Promise<PlayDesktopStatus> {
    return this.request<PlayDesktopStatus>('playDesktop.status', undefined, 'query');
  }

  call<T>(procedure: string, input: unknown, kind: 'query' | 'mutation'): Promise<PlayResult<T>> {
    return this.request<PlayResult<T>>(`playDesktop.${procedure}`, input, kind);
  }

  async downloadCopy(token: string, signal?: AbortSignal): Promise<Response> {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new CoreUnavailableError('invalid core download grant');
    try {
      return await (this.opts.fetch ?? fetch)(`${this.opts.baseUrl}/copies/${token}`, {
        headers: { 'x-internal-auth': this.opts.sharedSecret }, redirect: 'error', signal,
      });
    } catch {
      throw new CoreUnavailableError('core download unavailable');
    }
  }

  private async request<T>(procedure: string, input: unknown, kind: 'query' | 'mutation'): Promise<T> {
    const fetcher = this.opts.fetch ?? fetch;
    const query = kind === 'query' && input !== undefined ? `?input=${encodeURIComponent(JSON.stringify(input))}` : '';
    let response: Response;
    try {
      response = await fetcher(`${this.opts.baseUrl}/trpc/${procedure}${query}`, {
        method: kind === 'mutation' ? 'POST' : 'GET',
        headers: {
          'x-internal-auth': this.opts.sharedSecret,
          ...(kind === 'mutation' ? { 'content-type': 'application/json' } : {}),
        },
        ...(kind === 'mutation' ? { body: JSON.stringify(input ?? null) } : {}),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 60_000),
      });
    } catch (err) {
      throw new CoreUnavailableError(`core unreachable: ${err instanceof Error ? err.message : String(err)}`);
    }
    const body = (await response.json().catch(() => null)) as { result?: { data?: T }; error?: { message?: string } } | null;
    if (!response.ok || !body?.result || body.result.data === undefined) {
      throw new CoreUnavailableError(`core answered ${response.status} to ${procedure}${body?.error?.message ? `: ${body.error.message}` : ''}`);
    }
    return body.result.data;
  }
}
