// play-vivo Phase 5 — app queues: delivery, retries, leases and the owner's
// actions (CAP-pv-app-queues, AC-pv-33, AC-pv-35, AC-pv-45, RULE-pv-13).
//
// QueueService runs over an in-memory QueueStore that keeps the guards of the
// Prisma store (lease only while waiting, settle only while leased with the
// same token). The route deliverer is a stand-in for the app's route; the
// RouteQueueDeliverer itself is exercised against a fake fetch at the end.

import { describe, expect, it } from 'vitest';

import type { AuditEvent } from '../../src/audit/types.js';
import { POOLS } from '../../src/port-allocator/pools.js';
import {
  MAX_QUEUE_PAYLOAD_BYTES,
  QueueConsumerError,
  QueueItemNotFoundError,
  QueueNotFoundError,
  QueuePayloadError,
  PrismaQueueStore,
  QueueService,
  RouteQueueDeliverer,
  type QueueDelivery,
  type QueueDeliveryResult,
  type QueueItemOutcome,
  type QueueItemRecord,
  type QueueRecord,
  type QueueStore,
} from '../../src/background/queue-service.js';

const MINUTE = 60_000;

class MemoryQueueStore implements QueueStore {
  apps = new Map<string, { id: string; slug: string }>();
  queues: QueueRecord[] = [];
  items: QueueItemRecord[] = [];
  workers = new Map<string, Map<string, string>>();
  private nextId = 1;

  addApp(id: string, slug: string): void {
    this.apps.set(slug, { id, slug });
  }

  addQueue(appId: string, name: string, consumer: string): QueueRecord {
    const [kind, target] = consumer.split(/:(.*)/s) as [string, string];
    const queue = { id: String(100 + this.queues.length), appId, name, consumerKind: kind, consumerTarget: target, paused: false };
    this.queues.push(queue);
    return queue;
  }

