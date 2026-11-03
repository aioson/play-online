// play-vivo (CAP-pv-run-engine) — the engine over a real MariaDB.
//
// Skipped unless E2E_DB is set. CI runs this against the same MariaDB service
// as `caddy-fallback`:
//   E2E_DB=1 DATABASE_URL='mysql://...' pnpm --filter @aioson-play-online/core \
//     exec vitest run tests/e2e/background-restart.test.ts
//
// AC-pv-09: the core restarts with a run in flight. Nothing is lost: the run
//   reads as failed by interruption and is retried by the policy (1 min); the
//   occurrences due while the core was down follow the missed policy
//   (RULE-pv-01: catch_up_once → older ones `missed`, one `recovery`).
// AC-pv-14: two beats arriving together — from two engine instances, so the
//   in-process lock does not help — never materialize nor execute the same
//   minute twice (RULE-pv-11, `dedup_key` + guarded claim).
//
// The engines run with a controlled clock: a "restart" is a new engine (new
// store, new lock, no memory of the old one) over the same database.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';

import {
  BackgroundEngine,
  type EngineTimers,
  type RunExecutionContext,
  type RunExecutionResult,
  type RunExecutor,
} from '../../src/background/engine.js';
import { HeartbeatService, PrismaHeartbeatStore } from '../../src/background/heartbeat.js';
import { PrismaBackgroundRunStore } from '../../src/background/run-store.js';
import { floorToMinute } from '../../src/background/types.js';

const ENABLED = process.env.E2E_DB === '1';
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const PREFIX = 'e2e-bg-restart';
const TAG = `${PREFIX}-${Date.now()}`;
const MINUTE = 60_000;

/** Timers that never fire: the abandoned engine must not time out its orphan behind our back. */
const frozenTimers: EngineTimers = { set: () => null, clear: () => undefined };

