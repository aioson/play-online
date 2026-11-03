// play-vivo (CAP-pv-heartbeat, IF-pv-01) — `play-online heartbeat`.
//
// AC-pv-01: the systemd timer's beat reaches the core's `background.beat` with
//   the shared secret in the `x-internal-auth` header — never in the argv,
//   where `ps` would show it.
// AC-pv-05: with the core down, the missed beat is recorded with its reason
//   (`core_unreachable`) and the command fails.
//
// A real HTTP server on 127.0.0.1 stands in for the core.

import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it } from 'vitest';

import Heartbeat, { sendHeartbeat, type UnreachableBeat } from '../../src/cli/commands/heartbeat.js';

const SECRET = 's3cr3t-internal-api-secret-0123456789';

interface Received {
  url: string | undefined;
  method: string | undefined;
  headers: IncomingHttpHeaders;
  body: string;
}

let server: Server | null = null;

afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = null;
});

async function fakeCore(answer: (req: Received) => { status: number; body: unknown }) {
  const received: Received[] = [];
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const entry = { url: req.url, method: req.method, headers: req.headers, body };
      received.push(entry);
      const { status, body: payload } = answer(entry);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return { port, received };
}

/** A loopback port nobody listens on. */
async function closedPort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', () => resolve()));
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

const config = (port: number) => ({ internalApiPort: port, internalApiSecret: SECRET, databaseUrl: 'mysql://unused' });

describe('play-online heartbeat (IF-pv-01)', () => {
  it('posts the beat to background.beat with the secret in the header, not in the argv (AC-pv-01)', async () => {
    const { port, received } = await fakeCore(() => ({
      status: 200,
      body: { result: { data: { beatId: '9', at: '2026-10-01T12:00:00.000Z', coreMs: 7, due: 2, recovered: 1, skipped: 0 } } },
    }));

    const result = await sendHeartbeat({
      config: config(port),
      source: 'system',
      recordUnreachable: async () => {
        throw new Error('must not record a beat the core answered');
      },
    });

    expect(result).toEqual({ ok: true, at: '2026-10-01T12:00:00.000Z', coreMs: 7, due: 2, recovered: 1, skipped: 0 });
    expect(received).toHaveLength(1);
    expect(received[0]!.method).toBe('POST');
    expect(received[0]!.url).toBe('/trpc/background.beat');
    expect(received[0]!.headers['x-internal-auth']).toBe(SECRET);
    expect(JSON.parse(received[0]!.body)).toEqual({ source: 'system' });
    expect(received[0]!.url).not.toContain(SECRET);
    expect(received[0]!.body).not.toContain(SECRET);
  });

  it('sends the operator source of a hosted installation', async () => {
    const { port, received } = await fakeCore(() => ({
      status: 200,
      body: { result: { data: { at: '2026-10-01T12:00:00.000Z', coreMs: 1, due: 0, recovered: 0, skipped: 0 } } },
    }));
    await sendHeartbeat({ config: config(port), source: 'operator' });
    expect(JSON.parse(received[0]!.body)).toEqual({ source: 'operator' });
  });

  it('records core_unreachable and fails when the core does not answer (AC-pv-05)', async () => {
    const port = await closedPort();
    const recorded: UnreachableBeat[] = [];
    const when = new Date('2026-10-01T12:03:00Z');

    const result = await sendHeartbeat({
      config: config(port),
      source: 'system',
      now: () => when,
      recordUnreachable: async (beat) => {
        recorded.push(beat);
      },
    });

    expect(result).toMatchObject({ ok: false, reason: 'core_unreachable', recorded: true });
    expect(recorded).toEqual([{ source: 'system', receivedAt: when, reason: 'core_unreachable' }]);
  });

  it('reports a refused beat (wrong secret) without recording it as unreachable', async () => {
    const { port } = await fakeCore(() => ({
      status: 401,
      body: { error: { message: 'missing or invalid X-Internal-Auth header' } },
    }));
    const recorded: UnreachableBeat[] = [];
    const result = await sendHeartbeat({
      config: config(port),
      source: 'system',
      recordUnreachable: async (beat) => {
        recorded.push(beat);
      },
    });
    expect(result).toMatchObject({ ok: false, reason: 'core_error', message: 'missing or invalid X-Internal-Auth header' });
    expect(recorded).toEqual([]);
  });

  it('declares only system and operator as sources, system by default, and no secret flag', () => {
    const source = Heartbeat.flags.source as unknown as { options: string[]; default: string };
    expect(source.options).toEqual(['system', 'operator']);
    expect(source.default).toBe('system');
    expect(Object.keys(Heartbeat.flags).some((flag) => /secret|token|auth/i.test(flag))).toBe(false);
  });
});