  async findApp(slug: string) {
    return this.apps.get(slug) ?? null;
  }
  async findAppById(id: string) {
    return [...this.apps.values()].find((a) => a.id === id) ?? null;
  }
  async listQueues(appId: string) {
    return this.queues.filter((q) => q.appId === appId).map((q) => ({ ...q }));
  }
  async findQueue(appId: string, name: string) {
    const queue = this.queues.find((q) => q.appId === appId && q.name === name);
    return queue ? { ...queue } : null;
  }
  async insertItem(input: { queueId: string; appId: string; payload: string; now: Date }) {
    const id = String(this.nextId++);
    this.items.push({
      id,
      queueId: input.queueId,
      appId: input.appId,
      payload: input.payload,
      status: 'waiting',
      attempts: 0,
      nextAttemptAt: input.now,
      leaseToken: null,
      leaseExpiresAt: null,
      lastError: null,
      failedAt: null,
    });
    return id;
  }
  async leaseDue(input: { queueId?: string; routeOnly?: boolean; now: Date; limit: number; token: string; leaseExpiresAt: Date }) {
    const due = this.items
      .filter((item) => item.status === 'waiting' && item.nextAttemptAt.getTime() <= input.now.getTime())
      .filter((item) => !input.queueId || item.queueId === input.queueId)
      .filter((item) => {
        // Same recheck as the Prisma lease: a queue paused meanwhile hands nothing.
        const queue = this.queues.find((q) => q.id === item.queueId);
        if (queue === undefined || queue.paused) return false;
        return !input.routeOnly || queue.consumerKind === 'route';
      })
      .slice(0, input.limit);
    for (const item of due) {
      item.status = 'leased';
      item.leaseToken = input.token;
      item.leaseExpiresAt = input.leaseExpiresAt;
      item.attempts += 1;
    }
    return due.map((item) => ({ ...item }));
  }
  async findItem(id: string) {
    const item = this.items.find((i) => i.id === id);
    return item ? { ...item } : null;
  }
  async settle(id: string, guard: { token?: string; attempts?: number; liveAt?: Date }, outcome: QueueItemOutcome) {
    const item = this.items.find((i) => i.id === id);
    if (!item || item.status !== 'leased' || (guard.token && item.leaseToken !== guard.token)) return false;
    if (guard.attempts !== undefined && item.attempts !== guard.attempts) return false;
    if (guard.liveAt && (!item.leaseExpiresAt || item.leaseExpiresAt.getTime() < guard.liveAt.getTime())) return false;
    if (outcome.kind === 'ack') {
      this.items = this.items.filter((i) => i !== item);
      return true;
    }
    item.leaseToken = null;
    item.leaseExpiresAt = null;
    item.lastError = outcome.error;
    if (outcome.kind === 'retry') {
      item.status = 'waiting';
      item.nextAttemptAt = outcome.nextAttemptAt;
    } else {
      item.status = 'dead';
      item.failedAt = outcome.failedAt;
    }
    return true;
  }
  async listExpiredLeases(now: Date, limit: number) {
    return this.items
      .filter((i) => i.status === 'leased' && i.leaseExpiresAt && i.leaseExpiresAt.getTime() < now.getTime())
      .slice(0, limit)
      .map((i) => ({ ...i }));
  }
  async countWaiting(queueId: string) {
    return this.items.filter((i) => i.queueId === queueId && i.status === 'waiting').length;
  }
  async listDead(queueId: string, limit: number) {
    return this.items.filter((i) => i.queueId === queueId && i.status === 'dead').slice(0, limit);
  }
  async setPaused(queueId: string, paused: boolean) {
    const queue = this.queues.find((q) => q.id === queueId);
    if (queue) queue.paused = paused;
  }
  async reprocessDead(queueId: string, now: Date) {
    const dead = this.items.filter((i) => i.queueId === queueId && i.status === 'dead');
    for (const item of dead) {
      item.status = 'waiting';
      item.attempts = 0;
      item.nextAttemptAt = now;
      item.failedAt = null;
    }
    return dead.length;
  }
  async discardItem(queueId: string, itemId: string) {
    const before = this.items.length;
    this.items = this.items.filter((i) => !(i.id === itemId && i.queueId === queueId && i.status !== 'leased'));
    return this.items.length < before;
  }
  async purgeWaiting(queueId: string) {
    const before = this.items.length;
    this.items = this.items.filter((i) => !(i.queueId === queueId && i.status === 'waiting'));
    return before - this.items.length;
  }
  async workerStates(appId: string) {
    return new Map(this.workers.get(appId) ?? []);
  }
}

class StubRoute {
  calls: QueueDelivery[] = [];
  failWith: string | null = null;
  async deliver(input: QueueDelivery): Promise<QueueDeliveryResult> {
    this.calls.push(input);
    return this.failWith ? { ok: false, error: this.failWith } : { ok: true };
  }
}

function setup() {
  const store = new MemoryQueueStore();
  store.addApp('1', 'bg-probe');
  store.addApp('2', 'other-app');
  const outbox = store.addQueue('1', 'outbox', 'route:/api/outbox');
  const jobs = store.addQueue('1', 'jobs', 'worker:jobs-worker');
  store.addQueue('2', 'inbox', 'route:/api/inbox');
  store.workers.set('1', new Map([['jobs-worker', 'running']]));
  const clock = { now: new Date('2026-10-01T12:00:00Z') };
  const audit: AuditEvent[] = [];
  const route = new StubRoute();
  let tokens = 0;
  const service = new QueueService({
    store,
    deliverer: route,
    audit: { log: (event) => audit.push(event) },
    now: () => clock.now,
    newToken: () => `t${++tokens}`,
  });
  const advance = (ms: number) => {
    clock.now = new Date(clock.now.getTime() + ms);
  };
  return { store, outbox, jobs, clock, audit, route, service, advance };
}

const owner = { slug: 'bg-probe', actorUserId: 'u-1' };

