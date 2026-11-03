// play-vivo Phase 5 — an item the app publishes reaches the declared consumer
// (AC-pv-33, AC-pv-46, CAP-pv-app-queues, RULE-pv-13).
//
// The path under test is the production composition: `buildServices` wires
// the QueueService (PrismaQueueStore, RouteQueueDeliverer over the app's port
// in `app_ports` and the secret read from the app's `.env`), hands it to the
// engine's tick and exposes it with the secret reader that the core's
// `/background/v1` plugin uses. The apps are real HTTP servers on ports of the
// marketplace pool that refuse any call without their own secret. Only the
// database rows are an in-memory stand-in.
//
// - route consumer: one item per call, `{ id, queue, attempt, payload }`,
//   only on the owning app's port; a failing route is retried up to 3 times
//   and the item becomes a definitive failure with its error.
// - worker consumer: claims through the API, acknowledges; an expired lease
//   goes back to the queue on the engine's tick.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify, { type FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { buildServices } from '../../src/api/services.js';
import { appApiRoutes } from '../../src/background/app-api-routes.js';
import { BACKGROUND_API_PATH, generateBackgroundSecret, PLAY_BACKGROUND_SECRET } from '../../src/background/app-secret.js';
import { BackgroundEngine } from '../../src/background/engine.js';
import { MAX_QUEUE_ATTEMPTS } from '../../src/background/queue-service.js';
import type { BackgroundRunStore } from '../../src/background/run-store.js';
import type { Downloader, Extractor } from '../../src/lifecycle/index.js';
import { POOLS } from '../../src/port-allocator/pools.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/index.js';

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
// The sample apps: record every call, refuse one without their own secret,
// fail when the payload asks to.

interface Delivered {
  path: string;
  authorization: string | null;
  body: { id: string; queue: string; attempt: number; payload: { fail?: boolean } | null };
}

class SampleApp {
  readonly calls: Delivered[] = [];
  private server: Server | null = null;
  port = 0;

  constructor(readonly secret: string) {}

  async start(skip: number[] = []): Promise<void> {
    const server = createServer((req: IncomingMessage, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const call: Delivered = { path: req.url ?? '', authorization: req.headers.authorization ?? null, body: JSON.parse(raw || 'null') };
        this.calls.push(call);
        if (call.authorization !== `Bearer ${this.secret}`) {
          res.writeHead(401).end('sem segredo');
          return;
        }
        if (call.body?.payload?.fail) {
          res.writeHead(500).end('consumidor falhou');
          return;
        }
        res.writeHead(200).end('ok');
      });
    });
    for (let port = POOLS.marketplace.start; port <= POOLS.marketplace.end; port += 1) {
      if (skip.includes(port)) continue;
      const bound = await new Promise<boolean>((resolve) => {
        server.once('error', () => resolve(false));
        server.listen(port, '127.0.0.1', () => resolve(true));
      });
      if (bound) {
        this.server = server;
        this.port = (server.address() as AddressInfo).port;
        return;
      }
    }
    throw new Error('no free port in the marketplace pool');
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }
}

const roots: string[] = [];
const probe = new SampleApp(generateBackgroundSecret('bg-probe'));
const other = new SampleApp(generateBackgroundSecret('other-app'));

beforeAll(async () => {
  await probe.start();
  await other.start([probe.port]);
});

