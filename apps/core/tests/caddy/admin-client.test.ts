import { describe, expect, it } from 'vitest';
import {
  CaddyApiError,
  CaddyUnreachableError,
  HttpCaddyAdminClient,
  type FetchLike,
} from '../../src/caddy/index.js';
import type { CaddyRoute } from '../../src/caddy/types.js';

interface RecordedCall {
  url: string;
  method: string;
  body?: unknown;
  contentType?: string;
}

interface MockOptions {
  status?: number;
  body?: string;
  throwOnRequest?: unknown;
  /**
   * If set, the mock awaits this signal before resolving so the caller can
   * assert abort/timeout semantics by aborting the request.
   */
  blockUntilAbort?: boolean;
}

function makeFetch(opts: MockOptions): {
  fetch: FetchLike;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const fetch: FetchLike = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = (init?.headers as Record<string, string> | undefined) ?? {};
    const contentType = headers['content-type'] ?? headers['Content-Type'];
    let body: unknown;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url, method, body, contentType });

    if (opts.throwOnRequest !== undefined) {
      throw opts.throwOnRequest;
    }

    if (opts.blockUntilAbort) {
      await new Promise<void>((_, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        if (signal.aborted) {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
          return;
        }
        signal.addEventListener(
          'abort',
          () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          },
          { once: true },
        );
      });
    }

    return new Response(opts.body ?? '', { status: opts.status ?? 200 });
  };
  return { fetch, calls };
}

function makeClient(opts: MockOptions, clientOpts: { timeoutMs?: number } = {}) {
  const { fetch, calls } = makeFetch(opts);
  const client = new HttpCaddyAdminClient({
    fetch,
    timeoutMs: clientOpts.timeoutMs ?? 5_000,
  });
  return { client, calls };
}

const SAMPLE_ROUTE: CaddyRoute = {
  '@id': 'play-online-demo-route',
  match: [{ host: ['demo.example.com'] }],
  handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:3300' }] }],
  terminal: true,
};

describe('HttpCaddyAdminClient.postRoute', () => {
  it('POSTs to the default server routes path and returns the @id as routeId', async () => {
    const { client, calls } = makeClient({ status: 200, body: '' });
    const result = await client.postRoute(SAMPLE_ROUTE);
    expect(result).toEqual({ routeId: 'play-online-demo-route' });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe(
      'http://127.0.0.1:2019/config/apps/http/servers/srv0/routes',
    );
    expect(calls[0].contentType).toBe('application/json');
    expect(calls[0].body).toEqual(SAMPLE_ROUTE);
  });

  it('honors a custom server name', async () => {
    const { client, calls } = makeClient({ status: 200, body: '' });
    await client.postRoute(SAMPLE_ROUTE, { server: 'aioson' });
    expect(calls[0].url).toBe(
      'http://127.0.0.1:2019/config/apps/http/servers/aioson/routes',
    );
  });

  it('rejects routes missing @id', async () => {
    const { client } = makeClient({ status: 200 });
    const invalid = { handle: [] } as unknown as CaddyRoute;
    await expect(client.postRoute(invalid)).rejects.toBeInstanceOf(TypeError);
  });

  it('surfaces 4xx as CaddyApiError with status + body', async () => {
    const { client } = makeClient({ status: 400, body: '{"error":"bad route"}' });
    await expect(client.postRoute(SAMPLE_ROUTE)).rejects.toMatchObject({
      name: 'CaddyApiError',
      status: 400,
      method: 'POST',
      body: '{"error":"bad route"}',
    });
  });

  it('surfaces 5xx as CaddyApiError', async () => {
    const { client } = makeClient({ status: 503, body: 'caddy is reloading' });
    const err = await client
      .postRoute(SAMPLE_ROUTE)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CaddyApiError);
    expect((err as CaddyApiError).status).toBe(503);
  });

  it('wraps network errors as CaddyUnreachableError(reason=network)', async () => {
    const { client } = makeClient({ throwOnRequest: new Error('ECONNREFUSED') });
    const err = await client
      .postRoute(SAMPLE_ROUTE)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CaddyUnreachableError);
    expect((err as CaddyUnreachableError).reason).toBe('network');
  });

  it('wraps abort as CaddyUnreachableError(reason=timeout)', async () => {
    const { client } = makeClient({ blockUntilAbort: true }, { timeoutMs: 30 });
    const err = await client
      .postRoute(SAMPLE_ROUTE)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CaddyUnreachableError);
    expect((err as CaddyUnreachableError).reason).toBe('timeout');
  });
});

