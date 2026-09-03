import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LifecycleRestart, type RestartDeps } from '../../src/lifecycle/restart.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';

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
