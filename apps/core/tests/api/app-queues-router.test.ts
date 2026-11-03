// play-vivo Phase 5 — the `appQueues` router (CAP-pv-app-queues, IF-pv-12).
// Same pattern as the other router tests: createCaller over a stubbed
// AppServices, no HTTP layer. The queue service is the real QueueService over
// the real PrismaQueueStore; only the database rows are an in-memory stand-in.
//
// AC-pv-34: the Queues tab lists, per queue, consumer, items waiting, state
//   and the definitive failures with time, item and error; a queue whose
//   worker is in crash loop (or stopped) shows "worker fora" (`worker_down`).
// AC-pv-45 (queues): every owner action is audited as
//   `background_owner_action` with the transport's author, `object: 'queue'`,
//   and "Esvaziar" records how many items went.

import type { PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { PrismaQueueStore, QueueService } from '../../src/background/queue-service.js';

// ---------------------------------------------------------------------------
// In-memory rows behind PrismaQueueStore (only the calls it makes).

type Row = Record<string, unknown>;

function matches(row: Row, where: Row | undefined, queueOf: (row: Row) => Row | undefined): boolean {
  for (const [key, cond] of Object.entries(where ?? {})) {
    if (key === 'queue') {
      const queue = queueOf(row);
      if (!queue || !matches(queue, cond as Row, queueOf)) return false;
      continue;
    }
    const value = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      const c = cond as { lte?: Date; lt?: Date; in?: unknown[] };
      if (c.in && !c.in.includes(value)) return false;
      if (c.lte && !(value instanceof Date && value.getTime() <= c.lte.getTime())) return false;
      if (c.lt && !(value instanceof Date && value.getTime() < c.lt.getTime())) return false;
      continue;
    }
    if (value !== cond) return false;
  }
  return true;
}

function fakeDb() {
  const apps: Row[] = [];
  const queues: Row[] = [];
  const items: Row[] = [];
  const workers: Row[] = [];
  let nextId = 100n;
  const queueOf = (item: Row) => queues.find((q) => q.id === item.queueId);
  const itemsWhere = (where?: Row) => items.filter((i) => matches(i, where, queueOf));
  const prisma = {
    app: {
      findUnique: async ({ where }: { where: { slug?: string; id?: bigint } }) => {
        const app = apps.find((a) => (where.slug !== undefined ? a.slug === where.slug : a.id === where.id));
        return app ? { ...app } : null;
      },
    },
    backgroundQueue: {
      findMany: async ({ where }: { where?: Row }) =>
        queues.filter((q) => matches(q, where, () => undefined)).sort((a, b) => Number(a.declaredOrder) - Number(b.declaredOrder)),
      findUnique: async ({ where }: { where: { appId_name: { appId: bigint; name: string } } }) =>
        queues.find((q) => q.appId === where.appId_name.appId && q.name === where.appId_name.name) ?? null,
      update: async ({ where, data }: { where: { id: bigint }; data: Row }) => {
        const queue = queues.find((q) => q.id === where.id)!;
        return Object.assign(queue, data);
      },
    },
    backgroundQueueItem: {
      create: async ({ data }: { data: Row }) => {
        const row = { id: nextId++, attempts: 0, leaseToken: null, leaseExpiresAt: null, lastError: null, failedAt: null, ...data };
        items.push(row);
        return { id: row.id };
      },
      findMany: async ({ where, take }: { where?: Row; take?: number }) => itemsWhere(where).slice(0, take ?? Infinity).map((i) => ({ ...i })),
      findUnique: async ({ where }: { where: { id: bigint } }) => {
        const item = items.find((i) => i.id === where.id);
        return item ? { ...item } : null;
      },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        const hit = itemsWhere(where);
        for (const item of hit) {
          for (const [key, value] of Object.entries(data)) {
            const inc = value as { increment?: number } | null;
            item[key] = inc && typeof inc === 'object' && 'increment' in inc ? Number(item[key]) + inc.increment! : value;
          }
        }
        return { count: hit.length };
      },
      deleteMany: async ({ where }: { where: Row }) => {
        const hit = new Set(itemsWhere(where));
        for (let i = items.length - 1; i >= 0; i -= 1) if (hit.has(items[i]!)) items.splice(i, 1);
        return { count: hit.size };
      },
      count: async ({ where }: { where: Row }) => itemsWhere(where).length,
    },
    backgroundWorker: {
      findMany: async ({ where }: { where: { appId: bigint } }) => workers.filter((w) => w.appId === where.appId),
    },
  };
  return { apps, queues, items, workers, prisma: prisma as unknown as PrismaClient };
}

