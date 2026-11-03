import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AppRouteCaller, appRouteProblem, resolveAppTarget } from '../../src/background/app-route-caller.js';
import type { RunExecutionContext } from '../../src/background/engine.js';
import type { RunRecord, ScheduleRecord } from '../../src/background/run-store.js';

// The scheduled call to an app's route (CAP-pv-app-schedules): 2xx succeeds,
// 4xx / 5xx / no answer fail with the code or the error in the output
// (AC-pv-28); a redirect to the core or to another host and a route or port
// that would reach another local service are refused with no request reaching
// the target (AC-pv-31, RULE-pv-02); the call never reaches another app's port
// (AC-pv-46). Real HTTP servers on 127.0.0.1 play the app and the "core".

const SECRET = `pbs1.bg-probe.${'s'.repeat(43)}`;
const ANY_PORT = { start: 1, end: 65_535 };

interface Hit {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
}

interface TestServer {
  server: Server;
  port: number;
  hits: Hit[];
}

type Handler = (url: string, res: import('node:http').ServerResponse) => void;

async function listen(handler: Handler): Promise<TestServer> {
  const hits: Hit[] = [];
  const server = createServer((req, res) => {
    hits.push({ method: req.method, url: req.url, headers: req.headers });
    handler(req.url ?? '/', res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: (server.address() as AddressInfo).port, hits };
}

async function close(s: TestServer | undefined): Promise<void> {
  if (!s) return;
  s.server.closeAllConnections();
  await new Promise<void>((resolve) => s.server.close(() => resolve()));
}

let app: TestServer;
let core: TestServer;
let other: TestServer;

function caller(opts: { port?: number | null; reserved?: number[]; secret?: string | null; maxBodyBytes?: number } = {}) {
  return new AppRouteCaller({
    resolvePort: async () => (opts.port === undefined ? app.port : opts.port),
    secrets: { read: async () => (opts.secret === undefined ? SECRET : opts.secret) },
    reservedPorts: opts.reserved ?? [core.port],
    portRange: ANY_PORT,
    ...(opts.maxBodyBytes ? { maxBodyBytes: opts.maxBodyBytes } : {}),
  });
}

function call(route: string, extra: { method?: string } = {}) {
  return {
    appId: '7',
    appSlug: 'bg-probe',
    route,
    method: extra.method ?? 'POST',
    runId: '42',
    scheduledFor: new Date('2026-10-01T12:00:00Z'),
    attempt: 2,
  };
}

beforeEach(async () => {
  core = await listen((_url, res) => res.end('core'));
  other = await listen((_url, res) => res.end('other app'));
  app = await listen((url, res) => {
    if (url === '/tick') return res.end('ok tick');
    if (url === '/falha') {
      res.statusCode = 500;
      return res.end('boom');
    }
    if (url === '/proibido') {
      res.statusCode = 403;
      return res.end('no secret');
    }
    if (url === '/redireciona') {
      res.statusCode = 302;
      res.setHeader('location', `http://127.0.0.1:${core.port}/trpc/apps.list`);
      return res.end();
    }
    if (url === '/fora') {
      res.statusCode = 301;
      res.setHeader('location', 'http://example.invalid/steal');
      return res.end();
    }
    if (url === '/eco') return res.end(`token=${SECRET}`);
    if (url === '/grande') return res.end('x'.repeat(5000));
    res.statusCode = 404;
    res.end('not found');
  });
});

afterEach(async () => {
  await close(app);
  await close(core);
  await close(other);
});

describe('AppRouteCaller.call — outcome (AC-pv-28)', () => {
  it('2xx succeeds with the Bearer secret and the run headers', async () => {
    const result = await caller().call(call('/tick'));
    expect(result).toMatchObject({ ok: true, httpStatus: 200, output: 'HTTP 200\nok tick' });
    expect(app.hits).toHaveLength(1);
    expect(app.hits[0]).toMatchObject({ method: 'POST', url: '/tick' });
    expect(app.hits[0]!.headers.authorization).toBe(`Bearer ${SECRET}`);
    expect(app.hits[0]!.headers['x-play-run-id']).toBe('42');
    expect(app.hits[0]!.headers['x-play-scheduled-for']).toBe('2026-10-01T12:00:00.000Z');
    expect(app.hits[0]!.headers['x-play-attempt']).toBe('2');
  });

  it('GET is honored', async () => {
    const result = await caller().call(call('/tick', { method: 'GET' }));
    expect(result.ok).toBe(true);
    expect(app.hits[0]!.method).toBe('GET');
  });

  it('5xx fails with the code and the body in the output', async () => {
    const result = await caller().call(call('/falha'));
    expect(result).toMatchObject({ ok: false, httpStatus: 500, failureReason: 'error' });
    expect(result.output).toBe('HTTP 500\nboom');
  });

  it('4xx fails with the code in the output', async () => {
    const result = await caller().call(call('/proibido'));
    expect(result).toMatchObject({ ok: false, httpStatus: 403, failureReason: 'error' });
    expect(result.output).toContain('HTTP 403');
  });

  it('no answer fails with the error in the output', async () => {
    const port = app.port;
    await close(app);
    const result = await caller({ port }).call(call('/tick'));
    expect(result).toMatchObject({ ok: false, httpStatus: null, failureReason: 'error' });
    expect(result.output).toMatch(/^Sem resposta do app: /);
    expect(result.output).toMatch(/ECONNREFUSED/);
    app = await listen((_u, res) => res.end());
  });

  it('caps the body kept in the output', async () => {
    const result = await caller({ maxBodyBytes: 100 }).call(call('/grande'));
    expect(result.ok).toBe(true);
    expect(result.outputTruncated).toBe(true);
    expect(result.output).toBe(`HTTP 200\n${'x'.repeat(100)}`);
  });

  it('never writes the secret to the output, even when the app echoes it', async () => {
    const result = await caller().call(call('/eco'));
    expect(result.output).not.toContain(SECRET);
    expect(result.output).toContain('[segredo omitido]');
  });

  it('does not call when the app has no secret in its .env', async () => {
    const result = await caller({ secret: null }).call(call('/tick'));
    expect(result).toMatchObject({ ok: false, failureReason: 'error' });
    expect(result.output).toContain('PLAY_BACKGROUND_SECRET');
    expect(app.hits).toHaveLength(0);
  });
});

describe('AppRouteCaller.call — local services out of reach (AC-pv-31, RULE-pv-02)', () => {
  it('AC-pv-31: a redirect to the core is refused and nothing reaches the core', async () => {
    const result = await caller().call(call('/redireciona'));
    expect(result).toMatchObject({ ok: false, httpStatus: 302, failureReason: 'redirect_refused' });
    expect(result.output).toContain('Redirecionamento recusado: HTTP 302');
    expect(core.hits).toHaveLength(0);
  });

  it('AC-pv-31: a redirect to another host is refused', async () => {
    const result = await caller().call(call('/fora'));
    expect(result).toMatchObject({ ok: false, httpStatus: 301, failureReason: 'redirect_refused' });
    expect(result.output).toContain('example.invalid');
  });

  it('AC-pv-31: a //host route is refused before any request', async () => {
    const result = await caller().call(call(`//127.0.0.1:${core.port}/trpc`));
    expect(result).toMatchObject({ ok: false, failureReason: 'target_refused' });
    expect(result.output).toContain('"//"');
    expect(core.hits).toHaveLength(0);
    expect(app.hits).toHaveLength(0);
  });

  it('AC-pv-31: a port equal to the core is refused before any request', async () => {
    const result = await caller({ port: core.port }).call(call('/tick'));
    expect(result).toMatchObject({ ok: false, failureReason: 'target_refused' });
    expect(result.output).toContain(`porta ${core.port}`);
    expect(core.hits).toHaveLength(0);
  });

  it('AC-pv-31: a port outside the app pool is refused (Caddy admin 2019, core 5181)', () => {
    expect(resolveAppTarget(2019, '/tick', { reservedPorts: [] })).toMatchObject({ ok: false });
    expect(resolveAppTarget(5181, '/tick', { reservedPorts: [] })).toMatchObject({ ok: false });
    expect(resolveAppTarget(3300, '/tick', { reservedPorts: [] })).toMatchObject({ ok: true });
    expect(resolveAppTarget(3300, '/tick', { reservedPorts: [3300] })).toMatchObject({ ok: false });
    expect(resolveAppTarget(null, '/tick', { reservedPorts: [] })).toMatchObject({ ok: false });
  });

  it('a method other than POST or GET is refused', async () => {
    const result = await caller().call(call('/tick', { method: 'DELETE' }));
    expect(result).toMatchObject({ ok: false, failureReason: 'target_refused' });
    expect(app.hits).toHaveLength(0);
  });
});

describe('appRouteProblem', () => {
  it('accepts plain local paths', () => {
    expect(appRouteProblem('/api/tick')).toBeNull();
    expect(appRouteProblem('/api/tick?x=1')).toBeNull();
  });

  it('refuses everything that could leave the app', () => {
    for (const route of ['', 'tick', 'http://evil/', '//evil', '/\\evil', '/a b', '/a\nb', `/${'a'.repeat(512)}`]) {
      expect(appRouteProblem(route), route).not.toBeNull();
    }
    expect(appRouteProblem(null)).not.toBeNull();
  });
});

describe('AppRouteCaller.executor — isolation between apps (AC-pv-46)', () => {
  function ctx(run: Partial<RunRecord>, schedule: Partial<ScheduleRecord> | null): RunExecutionContext {
    return {
      run: { id: '42', appId: '7', appSlug: 'bg-probe', scheduledFor: new Date('2026-10-01T12:00:00Z'), ...run } as RunRecord,
      schedule: schedule
        ? ({ id: '1', appId: '7', origin: 'app', route: '/tick', method: 'POST', ...schedule } as ScheduleRecord)
        : null,
      attempt: 1,
      signal: new AbortController().signal,
    };
  }

  it("calls the run's own app port with the schedule route", async () => {
    const ports = new Map([
      ['7', app.port],
      ['8', other.port],
    ]);
    const exec = new AppRouteCaller({
      resolvePort: async (id) => ports.get(id) ?? null,
      secrets: { read: async () => SECRET },
      reservedPorts: [core.port],
      portRange: ANY_PORT,
    }).executor();
    const result = await exec(ctx({}, {}));
    expect(result.ok).toBe(true);
    expect(app.hits).toHaveLength(1);
    expect(other.hits).toHaveLength(0);
  });

  it("refuses a schedule of another app and nothing reaches the other app's port", async () => {
    const exec = new AppRouteCaller({
      resolvePort: async (id) => (id === '8' ? other.port : app.port),
      secrets: { read: async () => SECRET },
      reservedPorts: [core.port],
      portRange: ANY_PORT,
    }).executor();
    const result = await exec(ctx({}, { appId: '8' }));
    expect(result).toMatchObject({ ok: false, failureReason: 'target_refused' });
    expect(other.hits).toHaveLength(0);
    expect(app.hits).toHaveLength(0);
  });

  it('fails without calling when the schedule is gone or not an app schedule', async () => {
    const exec = caller().executor();
    expect((await exec(ctx({}, null))).ok).toBe(false);
    expect(await exec(ctx({}, { origin: 'system' }))).toMatchObject({ ok: false, failureReason: 'target_refused' });
    expect(app.hits).toHaveLength(0);
  });
});