describe('QueueService — delivery to the declared consumer (AC-pv-33)', () => {
  it('delivers a published item to the route consumer, one item per call, and acknowledges it', async () => {
    const { service, route, store } = setup();
    const { id } = await service.publish('bg-probe', 'outbox', { order: 7 });
    expect(await service.deliverDue()).toBe(1);
    expect(route.calls).toEqual([
      { appId: '1', appSlug: 'bg-probe', queue: 'outbox', route: '/api/outbox', itemId: id, payload: { order: 7 }, attempt: 1 },
    ]);
    expect(store.items).toHaveLength(0);
  });

  it('a worker consumer claims items with a lease and acknowledges them; the route pass never touches them', async () => {
    const { service, route, store } = setup();
    await service.publish('bg-probe', 'jobs', 'a');
    await service.publish('bg-probe', 'jobs', 'b');
    expect(await service.deliverDue()).toBe(0);
    expect(route.calls).toHaveLength(0);

    const claimed = await service.claim('bg-probe', 'jobs', { max: 10, leaseSeconds: 30 });
    expect(claimed.map((c) => [c.payload, c.attempt])).toEqual([
      ['a', 1],
      ['b', 1],
    ]);
    expect(await service.claim('bg-probe', 'jobs')).toEqual([]);
    await service.ack('bg-probe', claimed[0]!.id);
    expect(store.items.map((i) => i.payload)).toEqual(['"b"']);
  });

  it('claim on a route queue is refused (409 at the API)', async () => {
    const { service } = setup();
    await expect(service.claim('bg-probe', 'outbox')).rejects.toBeInstanceOf(QueueConsumerError);
  });

  it('a failing route is retried 3 times with backoff, then the item becomes a definitive failure', async () => {
    const { service, route, store, advance } = setup();
    route.failWith = 'HTTP 500: boom';
    await service.publish('bg-probe', 'outbox', { n: 1 });

    await service.deliverDue();
    expect(store.items[0]).toMatchObject({ status: 'waiting', attempts: 1, lastError: 'HTTP 500: boom' });
    // Not due before the backoff.
    expect(await service.deliverDue()).toBe(0);
    for (const delay of [1, 5, 30]) {
      advance(delay * MINUTE);
      expect(await service.deliverDue()).toBe(1);
    }
    expect(route.calls.map((c) => c.attempt)).toEqual([1, 2, 3, 4]);
    expect(store.items[0]).toMatchObject({ status: 'dead', attempts: 4, lastError: 'HTTP 500: boom' });
    advance(60 * MINUTE);
    expect(await service.deliverDue()).toBe(0);

    const [view] = (await service.list('bg-probe')).filter((q) => q.name === 'outbox');
    expect(view!.dead).toEqual([
      { id: store.items[0]!.id, at: expect.any(String), payloadPreview: '{"n":1}', error: 'HTTP 500: boom' },
    ]);
  });

  it('a worker failure follows the same retries and ends in the definitive failures', async () => {
    const { service, store, advance } = setup();
    await service.publish('bg-probe', 'jobs', 'x');
    const statuses: string[] = [];
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const [item] = await service.claim('bg-probe', 'jobs');
      expect(item!.attempt).toBe(attempt);
      statuses.push((await service.fail('bg-probe', item!.id, 'worker crashed')).status);
      advance(30 * MINUTE);
    }
    expect(statuses).toEqual(['waiting', 'waiting', 'waiting', 'dead']);
    expect(store.items[0]).toMatchObject({ status: 'dead', lastError: 'worker crashed' });
  });

  it('an expired lease goes back to the queue with the attempt counted; a late ack is refused', async () => {
    const { service, store, advance } = setup();
    await service.publish('bg-probe', 'jobs', 'slow');
    const [item] = await service.claim('bg-probe', 'jobs', { leaseSeconds: 30 });
    advance(31_000);
    expect(await service.releaseExpiredLeases()).toBe(1);
    expect(store.items[0]).toMatchObject({ status: 'waiting', attempts: 1, leaseToken: null });
    await expect(service.ack('bg-probe', item!.id)).rejects.toBeInstanceOf(QueueItemNotFoundError);
    advance(MINUTE);
    const [again] = await service.claim('bg-probe', 'jobs');
    expect(again!.attempt).toBe(2);
  });

  it('a holder whose lease expired cannot settle the item another worker re-leased (QA r1)', async () => {
    const { service, store, advance } = setup();
    await service.publish('bg-probe', 'jobs', 'slow');
    const [first] = await service.claim('bg-probe', 'jobs', { leaseSeconds: 30 });
    advance(31_000);
    await service.releaseExpiredLeases();
    advance(MINUTE);
    const [second] = await service.claim('bg-probe', 'jobs', { leaseSeconds: 30 });
    expect(second).toMatchObject({ id: first!.id, attempt: 2 });

    // The old holder answers late with its own attempt: refused, the live lease stays.
    await expect(service.ack('bg-probe', first!.id, { attempt: first!.attempt })).rejects.toBeInstanceOf(QueueItemNotFoundError);
    await expect(service.fail('bg-probe', first!.id, 'late', { attempt: first!.attempt })).rejects.toBeInstanceOf(
      QueueItemNotFoundError,
    );
    expect(store.items[0]).toMatchObject({ status: 'leased', attempts: 2, leaseToken: 't2' });

    await service.ack('bg-probe', second!.id, { attempt: second!.attempt });
    expect(store.items).toHaveLength(0);
  });

  it('an ack or fail after the lease expired is refused even before the release pass runs', async () => {
    const { service, store, advance } = setup();
    await service.publish('bg-probe', 'jobs', 'slow');
    const [item] = await service.claim('bg-probe', 'jobs', { leaseSeconds: 30 });
    advance(31_000);
    await expect(service.ack('bg-probe', item!.id)).rejects.toBeInstanceOf(QueueItemNotFoundError);
    await expect(service.fail('bg-probe', item!.id, 'late')).rejects.toBeInstanceOf(QueueItemNotFoundError);
    expect(await service.releaseExpiredLeases()).toBe(1);
    expect(store.items[0]).toMatchObject({ status: 'waiting', attempts: 1 });
  });

  it('a pause that lands while a worker claim is in flight leases nothing (QA r1, AC-pv-35)', async () => {
    const { service, store, jobs } = setup();
    await service.publish('bg-probe', 'jobs', 'a');
    const findQueue = store.findQueue.bind(store);
    store.findQueue = async (appId: string, name: string) => {
      const snapshot = await findQueue(appId, name);
      await store.setPaused(jobs.id, true);
      return snapshot;
    };
    expect(await service.claim('bg-probe', 'jobs')).toEqual([]);
    expect(store.items[0]).toMatchObject({ status: 'waiting', attempts: 0, leaseToken: null });
  });

  it('caps the claim at 10 items and the lease at 300 s', async () => {
    const { service, store, clock } = setup();
    for (let i = 0; i < 12; i += 1) await service.publish('bg-probe', 'jobs', i);
    const claimed = await service.claim('bg-probe', 'jobs', { max: 50, leaseSeconds: 9_999 });
    expect(claimed).toHaveLength(10);
    expect(store.items[0]!.leaseExpiresAt!.getTime() - clock.now.getTime()).toBe(300_000);
  });
});

