import { describe, expect, it, vi } from 'vitest';

import { LifecycleResurrect, type ResurrectRunner } from '../../src/lifecycle/resurrect.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike, Pm2Process } from '../../src/pm2-wrapper/client.js';

class FakePrisma {
  apps = new Map<string, { id: bigint; slug: string; status: string }>();
  app = {
    findMany: vi.fn(async ({ where }: { where: { status: { in: string[] } } }) => {
      const status = where.status.in;
      const out: Array<{ id: bigint; slug: string; status: string }> = [];
      for (const row of this.apps.values()) {
        if (status.includes(row.status)) {
          out.push({ id: row.id, slug: row.slug, status: row.status });
        }
      }
      return out;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: { status: string } }) => {
      for (const row of this.apps.values()) {
        if (row.id === where.id) {
          row.status = data.status;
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

function makePm2Client(online: string[] = []): Pm2ClientLike {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    startEcosystem: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    describe: vi.fn(async (id: string) => {
      if (id === 'all') return null; // force per-slug fallback path
      const found = online.includes(id);
      return found
        ? ({
            name: id,
            pmId: 1,
            status: 'online',
            restartTime: 0,
            unstableRestarts: 0,
          } satisfies Pm2Process)
        : null;
    }),
    list: vi.fn().mockResolvedValue([]),
    dump: vi.fn().mockResolvedValue(undefined),
  };
}

function makeDeps(opts: {
  online?: string[];
  resurrectRunner?: ResurrectRunner;
  prisma?: FakePrisma;
  auditAdapter?: CapturingAuditAdapter;
}) {
  const prisma = opts.prisma ?? new FakePrisma();
  const auditAdapter = opts.auditAdapter ?? new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const pm2 = new Pm2AppWrapper({ client: makePm2Client(opts.online ?? []) });
  return {
    deps: {
      prisma: prisma as unknown as never,
      pm2,
      audit,
      runResurrect: opts.resurrectRunner,
    },
    prisma,
    auditAdapter,
    audit,
  };
}

describe('LifecycleResurrect', () => {
  it('reconciles apps stuck in "installing" to "error" when PM2 forgot them', async () => {
    const { deps, prisma, auditAdapter, audit } = makeDeps({
      online: [],
      resurrectRunner: vi.fn().mockResolvedValue({ exitCode: 0, stderr: '' }),
    });
    prisma.apps.set('alpha', { id: 1n, slug: 'alpha', status: 'installing' });
    prisma.apps.set('beta', { id: 2n, slug: 'beta', status: 'running' });

    const result = await new LifecycleResurrect(deps).resurrect({ actorUserId: 'system' });

    expect(result.ok).toBe(true);
    expect(result.reconciledToError.sort()).toEqual(['alpha', 'beta']);
    expect(prisma.apps.get('alpha')!.status).toBe('error');
    expect(prisma.apps.get('beta')!.status).toBe('error');

    await audit.flush();
    expect(auditAdapter.events).toHaveLength(2);
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'status_change',
      result: 'partial',
      metadata: expect.objectContaining({ boot_reconciliation: true, new_status: 'error' }),
    });
  });

  it('leaves apps that PM2 came back online untouched', async () => {
    const { deps, prisma } = makeDeps({
      online: ['alpha'],
      resurrectRunner: vi.fn().mockResolvedValue({ exitCode: 0, stderr: '' }),
    });
    prisma.apps.set('alpha', { id: 1n, slug: 'alpha', status: 'running' });
    prisma.apps.set('beta', { id: 2n, slug: 'beta', status: 'running' });

    const result = await new LifecycleResurrect(deps).resurrect({ actorUserId: 'system' });

    expect(result.online).toContain('alpha');
    expect(result.reconciledToError).toEqual(['beta']);
    expect(prisma.apps.get('alpha')!.status).toBe('running');
    expect(prisma.apps.get('beta')!.status).toBe('error');
  });

  it('continues DB reconciliation even when pm2 resurrect itself errors', async () => {
    const { deps, prisma } = makeDeps({
      online: [],
      resurrectRunner: vi.fn().mockResolvedValue({ exitCode: 2, stderr: 'pm2 not found' }),
    });
    prisma.apps.set('alpha', { id: 1n, slug: 'alpha', status: 'installing' });

    const result = await new LifecycleResurrect(deps).resurrect({ actorUserId: 'system' });

    expect(result.ok).toBe(false);
    expect(result.errorMessage).toMatch(/pm2 not found/);
    expect(prisma.apps.get('alpha')!.status).toBe('error');
  });

  it('does not touch apps in stopped / error / uninstalling state', async () => {
    const { deps, prisma } = makeDeps({
      online: [],
      resurrectRunner: vi.fn().mockResolvedValue({ exitCode: 0, stderr: '' }),
    });
    prisma.apps.set('a', { id: 1n, slug: 'a', status: 'stopped' });
    prisma.apps.set('b', { id: 2n, slug: 'b', status: 'error' });
    prisma.apps.set('c', { id: 3n, slug: 'c', status: 'uninstalling' });

    const result = await new LifecycleResurrect(deps).resurrect({ actorUserId: 'system' });

    expect(result.reconciledToError).toEqual([]);
    expect(prisma.apps.get('a')!.status).toBe('stopped');
    expect(prisma.apps.get('b')!.status).toBe('error');
    expect(prisma.apps.get('c')!.status).toBe('uninstalling');
  });
});