function setup() {
  const db = fakeDb();
  db.apps.push({ id: 7n, slug: 'bg-probe' }, { id: 8n, slug: 'quiet-app' });
  db.queues.push(
    { id: 1n, appId: 7n, name: 'outbox', consumerKind: 'route', consumerTarget: '/queues/outbox', declaredOrder: 0, paused: false },
    { id: 2n, appId: 7n, name: 'jobs', consumerKind: 'worker', consumerTarget: 'probe-worker', declaredOrder: 1, paused: false },
  );
  db.workers.push({ appId: 7n, name: 'probe-worker', state: 'crash_loop' });
  const failedAt = new Date('2026-10-02T11:59:00Z');
  const item = (id: bigint, queueId: bigint, status: string, extra: Row = {}) =>
    db.items.push({
      id,
      queueId,
      appId: 7n,
      payload: JSON.stringify({ n: Number(id) }),
      status,
      attempts: status === 'dead' ? 4 : 0,
      nextAttemptAt: failedAt,
      leaseToken: null,
      leaseExpiresAt: null,
      lastError: status === 'dead' ? 'HTTP 500: consumidor falhou' : null,
      failedAt: status === 'dead' ? failedAt : null,
      ...extra,
    });
  item(1n, 1n, 'waiting');
  item(2n, 1n, 'waiting');
  item(3n, 1n, 'dead');
  item(4n, 1n, 'leased', { leaseToken: 't', leaseExpiresAt: new Date('2026-10-02T12:05:00Z') });
  item(5n, 2n, 'waiting');

  const auditLog: AuditEvent[] = [];
  const queueService = new QueueService({
    store: new PrismaQueueStore(db.prisma),
    audit: { log: (event) => auditLog.push(event) },
    now: () => new Date('2026-10-02T12:00:00Z'),
  });
  const services = { background: { queueService } } as unknown as AppServices;
  const ctx = (authenticated = true, actorUserId: string | null = 'owner-1'): Context => ({
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(actorUserId ? { userId: actorUserId } : {}) },
  });
  return {
    db,
    auditLog,
    caller: appRouter.createCaller(ctx()),
    anonymous: appRouter.createCaller(ctx(false)),
    missingActor: appRouter.createCaller(ctx(true, null)),
  };
}

