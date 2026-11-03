// play-vivo Phase 3 — a declared schedule calls the app's route on its own
// port, at its minute, with the app's background secret (AC-pv-27,
// CAP-pv-app-schedules, RULE-pv-13).
//
// The path under test is the production composition: `buildServices` wires
// the `app` executor (AppRouteCaller over the app's port in `app_ports` and
// the secret read from the app's `.env`). That executor runs inside a real
// BackgroundEngine over an in-memory run store, and the "app" is a real HTTP
// server on a port of the marketplace pool that refuses any call without its
// secret. Only the database is a stand-in: the app row (install dir) and its
// port row.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { buildServices } from '../../src/api/services.js';
import { generateBackgroundSecret, PLAY_BACKGROUND_SECRET } from '../../src/background/app-secret.js';
import { BackgroundEngine, type RunExecutor } from '../../src/background/engine.js';
import type {
  AttemptOutcome,
  BackgroundRunStore,
  CreateRunInput,
  RunRecord,
  ScheduleCursor,
  ScheduleRecord,
} from '../../src/background/run-store.js';
import type { PlannedRun } from '../../src/background/schedule-plan.js';
import { ScheduleService } from '../../src/background/schedule-service.js';
import { ACTIVE_RUN_STATUSES, MAX_RUN_ATTEMPTS, type RunStatus } from '../../src/background/types.js';
import type { Downloader, Extractor } from '../../src/lifecycle/index.js';
import { POOLS } from '../../src/port-allocator/pools.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/index.js';

const SLUG = 'bg-probe';
const APP_ID = '42';
const SCHEDULE_ID = '7';
const MINUTE = new Date('2026-10-01T12:00:00Z');

// ---------------------------------------------------------------------------
// The sample app: records every call, refuses one without its secret.

interface ReceivedCall {
  method: string;
  path: string;
  authorization: string | null;
  runId: string | null;
  scheduledFor: string | null;
}

class SampleApp {
  readonly calls: ReceivedCall[] = [];
  /** When true, the app echoes the Authorization header back (a careless app). */
  echo = false;
  private server: Server | null = null;
  port = 0;

  constructor(private readonly secret: () => string) {}