describe('QueueService — isolation and limits (RULE-pv-13)', () => {
  it('a queue the app did not declare, or another app\'s queue, is not found and no item is written', async () => {
    const { service, store } = setup();
    await expect(service.publish('bg-probe', 'nope', 1)).rejects.toBeInstanceOf(QueueNotFoundError);
    await expect(service.publish('bg-probe', 'inbox', 1)).rejects.toBeInstanceOf(QueueNotFoundError);
    await expect(service.publish('ghost', 'outbox', 1)).rejects.toBeInstanceOf(QueueNotFoundError);
    expect(store.items).toHaveLength(0);
  });

  it('an app cannot acknowledge or fail another app\'s item', async () => {
    const { service } = setup();
    await service.publish('bg-probe', 'jobs', 'mine');
    const [item] = await service.claim('bg-probe', 'jobs');
    await expect(service.ack('other-app', item!.id)).rejects.toBeInstanceOf(QueueItemNotFoundError);
    await expect(service.fail('other-app', item!.id, 'x')).rejects.toBeInstanceOf(QueueItemNotFoundError);
  });

  it('refuses a payload above 256 KiB without writing it', async () => {
    const { service, store } = setup();
    const big = 'x'.repeat(MAX_QUEUE_PAYLOAD_BYTES);
    await expect(service.publish('bg-probe', 'outbox', big)).rejects.toMatchObject({ code: 'too_large' });
    await expect(service.publish('bg-probe', 'outbox', big)).rejects.toBeInstanceOf(QueuePayloadError);
    expect(store.items).toHaveLength(0);
  });
});

