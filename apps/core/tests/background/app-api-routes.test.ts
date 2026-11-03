// play-vivo Phase 5 — the app's local background API (CAP-pv-app-queues,
// IF-pv-10, RULE-pv-13).
//
// AC-pv-46: publishing with another app's secret, or into a queue the app did
//   not declare, is refused and no item is written; a forged or missing
//   secret is 401 before the body is read; a body above the 256 KiB cap is
//   413 and writes nothing.
// AC-pv-33 (app side): a worker claims, acknowledges and fails its own items;
//   another app can neither claim from nor settle them.
//
// The plugin runs inside a real Fastify instance (`inject`, no socket) over
// the real QueueService, PrismaQueueStore and AppSecretReader; only the
// database rows and the apps' `.env` files are stand-ins.

import Fastify, { type FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { afterEach, describe, expect, it } from 'vitest';

import { appApiRoutes } from '../../src/background/app-api-routes.js';
import {
  AppSecretReader,
  BACKGROUND_API_PATH,
  generateBackgroundSecret,
  PLAY_BACKGROUND_SECRET,
} from '../../src/background/app-secret.js';
import { MAX_QUEUE_PAYLOAD_BYTES, PrismaQueueStore, QueueService } from '../../src/background/queue-service.js';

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

// ---------------------------------------------------------------------------

const servers: FastifyInstance[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});

