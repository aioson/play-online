import net from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import { CrashPolicy } from '../../src/pm2-wrapper/crash-policy.js';
import { readEcosystem } from '../../src/pm2-wrapper/ecosystem-builder.js';
import {
  Pm2Client,
  type Pm2ClientLike,
  type Pm2Process,
  type Pm2ProcessEvent,
  type RawPm2EventPacket,
} from '../../src/pm2-wrapper/client.js';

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

function proc(name: string, status: Pm2Process['status'] = 'online'): Pm2Process {
  return { name, pmId: 1, status, restartTime: 0, unstableRestarts: 0 };
}

describe('Pm2AppWrapper — workers do app (CAP-pv-app-workers, AC-pv-37)', () => {
  let rootDir: string;
  const workers = [
    { name: 'probe-worker', command: 'node worker.mjs', memory: '128M' },
    { name: 'mailer', command: 'node mailer.mjs', memory: '256M' },
  ];

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'pm2w-workers-'));
  });

  it('AC-pv-37: sobe o principal e os workers desejados; a prontidão espera só a porta do principal', async () => {
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => openServer(port)),
    });
    const wrapper = new Pm2AppWrapper({ client });

    const result = await wrapper.start({
      slug: 'bg-probe',
      port,
      rootDir,
      ecosystem: { cwd: rootDir, script: 'node', args: ['server.mjs'], env: { A: '1' } },
      workers,
      runWorkers: ['probe-worker'],
      readyTimeoutMs: 3000,
    });

    expect(result.ready).toBe(true);
    expect(client.startEcosystem).toHaveBeenCalledOnce();
    expect(client.startEcosystem).toHaveBeenCalledWith({
      config: result.ecosystemPath,
      only: ['bg-probe', 'bg-probe.worker.probe-worker'],
    });
    // O ecosystem carrega todos os declarados — o parado fica pronto para religar.
    const eco = readEcosystem(rootDir, 'bg-probe')!;
    expect(eco.apps.map((app) => app.name)).toEqual([
      'bg-probe',
      'bg-probe.worker.probe-worker',
      'bg-probe.worker.mailer',
    ]);
    expect(eco.apps[1]!.env).not.toHaveProperty('PORT');
    expect(eco.apps[0].env.PORT).toBe(String(port));
  });

  it('sem runWorkers todos os declarados sobem', async () => {
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => openServer(port)),
    });
    await new Pm2AppWrapper({ client }).start({
      slug: 'bg-probe',
      port,
      rootDir,
      ecosystem: { cwd: rootDir, script: 'node', env: {} },
      workers,
      readyTimeoutMs: 3000,
    });
    expect(vi.mocked(client.startEcosystem).mock.calls[0]![0].only).toEqual([
      'bg-probe',
      'bg-probe.worker.probe-worker',
      'bg-probe.worker.mailer',
    ]);
  });

  it('AC-pv-37: parar o app para os workers dele e não toca nos de outro app', async () => {
    const client = makeMockClient({
      list: vi.fn().mockResolvedValue([
        proc('bg-probe'),
        proc('bg-probe.worker.probe-worker'),
        proc('bg-probe.worker.mailer', 'stopped'),
        proc('other.worker.x'),
      ]),
    });
    await new Pm2AppWrapper({ client }).stop('bg-probe');
    expect(vi.mocked(client.stop).mock.calls.map((call) => call[0])).toEqual([
      'bg-probe',
      'bg-probe.worker.probe-worker',
      'bg-probe.worker.mailer',
    ]);
  });

  it('para os workers mesmo quando o PM2 falha ao parar o processo principal', async () => {
    const stopError = new Error('main stop failed');
    const client = makeMockClient({
      stop: vi.fn(async (name: string) => {
        if (name === 'bg-probe') throw stopError;
      }),
      list: vi.fn().mockResolvedValue([proc('bg-probe.worker.probe-worker')]),
    });

    await expect(new Pm2AppWrapper({ client }).stop('bg-probe')).rejects.toBe(stopError);
    expect(vi.mocked(client.stop).mock.calls.map((call) => call[0])).toEqual([
      'bg-probe',
      'bg-probe.worker.probe-worker',
    ]);
  });

  it('remove leva os workers junto', async () => {
    const client = makeMockClient({
      list: vi.fn().mockResolvedValue([proc('bg-probe'), proc('bg-probe.worker.probe-worker')]),
    });
    await new Pm2AppWrapper({ client }).remove('bg-probe');
    expect(vi.mocked(client.delete).mock.calls.map((call) => call[0])).toEqual([
      'bg-probe',
      'bg-probe.worker.probe-worker',
    ]);
    expect(client.dump).toHaveBeenCalled();
  });

  it('workerProcesses devolve nome, estado, reinícios e memória', async () => {
    const client = makeMockClient({
      list: vi.fn().mockResolvedValue([
        { ...proc('bg-probe.worker.probe-worker'), restartTime: 3, memoryBytes: 42_000_000 },
        proc('bg-probe'),
      ]),
    });
    const list = await new Pm2AppWrapper({ client }).workerProcesses('bg-probe');
    expect(list).toHaveLength(1);
    expect(list[0]!.name).toBe('probe-worker');
    expect(list[0]!.process.restartTime).toBe(3);
    expect(list[0]!.process.memoryBytes).toBe(42_000_000);
  });

  it('startWorkers regrava os workers, remove os não declarados e sobe só os pedidos', async () => {
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => {
        if (HOLDERS.length === 0) await openServer(port);
      }),
    });
    const wrapper = new Pm2AppWrapper({ client });
    await wrapper.start({
      slug: 'bg-probe',
      port,
      rootDir,
      ecosystem: { cwd: rootDir, script: 'node', env: {} },
      readyTimeoutMs: 3000,
    });
    vi.mocked(client.list).mockResolvedValue([proc('bg-probe'), proc('bg-probe.worker.gone')]);

    const started = await wrapper.startWorkers({ rootDir, slug: 'bg-probe', workers, run: ['mailer'] });

    expect(started).toEqual(['mailer']);
    expect(client.delete).toHaveBeenCalledWith('bg-probe.worker.gone');
    expect(vi.mocked(client.startEcosystem).mock.calls.at(-1)![0].only).toEqual(['bg-probe.worker.mailer']);
    expect(readEcosystem(rootDir, 'bg-probe')!.apps).toHaveLength(3);
  });

  it('startWorkers sem ecosystem falha com mensagem clara', async () => {
    const wrapper = new Pm2AppWrapper({ client: makeMockClient() });
    await expect(
      wrapper.startWorkers({ rootDir, slug: 'ghost', workers, run: ['mailer'] }),
    ).rejects.toThrow(/no ecosystem file/);
  });

  it('startWorker e stopWorker agem só no processo do worker', async () => {
    const client = makeMockClient();
    const wrapper = new Pm2AppWrapper({ client });
    await wrapper.startWorker(rootDir, 'bg-probe', 'probe-worker');
    await wrapper.stopWorker('bg-probe', 'probe-worker');
    expect(vi.mocked(client.startEcosystem).mock.calls[0]![0].only).toEqual(['bg-probe.worker.probe-worker']);
    expect(client.stop).toHaveBeenCalledWith('bg-probe.worker.probe-worker');
  });

  it('AC-CRP-10: applyEnv religa só os workers que estavam no ar', async () => {
    const port = await pickFreePort();
    const client = makeMockClient({
      startEcosystem: vi.fn().mockImplementation(async () => {
        if (HOLDERS.length === 0) await openServer(port);
      }),
    });
    const wrapper = new Pm2AppWrapper({ client });
    await wrapper.start({
      slug: 'bg-probe',
      port,
      rootDir,
      ecosystem: { cwd: rootDir, script: 'node', env: {} },
      workers,
      readyTimeoutMs: 3000,
    });
    vi.mocked(client.list).mockResolvedValue([
      proc('bg-probe'),
      proc('bg-probe.worker.probe-worker', 'online'),
      proc('bg-probe.worker.mailer', 'stopped'),
    ]);

    const result = await wrapper.applyEnv({ slug: 'bg-probe', rootDir, env: { B: '2' } });

    expect(result.ok).toBe(true);
    expect(vi.mocked(client.startEcosystem).mock.calls.at(-1)![0].only).toEqual([
      'bg-probe',
      'bg-probe.worker.probe-worker',
    ]);
    expect(readEcosystem(rootDir, 'bg-probe')!.apps[2]!.env.B).toBe('2');
  });

  it('onProcessEvent repassa a assinatura do client e recusa um client sem barramento', async () => {
    const unsubscribe = vi.fn();
    const client = makeMockClient({ onProcessEvent: vi.fn().mockResolvedValue(unsubscribe) });
    const listener = vi.fn();
    await expect(new Pm2AppWrapper({ client }).onProcessEvent(listener)).resolves.toBe(unsubscribe);
    expect(client.onProcessEvent).toHaveBeenCalledWith(listener);
    await expect(new Pm2AppWrapper({ client: makeMockClient() }).onProcessEvent(listener)).rejects.toThrow();
  });
});

