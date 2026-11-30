import { describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  CADDY_ADMIN_TIMEOUT_MS,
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

it('AC-CRP-03: owner route management uses the Unix socket and never TCP', async () => {
  const socketPath = process.platform === 'win32' ? `\\\\.\\pipe\\caddy-${randomUUID()}` : join(tmpdir(), `caddy-${randomUUID()}.sock`);
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    if (req.headers.host !== '127.0.0.1') { res.statusCode = 403; res.end('host not allowed'); return; }
    res.end('{"@id":"route-1","handle":[]}');
  });
  await new Promise<void>((done) => server.listen(socketPath, done));
  try {
    const client = new HttpCaddyAdminClient({ baseURL: `unix://${socketPath}` });
    await expect(client.getRoute('route-1')).resolves.toMatchObject({ '@id': 'route-1' });
    await client.deleteRoute('route-1');
    expect(requests).toEqual(['GET /id/route-1', 'DELETE /id/route-1']);
  } finally { await new Promise<void>((done) => server.close(() => done())); }
});

it('AC-CRP-03: a fresh empty Caddy router accepts its first owner route', async () => {
  const calls: string[] = [];
  const client = new HttpCaddyAdminClient({ fetch: async (url, init) => {
    calls.push(`${init?.method} ${url}`);
    return calls.length === 1
      ? new Response('{"error":"array index out of bounds: 0"}', { status: 500 })
      : new Response('{}');
  } });
  await expect(client.postRoute({ '@id': 'first', handle: [] })).resolves.toEqual({ routeId: 'first' });
  expect(calls).toEqual(['PUT http://127.0.0.1/config/apps/http/servers/srv0/routes/0', 'POST http://127.0.0.1/config/apps/http/servers/srv0/routes']);
});

it('waits out a Caddy that a build pushed into swap: 6 s is inside the default timeout, 11 s is not', async () => {
  vi.useFakeTimers();
  try {
    const slow = (ms: number) => new HttpCaddyAdminClient({ fetch: (_url, init) => new Promise<Response>((done, fail) => {
      const timer = setTimeout(() => done(new Response('{}')), ms);
      init?.signal?.addEventListener('abort', () => { clearTimeout(timer); fail(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
    }) });
    const answered = slow(6_000).postRoute({ '@id': 'swapped', handle: [] });
    await vi.advanceTimersByTimeAsync(6_000);
    await expect(answered).resolves.toEqual({ routeId: 'swapped' });
    const gaveUp = slow(11_000).postRoute({ '@id': 'swapped', handle: [] }).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(CADDY_ADMIN_TIMEOUT_MS);
    expect(await gaveUp).toBeInstanceOf(CaddyUnreachableError);
  } finally { vi.useRealTimers(); }
});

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
    baseURL: 'http://127.0.0.1:2019',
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
  it('inserts at index 0 of the default server route list and returns the @id', async () => {
    const { client, calls } = makeClient({ status: 200, body: '' });
    const result = await client.postRoute(SAMPLE_ROUTE);
    expect(result).toEqual({ routeId: 'play-online-demo-route' });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('PUT');
    expect(calls[0].url).toBe(
      'http://127.0.0.1:2019/config/apps/http/servers/srv0/routes/0',
    );
    expect(calls[0].contentType).toBe('application/json');
    expect(calls[0].body).toEqual(SAMPLE_ROUTE);
  });

  // QA-FINDING-08 regression. Appending (POST to `.../routes`) put every app
  // route behind the `*.<domain>` catch-all that install.sh publishes last, so
  // the catch-all answered the app's own hostname and `<slug>.<domain>` never
  // reached the app.
  it('never appends to the route collection — an appended route sits behind the catch-all', async () => {
    const { client, calls } = makeClient({ status: 200, body: '' });
    await client.postRoute(SAMPLE_ROUTE);
    expect(calls[0].method).not.toBe('POST');
    expect(calls[0].url).not.toMatch(/\/routes$/);
  });

  it('honors a custom server name', async () => {
    const { client, calls } = makeClient({ status: 200, body: '' });
    await client.postRoute(SAMPLE_ROUTE, { server: 'aioson' });
    expect(calls[0].url).toBe(
      'http://127.0.0.1:2019/config/apps/http/servers/aioson/routes/0',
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
      method: 'PUT',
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

  // QA-FINDING-07 regression. A freshly installed VPS has no `certificates`
  // key under the tls app at all, so Caddy rejects the traversal with 400
  // instead of the 404 this client anticipated — and every cert-state reader
  // (CertJobScheduler probe, CertWatcher reconcile) threw on a brand new host.
  it('returns [] when Caddy rejects the traversal with 400 (no certs on a fresh VPS)', async () => {
    const { client } = makeClient({
      status: 400,
      body: '{"error":"invalid traversal path at: config/apps/tls/certificates"}',
    });
    expect(await client.listCertificates()).toEqual([]);
  });

  // The other shape a real Caddy returns for "no certificates": when the tls
  // app *is* configured but carries no `certificates` key, the traversal
  // succeeds and the body is the JSON literal `null`, HTTP 200. Verified
  // against caddy:2-alpine while reproducing QA-FINDING-07.
  it('returns [] when Caddy answers 200 with a null body (tls app present, no certs key)', async () => {
    const { client } = makeClient({ status: 200, body: 'null' });
    expect(await client.listCertificates()).toEqual([]);
  });

  it('matches the traversal error regardless of case or surrounding text', async () => {
    const { client } = makeClient({
      status: 400,
      body: 'Invalid Traversal Path at: config/apps/tls/certificates',
    });
    expect(await client.listCertificates()).toEqual([]);
  });

  it('still throws on any other 400 — a real misuse stays loud', async () => {
    const { client } = makeClient({ status: 400, body: '{"error":"malformed request"}' });
    await expect(client.listCertificates()).rejects.toMatchObject({
      name: 'CaddyApiError',
      status: 400,
    });
  });

  it('still throws on 500 — an unhealthy admin is not "no certificates"', async () => {
    const { client } = makeClient({ status: 500, body: 'internal error' });
    await expect(client.listCertificates()).rejects.toMatchObject({
      name: 'CaddyApiError',
      status: 500,
    });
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
