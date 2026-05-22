import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';

import { probeHealth } from '../../src/lifecycle/healthcheck.js';

const SERVERS: http.Server[] = [];

afterEach(async () => {
  await Promise.all(
    SERVERS.splice(0).map(
      (s) => new Promise<void>((resolve) => s.close(() => resolve())),
    ),
  );
});

function openHttp(handler: http.RequestListener): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', reject);
    server.once('listening', () => {
      SERVERS.push(server);
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve(port);
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.once('error', reject);
    server.once('listening', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

describe('probeHealth', () => {
  it('returns healthy on first 2xx response', async () => {
    const port = await openHttp((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    });
    const result = await probeHealth(port, {
      timeoutMs: 2000,
      intervalMs: 100,
      perAttemptTimeoutMs: 500,
    });
    expect(result.healthy).toBe(true);
    expect(result.lastStatus).toBe(200);
    expect(result.attempts).toBeGreaterThanOrEqual(1);
  });

  it('keeps retrying on non-2xx until timeout', async () => {
    const port = await openHttp((_req, res) => {
      res.writeHead(500);
      res.end('boom');
    });
    const result = await probeHealth(port, {
      timeoutMs: 400,
      intervalMs: 100,
      perAttemptTimeoutMs: 200,
    });
    expect(result.healthy).toBe(false);
    expect(result.lastStatus).toBe(500);
    expect(result.attempts).toBeGreaterThan(1);
  });

  it('returns unhealthy when nothing ever answers', async () => {
    const port = await reservePort(); // nobody re-binds
    const result = await probeHealth(port, {
      timeoutMs: 400,
      intervalMs: 100,
      perAttemptTimeoutMs: 150,
    });
    expect(result.healthy).toBe(false);
    expect(result.lastStatus).toBeUndefined();
    expect(result.lastError).toBeDefined();
  });

  it('uses configurable path', async () => {
    const seen: string[] = [];
    const port = await openHttp((req, res) => {
      seen.push(req.url ?? '');
      res.writeHead(200);
      res.end();
    });
    await probeHealth(port, { path: '/status', timeoutMs: 1000 });
    expect(seen).toContain('/status');
  });
});
