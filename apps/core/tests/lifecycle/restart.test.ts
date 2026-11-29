import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LifecycleRestart, type RestartDeps } from '../../src/lifecycle/restart.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike, Pm2Process } from '../../src/pm2-wrapper/client.js';
import {
  PLAY_ONLY_ENV_KEYS,
  buildEcosystem,
  readEcosystem,
  writeEcosystem,
} from '../../src/pm2-wrapper/ecosystem-builder.js';

class FakePrisma {
  apps = new Map<string, { id: bigint; slug: string; status: string }>();
  app = {
    findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => {
      const row = this.apps.get(where.slug);
      return row ? { id: row.id, slug: row.slug, status: row.status } : null;
    }),
    update: vi.fn(async ({ where, data }: { where: { id?: bigint; slug?: string }; data: Partial<{ status: string; lastStartedAt: Date }> }) => {
      for (const row of this.apps.values()) {
        if ((where.id !== undefined && row.id === where.id) || (where.slug !== undefined && row.slug === where.slug)) {
          Object.assign(row, data);
          return row;
        }
      }
      throw new Error('not found');
    }),
  };
}

class CapturingAuditAdapter implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(e: AuditEvent) { this.events.push(e); }
  async deleteOlderThan() { return 0; }
}

function makePm2Client(extra: Partial<Pm2ClientLike> = {}): Pm2ClientLike {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    startEcosystem: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    describe: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    dump: vi.fn().mockResolvedValue(undefined),
    ...extra,
  };
}

function makeDeps(overrides: { pm2Client?: Pm2ClientLike; prisma?: FakePrisma; auditAdapter?: CapturingAuditAdapter } = {}) {
  const prisma = overrides.prisma ?? new FakePrisma();
  const auditAdapter = overrides.auditAdapter ?? new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const pm2 = new Pm2AppWrapper({ client: overrides.pm2Client ?? makePm2Client() });
  const deps: RestartDeps = {
    prisma: prisma as unknown as RestartDeps['prisma'],
    pm2,
    audit,
  };
  return { deps, prisma, audit, auditAdapter };
}

// HTTP cleanup
const SERVERS: http.Server[] = [];
afterEach(async () => {
  await Promise.all(SERVERS.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
});
function startHealthy(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end();
    });
    server.once('error', reject);
    server.once('listening', () => {
      SERVERS.push(server);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

describe('LifecycleRestart', () => {
  it('restart() calls pm2 + audits success', async () => {
    const pm2Client = makePm2Client();
    const { deps, prisma, auditAdapter } = makeDeps({ pm2Client });
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status: 'running' });

    const result = await new LifecycleRestart(deps).restart({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(true);
    expect(pm2Client.restart).toHaveBeenCalledWith('demo');
    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ action: 'restart', result: 'success' });
  });

  it('returns ok=false + audits fail when app not found', async () => {
    const { deps, auditAdapter } = makeDeps();
    const result = await new LifecycleRestart(deps).restart({
      slug: 'ghost',
      actorUserId: 'usr_1',
    });
    expect(result.ok).toBe(false);
    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ result: 'fail' });
  });

  it('restart() with healthcheck reports healthy when probe succeeds', async () => {
    const port = await startHealthy();
    const { deps, prisma } = makeDeps();
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status: 'running' });

    const result = await new LifecycleRestart(deps).restart({
      slug: 'demo',
      actorUserId: 'usr_1',
      healthcheck: { port, timeoutMs: 2000 },
    });

    expect(result.ok).toBe(true);
    expect(result.healthy).toBe(true);
  });

  it('stop() updates apps.status to stopped + audits success', async () => {
    const pm2Client = makePm2Client();
    const { deps, prisma, auditAdapter } = makeDeps({ pm2Client });
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status: 'running' });

    const result = await new LifecycleRestart(deps).stop({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(true);
    expect(pm2Client.stop).toHaveBeenCalledWith('demo');
    expect(prisma.apps.get('demo')?.status).toBe('stopped');
    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ action: 'stop', result: 'success' });
  });

  it('audits fail when pm2.restart() throws', async () => {
    const pm2Client = makePm2Client({
      restart: vi.fn().mockRejectedValue(new Error('pm2 unreachable')),
    });
    const { deps, prisma, auditAdapter } = makeDeps({ pm2Client });
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status: 'running' });

    const result = await new LifecycleRestart(deps).restart({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(false);
    expect(result.errorMessage).toBe('pm2 unreachable');
    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ action: 'restart', result: 'fail' });
  });
});

interface WorkerRow {
  id: bigint;
  appId: bigint;
  name: string;
  command: string;
  memory: string;
  declaredOrder: number;
  desiredState: string;
  state: string;
  stateReason: string | null;
}