describe('appQueues router (AC-pv-34, AC-pv-45)', () => {
  it('list shows consumer, waiting, state and the definitive failures with time, item and error', async () => {
    const t = setup();
    expect(await t.caller.appQueues.list({ slug: 'bg-probe' })).toEqual([
      {
        name: 'outbox',
        consumer: 'route:/queues/outbox',
        waiting: 2,
        state: 'active',
        dead: [{ id: '3', at: '2026-10-02T11:59:00.000Z', payloadPreview: '{"n":3}', error: 'HTTP 500: consumidor falhou' }],
      },
      { name: 'jobs', consumer: 'worker:probe-worker', waiting: 1, state: 'worker_down', dead: [] },
    ]);
  });

  it('a stopped consumer worker is also "worker fora"; a running one is active', async () => {
    const t = setup();
    t.db.workers[0]!.state = 'stopped';
    expect((await t.caller.appQueues.list({ slug: 'bg-probe' }))[1]).toMatchObject({ state: 'worker_down' });
    t.db.workers[0]!.state = 'running';
    expect((await t.caller.appQueues.list({ slug: 'bg-probe' }))[1]).toMatchObject({ state: 'active' });
  });

  it('an app without declared queues lists none; an unknown app is NOT_FOUND', async () => {
    const t = setup();
    expect(await t.caller.appQueues.list({ slug: 'quiet-app' })).toEqual([]);
    await expect(t.caller.appQueues.list({ slug: 'ghost' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('pause, resume, reprocessDead, discard and purge act and audit with the transport author and the count', async () => {
    const t = setup();
    const input = { slug: 'bg-probe', name: 'outbox', actorUserId: 'forged' };

    await expect(t.caller.appQueues.pause(input)).resolves.toEqual({ ok: true });
    expect(t.db.queues[0]).toMatchObject({ paused: true });
    expect((await t.caller.appQueues.list({ slug: 'bg-probe' }))[0]).toMatchObject({ state: 'paused' });
    await expect(t.caller.appQueues.resume(input)).resolves.toEqual({ ok: true });
    expect(t.db.queues[0]).toMatchObject({ paused: false });

    await expect(t.caller.appQueues.reprocessDead(input)).resolves.toEqual({ ok: true, count: 1 });
    expect(t.db.items.find((i) => i.id === 3n)).toMatchObject({ status: 'waiting', attempts: 0 });

    await expect(t.caller.appQueues.discard({ ...input, itemId: '3' })).resolves.toEqual({ ok: true });
    expect(t.db.items.some((i) => i.id === 3n)).toBe(false);
    expect(t.db.items.some((i) => i.id === 1n)).toBe(true);

    // Esvaziar: only the waiting items of that queue go; the leased one and the other queue stay.
    await expect(t.caller.appQueues.purge(input)).resolves.toEqual({ ok: true, deleted: 2 });
    expect(t.db.items.map((i) => i.id).sort()).toEqual([4n, 5n]);

    expect(t.auditLog.map((e) => e.metadata?.action)).toEqual(['pause', 'resume', 'reprocess_dead', 'discard', 'purge']);
    expect(t.auditLog[2]!.metadata).toMatchObject({ count: 1 });
    expect(t.auditLog[3]!.metadata).toMatchObject({ itemId: '3' });
    expect(t.auditLog[4]!.metadata).toMatchObject({ count: 2 });
    for (const event of t.auditLog) {
      expect(event).toMatchObject({
        appId: 7n,
        appSlug: 'bg-probe',
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        result: 'success',
        metadata: { actor_kind: 'panel', actor_transport: 'http', object: 'queue', objectKey: 'outbox' },
      });
    }
  });

  it('an unknown queue or item is NOT_FOUND and not audited; another queue\'s item is not discarded', async () => {
    const t = setup();
    await expect(t.caller.appQueues.pause({ slug: 'bg-probe', name: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(t.caller.appQueues.discard({ slug: 'bg-probe', name: 'outbox', itemId: '5' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(t.caller.appQueues.discard({ slug: 'bg-probe', name: 'outbox', itemId: '4' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(t.db.items).toHaveLength(5);
    expect(t.auditLog).toHaveLength(0);
  });

  it('without authentication every procedure is refused; without an actor the actions are', async () => {
    const t = setup();
    const input = { slug: 'bg-probe', name: 'outbox' };
    await expect(t.anonymous.appQueues.list({ slug: 'bg-probe' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    for (const action of ['pause', 'resume', 'reprocessDead', 'purge'] as const) {
      await expect(t.anonymous.appQueues[action](input)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
      await expect(t.missingActor.appQueues[action]({ ...input, actorUserId: 'forged' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    }
    await expect(t.anonymous.appQueues.discard({ ...input, itemId: '1' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(t.db.items).toHaveLength(5);
    expect(t.db.queues[0]).toMatchObject({ paused: false });
    expect(t.auditLog).toHaveLength(0);
  });
});
