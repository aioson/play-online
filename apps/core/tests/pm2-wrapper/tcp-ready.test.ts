import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

import { waitUntilReady } from '../../src/pm2-wrapper/tcp-ready.js';

const SERVERS: net.Server[] = [];

afterEach(async () => {
  await Promise.all(
    SERVERS.splice(0).map(
      (s) => new Promise<void>((resolve) => s.close(() => resolve())),
    ),
  );
});

function openServer(): Promise<{ server: net.Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => socket.end());
    server.once('error', reject);
    server.once('listening', () => {
      SERVERS.push(server);
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, port });
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.once('listening', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

describe('waitUntilReady', () => {
  it('returns true when a listener is already accepting', async () => {
    const { port } = await openServer();
    const ready = await waitUntilReady(port, { timeoutMs: 2000, intervalMs: 50 });
    expect(ready).toBe(true);
  });

  it('returns false when nothing ever binds before timeout', async () => {
    const port = await reservePort(); // freed; nobody re-listens
    const ready = await waitUntilReady(port, {
      timeoutMs: 400,
      intervalMs: 50,
      connectTimeoutMs: 100,
    });
    expect(ready).toBe(false);
  });

  it('returns true once a listener appears mid-wait', async () => {
    const port = await reservePort();

    const readyPromise = waitUntilReady(port, {
      timeoutMs: 3000,
      intervalMs: 50,
      connectTimeoutMs: 200,
    });

    setTimeout(async () => {
      const server = net.createServer((socket) => socket.end());
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.once('listening', () => resolve());
        server.listen({ host: '127.0.0.1', port });
      });
      SERVERS.push(server);
    }, 300);

    expect(await readyPromise).toBe(true);
  });
});
