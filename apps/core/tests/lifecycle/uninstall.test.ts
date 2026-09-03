import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LifecycleUninstall, type UninstallDeps } from '../../src/lifecycle/uninstall.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';

class FakePrisma {
  rows = new Map<string, { id: bigint; slug: string; installDir: string; status: string }>();
  app = {
    findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => {
      const row = this.rows.get(where.slug);
      if (!row) return null;
      return { id: row.id, installDir: row.installDir };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<{ status: string }> }) => {
      for (const row of this.rows.values()) {
        if (row.id === where.id) {
          Object.assign(row, data);
          return row;
        }
      }
      throw new Error('not found');
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      for (const [slug, row] of this.rows) {
        if (row.id === where.id) {
          this.rows.delete(slug);
          return row;
        }
      }
      throw new Error('not found');
    }),
  };
}

class CapturingAuditAdapter implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(e: AuditEvent) {
    this.events.push(e);
  }
  async deleteOlderThan() {
    return 0;
  }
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
  const deps: UninstallDeps = {
    prisma: prisma as unknown as UninstallDeps['prisma'],
    pm2,
    audit,
  };
  return { deps, prisma, audit, auditAdapter, pm2Client: (pm2 as unknown as { client: Pm2ClientLike }) };
}

describe('LifecycleUninstall', () => {
  let installDir: string;

  beforeEach(() => {
    installDir = mkdtempSync(join(tmpdir(), 'uninst-'));
    // populate the dir with something so rm has work to do
    mkdirSync(join(installDir, 'node_modules'), { recursive: true });
    writeFileSync(join(installDir, 'package.json'), '{}');
  });

  it('happy path: stops pm2, wipes install_dir, deletes row, audits success', async () => {
    const { deps, prisma, auditAdapter } = makeDeps();
    prisma.rows.set('demo', { id: 1n, slug: 'demo', installDir, status: 'running' });

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ranSteps).toEqual([
      'mark_uninstalling',
      'pm2_stop',
      'pm2_remove',
      'rm_install_dir',
      'apps_row_deleted',
    ]);
    expect(result.partialFailures).toEqual([]);
    expect(prisma.rows.has('demo')).toBe(false);
    expect(existsSync(installDir)).toBe(false);

    await deps.audit.flush();
    expect(auditAdapter.events).toHaveLength(1);
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'uninstall',
      result: 'success',
      appSlug: 'demo',
      appId: null,
    });
  });

  it('returns app_not_found when slug is unknown — does not touch pm2 or fs', async () => {
    const pm2Stop = vi.fn().mockResolvedValue(undefined);
    const pm2Client = makePm2Client({ stop: pm2Stop });
    const { deps, auditAdapter } = makeDeps({ pm2Client });

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'ghost',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('app_not_found');
    expect(pm2Stop).not.toHaveBeenCalled();

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'uninstall',
      result: 'fail',
      errorMessage: 'app not found',
    });
  });

  it('continues uninstall when pm2 stop fails — records partial failure', async () => {
    const pm2Client = makePm2Client({
      stop: vi.fn().mockRejectedValue(new Error('process not found')),
    });
    const { deps, prisma, auditAdapter } = makeDeps({ pm2Client });
    prisma.rows.set('demo', { id: 1n, slug: 'demo', installDir, status: 'running' });

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.partialFailures).toHaveLength(1);
    expect(result.partialFailures[0]!.step).toBe('pm2_stop');
    expect(prisma.rows.has('demo')).toBe(false);

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      result: 'partial',
      metadata: expect.objectContaining({
        partial_failures: expect.arrayContaining([
          expect.objectContaining({ step: 'pm2_stop' }),
        ]),
      }),
    });
  });

  it('returns db_delete_failed when prisma delete throws — audit row reflects it', async () => {
    const { deps, prisma, auditAdapter } = makeDeps();
    prisma.rows.set('demo', { id: 1n, slug: 'demo', installDir, status: 'running' });
    prisma.app.delete = vi.fn().mockRejectedValue(new Error('FK violation'));

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('db_delete_failed');
    expect(result.errorMessage).toBe('FK violation');

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ result: 'fail' });
  });
});