describe.skipIf(!ENABLED)('background engine restart on MariaDB (AC-pv-09, AC-pv-14)', () => {
  let prisma: PrismaClient;
  const T0 = floorToMinute(new Date());
  const at = (minutes: number, seconds = 0) => new Date(T0.getTime() + minutes * MINUTE + seconds * 1000);
  const clock = { now: at(0, 5) };
  const now = () => clock.now;

  let slowId = 0n;
  let quickId = 0n;
  const beatIds: bigint[] = [];
  const engineErrors: Array<{ context: string; error: unknown }> = [];

  function engineWith(executor: RunExecutor, timers?: EngineTimers) {
    const store = new PrismaBackgroundRunStore(prisma);
    const engine = new BackgroundEngine({
      store, executors: { system: executor }, now, ...(timers ? { timers } : {}),
      onError: (error, context) => {
        engineErrors.push({ context, error });
        console.error(context, error);
      },
    });
    const heartbeat = new HeartbeatService({
      store: new PrismaHeartbeatStore(prisma),
      runStore: store,
      engine,
      now,
      heartbeatSource: null,
    });
    return { engine, heartbeat };
  }

  async function beat(heartbeat: HeartbeatService) {
    const result = await heartbeat.beat({ source: 'system' });
    beatIds.push(BigInt(result.beat.id));
    return result;
  }

  const runsOf = (scheduleId: bigint) =>
    prisma.backgroundRun.findMany({ where: { scheduleId }, orderBy: [{ scheduledFor: 'asc' }, { id: 'asc' }] });

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });
    await prisma.$connect();
    const stale = await prisma.backgroundSchedule.findMany({
      where: { scheduleKey: { startsWith: PREFIX } },
      select: { id: true },
    });
    await prisma.backgroundRun.deleteMany({ where: { scheduleId: { in: stale.map((s) => s.id) } } });
    await prisma.backgroundSchedule.deleteMany({ where: { scheduleKey: { startsWith: PREFIX } } });

    const base = {
      origin: 'system',
      route: null,
      method: 'POST',
      cron: '* * * * *',
      timezone: 'UTC',
      timeoutSeconds: 60,
      overlapPolicy: 'skip',
      missedPolicy: 'catch_up_once',
      lastScheduledFor: at(-1),
    };
    slowId = (await prisma.backgroundSchedule.create({ data: { ...base, scheduleKey: `${TAG}-slow`, name: `${TAG}-slow` } }))
      .id;
    quickId = (
      await prisma.backgroundSchedule.create({ data: { ...base, scheduleKey: `${TAG}-quick`, name: `${TAG}-quick` } })
    ).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.backgroundRun.deleteMany({ where: { scheduleId: { in: [slowId, quickId] } } });
    await prisma.backgroundSchedule.deleteMany({ where: { id: { in: [slowId, quickId] } } });
    await prisma.heartbeatBeat.deleteMany({ where: { id: { in: beatIds } } });
    await prisma.$disconnect();
  });

  // Executions per run id, across every engine instance.
  const executions = new Map<string, number>();
  const count = (ctx: RunExecutionContext) => executions.set(ctx.run.id, (executions.get(ctx.run.id) ?? 0) + 1);
  const ours = (ctx: RunExecutionContext) => ctx.run.name.startsWith(TAG);

  it('a run in flight when the core restarts closes as interrupted and is retried; the gap follows the missed policy (AC-pv-09)', async () => {
    // Before the restart: the slow task hangs (the "core" dies under it).
    const before = engineWith(async (ctx): Promise<RunExecutionResult> => {
      if (!ours(ctx)) return { ok: true, output: null };
      count(ctx);
      if (ctx.run.name.endsWith('-slow')) return new Promise<RunExecutionResult>(() => undefined);
      return { ok: true, output: 'quick' };
    }, frozenTimers);
    await beat(before.heartbeat);
    // Let the quick run finish; the slow one stays in flight forever.
    for (let i = 0; i < 50; i += 1) {
      const quick = await runsOf(quickId);
      if (quick[0]?.status === 'succeeded') break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    const [running] = await runsOf(slowId);
    expect(running).toMatchObject({ status: 'running', attempt: 1, scheduledFor: at(0) });
    expect((await runsOf(quickId)).map((r) => r.status)).toEqual(['succeeded']);

    // The restart: five minutes later a new engine over the same database.
    clock.now = at(5, 5);
    const after = engineWith(async (ctx) => {
      if (ours(ctx)) count(ctx);
      return { ok: true, output: 'after restart' };
    });
    const recovered = await after.engine.recoverInterrupted();
    expect(recovered.retried).toBeGreaterThanOrEqual(1);

    const [interrupted] = await runsOf(slowId);
    expect(interrupted).toMatchObject({
      id: running!.id,
      status: 'retrying',
      failureReason: 'interrupted',
      attempt: 1,
      nextAttemptAt: at(6, 5),
    });

    // The first beat after the restart: (T0, T0+5:05] has five occurrences;
    // T0+1..T0+3 were due during the gap.
    await beat(after.heartbeat);
    await after.engine.waitForIdle();

    const quick = await runsOf(quickId);
    const byMinute = (rows: typeof quick) => rows.map((r) => [r.scheduledFor.toISOString(), r.status, r.trigger]);
    expect(byMinute(quick)).toEqual([
      [at(0).toISOString(), 'succeeded', 'schedule'],
      [at(1).toISOString(), 'missed', 'schedule'],
      [at(2).toISOString(), 'missed', 'schedule'],
      [at(3).toISOString(), 'succeeded', 'recovery'],
      [at(4).toISOString(), 'succeeded', 'schedule'],
      [at(5).toISOString(), 'succeeded', 'schedule'],
    ]);
    // The slow schedule still has its interrupted run active: overlap `skip`.
    const slow = await runsOf(slowId);
    expect(byMinute(slow.slice(1))).toEqual([
      [at(1).toISOString(), 'missed', 'schedule'],
      [at(2).toISOString(), 'missed', 'schedule'],
      [at(3).toISOString(), 'skipped', 'recovery'],
      [at(4).toISOString(), 'skipped', 'schedule'],
      [at(5).toISOString(), 'skipped', 'schedule'],
    ]);

    // One minute later the retry comes due and runs with the second attempt.
    clock.now = at(6, 10);
    await beat(after.heartbeat);
    await after.engine.waitForIdle();
    const retried = await prisma.backgroundRun.findUniqueOrThrow({ where: { id: running!.id } });
    expect(retried).toMatchObject({ status: 'succeeded', attempt: 2 });
    expect(executions.get(running!.id.toString())).toBe(2);
  });

  it('two beats arriving together from two engines never run the same minute twice (AC-pv-14)', async () => {
    const executor: RunExecutor = async (ctx) => {
      if (ours(ctx)) count(ctx);
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { ok: true, output: 'concurrent' };
    };
    const a = engineWith(executor);
    const b = engineWith(executor);

    clock.now = at(7, 5);
    await Promise.all([beat(a.heartbeat), beat(b.heartbeat)]);
    await Promise.all([a.engine.waitForIdle(), b.engine.waitForIdle()]);
    expect(engineErrors, 'no persistence or dispatch error may leave a claimed run running').toEqual([]);

    for (const scheduleId of [quickId, slowId]) {
      const rows = await runsOf(scheduleId);
      const minutes = rows.filter((r) => r.trigger !== 'retry').map((r) => r.scheduledFor.toISOString());
      expect(new Set(minutes).size).toBe(minutes.length);
      const minute7 = rows.filter((r) => r.scheduledFor.getTime() === at(7).getTime());
      expect(minute7).toHaveLength(1);
      expect(minute7[0]!.status).toBe('succeeded');
      expect(executions.get(minute7[0]!.id.toString())).toBe(1);
    }
    // No run of ours was ever executed twice in the same attempt.
    const rows = await prisma.backgroundRun.findMany({ where: { scheduleId: { in: [quickId, slowId] } } });
    for (const row of rows) {
      const runs = executions.get(row.id.toString()) ?? 0;
      expect(runs).toBeLessThanOrEqual(row.attempt);
    }
  });
});