describe('Pm2Client — barramento, only e memória (CAP-pv-app-workers)', () => {
  function makeRaw() {
    const handlers: ((packet: RawPm2EventPacket) => void)[] = [];
    const bus = {
      on: vi.fn((_event: string, handler: (packet: RawPm2EventPacket) => void) => handlers.push(handler)),
      off: vi.fn(),
    };
    const raw = {
      connect: vi.fn((cb: (err: unknown) => void) => cb(null)),
      disconnect: vi.fn(),
      start: vi.fn((_cfg: unknown, optsOrCb: unknown, cb?: (err: unknown) => void) => {
        (typeof optsOrCb === 'function' ? optsOrCb : cb!)(null);
      }),
      stop: vi.fn(),
      restart: vi.fn(),
      delete: vi.fn(),
      describe: vi.fn(),
      list: vi.fn((cb: (err: unknown, list: unknown[]) => void) =>
        cb(null, [{ name: 'a.worker.w', pm_id: 2, pm2_env: { status: 'online', restart_time: 4 }, monit: { memory: 1234 } }]),
      ),
      dump: vi.fn(),
      launchBus: vi.fn((cb: (err: unknown, b: typeof bus) => void) => cb(null, bus)),
    };
    return { raw, bus, handlers };
  }

  it('startEcosystem passa only ao PM2 só quando pedido', async () => {
    const { raw } = makeRaw();
    const client = new Pm2Client(raw as never);
    await client.startEcosystem({ config: '/x.config.js' });
    await client.startEcosystem({ config: '/x.config.js', only: ['a', 'a.worker.w'] });
    expect(raw.start.mock.calls[0]!.length).toBe(2);
    expect(raw.start.mock.calls[1]![1]).toEqual({ only: 'a,a.worker.w' });
  });

  it('list traz memoryBytes de monit.memory', async () => {
    const { raw } = makeRaw();
    const [row] = await new Pm2Client(raw as never).list();
    expect(row).toMatchObject({ name: 'a.worker.w', restartTime: 4, memoryBytes: 1234 });
  });

  it('onProcessEvent assina process:event uma vez só e entrega eventos com nome', async () => {
    const { raw, bus, handlers } = makeRaw();
    const client = new Pm2Client(raw as never);
    const seen: Pm2ProcessEvent[] = [];
    const off = await client.onProcessEvent((event) => seen.push(event));
    await client.onProcessEvent(() => undefined);
    expect(raw.launchBus).toHaveBeenCalledOnce();

    handlers[0]!({ event: 'exit', manually: false, at: 10, process: { name: 'a.worker.w' } });
    handlers[0]!({ event: 'stop', manually: true, at: 11, process: { name: 'a' } });
    handlers[0]!({ event: 'exit', at: 12, process: {} });

    expect(seen).toEqual([
      { name: 'a.worker.w', event: 'exit', manually: false, at: 10 },
      { name: 'a', event: 'stop', manually: true, at: 11 },
    ]);
    off();
    expect(bus.off).toHaveBeenCalledWith('process:event', handlers[0]);
  });
});

// A repository named `all` would have reached `pm2 stop all` on a failed install; on the
// real daemon, `pm2 stop default` stops every process too (bench/qa-review-claims.sh).
describe('names PM2 reads as every process', () => {
  it.each(['all', 'default'])('%s never reaches the daemon, on any path', async (slug) => {
    const client = makeMockClient();
    const wrapper = new Pm2AppWrapper({ client });

    await expect(wrapper.stop(slug)).rejects.toThrow(/every process/);
    await expect(wrapper.restart(slug)).rejects.toThrow(/every process/);
    await expect(wrapper.remove(slug)).rejects.toThrow(/every process/);
    await expect(wrapper.applyEnv({ slug, rootDir: '/nowhere', env: {} })).rejects.toThrow(/every process/);
    await expect(
      wrapper.start({ slug, port: 3301, rootDir: '/nowhere', ecosystem: { cwd: '/nowhere', script: 'npm', args: ['start'], env: {} } }),
    ).rejects.toThrow(/every process/);

    expect(client.stop).not.toHaveBeenCalled();
    expect(client.restart).not.toHaveBeenCalled();
    expect(client.delete).not.toHaveBeenCalled();
    expect(client.startEcosystem).not.toHaveBeenCalled();
  });
});