async function setup() {
  const db = fakeDb();
  db.apps.push({ id: 7n, slug: 'bg-probe', installDir: '/apps/bg-probe' }, { id: 8n, slug: 'other-app', installDir: '/apps/other-app' });
  db.queues.push(
    { id: 1n, appId: 7n, name: 'outbox', consumerKind: 'route', consumerTarget: '/queues/outbox', declaredOrder: 0, paused: false },
    { id: 2n, appId: 7n, name: 'jobs', consumerKind: 'worker', consumerTarget: 'probe-worker', declaredOrder: 1, paused: false },
    { id: 3n, appId: 8n, name: 'mail', consumerKind: 'worker', consumerTarget: 'mailer', declaredOrder: 0, paused: false },
  );
  const secrets = { 'bg-probe': generateBackgroundSecret('bg-probe'), 'other-app': generateBackgroundSecret('other-app') };
  const envs: Record<string, string> = {
    '/apps/bg-probe/.env': `${PLAY_BACKGROUND_SECRET}=${secrets['bg-probe']}\n`,
    '/apps/other-app/.env': `${PLAY_BACKGROUND_SECRET}=${secrets['other-app']}\n`,
  };
  const reader = new AppSecretReader({
    resolveEnvPath: async (slug) => (slug === 'bg-probe' || slug === 'other-app' ? `/apps/${slug}/.env` : null),
    fs: { stat: async () => ({ mtimeMs: 1, size: 1 }), readFile: async (path) => envs[path] ?? '' },
  });
  let clock = new Date('2026-10-02T12:00:00Z');
  const queues = new QueueService({ store: new PrismaQueueStore(db.prisma), audit: { log: () => undefined }, now: () => clock });
  const server = Fastify();
  servers.push(server);
  await server.register(appApiRoutes, { prefix: BACKGROUND_API_PATH, queues, secrets: reader });
  await server.ready();

  const post = (path: string, secret: string | null, body?: unknown) =>
    server.inject({
      method: 'POST',
      url: `${BACKGROUND_API_PATH}${path}`,
      headers: secret ? { authorization: `Bearer ${secret}` } : {},
      ...(body !== undefined ? { payload: body as object } : {}),
    });
  return { db, queues, secrets, post, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
}

describe('background API — publishing (AC-pv-46)', () => {
  it('the app publishes into its own declared queue: 202 with the item id', async () => {
    const t = await setup();
    const res = await t.post('/queues/outbox/items', t.secrets['bg-probe'], { payload: { n: 1 } });
    expect(res.statusCode).toBe(202);
    const id = res.json().id as string;
    expect(t.db.items).toEqual([expect.objectContaining({ id: BigInt(id), appId: 7n, queueId: 1n, status: 'waiting', payload: '{"n":1}' })]);
  });

  it('without a secret, with a forged or malformed one it is 401 and nothing is written', async () => {
    const t = await setup();
    const forged = generateBackgroundSecret('bg-probe');
    for (const secret of [null, forged, 'not-a-secret']) {
      const res = await t.post('/queues/outbox/items', secret, { payload: 1 });
      expect(res.statusCode).toBe(401);
    }
    expect(t.db.items).toHaveLength(0);
  });

  it("another app's secret, or a queue the app did not declare, is 404 and no item enters", async () => {
    const t = await setup();
    // other-app does not declare `outbox`: its secret never reaches bg-probe's queue.
    expect((await t.post('/queues/outbox/items', t.secrets['other-app'], { payload: 1 })).statusCode).toBe(404);
    // bg-probe cannot publish into other-app's queue either.
    expect((await t.post('/queues/mail/items', t.secrets['bg-probe'], { payload: 1 })).statusCode).toBe(404);
    expect((await t.post('/queues/ghost/items', t.secrets['bg-probe'], { payload: 1 })).statusCode).toBe(404);
    expect(t.db.items).toHaveLength(0);
  });

  it('a payload above 256 KiB is 413 (service cap and body cap) and nothing is written', async () => {
    const t = await setup();
    const justAbove = await t.post('/queues/outbox/items', t.secrets['bg-probe'], { payload: 'x'.repeat(MAX_QUEUE_PAYLOAD_BYTES) });
    expect(justAbove.statusCode).toBe(413);
    const huge = await t.post('/queues/outbox/items', t.secrets['bg-probe'], { payload: 'x'.repeat(MAX_QUEUE_PAYLOAD_BYTES * 2) });
    expect(huge.statusCode).toBe(413);
    expect(t.db.items).toHaveLength(0);
    const fits = await t.post('/queues/outbox/items', t.secrets['bg-probe'], { payload: 'x'.repeat(MAX_QUEUE_PAYLOAD_BYTES - 100) });
    expect(fits.statusCode).toBe(202);
  });

  it('a body without payload is 400', async () => {
    const t = await setup();
    expect((await t.post('/queues/outbox/items', t.secrets['bg-probe'], { other: 1 })).statusCode).toBe(400);
    expect(t.db.items).toHaveLength(0);
  });
});

describe('background API — worker consumer (AC-pv-33, AC-pv-46)', () => {
  it.each(['ack', 'fail'])('AC-pv-33 / AC-pv-46: %s refuses an expired holder after the item is claimed again', async (operation) => {
    const t = await setup();
    await t.post('/queues/jobs/items', t.secrets['bg-probe'], { payload: 'leased twice' });
    const [first] = (await t.post('/queues/jobs/claim', t.secrets['bg-probe'], { leaseSeconds: 1 })).json().items;
    t.advance(1001);
    expect(await t.queues.releaseExpiredLeases()).toBe(1);
    t.advance(60_001);
    const [second] = (await t.post('/queues/jobs/claim', t.secrets['bg-probe'], { leaseSeconds: 300 })).json().items;
    expect(second).toMatchObject({ id: first.id, attempt: 2 });
    const path = `/queue-items/${first.id}/${operation}`;
    expect((await t.post(path, t.secrets['bg-probe'], { attempt: first.attempt, error: 'stale' })).statusCode).toBe(404);
    expect((await t.post(path, t.secrets['bg-probe'], { error: 'missing attempt' })).statusCode).toBe(400);
    expect(t.db.items).toEqual([expect.objectContaining({ status: 'leased', attempts: second.attempt })]);
    expect((await t.post(path, t.secrets['bg-probe'], { attempt: second.attempt, error: 'current' })).statusCode).toBe(204);
  });

  it('claim leases items of a worker queue; claim on a route queue is 409', async () => {
    const t = await setup();
    await t.post('/queues/jobs/items', t.secrets['bg-probe'], { payload: { job: 1 } });
    await t.post('/queues/jobs/items', t.secrets['bg-probe'], { payload: { job: 2 } });

    const claim = await t.post('/queues/jobs/claim', t.secrets['bg-probe'], { max: 1, leaseSeconds: 30 });
    expect(claim.statusCode).toBe(200);
    expect(claim.json().items).toEqual([{ id: expect.any(String), payload: { job: 1 }, attempt: 1 }]);
    expect((await t.post('/queues/outbox/claim', t.secrets['bg-probe'], {})).statusCode).toBe(409);
    expect((await t.post('/queues/jobs/claim', t.secrets['bg-probe'], { max: 11 })).statusCode).toBe(400);
    expect((await t.post('/queues/jobs/claim', t.secrets['bg-probe'], { leaseSeconds: 301 })).statusCode).toBe(400);
  });

  it("another app can neither claim from nor settle bg-probe's items", async () => {
    const t = await setup();
    await t.post('/queues/jobs/items', t.secrets['bg-probe'], { payload: 'a' });
    expect((await t.post('/queues/jobs/claim', t.secrets['other-app'], {})).statusCode).toBe(404);

    const [item] = (await t.post('/queues/jobs/claim', t.secrets['bg-probe'], {})).json().items as Array<{ id: string; attempt: number }>;
    expect((await t.post(`/queue-items/${item!.id}/ack`, t.secrets['other-app'], { attempt: item!.attempt })).statusCode).toBe(404);
    expect((await t.post(`/queue-items/${item!.id}/fail`, t.secrets['other-app'], { attempt: item!.attempt, error: 'x' })).statusCode).toBe(404);
    expect(t.db.items[0]).toMatchObject({ status: 'leased' });
  });

  it('ack removes the item; fail puts it back with the error; after 3 retries it is a definitive failure', async () => {
    const t = await setup();
    await t.post('/queues/jobs/items', t.secrets['bg-probe'], { payload: 'done' });
    const [done] = (await t.post('/queues/jobs/claim', t.secrets['bg-probe'], {})).json().items as Array<{ id: string; attempt: number }>;
    expect((await t.post(`/queue-items/${done!.id}/ack`, t.secrets['bg-probe'], { attempt: done!.attempt })).statusCode).toBe(204);
    expect(t.db.items).toHaveLength(0);
    expect((await t.post(`/queue-items/${done!.id}/ack`, t.secrets['bg-probe'], { attempt: done!.attempt })).statusCode).toBe(404);

    await t.post('/queues/jobs/items', t.secrets['bg-probe'], { payload: 'boom' });
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const claimed = (await t.post('/queues/jobs/claim', t.secrets['bg-probe'], {})).json().items as Array<{ id: string; attempt: number }>;
      expect(claimed).toEqual([expect.objectContaining({ attempt })]);
      expect((await t.post(`/queue-items/${claimed[0]!.id}/fail`, t.secrets['bg-probe'], { attempt: claimed[0]!.attempt, error: `falhou ${attempt}` })).statusCode).toBe(204);
      t.advance(31 * 60_000);
    }
    expect(t.db.items).toEqual([expect.objectContaining({ status: 'dead', attempts: 4, lastError: 'falhou 4' })]);
    expect((await t.post('/queues/jobs/claim', t.secrets['bg-probe'], {})).json().items).toEqual([]);
  });
});
