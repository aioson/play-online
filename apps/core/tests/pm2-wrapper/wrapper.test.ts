import net from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import { CrashPolicy } from '../../src/pm2-wrapper/crash-policy.js';
import type { Pm2ClientLike, Pm2Process } from '../../src/pm2-wrapper/client.js';

const HOLDERS: net.Server[] = [];

afterEach(async () => {
  await Promise.all(
    HOLDERS.splice(0).map(
      (s) => new Promise<void>((resolve) => s.close(() => resolve())),
    ),
  );
});

function makeMockClient(overrides: Partial<Pm2ClientLike> = {}): Pm2ClientLike {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    startEcosystem: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    describe: vi.fn().mockResolvedValue(null as Pm2Process | null),
    list: vi.fn().mockResolvedValue([]),
    dump: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function openServer(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = net.createServer((s) => s.end());
    server.once('error', reject);
    server.once('listening', () => {
      HOLDERS.push(server);
      resolve();
    });
    server.listen({ host: '127.0.0.1', port });
  });
}

function pickFreePort(): Promise<number> {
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

describe('Pm2AppWrapper.start', () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'pm2w-'));
  });

  it('writes ecosystem, calls startEcosystem, then reports ready when the port binds', async () => {
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => {
        // PM2 would spawn the process; here we simulate by binding to the port.
        await openServer(port);
      }),
    });

    const wrapper = new Pm2AppWrapper({ client });
    const result = await wrapper.start({
      slug: 'demo',
      port,
      rootDir,
      ecosystem: {
        cwd: '/tmp/demo',
        script: 'node',
        env: { NODE_ENV: 'production' },
      },
      readyTimeoutMs: 3000,
    });

    expect(client.startEcosystem).toHaveBeenCalledOnce();
    expect(result.pm2ProcessName).toBe('demo');
    expect(result.ready).toBe(true);
    expect(result.ecosystemPath.replace(/\\/g, '/').endsWith('ecosystem/demo.config.js')).toBe(true);
  });

  it('returns ready=false when readiness probe times out (AC-RC-04)', async () => {
    const port = await pickFreePort();
    const client = makeMockClient(); // startEcosystem succeeds, but nothing binds

    const wrapper = new Pm2AppWrapper({ client });
    const result = await wrapper.start({
      slug: 'silent',
      port,
      rootDir,
      ecosystem: { cwd: '/tmp', script: 'node', env: {} },
      readyTimeoutMs: 400,
    });

    expect(result.ready).toBe(false);
  });

  it('refuses to start an app currently in crash_loop', async () => {
    const crashPolicy = new CrashPolicy();
    for (let i = 0; i < 5; i++) crashPolicy.recordRestart('rogue');

    const wrapper = new Pm2AppWrapper({ client: makeMockClient(), crashPolicy });

    await expect(
      wrapper.start({
        slug: 'rogue',
        port: 1,
        rootDir,
        ecosystem: { cwd: '/tmp', script: 'node', env: {} },
        readyTimeoutMs: 100,
      }),
    ).rejects.toThrow(/crash_loop/);
  });

  it('injects PORT into env before writing ecosystem', async () => {
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => openServer(port)),
    });

    const wrapper = new Pm2AppWrapper({ client });
    await wrapper.start({
      slug: 'p',
      port,
      rootDir,
      ecosystem: { cwd: '/tmp', script: 'node', env: { FOO: 'bar' } },
      readyTimeoutMs: 3000,
    });

    const body = (await import('node:fs')).readFileSync(
      join(rootDir, 'ecosystem', 'p.config.js'),
      'utf8',
    );
    expect(body).toContain(`"PORT": "${port}"`);
    expect(body).toContain('"FOO": "bar"');
  });
});

describe('Pm2AppWrapper lifecycle delegators', () => {
  it('stop/restart/remove/describe pass slug through to client', async () => {
    const client = makeMockClient({
      describe: vi.fn().mockResolvedValue({
        name: 'x',
        pmId: 1,
        status: 'online',
        restartTime: 0,
        unstableRestarts: 0,
      } satisfies Pm2Process),
    });
    const wrapper = new Pm2AppWrapper({ client });

    await wrapper.stop('x');
    await wrapper.restart('x');
    await wrapper.remove('x');
    const desc = await wrapper.describe('x');

    expect(client.stop).toHaveBeenCalledWith('x');
    expect(client.restart).toHaveBeenCalledWith('x');
    expect(client.delete).toHaveBeenCalledWith('x');
    expect(client.describe).toHaveBeenCalledWith('x');
    expect(desc?.status).toBe('online');
  });
});

describe('Pm2AppWrapper — persistência do dump (AC-RC-15)', () => {
  let rootDir: string;

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'pm2w-dump-'));
  });

  it('grava o dump depois de cada mudança na lista de processos', async () => {
    // `pm2 resurrect` no boot só replaya o que está no dump. Sem uma chamada
    // explícita a `pm2 save`, o arquivo nunca existe e um reboot do VPS derruba
    // todos os apps instalados em definitivo.
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => {
        await openServer(port);
      }),
    });
    const wrapper = new Pm2AppWrapper({ client });

    await wrapper.start({
      slug: 'dumpy',
      port,
      rootDir,
      ecosystem: { cwd: rootDir, script: 'npm', args: ['start'], env: {} },
    });
    expect(client.dump).toHaveBeenCalledTimes(1);

    await wrapper.restart('dumpy');
    await wrapper.stop('dumpy');
    await wrapper.remove('dumpy');
    expect(client.dump).toHaveBeenCalledTimes(4);
  });

  it('não derruba a operação quando o dump falha', async () => {
    // O app já está no ar; só a sobrevivência ao próximo boot fica em risco, e
    // o `resurrect --actor system` reconcilia o estado divergente.
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => {
        await openServer(port);
      }),
      dump: vi.fn().mockRejectedValue(new Error('pm2 daemon busy')),
    });
    const wrapper = new Pm2AppWrapper({ client });

    const result = await wrapper.start({
      slug: 'dumpy',
      port,
      rootDir,
      ecosystem: { cwd: rootDir, script: 'npm', args: ['start'], env: {} },
    });

    expect(result.ready).toBe(true);
    await expect(wrapper.remove('dumpy')).resolves.toBeUndefined();
  });
});

describe('Pm2AppWrapper.recordRestart', () => {
  it('delegates to CrashPolicy and exposes resetCrashState', () => {
    const wrapper = new Pm2AppWrapper({ client: makeMockClient() });
    for (let i = 0; i < 4; i++) {
      const outcome = wrapper.recordRestart('x');
      expect(outcome.crashLoop).toBe(false);
    }
    const trip = wrapper.recordRestart('x');
    expect(trip.crashLoop).toBe(true);

    wrapper.resetCrashState('x');
    const after = wrapper.recordRestart('x');
    expect(after.restartCount60s).toBe(1);
    expect(after.crashLoop).toBe(false);
  });
});