describe('QueueService — owner actions (AC-pv-35, AC-pv-45)', () => {
  it('a paused queue accepts items and delivers none; resuming delivers them', async () => {
    const { service, route, store, audit } = setup();
    await service.pause({ ...owner, name: 'outbox' });
    await service.pause({ ...owner, name: 'jobs' });
    await service.publish('bg-probe', 'outbox', 1);
    await service.publish('bg-probe', 'jobs', 2);
    expect(await service.deliverDue()).toBe(0);
    expect(await service.claim('bg-probe', 'jobs')).toEqual([]);
    expect(route.calls).toHaveLength(0);
    expect(store.items.map((i) => i.status)).toEqual(['waiting', 'waiting']);
    expect((await service.list('bg-probe')).map((q) => [q.name, q.state, q.waiting])).toEqual([
      ['outbox', 'paused', 1],
      ['jobs', 'paused', 1],
    ]);

    await service.resume({ ...owner, name: 'outbox' });
    expect(await service.deliverDue()).toBe(1);
    expect(audit.map((e) => e.metadata?.action)).toEqual(['pause', 'pause', 'resume']);
  });

  it('"Reprocessar falhas" puts the definitive failures back with a fresh count', async () => {
    const { service, route, store, advance, audit } = setup();
    route.failWith = 'HTTP 500';
    await service.publish('bg-probe', 'outbox', 'a');
    for (const delay of [0, 1, 5, 30]) {
      advance(delay * MINUTE);
      await service.deliverDue();
    }
    expect(store.items[0]!.status).toBe('dead');

    const result = await service.reprocessDead({ ...owner, name: 'outbox' });
    expect(result).toEqual({ ok: true, count: 1 });
    expect(store.items[0]).toMatchObject({ status: 'waiting', attempts: 0, failedAt: null });
    route.failWith = null;
    expect(await service.deliverDue()).toBe(1);
    expect(store.items).toHaveLength(0);
    expect(audit.at(-1)?.metadata).toMatchObject({ object: 'queue', objectKey: 'outbox', action: 'reprocess_dead', count: 1 });
  });

  it('"Descartar" removes only that item', async () => {
    const { service, store, audit } = setup();
    const a = await service.publish('bg-probe', 'outbox', 'a');
    await service.publish('bg-probe', 'outbox', 'b');
    await service.discard({ ...owner, name: 'outbox', itemId: a.id });
    expect(store.items.map((i) => i.payload)).toEqual(['"b"']);
    expect(audit.at(-1)?.metadata).toMatchObject({ object: 'queue', action: 'discard', itemId: a.id });
    await expect(service.discard({ ...owner, name: 'outbox', itemId: a.id })).rejects.toBeInstanceOf(
      QueueItemNotFoundError,
    );
    // An item of the queue is not reachable through another queue of the app.
    const b = store.items[0]!.id;
    await expect(service.discard({ ...owner, name: 'jobs', itemId: b })).rejects.toBeInstanceOf(QueueItemNotFoundError);
  });

  it('"Esvaziar" deletes only the waiting items and audits how many went (AC-pv-45)', async () => {
    const { service, store, audit, route, advance } = setup();
    route.failWith = 'HTTP 500';
    await service.publish('bg-probe', 'outbox', 'dead-one');
    for (const delay of [0, 1, 5, 30]) {
      advance(delay * MINUTE);
      await service.deliverDue();
    }
    await service.publish('bg-probe', 'outbox', 'w1');
    await service.publish('bg-probe', 'outbox', 'w2');
    await service.publish('bg-probe', 'jobs', 'other queue');

    const result = await service.purge({ ...owner, name: 'outbox' });
    expect(result).toEqual({ ok: true, count: 2 });
    expect(store.items.map((i) => [i.payload, i.status])).toEqual([
      ['"dead-one"', 'dead'],
      ['"other queue"', 'waiting'],
    ]);
    expect(audit.at(-1)).toMatchObject({
      appSlug: 'bg-probe',
      action: 'background_owner_action',
      actorUserId: 'u-1',
      result: 'success',
      metadata: { object: 'queue', objectKey: 'outbox', action: 'purge', count: 2 },
    });
  });

  it('every owner action names author, object and action in the audit (AC-pv-45)', async () => {
    const { service, audit } = setup();
    const item = await service.publish('bg-probe', 'outbox', 1);
    await service.pause({ ...owner, name: 'outbox', auditMetadata: { actorKind: 'user' } });
    await service.resume({ ...owner, name: 'outbox' });
    await service.reprocessDead({ ...owner, name: 'outbox' });
    await service.discard({ ...owner, name: 'outbox', itemId: item.id });
    await service.purge({ ...owner, name: 'outbox' });
    expect(audit.map((e) => [e.actorUserId, e.metadata?.object, e.metadata?.objectKey, e.metadata?.action])).toEqual([
      ['u-1', 'queue', 'outbox', 'pause'],
      ['u-1', 'queue', 'outbox', 'resume'],
      ['u-1', 'queue', 'outbox', 'reprocess_dead'],
      ['u-1', 'queue', 'outbox', 'discard'],
      ['u-1', 'queue', 'outbox', 'purge'],
    ]);
    expect(audit[0]!.metadata).toMatchObject({ actorKind: 'user' });
    expect(audit.every((e) => e.appId === 1n)).toBe(true);
  });

  it('an owner action on an undeclared queue is not found and not audited', async () => {
    const { service, audit } = setup();
    await expect(service.purge({ ...owner, name: 'inbox' })).rejects.toBeInstanceOf(QueueNotFoundError);
    expect(audit).toHaveLength(0);
  });
});

