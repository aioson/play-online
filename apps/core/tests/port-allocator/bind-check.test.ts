import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

import { isPortFree } from '../../src/port-allocator/bind-check.js';

const HOLDERS: net.Server[] = [];

afterEach(async () => {
  await Promise.all(
    HOLDERS.splice(0).map(
      (s) => new Promise<void>((resolve) => s.close(() => resolve())),
    ),
  );
});

function holdPort(port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.once('listening', () => {
      HOLDERS.push(server);
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve(actualPort);
    });
    server.listen({ host: '127.0.0.1', port });
  });
}

describe('bind-check', () => {
  it('returns true for a free ephemeral port', async () => {
    // pick a free port by holding ephemeral, capturing port, releasing
    const ephemeral = await holdPort(0);
    await new Promise<void>((resolve) => HOLDERS.pop()?.close(() => resolve()));
    const free = await isPortFree(ephemeral);
    expect(free).toBe(true);
  });

  it('returns false when port is bound by another listener', async () => {
    const port = await holdPort(0);
    const free = await isPortFree(port);
    expect(free).toBe(false);
  });

  it('does not throw on invalid port (negative)', async () => {
    const free = await isPortFree(-1);
    expect(free).toBe(false);
  });
});