  async start(): Promise<void> {
    const server = createServer((req: IncomingMessage, res) => {
      const call: ReceivedCall = {
        method: req.method ?? '',
        path: req.url ?? '',
        authorization: req.headers.authorization ?? null,
        runId: (req.headers['x-play-run-id'] as string | undefined) ?? null,
        scheduledFor: (req.headers['x-play-scheduled-for'] as string | undefined) ?? null,
      };
      this.calls.push(call);
      if (call.authorization !== `Bearer ${this.secret()}`) {
        res.writeHead(401, { 'content-type': 'text/plain' }).end('sem segredo');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(this.echo ? `ok; recebi ${call.authorization}` : 'ok');
    });
    // The caller only reaches ports of the marketplace pool: take a free one.
    for (let port = POOLS.marketplace.start; port <= POOLS.marketplace.end; port += 1) {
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

// ---------------------------------------------------------------------------
// In-memory run store with the database's two guarantees (unique dedup key,
// guarded state changes) — same shape as tests/background/engine.test.ts.

class MemoryRunStore implements BackgroundRunStore {
  readonly schedules = new Map<string, ScheduleRecord>();
  readonly runs = new Map<string, RunRecord>();
  private nextId = 1;

  addSchedule(partial: Partial<ScheduleRecord> & { id: string }): ScheduleRecord {
    const schedule: ScheduleRecord = {
      scheduleKey: `app:${APP_ID}:${partial.name ?? 'tick'}`,
      appId: APP_ID,
      appSlug: SLUG,
      origin: 'app',
      name: 'tick',
      route: '/api/cron/tick',
      method: 'POST',
      cron: '* * * * *',
      timezone: 'UTC',
      timeoutSeconds: 10,
      missedPolicy: 'skip',
      overlapPolicy: 'skip',
      paused: false,
      lastScheduledFor: new Date(MINUTE.getTime() - 60_000),
      createdAt: new Date('2026-10-01T00:00:00Z'),
      ...partial,
    };
    this.schedules.set(schedule.id, schedule);
    return schedule;
  }

  private addRun(partial: Partial<RunRecord> & { scheduleId: string }): RunRecord {
    const id = String(this.nextId++);
    const schedule = this.schedules.get(partial.scheduleId)!;
    const run: RunRecord = {
      id,
      appId: schedule.appId,
      appSlug: schedule.appSlug,
      origin: schedule.origin,
      name: schedule.name,
      trigger: 'schedule',
      status: 'queued',
      dedupKey: `seed:${id}`,
      scheduledFor: MINUTE,
      attempt: 1,
      maxAttempts: MAX_RUN_ATTEMPTS,
      timeoutSeconds: schedule.timeoutSeconds,
      startedAt: null,
      finishedAt: null,
      durationMs: null,
      nextAttemptAt: null,
      failureReason: null,
      httpStatus: null,
      output: null,
      outputTruncated: false,
      createdAt: MINUTE,
      ...partial,
    };
    this.runs.set(id, run);
    return run;
  }

  all(): RunRecord[] {
    return [...this.runs.values()];
  }

  async listSchedules() {
    return [...this.schedules.values()].map((s) => ({ ...s }));
  }

  async findSchedule(id: string) {
    const s = this.schedules.get(id);
    return s ? { ...s } : null;
  }

  async activeScheduleIds() {
    return new Set(
      this.all()
        .filter((r) => (ACTIVE_RUN_STATUSES as readonly string[]).includes(r.status))
        .map((r) => r.scheduleId!),
    );
  }

  private hasKey(key: string | null): boolean {
    return key !== null && this.all().some((r) => r.dedupKey === key);
  }

  async materialize(runs: readonly PlannedRun[], schedules: ReadonlyMap<string, ScheduleRecord>) {
    let created = 0;
    for (const planned of runs) {
      if (!schedules.get(planned.scheduleId) || this.hasKey(planned.dedupKey)) continue;
      this.addRun({
        scheduleId: planned.scheduleId,
        trigger: planned.trigger,
        status: planned.status,
        dedupKey: planned.dedupKey,
        scheduledFor: planned.scheduledFor,
        finishedAt: planned.status === 'queued' ? null : planned.scheduledFor,
      });
      created += 1;
    }
    return created;
  }

  async saveCursors(cursors: readonly ScheduleCursor[]) {
    for (const c of cursors) {
      const s = this.schedules.get(c.scheduleId);
      if (s) s.lastScheduledFor = c.lastScheduledFor;
    }
  }

  async createRun(input: CreateRunInput) {
    if (this.hasKey(input.dedupKey)) return null;
    return {
      ...this.addRun({
        scheduleId: input.schedule.id,
        trigger: input.trigger,
        dedupKey: input.dedupKey,
        scheduledFor: input.scheduledFor,
      }),
    };
  }

  async releaseDueRetries(now: Date) {
    let count = 0;
    for (const r of this.runs.values()) {
      if (r.status === 'retrying' && r.nextAttemptAt && r.nextAttemptAt <= now) {
        Object.assign(r, { status: 'queued', attempt: r.attempt + 1, nextAttemptAt: null });
        count += 1;
      }
    }
    return count;
  }

  async listByStatus(statuses: readonly RunStatus[]) {
    return this.all()
      .filter((r) => statuses.includes(r.status))
      .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime() || Number(a.id) - Number(b.id))
      .map((r) => ({ ...r }));
  }

  async findRun(id: string) {
    const r = this.runs.get(id);
    return r ? { ...r } : null;
  }

  private guarded(id: string, from: readonly RunStatus[], patch: Partial<RunRecord>): boolean {
    const r = this.runs.get(id);
    if (!r || !from.includes(r.status)) return false;
    Object.assign(r, patch);
    return true;
  }

  async claimQueued(id: string, now: Date) {
    if (!this.guarded(id, ['queued'], { status: 'running', startedAt: now, finishedAt: null, durationMs: null })) return null;
    return { ...this.runs.get(id)! };
  }

  async finish(id: string, status: RunStatus, outcome: AttemptOutcome) {
    return this.guarded(id, ['running'], { status, nextAttemptAt: null, ...outcome });
  }

  async scheduleRetry(id: string, outcome: AttemptOutcome, nextAttemptAt: Date) {
    return this.guarded(id, ['running'], { status: 'retrying', nextAttemptAt, ...outcome });
  }

  async cancelPending(id: string, now: Date) {
    return this.guarded(id, ['queued', 'retrying'], { status: 'cancelled', finishedAt: now, nextAttemptAt: null });
  }
}

// ---------------------------------------------------------------------------
// Composition

let installDir: string;
let secret: string;
const app = new SampleApp(() => secret);

function writeEnv(values: Record<string, string>): void {
  const body = Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  writeFileSync(join(installDir, '.env'), `${body}\n`);
}

/** The `app` executor exactly as buildServices wires it, over a stand-in database. */
function composedAppExecutor(): RunExecutor {
  const prisma = {
    app: {
      findUnique: async ({ where }: { where: { slug: string } }) => (where.slug === SLUG ? { installDir } : null),
    },
    appPort: {
      findUnique: async ({ where }: { where: { appId_processName: { appId: bigint; processName: string } } }) =>
        where.appId_processName.appId === BigInt(APP_ID) && where.appId_processName.processName === 'default'
          ? { port: app.port }
          : null,
    },
  } as unknown as PrismaClient;
  const services = buildServices({
    prisma,
    pm2Client: {} as unknown as Pm2ClientLike,
    installRoot: installDir,
    downloader: { download: async () => undefined } as unknown as Downloader,
    extractor: { extract: async () => undefined } as unknown as Extractor,
    corePort: 5181,
  });
  const executors = (services.background.engine as unknown as { executors: Record<string, RunExecutor | undefined> })
    .executors;
  expect(executors.app, 'buildServices must register the app schedule executor').toBeTypeOf('function');
  return executors.app!;
}

function engineFor(store: MemoryRunStore, now: Date) {
  return new BackgroundEngine({ store, executors: { app: composedAppExecutor() }, now: () => now });
}

beforeAll(async () => {
  installDir = mkdtempSync(join(tmpdir(), 'pv-app-schedule-'));
  secret = generateBackgroundSecret(SLUG);
  await app.start();
});

afterAll(async () => {
  await app.stop();
  rmSync(installDir, { recursive: true, force: true });
});

describe('app schedule → app route (AC-pv-27)', () => {
  it('buildServices gives install and update the declaration sync and the core port for the secret', () => {
    const services = buildServices({
      prisma: {} as unknown as PrismaClient,
      pm2Client: {} as unknown as Pm2ClientLike,
      installRoot: installDir,
      downloader: { download: async () => undefined } as unknown as Downloader,
      extractor: { extract: async () => undefined } as unknown as Extractor,
      corePort: 5999,
    });
    for (const lifecycle of [services.install, services.update]) {
      const background = (lifecycle as unknown as { deps: { background?: { declarations: unknown; corePort: number } } }).deps
        .background;
      expect(background?.corePort).toBe(5999);
      expect(background?.declarations).toHaveProperty('sync');
    }
    expect(services.background.scheduleService).toBeDefined();
    expect(services.background.limits).toBeDefined();
  });

  it('the tick calls the declared route on the app port at its minute with the Bearer secret', async () => {
    writeEnv({ [PLAY_BACKGROUND_SECRET]: secret, PLAY_BACKGROUND_URL: 'http://127.0.0.1:5181/background/v1' });
    app.calls.length = 0;
    const store = new MemoryRunStore();
    store.addSchedule({ id: SCHEDULE_ID });
    const engine = engineFor(store, new Date(MINUTE.getTime() + 20_000));

    const result = await engine.tick();
    await engine.waitForIdle();

    expect(result.due).toBe(1);
    expect(app.calls).toHaveLength(1);
    expect(app.calls[0]).toMatchObject({
      method: 'POST',
      path: '/api/cron/tick',
      authorization: `Bearer ${secret}`,
      scheduledFor: MINUTE.toISOString(),
    });
    const [run] = store.all();
    expect(run).toMatchObject({ status: 'succeeded', httpStatus: 200, scheduledFor: MINUTE, trigger: 'schedule' });
    expect(app.calls[0]!.runId).toBe(run!.id);
  });

  it('the app can refuse a call without the secret: the sample app answers 401', async () => {
    app.calls.length = 0;
    const response = await fetch(`http://127.0.0.1:${app.port}/api/cron/tick`, { method: 'POST' });
    expect(response.status).toBe(401);
    expect(app.calls[0]!.authorization).toBeNull();
  });

  it('a .env without the secret (or with another app\'s) makes no call and fails the run', async () => {
    const other = generateBackgroundSecret('outro-app');
    for (const env of [{ OTHER: '1' }, { [PLAY_BACKGROUND_SECRET]: other }]) {
      writeEnv(env);
      app.calls.length = 0;
      const store = new MemoryRunStore();
      store.addSchedule({ id: SCHEDULE_ID });
      const engine = engineFor(store, new Date(MINUTE.getTime() + 20_000));

      await engine.tick();
      await engine.waitForIdle();

      expect(app.calls, 'no request reaches the app without its own secret').toHaveLength(0);
      const [run] = store.all();
      expect(run!.status).not.toBe('succeeded');
      expect(run!.output).toContain(PLAY_BACKGROUND_SECRET);
      expect(run!.output).not.toContain(other);
    }
  });

  it('the secret stays out of the run output and of the audit even when the app echoes it (canary)', async () => {
    writeEnv({ [PLAY_BACKGROUND_SECRET]: secret });
    app.calls.length = 0;
    app.echo = true;
    try {
      const store = new MemoryRunStore();
      const schedule = store.addSchedule({ id: SCHEDULE_ID });
      const now = new Date(MINUTE.getTime() + 20_000);
      const engine = engineFor(store, now);
      const audit = { log: vi.fn() };
      // "Rodar agora" through the owner's service, over the same engine.
      const prisma = {
        app: { findUnique: async () => ({ id: BigInt(APP_ID), slug: SLUG }) },
        backgroundSchedule: {
          findFirst: async () => ({
            id: BigInt(schedule.id),
            name: schedule.name,
            route: schedule.route,
            paused: false,
            pausedReason: null,
          }),
        },
        backgroundRun: { findFirst: async () => null },
      };
      const schedules = new ScheduleService({
        prisma: prisma as unknown as ConstructorParameters<typeof ScheduleService>[0]['prisma'],
        engine,
        audit,
        now: () => now,
      });

      const { runId } = await schedules.runNow({ slug: SLUG, name: 'tick', actorUserId: 'owner-1' });
      await engine.waitForIdle();

      expect(app.calls).toHaveLength(1);
      expect(app.calls[0]!.authorization).toBe(`Bearer ${secret}`);
      const run = store.runs.get(runId)!;
      expect(run.status).toBe('succeeded');
      expect(run.trigger).toBe('manual');
      // "Rodar agora" lands on the staff in the current minute (AC-pv-29).
      expect(Math.floor(run.scheduledFor.getTime() / 60_000)).toBe(Math.floor(now.getTime() / 60_000));
      expect(run.output ?? '').not.toContain(secret);
      expect(audit.log).toHaveBeenCalledTimes(1);
      expect(audit.log.mock.calls[0]![0]).toMatchObject({
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        metadata: expect.objectContaining({ object: 'schedule', objectKey: 'tick', action: 'run_now', runId }),
      });
      expect(JSON.stringify(audit.log.mock.calls, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain(
        secret,
      );
    } finally {
      app.echo = false;
    }
  });
});