describe('QueueService.list', () => {
  it('shows consumer, waiting count and "worker fora" when the consuming worker is stopped or in crash loop', async () => {
    const { service, store } = setup();
    await service.publish('bg-probe', 'outbox', 1);
    expect(await service.list('bg-probe')).toEqual([
      { name: 'outbox', consumer: 'route:/api/outbox', waiting: 1, state: 'active', dead: [] },
      { name: 'jobs', consumer: 'worker:jobs-worker', waiting: 0, state: 'active', dead: [] },
    ]);
    store.workers.set('1', new Map([['jobs-worker', 'crash_loop']]));
    expect((await service.list('bg-probe'))[1]!.state).toBe('worker_down');
    store.workers.set('1', new Map([['jobs-worker', 'stopped']]));
    expect((await service.list('bg-probe'))[1]!.state).toBe('worker_down');
  });

  it('an app without queues lists none', async () => {
    const { service } = setup();
    expect(await service.list('other-app')).toHaveLength(1);
    const store = new MemoryQueueStore();
    store.addApp('9', 'empty');
    const empty = new QueueService({ store, audit: { log: () => undefined } });
    expect(await empty.list('empty')).toEqual([]);
  });
});

describe('PrismaQueueStore guards (QA r1)', () => {
  function recordingPrisma(rows: Record<string, unknown>[]) {
    const calls: { op: string; where: Record<string, unknown> }[] = [];
    const prisma = {
      backgroundQueueItem: {
        findMany: async ({ where }: { where: Record<string, unknown> }) => {
          calls.push({ op: 'findMany', where });
          return rows;
        },
        updateMany: async ({ where }: { where: Record<string, unknown> }) => {
          calls.push({ op: 'updateMany', where });
          return { count: 1 };
        },
        deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
          calls.push({ op: 'deleteMany', where });
          return { count: 1 };
        },
      },
    };
    return { calls, store: new PrismaQueueStore(prisma as unknown as ConstructorParameters<typeof PrismaQueueStore>[0]) };
  }
  const row = {
    id: 7n,
    queueId: 100n,
    appId: 1n,
    payload: '"a"',
    status: 'waiting',
    attempts: 0,
    nextAttemptAt: new Date(),
    leaseToken: null,
    leaseExpiresAt: null,
    lastError: null,
    failedAt: null,
  };

  it('the worker lease rechecks the pause in the read and in the compare-and-set', async () => {
    const { calls, store } = recordingPrisma([row]);
    await store.leaseDue({ queueId: '100', now: new Date(), limit: 1, token: 't', leaseExpiresAt: new Date() });
    expect(calls.map((c) => [c.op, c.where.queue])).toEqual([
      ['findMany', { paused: false }],
      ['updateMany', { paused: false }],
    ]);
    expect(calls[1]!.where).toMatchObject({ id: 7n, status: 'waiting' });
  });

  it('the route lease keeps the consumer kind and the pause in both steps', async () => {
    const { calls, store } = recordingPrisma([row]);
    await store.leaseDue({ routeOnly: true, now: new Date(), limit: 1, token: 't', leaseExpiresAt: new Date() });
    expect(calls.map((c) => c.where.queue)).toEqual([
      { paused: false, consumerKind: 'route' },
      { paused: false, consumerKind: 'route' },
    ]);
  });

  it('settling carries the lease generation and refuses an expired lease', async () => {
    const { calls, store } = recordingPrisma([]);
    const now = new Date('2026-10-01T12:00:00Z');
    await store.settle('7', { attempts: 2, liveAt: now }, { kind: 'ack' });
    await store.settle('7', { token: 't' }, { kind: 'retry', error: 'x', nextAttemptAt: now });
    expect(calls[0]).toEqual({ op: 'deleteMany', where: { id: 7n, status: 'leased', attempts: 2, leaseExpiresAt: { gte: now } } });
    expect(calls[1]).toEqual({ op: 'updateMany', where: { id: 7n, status: 'leased', leaseToken: 't' } });
  });
});

