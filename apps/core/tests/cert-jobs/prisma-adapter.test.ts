import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { PrismaCertJobStore } from '../../src/cert-jobs/prisma-adapter.js';

// Fake `prisma.certJob` that the store hits. We only mock the methods used:
// create, findFirst, updateMany, update.

interface Row {
  id: bigint;
  appId: bigint | null;
  appDomainId: bigint | null;
  hostname: string;
  status: 'pending' | 'running' | 'issued' | 'failed' | 'abandoned';
  challenge: 'http_01' | 'dns_01';
  attempts: number;
  maxAttempts: number;
  lastAttemptAt: Date | null;
  nextRetryAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function makeFake() {
  const rows = new Map<bigint, Row>();
  let nextId = 1n;

  const matches = (row: Row, where: Record<string, unknown>): boolean => {
    if ('id' in where && row.id !== where.id) return false;
    if ('status' in where) {
      const status = where.status as
        | Row['status']
        | { in: Row['status'][] };
      if (typeof status === 'string') {
        if (row.status !== status) return false;
      } else if (status && 'in' in status) {
        if (!status.in.includes(row.status)) return false;
      }
    }
    if ('appDomainId' in where && row.appDomainId !== where.appDomainId) {
      return false;
    }
    if ('nextRetryAt' in where) {
      const cond = where.nextRetryAt as { lte?: Date };
      if (
        cond?.lte &&
        (row.nextRetryAt === null || row.nextRetryAt.getTime() > cond.lte.getTime())
      ) {
        return false;
      }
    }
    if ('updatedAt' in where) {
      const cond = where.updatedAt as { lt?: Date };
      if (cond?.lt && row.updatedAt.getTime() >= cond.lt.getTime()) return false;
    }
    return true;
  };

  const fakeModel = {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const id = nextId++;
      const now = new Date();
      const row: Row = {
        id,
        appId: (data.appId as bigint | null | undefined) ?? null,
        appDomainId: (data.appDomainId as bigint | null | undefined) ?? null,
        hostname: data.hostname as string,
        status: (data.status as Row['status']) ?? 'pending',
        challenge: data.challenge as Row['challenge'],
        attempts: (data.attempts as number) ?? 0,
        maxAttempts: 6,
        lastAttemptAt: null,
        nextRetryAt: (data.nextRetryAt as Date | undefined) ?? null,
        lastError: null,
        createdAt: now,
        updatedAt: now,
      };
      rows.set(id, row);
      return row;
    },
    findFirst: async ({
      where,
      orderBy,
    }: {
      where: Record<string, unknown>;
      orderBy?: { nextRetryAt?: 'asc' | 'desc' };
    }) => {
      const matched: Row[] = [];
      for (const row of rows.values()) {
        if (matches(row, where)) matched.push(row);
      }
      if (orderBy?.nextRetryAt === 'asc') {
        matched.sort(
          (a, b) =>
            (a.nextRetryAt?.getTime() ?? 0) - (b.nextRetryAt?.getTime() ?? 0),
        );
      }
      return matched[0] ?? null;
    },
    count: async ({ where }: { where: Record<string, unknown> }) =>
      [...rows.values()].filter((row) => matches(row, where)).length,
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Partial<Row>;
    }) => {
      let count = 0;
      for (const row of rows.values()) {
        if (matches(row, where)) {
          Object.assign(row, data, { updatedAt: new Date() });
          count++;
        }
      }
      return { count };
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: bigint };
      data: Partial<Row>;
    }) => {
      const row = rows.get(where.id);
      if (!row) throw new Error(`row not found: ${where.id}`);
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    },
  };

  return {
    prisma: { certJob: fakeModel } as unknown as PrismaClient,
    rows,
  };
}