class FakePrismaWithWorkers extends FakePrisma {
  workers: WorkerRow[] = [];
  backgroundWorker = {
    findMany: vi.fn(async ({ where }: { where: { appId: bigint } }) =>
      this.workers
        .filter((row) => row.appId === where.appId)
        .sort((a, b) => a.declaredOrder - b.declaredOrder),
    ),
    updateMany: vi.fn(
      async ({ where, data }: { where: { id: { in: bigint[] } }; data: Partial<WorkerRow> }) => {
        const hit = this.workers.filter((row) => where.id.in.includes(row.id));
        for (const row of hit) Object.assign(row, data);
        return { count: hit.length };
      },
    ),
  };
}

function worker(id: number, name: string, extra: Partial<WorkerRow> = {}): WorkerRow {
  return {
    id: BigInt(id),
    appId: 1n,
    name,
    command: `node ${name}.mjs`,
    memory: '128M',
    declaredOrder: id,
    desiredState: 'running',
    state: 'stopped',
    stateReason: null,
    ...extra,
  };
}

function pm2Proc(name: string, status: Pm2Process['status'] = 'online'): Pm2Process {
  return { name, pmId: 1, status, restartTime: 0, unstableRestarts: 0 };
}

describe('LifecycleRestart — workers do app (CAP-pv-app-workers, AC-pv-37)', () => {
  function setup(status: string, pm2Client = makePm2Client()) {
    const installRoot = mkdtempSync(join(tmpdir(), 'restart-workers-'));
    const prisma = new FakePrismaWithWorkers();
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status });
    const auditAdapter = new CapturingAuditAdapter();
    const audit = new AuditLogger({ adapter: auditAdapter });
    const pm2 = new Pm2AppWrapper({ client: pm2Client });
    const restart = new LifecycleRestart({
      prisma: prisma as unknown as RestartDeps['prisma'],
      pm2,
      audit,
      installRoot,
    });
    return { installRoot, prisma, auditAdapter, audit, restart, pm2Client };
  }

  function writeAppEcosystem(installRoot: string) {
    writeEcosystem(
      installRoot,
      'demo',
      buildEcosystem({ slug: 'demo', cwd: installRoot, script: 'node', env: { PORT: '3300' } }, installRoot),
    );
  }

  it('AC-pv-37: parar o app para os workers como parada pedida e marca os que rodavam', async () => {
    const pm2Client = makePm2Client({
      list: vi.fn().mockResolvedValue([
        pm2Proc('demo'),
        pm2Proc('demo.worker.probe'),
        pm2Proc('other.worker.probe'),
      ]),
    });
    const { prisma, restart, auditAdapter, audit } = setup('running', pm2Client);
    prisma.workers.push(worker(1, 'probe', { state: 'running' }), worker(2, 'looping', { state: 'crash_loop', stateReason: 'crash_loop' }));

    const result = await restart.stop({ slug: 'demo', actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    const stopped = vi.mocked(pm2Client.stop).mock.calls.map((call) => call[0]);
    expect(stopped[0]).toBe('demo.worker.probe');
    expect(stopped).toContain('demo');
    expect(stopped).not.toContain('other.worker.probe');
    expect(prisma.apps.get('demo')?.status).toBe('stopped');
    expect(prisma.workers[0]).toMatchObject({ state: 'stopped', stateReason: 'app_stopped' });
    // crash-loop é decisão do dono — parar o app não apaga a marca.
    expect(prisma.workers[1]).toMatchObject({ state: 'crash_loop', stateReason: 'crash_loop' });
    await audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'stop',
      result: 'success',
      metadata: { workers_stopped: ['probe'] },
    });
  });

  it('usa as declarações para parar workers quando o PM2 não lista os processos', async () => {
    const pm2Client = makePm2Client({
      list: vi.fn().mockRejectedValue(new Error('PM2 list failed')),
    });
    const { prisma, restart } = setup('running', pm2Client);
    prisma.workers.push(worker(1, 'probe', { state: 'running' }));

    const result = await restart.stop({ slug: 'demo', actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    expect(pm2Client.stop).toHaveBeenCalledWith('demo.worker.probe');
    expect(prisma.workers[0]).toMatchObject({ state: 'stopped', stateReason: 'app_stopped' });
  });

  it('AC-pv-37: subir o app sobe os workers desejados, nunca o mantido parado nem o em crash_loop', async () => {
    const { installRoot, prisma, restart, pm2Client, auditAdapter, audit } = setup('stopped');
    writeAppEcosystem(installRoot);
    prisma.workers.push(
      worker(1, 'probe'),
      worker(2, 'kept', { desiredState: 'stopped' }),
      worker(3, 'looping', { state: 'crash_loop', stateReason: 'crash_loop' }),
    );

    const result = await restart.start({ slug: 'demo', actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    const calls = vi.mocked(pm2Client.startEcosystem).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]![0].only).toBeUndefined();
    expect(calls[1]![0].only).toEqual(['demo.worker.probe']);
    // Todos os declarados ficam no ecosystem, prontos para o "Religar".
    expect(readEcosystem(installRoot, 'demo')!.apps.map((app) => app.name)).toEqual([
      'demo',
      'demo.worker.probe',
      'demo.worker.kept',
      'demo.worker.looping',
    ]);
    expect(prisma.workers[0]).toMatchObject({ state: 'running', stateReason: null });
    expect(prisma.workers[1]!.state).toBe('stopped');
    expect(prisma.workers[2]!.state).toBe('crash_loop');
    expect(prisma.apps.get('demo')?.status).toBe('running');
    await audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'start',
      result: 'success',
      metadata: { workers_started: ['probe'] },
    });
  });

  it('restart reinicia o app e religa os workers desejados', async () => {
    const { installRoot, prisma, restart, pm2Client } = setup('running');
    writeAppEcosystem(installRoot);
    prisma.workers.push(worker(1, 'probe', { state: 'running' }));

    const result = await restart.restart({ slug: 'demo', actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    expect(pm2Client.restart).toHaveBeenCalledWith('demo');
    expect(vi.mocked(pm2Client.startEcosystem).mock.calls[0]![0].only).toEqual(['demo.worker.probe']);
  });

  it('app sem ecosystem segue pelo pm2 restart', async () => {
    const { restart, pm2Client } = setup('stopped');
    const result = await restart.start({ slug: 'demo', actorUserId: 'usr_1' });
    expect(result.ok).toBe(true);
    expect(pm2Client.restart).toHaveBeenCalledWith('demo');
    expect(pm2Client.startEcosystem).not.toHaveBeenCalled();
  });

  // SF-canal-repositorio-02 — `pm2 restart` reusa o ambiente do primeiro start, e o
  // reparo do boot não sobe app parado. Só o start pelo ecosystem tira o segredo.
  describe('subir um app parado depois do upgrade', () => {
    it('relê o ecosystem, sem reusar o ambiente do processo antigo', async () => {
      const { installRoot, restart, pm2Client } = setup('stopped');
      writeAppEcosystem(installRoot);

      const result = await restart.start({ slug: 'demo', actorUserId: 'usr_1' });

      expect(result.ok).toBe(true);
      expect(pm2Client.restart).not.toHaveBeenCalled();
      expect(vi.mocked(pm2Client.startEcosystem).mock.calls[0]![0].config).toBe(
        join(installRoot, 'ecosystem', 'demo.config.js'),
      );
    });

    it('sobe sem as chaves do Play mesmo com um ecosystem anterior à correção', async () => {
      const { installRoot, restart } = setup('stopped');
      const eco = buildEcosystem({ slug: 'demo', cwd: installRoot, script: 'node', env: {} }, installRoot);
      eco.apps[0]!.env = { PORT: '3300', OWN: 'kept' };
      writeEcosystem(installRoot, 'demo', eco);

      await restart.start({ slug: 'demo', actorUserId: 'usr_1' });

      const env = readEcosystem(installRoot, 'demo')!.apps[0]!.env!;
      for (const key of PLAY_ONLY_ENV_KEYS) expect(env[key]).toBe('');
      expect(env).toMatchObject({ PORT: '3300', OWN: 'kept' });
    });

    it('não marca o app como no ar quando o PM2 recusa o start', async () => {
      const pm2Client = makePm2Client({
        startEcosystem: vi.fn().mockRejectedValue(new Error('pm2 unreachable')),
      });
      const { installRoot, prisma, restart, auditAdapter, audit } = setup('stopped', pm2Client);
      writeAppEcosystem(installRoot);

      const result = await restart.start({ slug: 'demo', actorUserId: 'usr_1' });

      expect(result.ok).toBe(false);
      expect(result.errorMessage).toBe('pm2 unreachable');
      expect(prisma.apps.get('demo')?.status).toBe('stopped');
      await audit.flush();
      expect(auditAdapter.events[0]).toMatchObject({ action: 'start', result: 'fail' });
    });
  });

  it('worker que não sobe deixa o app no ar e o resultado parcial na auditoria', async () => {
    const { prisma, restart, auditAdapter, audit } = setup('stopped');
    prisma.workers.push(worker(1, 'probe'));

    const result = await restart.start({ slug: 'demo', actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    expect(prisma.apps.get('demo')?.status).toBe('running');
    await audit.flush();
    expect(auditAdapter.events[0]!.result).toBe('partial');
    expect(String(auditAdapter.events[0]!.metadata?.workers_error)).toMatch(/no ecosystem file/);
  });

  it('um controle injetado (o supervisor) substitui o padrão', async () => {
    const workers = {
      startWorkers: vi.fn().mockResolvedValue(['probe']),
      stopWorkers: vi.fn().mockResolvedValue(['probe']),
    };
    const prisma = new FakePrisma();
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status: 'running' });
    const audit = new AuditLogger({ adapter: new CapturingAuditAdapter() });
    const restart = new LifecycleRestart({
      prisma: prisma as unknown as RestartDeps['prisma'],
      pm2: new Pm2AppWrapper({ client: makePm2Client() }),
      audit,
      installRoot: '/nowhere',
      workers,
    });

    await restart.stop({ slug: 'demo', actorUserId: 'usr_1' });
    await restart.start({ slug: 'demo', actorUserId: 'usr_1' });

    expect(workers.stopWorkers).toHaveBeenCalledWith('demo');
    expect(workers.startWorkers).toHaveBeenCalledWith('demo');
  });
});
