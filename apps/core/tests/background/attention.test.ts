// play-vivo Phase 2 — "Precisa de você" (CAP-pv-attention).
//
// `AttentionService` runs over an in-memory stand-in for the two Prisma
// delegates it reads (`backgroundRun.groupBy` / `findMany`, `appDomain`).
//
// AC-pv-21: a final failure appears with "Retentar" and "Ver saída" and goes
//   away when the next run ends well; a schedule that fails again reopens a
//   single item; a domain on HTTP only appears with "Ver tarefa" and goes away
//   with the certificate (or when removed); with nothing wrong the list is empty.

import { describe, expect, it } from 'vitest';

import { AttentionService, type AttentionClient } from '../../src/background/attention.js';

interface RunRow {
  id: bigint;
  scheduleId: bigint | null;
  appSlug: string | null;
  origin: string;
  name: string;
  status: string;
  scheduledFor: Date;
  finishedAt: Date | null;
}

interface DomainRow {
  id: bigint;
  hostname: string;
  certStatus: string;
  removedAt: Date | null;
  updatedAt: Date;
  appSlug: string;
}

type Where = Record<string, unknown>;

function matches(row: Record<string, unknown>, where: Where): boolean {
  return Object.entries(where).every(([key, condition]) => {
    const value = row[key];
    if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
      const c = condition as { in?: unknown[]; not?: unknown };
      if (c.in) return c.in.includes(value);
      if ('not' in c) return value !== c.not;
      throw new Error(`unsupported condition on ${key}`);
    }
    return value === condition;
  });
}

const T0 = new Date('2026-10-01T12:00:00Z');

class Memory {
  runs: RunRow[] = [];
  domains: DomainRow[] = [];
  private nextId = 1n;

  run(scheduleId: bigint | null, status: string, extra: Partial<RunRow> = {}): RunRow {
    const id = this.nextId++;
    const row: RunRow = {
      id,
      scheduleId,
      appSlug: null,
      origin: 'system',
      name: `task-${scheduleId}`,
      status,
      scheduledFor: new Date(T0.getTime() + Number(id) * 60_000),
      finishedAt: new Date(T0.getTime() + Number(id) * 60_000 + 5_000),
      ...extra,
    };
    this.runs.push(row);
    return row;
  }

  client(): AttentionClient {
    const backgroundRun = {
      groupBy: async (args: { by: ['scheduleId']; where: Where }) => {
        const max = new Map<bigint, bigint>();
        for (const row of this.runs.filter((r) => matches(r as unknown as Record<string, unknown>, args.where))) {
          const key = row.scheduleId!;
          if (!max.has(key) || row.id > max.get(key)!) max.set(key, row.id);
        }
        return [...max].map(([scheduleId, id]) => ({ scheduleId, _max: { id } }));
      },
      findMany: async (args: { where: Where }) =>
        this.runs
          .filter((r) => matches(r as unknown as Record<string, unknown>, args.where))
          .sort((a, b) => (a.id < b.id ? 1 : -1)),
    };
    const appDomain = {
      findMany: async (args: { where: Where }) =>
        this.domains
          .filter((d) => matches(d as unknown as Record<string, unknown>, args.where))
          .map((d) => ({ ...d, app: { slug: d.appSlug } })),
    };
    return { backgroundRun, appDomain } as unknown as AttentionClient;
  }
}

describe('AttentionService (AC-pv-21)', () => {
  it('is empty when nothing needs the owner', async () => {
    const db = new Memory();
    db.run(1n, 'succeeded');
    db.run(2n, 'skipped');
    expect(await new AttentionService(db.client()).items()).toEqual([]);
  });

  it('lists a final failure with retry and view output', async () => {
    const db = new Memory();
    db.run(1n, 'succeeded');
    const failed = db.run(1n, 'failed', { name: 'cert_retry' });
    const items = await new AttentionService(db.client()).items();
    expect(items).toEqual([
      {
        kind: 'run_failed',
        target: 'cert_retry',
        actions: ['retry', 'view_output'],
        runId: failed.id.toString(),
        origin: 'system',
        status: 'failed',
        since: failed.finishedAt,
      },
    ]);
  });

  it('counts a timeout that exhausted its attempts as a final failure', async () => {
    const db = new Memory();
    db.run(1n, 'timed_out');
    expect((await new AttentionService(db.client()).items()).map((i) => i.status)).toEqual(['timed_out']);
  });

  it('ignores runs still retrying, running or queued', async () => {
    const db = new Memory();
    db.run(1n, 'succeeded');
    db.run(1n, 'retrying');
    db.run(2n, 'running');
    db.run(3n, 'queued');
    expect(await new AttentionService(db.client()).items()).toEqual([]);
  });

  it('goes away when the next run ends well', async () => {
    const db = new Memory();
    db.run(1n, 'failed');
    const service = new AttentionService(db.client());
    expect(await service.items()).toHaveLength(1);
    db.run(1n, 'succeeded');
    expect(await service.items()).toEqual([]);
  });

  it('stays while the owner retry is still running, and a skipped run does not clear it', async () => {
    const db = new Memory();
    db.run(1n, 'failed');
    db.run(1n, 'skipped');
    db.run(1n, 'running');
    expect(await new AttentionService(db.client()).items()).toHaveLength(1);
  });

  it('a schedule that fails again reopens a single item pointing at the newest failure', async () => {
    const db = new Memory();
    db.run(1n, 'failed');
    db.run(1n, 'succeeded');
    db.run(1n, 'failed');
    const last = db.run(1n, 'failed');
    const items = await new AttentionService(db.client()).items();
    expect(items).toHaveLength(1);
    expect(items[0]!.runId).toBe(last.id.toString());
  });

  it('keeps one item per schedule, newest first, with the app of an app schedule', async () => {
    const db = new Memory();
    db.run(1n, 'failed');
    db.run(2n, 'failed', { origin: 'app', appSlug: 'blog', name: 'digest' });
    db.run(3n, 'succeeded');
    const items = await new AttentionService(db.client()).items();
    expect(items.map((i) => [i.target, i.appSlug])).toEqual([
      ['digest', 'blog'],
      ['task-1', undefined],
    ]);
  });

  it('ignores runs whose schedule is gone', async () => {
    const db = new Memory();
    db.run(null, 'failed');
    expect(await new AttentionService(db.client()).items()).toEqual([]);
  });

  it('lists a domain on HTTP only with view task until the certificate is issued or the domain removed', async () => {
    const db = new Memory();
    const updatedAt = new Date('2026-10-01T11:00:00Z');
    db.domains.push(
      { id: 1n, hostname: 'blog.example.com', certStatus: 'http_only_fallback', removedAt: null, updatedAt, appSlug: 'blog' },
      { id: 2n, hostname: 'shop.example.com', certStatus: 'issued', removedAt: null, updatedAt, appSlug: 'shop' },
      { id: 3n, hostname: 'old.example.com', certStatus: 'http_only_fallback', removedAt: T0, updatedAt, appSlug: 'old' },
    );
    db.run(1n, 'failed', { name: 'cert_retry' });
    const service = new AttentionService(db.client());

    const items = await service.items();
    expect(items.map((i) => i.kind)).toEqual(['run_failed', 'domain_http_only']);
    expect(items[1]).toEqual({
      kind: 'domain_http_only',
      target: 'blog.example.com',
      actions: ['view_task'],
      appSlug: 'blog',
      since: updatedAt,
    });

    db.domains[0]!.certStatus = 'issued';
    expect((await service.items()).map((i) => i.kind)).toEqual(['run_failed']);
  });
});