describe('PrismaCertJobStore', () => {
  it('enqueue persists a pending job lowercased hostname + attempts=0', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const job = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'Demo.Example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T10:00:00Z'),
    });
    expect(job.hostname).toBe('demo.example.com');
    expect(job.status).toBe('pending');
    expect(job.attempts).toBe(0);
    expect(rows.size).toBe(1);
  });

  it('claimNextPending picks the oldest due job and flips it to running', async () => {
    const { prisma } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const a = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'a.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    await store.enqueue({
      appId: 10n,
      appDomainId: 101n,
      hostname: 'b.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T10:00:00Z'),
    });

    const claimed = await store.claimNextPending(new Date('2026-05-23T11:00:00Z'));
    expect(claimed?.id).toBe(a.id);
    expect(claimed?.status).toBe('running');
  });

  it('claimNextPending skips jobs whose next_retry_at is in the future', async () => {
    const { prisma } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'future.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T20:00:00Z'),
    });
    const claimed = await store.claimNextPending(new Date('2026-05-23T10:00:00Z'));
    expect(claimed).toBeNull();
  });

  it('claimNextPending returns null when the queue is empty', async () => {
    const { prisma } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    expect(await store.claimNextPending(new Date())).toBeNull();
  });

  it('markIssued transitions to issued + clears lastError', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const job = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    await store.markIssued(job.id, new Date('2026-05-23T09:01:30Z'));
    const after = rows.get(job.id)!;
    expect(after.status).toBe('issued');
    expect(after.lastError).toBeNull();
  });

  it('markFailedRetry bumps attempts, captures error, and reschedules', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const job = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    await store.markFailedRetry({
      id: job.id,
      attempts: 1,
      nextRetryAt: new Date('2026-05-23T09:05:00Z'),
      lastError: 'DNS not propagated yet',
      lastAttemptAt: new Date('2026-05-23T09:01:00Z'),
    });
    const after = rows.get(job.id)!;
    expect(after.status).toBe('pending');
    expect(after.attempts).toBe(1);
    expect(after.lastError).toBe('DNS not propagated yet');
    expect(after.nextRetryAt?.toISOString()).toBe('2026-05-23T09:05:00.000Z');
  });

  it('markAbandoned flips status with attempts captured', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const job = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    await store.markAbandoned({
      id: job.id,
      attempts: 6,
      lastError: 'rate limited',
      lastAttemptAt: new Date('2026-05-24T09:00:00Z'),
    });
    const after = rows.get(job.id)!;
    expect(after.status).toBe('abandoned');
    expect(after.attempts).toBe(6);
  });

  it('abandonByDomain bulk-abandons pending+running rows of the domain (BR-CP-05)', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const j1 = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    const j2 = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:05:00Z'),
    });
    const otherDomain = await store.enqueue({
      appId: 10n,
      appDomainId: 200n,
      hostname: 'other.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    // Flip j1 to running first to verify it still gets caught by the bulk update.
    await store.claimNextPending(new Date('2026-05-23T09:01:00Z'));

    const count = await store.abandonByDomain(
      100n,
      'unbound by operator',
      new Date('2026-05-23T10:00:00Z'),
    );
    expect(count).toBe(2);
    expect(rows.get(j1.id)!.status).toBe('abandoned');
    expect(rows.get(j2.id)!.status).toBe('abandoned');
    expect(rows.get(otherDomain.id)!.status).toBe('pending');
  });

  it('findById returns the row or null', async () => {
    const { prisma } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const job = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    expect((await store.findById(job.id))?.id).toBe(job.id);
    expect(await store.findById(9999n)).toBeNull();
  });

  // play-vivo AC-pv-15: a job stuck in `running` by a restart goes back to
  // `pending` keeping the attempt count and the scheduled retry time.
  it('releaseStale returns stuck running jobs to pending without touching attempts or next_retry_at', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    const scheduled = new Date('2026-05-23T09:30:00Z');
    const stuck = await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'stuck.example.com',
      challenge: 'http_01',
      nextRetryAt: scheduled,
    });
    const fresh = await store.enqueue({
      appId: 10n,
      appDomainId: 101n,
      hostname: 'fresh.example.com',
      challenge: 'http_01',
      nextRetryAt: scheduled,
    });
    Object.assign(rows.get(stuck.id)!, {
      status: 'running',
      attempts: 3,
      updatedAt: new Date('2026-05-23T09:31:00Z'),
    });
    Object.assign(rows.get(fresh.id)!, {
      status: 'running',
      attempts: 1,
      updatedAt: new Date('2026-05-23T09:55:00Z'),
    });

    const released = await store.releaseStale(new Date('2026-05-23T09:45:00Z'));

    expect(released).toBe(1);
    expect(rows.get(stuck.id)).toMatchObject({ status: 'pending', attempts: 3, nextRetryAt: scheduled });
    expect(rows.get(fresh.id)!.status).toBe('running');
  });

  it('countDuePending counts only pending jobs whose retry time has come', async () => {
    const { prisma } = makeFake();
    const store = new PrismaCertJobStore(prisma);
    await store.enqueue({
      appId: 10n,
      appDomainId: 100n,
      hostname: 'due.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T09:00:00Z'),
    });
    await store.enqueue({
      appId: 10n,
      appDomainId: 101n,
      hostname: 'later.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T12:00:00Z'),
    });
    expect(await store.countDuePending(new Date('2026-05-23T10:00:00Z'))).toBe(1);
    expect(await store.countDuePending(new Date('2026-05-23T08:00:00Z'))).toBe(0);
  });
});