describe('HttpCaddyAdminClient.deleteRoute', () => {
  it('DELETEs /id/<routeId> and resolves on 200', async () => {
    const { client, calls } = makeClient({ status: 200, body: '' });
    await client.deleteRoute('play-online-demo-route');
    expect(calls[0]).toMatchObject({
      method: 'DELETE',
      url: 'http://127.0.0.1:2019/id/play-online-demo-route',
    });
  });

  it('treats 404 as idempotent success', async () => {
    const { client } = makeClient({ status: 404, body: 'unknown' });
    await expect(client.deleteRoute('missing')).resolves.toBeUndefined();
  });

  it('rejects empty routeId', async () => {
    const { client } = makeClient({ status: 200 });
    await expect(client.deleteRoute('')).rejects.toBeInstanceOf(TypeError);
  });

  it('percent-encodes routeId', async () => {
    const { client, calls } = makeClient({ status: 200 });
    await client.deleteRoute('id with space/and-slash');
    expect(calls[0].url).toBe(
      'http://127.0.0.1:2019/id/id%20with%20space%2Fand-slash',
    );
  });
});

describe('HttpCaddyAdminClient.getRoute', () => {
  it('parses JSON body into CaddyRoute', async () => {
    const { client } = makeClient({
      status: 200,
      body: JSON.stringify(SAMPLE_ROUTE),
    });
    const route = await client.getRoute('play-online-demo-route');
    expect(route).toEqual(SAMPLE_ROUTE);
  });

  it('returns null on 404', async () => {
    const { client } = makeClient({ status: 404, body: '' });
    expect(await client.getRoute('missing')).toBeNull();
  });

  it('returns null when body is empty (route absent)', async () => {
    const { client } = makeClient({ status: 200, body: '' });
    expect(await client.getRoute('any')).toBeNull();
  });

  it('throws CaddyApiError when body is not parseable JSON', async () => {
    const { client } = makeClient({ status: 200, body: 'not-json' });
    await expect(client.getRoute('any')).rejects.toBeInstanceOf(CaddyApiError);
  });
});

describe('HttpCaddyAdminClient.listCertificates', () => {
  it('normalizes Caddy cert entries (subjects + notAfter + optional issuer)', async () => {
    const raw = JSON.stringify([
      {
        subjects: ['demo.example.com'],
        not_after: '2027-01-01T00:00:00.000Z',
        issuer: "Let's Encrypt",
      },
      {
        subjects: ['legacy.example.com'],
        notAfter: '2026-12-01T00:00:00.000Z',
      },
      // Discarded — missing subjects.
      { not_after: '2027-01-01T00:00:00.000Z' },
      // Discarded — invalid notAfter.
      { subjects: ['bad.example.com'], not_after: 'never' },
    ]);
    const { client } = makeClient({ status: 200, body: raw });
    const certs = await client.listCertificates();
    expect(certs).toHaveLength(2);
    expect(certs[0]).toMatchObject({
      subjects: ['demo.example.com'],
      issuer: "Let's Encrypt",
    });
    expect(certs[0].notAfter.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(certs[1].subjects).toEqual(['legacy.example.com']);
    expect(certs[1].issuer).toBeUndefined();
  });

  it('returns [] when Caddy responds 404 (tls app not configured)', async () => {
    const { client } = makeClient({ status: 404, body: '' });
    expect(await client.listCertificates()).toEqual([]);
  });

  it('returns [] for unparseable response without throwing', async () => {
    const { client } = makeClient({ status: 200, body: '{not-json' });
    expect(await client.listCertificates()).toEqual([]);
  });
});

describe('HttpCaddyAdminClient.reloadConfig', () => {
  it('POSTs the config to /load with application/json', async () => {
    const config = { apps: { http: { servers: { srv0: {} } } } };
    const { client, calls } = makeClient({ status: 200, body: '' });
    await client.reloadConfig(config);
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: 'http://127.0.0.1:2019/load',
      contentType: 'application/json',
      body: config,
    });
  });

  it('surfaces 5xx from /load as CaddyApiError', async () => {
    const { client } = makeClient({ status: 500, body: 'broken' });
    await expect(client.reloadConfig({})).rejects.toBeInstanceOf(CaddyApiError);
  });
});

describe('HttpCaddyAdminClient — baseURL handling', () => {
  it('strips a trailing slash from baseURL', async () => {
    const { fetch, calls } = makeFetch({ status: 200, body: '' });
    const client = new HttpCaddyAdminClient({
      baseURL: 'http://10.0.0.1:2019/',
      fetch,
    });
    await client.reloadConfig({});
    expect(calls[0].url).toBe('http://10.0.0.1:2019/load');
  });
});