describe('RouteQueueDeliverer', () => {
  const port = POOLS.marketplace.start + 3;
  function deliverer(response: () => Response, secret: string | null = 'pbs1.bg-probe.s3cret') {
    const requests: { url: string; init: RequestInit }[] = [];
    const instance = new RouteQueueDeliverer({
      resolvePort: async (appId) => (appId === '1' ? port : null),
      secrets: { read: async () => secret },
      reservedPorts: [],
      fetch: (async (url: URL | string, init: RequestInit) => {
        requests.push({ url: String(url), init });
        return response();
      }) as typeof fetch,
    });
    return { instance, requests };
  }
  const delivery: QueueDelivery = {
    appId: '1',
    appSlug: 'bg-probe',
    queue: 'outbox',
    route: '/api/outbox',
    itemId: '5',
    payload: { a: 1 },
    attempt: 2,
  };

  it('POSTs one item to the app\'s own port with its secret', async () => {
    const { instance, requests } = deliverer(() => new Response(null, { status: 204 }));
    expect(await instance.deliver(delivery)).toEqual({ ok: true });
    expect(requests).toHaveLength(1);
    expect(requests[0]!.url).toBe(`http://127.0.0.1:${port}/api/outbox`);
    expect(requests[0]!.init.method).toBe('POST');
    expect(requests[0]!.init.redirect).toBe('manual');
    expect((requests[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer pbs1.bg-probe.s3cret');
    expect(JSON.parse(String(requests[0]!.init.body))).toEqual({ id: '5', queue: 'outbox', attempt: 2, payload: { a: 1 } });
  });

  it('a non-2xx answer fails with the status and the secret redacted', async () => {
    const { instance } = deliverer(() => new Response('bad pbs1.bg-probe.s3cret', { status: 500 }));
    expect(await instance.deliver(delivery)).toEqual({ ok: false, error: 'HTTP 500: bad [segredo omitido]' });
  });

  it('a redirect is refused and not followed', async () => {
    const { instance, requests } = deliverer(() => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:5181/' } }));
    const result = await instance.deliver(delivery);
    expect(result.ok).toBe(false);
    expect(requests).toHaveLength(1);
  });

  it('never calls without a port of the app or without the secret', async () => {
    const noPort = deliverer(() => new Response(null, { status: 204 }));
    expect((await noPort.instance.deliver({ ...delivery, appId: '2' })).ok).toBe(false);
    expect(noPort.requests).toHaveLength(0);
    const noSecret = deliverer(() => new Response(null, { status: 204 }), null);
    expect((await noSecret.instance.deliver(delivery)).ok).toBe(false);
    expect(noSecret.requests).toHaveLength(0);
  });
});