afterAll(async () => {
  await probe.stop();
  await other.stop();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const servers: FastifyInstance[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
  probe.calls.length = 0;
  other.calls.length = 0;
});

async function setup() {
  const root = mkdtempSync(join(tmpdir(), 'pv-app-queues-'));
  roots.push(root);
  const db = fakeDb();
  for (const [id, slug, app] of [
    [7n, 'bg-probe', probe],
    [8n, 'other-app', other],
  ] as const) {
    // `<install_dir>/.env` with the app's own secret, where AppSecretReader reads it.
    const installDir = join(root, slug);
    mkdirSync(installDir);
    writeFileSync(join(installDir, '.env'), `${PLAY_BACKGROUND_SECRET}=${app.secret}\n`);
    db.apps.push({ id, slug, installDir });
  }
  db.queues.push(
    { id: 1n, appId: 7n, name: 'outbox', consumerKind: 'route', consumerTarget: '/queues/outbox', declaredOrder: 0, paused: false },
    { id: 2n, appId: 7n, name: 'jobs', consumerKind: 'worker', consumerTarget: 'probe-worker', declaredOrder: 1, paused: false },
    { id: 3n, appId: 8n, name: 'outbox', consumerKind: 'route', consumerTarget: '/queues/outbox', declaredOrder: 0, paused: false },
  );
  db.workers.push({ appId: 7n, name: 'probe-worker', state: 'running' });
  const ports = new Map([
    [7n, probe.port],
    [8n, other.port],
  ]);
  (db.prisma as unknown as Record<string, unknown>).appPort = {
    findUnique: async ({ where }: { where: { appId_processName: { appId: bigint; processName: string } } }) => {
      const port = where.appId_processName.processName === 'default' ? ports.get(where.appId_processName.appId) : undefined;
      return port ? { port } : null;
    },
  };

  let clock = new Date('2026-10-02T12:00:00Z');
  const services = buildServices({
    prisma: db.prisma,
    pm2Client: {} as unknown as Pm2ClientLike,
    installRoot: root,
    downloader: { download: async () => undefined } as unknown as Downloader,
    extractor: { extract: async () => undefined } as unknown as Extractor,
    corePort: 5181,
    now: () => clock,
  });
  const { queueService, appSecrets } = services.background;
  const api = Fastify();
  servers.push(api);
  await api.register(appApiRoutes, { prefix: BACKGROUND_API_PATH, queues: queueService, secrets: appSecrets });
  await api.ready();
  const post = async (path: string, secret: string, body?: unknown) => {
    const res = await api.inject({
      method: 'POST',
      url: `${BACKGROUND_API_PATH}${path}`,
      headers: { authorization: `Bearer ${secret}` },
      ...(body !== undefined ? { payload: body as object } : {}),
    });
    // The publish kicks a delivery pass; wait for it like the beat would.
    await queueService.deliverDue();
    return res;
  };
  return { db, services, queueService, post, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
}

describe('app queue → route consumer (AC-pv-33, AC-pv-46)', () => {
  it('a published item is delivered once to the route of the app that owns the queue', async () => {
    const t = await setup();
    const res = await t.post('/queues/outbox/items', probe.secret, { payload: { order: 42 } });
    expect(res.statusCode).toBe(202);
    const id = res.json().id as string;

    expect(probe.calls).toEqual([
      { path: '/queues/outbox', authorization: `Bearer ${probe.secret}`, body: { id, queue: 'outbox', attempt: 1, payload: { order: 42 } } },
    ]);
    // RULE-pv-13: other-app declares a queue with the same name and route; it never sees the item.
    expect(other.calls).toHaveLength(0);
    expect(t.db.items).toHaveLength(0);
  });

  it('a failing route is retried up to 3 times, then the item is a definitive failure with its error', async () => {
    const t = await setup();
    const id = (await t.post('/queues/outbox/items', probe.secret, { payload: { fail: true } })).json().id as string;
    for (let attempt = 2; attempt <= MAX_QUEUE_ATTEMPTS; attempt += 1) {
      t.advance(31 * 60_000);
      await t.queueService.deliverDue();
    }
    t.advance(31 * 60_000);
    await t.queueService.deliverDue();

    expect(MAX_QUEUE_ATTEMPTS).toBe(4);
    expect(probe.calls.map((c) => c.body.attempt)).toEqual([1, 2, 3, 4]);
    expect(other.calls).toHaveLength(0);
    const [outbox] = await t.queueService.list('bg-probe');
    expect(outbox).toMatchObject({ name: 'outbox', waiting: 0, state: 'active' });
    expect(outbox!.dead).toEqual([
      { id, at: expect.any(String), payloadPreview: '{"fail":true}', error: 'HTTP 500: consumidor falhou' },
    ]);
  });

  it('a paused queue accepts the item and delivers nothing until resumed', async () => {
    const t = await setup();
    await t.queueService.pause({ slug: 'bg-probe', name: 'outbox', actorUserId: 'owner-1' });
    expect((await t.post('/queues/outbox/items', probe.secret, { payload: { n: 1 } })).statusCode).toBe(202);
    expect(probe.calls).toHaveLength(0);
    expect(t.db.items).toEqual([expect.objectContaining({ status: 'waiting' })]);

    await t.queueService.resume({ slug: 'bg-probe', name: 'outbox', actorUserId: 'owner-1' });
    await t.queueService.deliverDue();
    expect(probe.calls).toHaveLength(1);
    expect(t.db.items).toHaveLength(0);
  });

  it("publishing with another app's secret into a queue that app did not declare writes nothing", async () => {
    const t = await setup();
    expect((await t.post('/queues/jobs/items', other.secret, { payload: 1 })).statusCode).toBe(404);
    expect(t.db.items).toHaveLength(0);
    expect(probe.calls).toHaveLength(0);
  });
});

describe('app queue → worker consumer and the engine tick (AC-pv-33)', () => {
  it('the worker claims the item and acknowledges it', async () => {
    const t = await setup();
    await t.post('/queues/jobs/items', probe.secret, { payload: { job: 'thumb' } });
    expect(probe.calls).toHaveLength(0);

    const claim = await t.post('/queues/jobs/claim', probe.secret, { max: 5, leaseSeconds: 60 });
    const items = claim.json().items as Array<{ id: string; payload: unknown; attempt: number }>;
    expect(items).toEqual([{ id: expect.any(String), payload: { job: 'thumb' }, attempt: 1 }]);
    expect((await t.post(`/queue-items/${items[0]!.id}/ack`, probe.secret, { attempt: items[0]!.attempt })).statusCode).toBe(204);
    expect(t.db.items).toHaveLength(0);
  });

  it('buildServices hands the queue service to the engine, whose tick releases expired leases and delivers routes', async () => {
    const t = await setup();
    expect((t.services.background.engine as unknown as { queues: unknown }).queues).toBe(t.queueService);

    await t.queueService.pause({ slug: 'bg-probe', name: 'outbox', actorUserId: 'owner-1' });
    await t.post('/queues/outbox/items', probe.secret, { payload: { n: 1 } });
    await t.post('/queues/jobs/items', probe.secret, { payload: { job: 1 } });
    const [claimed] = (await t.post('/queues/jobs/claim', probe.secret, { leaseSeconds: 1 })).json().items as Array<{ id: string }>;
    await t.queueService.resume({ slug: 'bg-probe', name: 'outbox', actorUserId: 'owner-1' });
    t.advance(2_000);

    const runStore = {
      listSchedules: async () => [],
      activeScheduleIds: async () => new Set<string>(),
      materialize: async () => 0,
      saveCursors: async () => undefined,
      releaseDueRetries: async () => 0,
      listByStatus: async () => [],
    } as unknown as BackgroundRunStore;
    const engine = new BackgroundEngine({ store: runStore, executors: {}, queues: t.queueService, now: () => new Date() });
    await engine.tick();
    await engine.waitForIdle();

    // The route item went out on the tick; the worker's expired lease is back, counted as an attempt.
    expect(probe.calls.map((c) => c.body.payload)).toEqual([{ n: 1 }]);
    expect(t.db.items).toEqual([
      expect.objectContaining({ id: BigInt(claimed!.id), status: 'waiting', attempts: 1, leaseToken: null }),
    ]);
    expect(String(t.db.items[0]!.lastError)).not.toHaveLength(0);
  });
});
