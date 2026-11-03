import { describe, expect, it } from 'vitest';

import { RunsRetention, type RunsRetentionPrisma } from '../../src/background/runs-retention.js';

// AC-pv-18 / RULE-pv-06: executions older than 90 days are deleted, newer ones
// stay; heartbeat beats keep 7 days. The fake models answer the two calls the
// retention makes (findMany of ids, deleteMany by id).

const DAY = 24 * 60 * 60_000;
const NOW = new Date('2026-10-01T03:30:00Z');

interface Row {
  id: bigint;
  at: Date;
}

function fakeModel(column: 'createdAt' | 'receivedAt', rows: Row[]) {
  const calls = { findMany: 0, deleteMany: 0 };
  const model = {
    async findMany(args: { where: Record<string, { lt: Date }>; take: number }) {
      calls.findMany += 1;
      const cutoff = args.where[column]!.lt;
      return rows
        .filter((row) => row.at.getTime() < cutoff.getTime())
        .sort((a, b) => Number(a.id - b.id))
        .slice(0, args.take)
        .map((row) => ({ id: row.id }));
    },
    async deleteMany(args: { where: { id: { in: bigint[] } } }) {
      calls.deleteMany += 1;
      const ids = new Set(args.where.id.in);
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (ids.has(rows[i]!.id)) rows.splice(i, 1);
      }
      return { count: before - rows.length };
    },
  };
  return { model, calls };
}

function rowsAt(daysAgo: number[]): Row[] {
  return daysAgo.map((days, i) => ({ id: BigInt(i + 1), at: new Date(NOW.getTime() - days * DAY) }));
}

describe('RunsRetention (AC-pv-18, RULE-pv-06)', () => {
  it('deletes executions older than 90 days and keeps the newer ones', async () => {
    const runs = rowsAt([200, 91, 90.01, 89.99, 30, 0]);
    const beats = rowsAt([]);
    const prisma: RunsRetentionPrisma = {
      backgroundRun: fakeModel('createdAt', runs).model,
      heartbeatBeat: fakeModel('receivedAt', beats).model,
    };

    const result = await new RunsRetention({ prisma }).run(NOW);

    expect(result.runsDeleted, 'AC-pv-18: only executions older than 90 days are deleted').toBe(3);
    expect(result.runsCutoff.toISOString()).toBe(new Date(NOW.getTime() - 90 * DAY).toISOString());
    expect(runs.map((row) => row.id)).toEqual([4n, 5n, 6n]);
  });

  it('keeps 7 days of heartbeat beats', async () => {
    const beats = rowsAt([8, 7.5, 6.9, 0]);
    const prisma: RunsRetentionPrisma = {
      backgroundRun: fakeModel('createdAt', []).model,
      heartbeatBeat: fakeModel('receivedAt', beats).model,
    };

    const result = await new RunsRetention({ prisma }).run(NOW);

    expect(result.beatsDeleted).toBe(2);
    expect(beats.map((row) => row.id)).toEqual([3n, 4n]);
  });

  it('deletes in batches until nothing old is left', async () => {
    const runs = rowsAt(Array.from({ length: 7 }, () => 120).concat([1]));
    const fake = fakeModel('createdAt', runs);
    const prisma: RunsRetentionPrisma = {
      backgroundRun: fake.model,
      heartbeatBeat: fakeModel('receivedAt', []).model,
    };

    const result = await new RunsRetention({ prisma, batchSize: 3 }).run(NOW);

    expect(result.runsDeleted).toBe(7);
    expect(fake.calls.deleteMany).toBe(3);
    expect(runs).toHaveLength(1);
  });

  it('stops between batches once the run is aborted', async () => {
    const runs = rowsAt([120, 120, 120, 120]);
    const prisma: RunsRetentionPrisma = {
      backgroundRun: fakeModel('createdAt', runs).model,
      heartbeatBeat: fakeModel('receivedAt', []).model,
    };
    const controller = new AbortController();
    controller.abort('timed_out');

    const result = await new RunsRetention({ prisma, batchSize: 2 }).run(NOW, controller.signal);

    expect(result.runsDeleted).toBe(0);
    expect(runs).toHaveLength(4);
  });
});
