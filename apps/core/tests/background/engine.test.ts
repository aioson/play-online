import { describe, expect, it } from 'vitest';

import {
  BackgroundEngine,
  RunStateError,
  type EngineTimers,
  type RunExecutionContext,
  type RunExecutionResult,
  type RunExecutor,
} from '../../src/background/engine.js';
import type {
  AttemptOutcome,
  BackgroundRunStore,
  CreateRunInput,
  RunRecord,
  ScheduleCursor,
  ScheduleRecord,
} from '../../src/background/run-store.js';
import type { PlannedRun } from '../../src/background/schedule-plan.js';
import { ACTIVE_RUN_STATUSES, MAX_RUN_ATTEMPTS, type RunStatus } from '../../src/background/types.js';

// The engine against an in-memory store that keeps the two guarantees the
// Prisma store gets from the database: `dedup_key` is unique and every state
// change is guarded by the state it leaves. Each method yields between its
// read and its write so concurrent callers really interleave. The same flows
// against a real MariaDB live in `tests/e2e/background-restart.test.ts`.

const yieldNow = () => new Promise<void>((resolve) => setImmediate(resolve));

class MemoryRunStore implements BackgroundRunStore {
  readonly schedules = new Map<string, ScheduleRecord>();
  readonly runs = new Map<string, RunRecord>();
  private nextId = 1;

  addSchedule(partial: Partial<ScheduleRecord> & { id: string }): ScheduleRecord {
    const schedule: ScheduleRecord = {
      scheduleKey: `system:${partial.id}`,
      appId: null,
      appSlug: null,
      origin: 'system',
      name: `task-${partial.id}`,
      route: null,
      method: 'POST',
      cron: '* * * * *',
      timezone: 'UTC',
      timeoutSeconds: 60,
      missedPolicy: 'catch_up_once',
      overlapPolicy: 'skip',
      paused: false,
      lastScheduledFor: null,
      createdAt: new Date('2026-10-01T00:00:00Z'),
      ...partial,
    };
    this.schedules.set(schedule.id, schedule);
    return schedule;
  }

  addRun(partial: Partial<RunRecord> & { scheduleId: string }): RunRecord {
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
      scheduledFor: new Date('2026-10-01T09:00:00Z'),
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
      createdAt: new Date('2026-10-01T09:00:00Z'),
      ...partial,
    };
    this.runs.set(id, run);
    return run;
  }

  all(): RunRecord[] {
    return [...this.runs.values()];
  }

  async listSchedules() {
    await yieldNow();
    return [...this.schedules.values()].map((s) => ({ ...s }));
  }

  async findSchedule(id: string) {
    await yieldNow();
    const s = this.schedules.get(id);
    return s ? { ...s } : null;
  }

  async activeScheduleIds() {
    await yieldNow();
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
    await yieldNow();
    let created = 0;
    for (const planned of runs) {
      const schedule = schedules.get(planned.scheduleId);
      if (!schedule || this.hasKey(planned.dedupKey)) continue;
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
    await yieldNow();
    for (const c of cursors) {
      const s = this.schedules.get(c.scheduleId);
      if (s) s.lastScheduledFor = c.lastScheduledFor;
    }
  }

  async createRun(input: CreateRunInput) {
    await yieldNow();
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
    await yieldNow();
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
    await yieldNow();
    return this.all()
      .filter((r) => statuses.includes(r.status))
      .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime() || Number(a.id) - Number(b.id))
      .map((r) => ({ ...r }));
  }

  async findRun(id: string) {
    await yieldNow();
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
    await yieldNow();
    if (!this.guarded(id, ['queued'], { status: 'running', startedAt: now, finishedAt: null, durationMs: null })) return null;
    return { ...this.runs.get(id)! };
  }

  async finish(id: string, status: RunStatus, outcome: AttemptOutcome) {
    await yieldNow();
    return this.guarded(id, ['running'], { status, nextAttemptAt: null, ...outcome });
  }

  async scheduleRetry(id: string, outcome: AttemptOutcome, nextAttemptAt: Date) {
    await yieldNow();
    return this.guarded(id, ['running'], { status: 'retrying', nextAttemptAt, ...outcome });
  }

  async cancelPending(id: string, now: Date) {
    await yieldNow();
    return this.guarded(id, ['queued', 'retrying'], { status: 'cancelled', finishedAt: now, nextAttemptAt: null });
  }
}

/** A controllable clock with timers that fire when the clock passes them. */
class FakeClock implements EngineTimers {
  ms: number;
  readonly scheduled: Array<{ at: number; ms: number; fn: () => void; cleared: boolean }> = [];

  constructor(iso: string) {
    this.ms = Date.parse(iso);
  }

  now = () => new Date(this.ms);

  set(fn: () => void, ms: number) {
    const handle = { at: this.ms + ms, ms, fn, cleared: false };
    this.scheduled.push(handle);
    return handle;
  }

  clear(handle: unknown) {
    (handle as { cleared: boolean }).cleared = true;
  }

  advance(ms: number) {
    this.ms += ms;
    for (const t of this.scheduled) {
      if (!t.cleared && t.at <= this.ms) {
        t.cleared = true;
        t.fn();
      }
    }
  }

  set iso(value: string) {
    this.ms = Date.parse(value);
  }
}

function setup(executor: RunExecutor, clockIso = '2026-10-01T10:00:05Z') {
  const store = new MemoryRunStore();
  const clock = new FakeClock(clockIso);
  const calls: RunExecutionContext[] = [];
  const engine = new BackgroundEngine({
    store,
    executors: {
      system: (ctx) => {
        calls.push(ctx);
        return executor(ctx);
      },
    },
    now: clock.now,
    timers: clock,
  });
  return { store, clock, engine, calls };
}

const succeed: RunExecutor = async () => ({ ok: true, output: 'ok' });
const fail: RunExecutor = async () => ({ ok: false, output: 'boom', failureReason: 'error' });
const hang: RunExecutor = (ctx) =>
  new Promise<RunExecutionResult>((resolve) => {
    ctx.signal.addEventListener('abort', () => resolve({ ok: false, output: 'never' }), { once: true });
  });

describe('BackgroundEngine', () => {
  it('AC-pv-08: a due schedule produces exactly one run per minute, with state, start, duration, attempt and output', async () => {
    const { store, clock, engine, calls } = setup(async () => {
      clock.advance(1_500);
      return { ok: true, output: 'limpou 3 itens' };
    });
    store.addSchedule({ id: '7', lastScheduledFor: new Date('2026-10-01T09:59:00Z') });

    const first = await engine.tick();
    await engine.waitForIdle();
    expect(first.due).toBe(1);
    expect(first.materialized).toBe(1);

    // Another beat in the same minute materializes nothing new.
    clock.iso = '2026-10-01T10:00:40Z';
    const again = await engine.tick();
    await engine.waitForIdle();
    expect(again.materialized).toBe(0);

    clock.iso = '2026-10-01T10:01:02Z';
    await engine.tick();
    await engine.waitForIdle();

    const runs = store.all();
    expect(runs.map((r) => r.dedupKey)).toEqual(['s:7:2026-10-01T10:00Z', 's:7:2026-10-01T10:01Z']);
    expect(calls).toHaveLength(2);
    const [run] = runs;
    expect(run).toMatchObject({
      status: 'succeeded',
      attempt: 1,
      trigger: 'schedule',
      output: 'limpou 3 itens',
      outputTruncated: false,
      failureReason: null,
      durationMs: 1_500,
    });
    expect(run!.startedAt).toEqual(new Date('2026-10-01T10:00:05Z'));
    expect(run!.finishedAt).toEqual(new Date('2026-10-01T10:00:06.500Z'));
    expect(run!.scheduledFor).toEqual(new Date('2026-10-01T10:00:00Z'));
  });

  it('AC-pv-14 (RULE-pv-11): two beats arriving together never fire a schedule twice in the same minute', async () => {
    const { store, engine, calls } = setup(succeed);
    store.addSchedule({ id: '1', lastScheduledFor: new Date('2026-10-01T09:59:00Z') });

    const results = await Promise.all([engine.tick(), engine.tick(), engine.tick()]);
    await engine.waitForIdle();

    expect(results.map((r) => r.materialized).reduce((a, b) => a + b)).toBe(1);
    expect(store.all()).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it('AC-pv-14: even without the in-process lock (two engines, one store) dedup_key and the claim guard keep it to one', async () => {
    const store = new MemoryRunStore();
    const clock = new FakeClock('2026-10-01T10:00:05Z');
    store.addSchedule({ id: '1', lastScheduledFor: new Date('2026-10-01T09:59:00Z') });
    let calls = 0;
    const make = () =>
      new BackgroundEngine({
        store,
        executors: {
          system: async () => {
            calls += 1;
            return { ok: true };
          },
        },
        now: clock.now,
        timers: clock,
      });
    const a = make();
    const b = make();

    await Promise.all([a.tick(), b.tick()]);
    await Promise.all([a.waitForIdle(), b.waitForIdle()]);

    expect(store.all()).toHaveLength(1);
    expect(store.all()[0]!.status).toBe('succeeded');
    expect(calls).toBe(1);
  });

  it('AC-pv-12: a failing run is retried after 1, 5 and 30 min, and the last failure closes it as failed', async () => {
    const { store, clock, engine, calls } = setup(fail);
    // Yearly schedule: no tick materializes it, so only the retries move.
    store.addSchedule({ id: '3', cron: '0 0 1 1 *' });

    const run = await engine.runNow('3');
    await engine.waitForIdle();

    const delays: number[] = [];
    for (const expected of [60_000, 300_000, 1_800_000]) {
      const current = store.runs.get(run.id)!;
      expect(current.status).toBe('retrying');
      const delay = current.nextAttemptAt!.getTime() - current.finishedAt!.getTime();
      delays.push(delay);

      // One second early: the retry is not released.
      clock.advance(expected - 1_000);
      await engine.tick();
      await engine.waitForIdle();
      expect(store.runs.get(run.id)!.status).toBe('retrying');

      clock.advance(1_000);
      await engine.tick();
      await engine.waitForIdle();
    }

    expect(delays).toEqual([60_000, 300_000, 1_800_000]);
    const final = store.runs.get(run.id)!;
    expect(final).toMatchObject({ status: 'failed', attempt: 4, failureReason: 'error', nextAttemptAt: null });
    expect(calls.map((c) => c.attempt)).toEqual([1, 2, 3, 4]);
    expect(final.output).toContain('--- tentativa 4 ---');
    expect(store.all()).toHaveLength(1);
  });

  it('AC-pv-12: a retry that succeeds closes the run as succeeded', async () => {
    let attempt = 0;
    const { store, clock, engine } = setup(async () => (++attempt === 1 ? { ok: false, output: 'x' } : { ok: true, output: 'y' }));
    store.addSchedule({ id: '3', cron: '0 0 1 1 *' });
    const run = await engine.runNow('3');
    await engine.waitForIdle();
    clock.advance(60_000);
    await engine.tick();
    await engine.waitForIdle();
    expect(store.runs.get(run.id)).toMatchObject({ status: 'succeeded', attempt: 2, failureReason: null });
  });

  it('AC-pv-13: a run past the schedule time limit is aborted and recorded as timed out', async () => {
    const { store, clock, engine, calls } = setup(hang);
    store.addSchedule({ id: '4', cron: '0 0 1 1 *', timeoutSeconds: 60 });

    const run = await engine.runNow('4');
    expect(store.runs.get(run.id)!.status).toBe('running');
    expect(clock.scheduled.at(-1)!.ms).toBe(60_000);

    // timed_out counts as a failure: every attempt runs out of time.
    for (let attempt = 1; attempt <= MAX_RUN_ATTEMPTS; attempt += 1) {
      expect(store.runs.get(run.id)).toMatchObject({ status: 'running', attempt });
      clock.advance(60_000);
      await engine.waitForIdle();
      expect(calls.at(-1)!.signal.aborted).toBe(true);
      const current = store.runs.get(run.id)!;
      if (attempt < MAX_RUN_ATTEMPTS) {
        expect(current).toMatchObject({ status: 'retrying', failureReason: 'timed_out' });
        clock.ms = current.nextAttemptAt!.getTime();
        await engine.tick();
      }
    }

    const final = store.runs.get(run.id)!;
    expect(final).toMatchObject({ status: 'timed_out', failureReason: 'timed_out', attempt: 4 });
    expect(final.output).toContain('Tempo limite de 60 s');
    expect(final.durationMs).toBe(60_000);
  });

  it('AC-pv-13: the time limit defaults to 60 s and never exceeds 15 min', async () => {
    const { store, clock, engine } = setup(hang);
    store.addSchedule({ id: '5', cron: '0 0 1 1 *', timeoutSeconds: 5_000 });
    const run = await engine.runNow('5');
    expect(clock.scheduled.at(-1)!.ms).toBe(900_000);
    clock.advance(900_000);
    await engine.waitForIdle();
    expect(store.runs.get(run.id)).toMatchObject({ status: 'retrying', failureReason: 'timed_out' });
  });

  it('AC-pv-09: a run left running by a restart becomes an interrupted failure and is retried by the policy', async () => {
    const { store, clock, engine, calls } = setup(succeed);
    store.addSchedule({ id: '6', cron: '0 0 1 1 *' });
    const cut = store.addRun({ scheduleId: '6', status: 'running', startedAt: new Date('2026-10-01T09:59:30Z') });
    const lastTry = store.addRun({ scheduleId: '6', status: 'running', attempt: 4, startedAt: new Date('2026-10-01T09:59:30Z') });

    const recovered = await engine.recoverInterrupted();
    expect(recovered).toEqual({ retried: 1, failed: 1 });
    expect(store.runs.get(cut.id)).toMatchObject({
      status: 'retrying',
      failureReason: 'interrupted',
      nextAttemptAt: new Date('2026-10-01T10:01:05Z'),
    });
    expect(store.runs.get(cut.id)!.output).toContain('interrompida');
    expect(store.runs.get(lastTry.id)).toMatchObject({ status: 'failed', failureReason: 'interrupted' });

    clock.advance(60_000);
    await engine.tick();
    await engine.waitForIdle();
    expect(store.runs.get(cut.id)).toMatchObject({ status: 'succeeded', attempt: 2 });
    expect(calls).toHaveLength(1);
  });

  it('AC-pv-09 (RULE-pv-01): occurrences due while the core was down follow the missed policy on the next beat', async () => {
    const { store, engine } = setup(succeed);
    store.addSchedule({ id: '8', lastScheduledFor: new Date('2026-10-01T09:50:00Z') });

    const result = await engine.tick();
    await engine.waitForIdle();

    // 09:51..09:58 missed and 09:59..10:00 inside the on-time window would be
    // due; catch_up_once keeps one recovery for the gap.
    expect(result.recovered).toBe(1);
    expect(result.missed).toBeGreaterThan(0);
    const statuses = store.all().map((r) => r.status);
    expect(statuses.filter((s) => s === 'missed')).toHaveLength(result.missed);
    expect(store.all().filter((r) => r.trigger === 'recovery')).toHaveLength(1);
  });

  it('a suspended installation plans nothing and keeps the cursor for the next active beat', async () => {
    const { store, engine } = setup(succeed);
    const schedule = store.addSchedule({ id: '9', lastScheduledFor: new Date('2026-10-01T09:59:00Z') });
    const result = await engine.tick({ suspended: true });
    expect(result.materialized).toBe(0);
    expect(store.all()).toHaveLength(0);
    expect(store.schedules.get(schedule.id)!.lastScheduledFor).toEqual(new Date('2026-10-01T09:59:00Z'));
  });

  it('cancel aborts a running run and closes it as cancelled; retry only accepts a closed failure', async () => {
    const { store, engine } = setup(hang);
    store.addSchedule({ id: '10', cron: '0 0 1 1 *' });
    const run = await engine.runNow('10');
    await expect(engine.retry(run.id)).rejects.toBeInstanceOf(RunStateError);

    expect(await engine.cancel(run.id)).toBe(true);
    await engine.waitForIdle();
    expect(store.runs.get(run.id)!.status).toBe('cancelled');
    expect(await engine.cancel(run.id)).toBe(false);
  });

  it('retry creates a new run of the schedule with trigger retry', async () => {
    const { store, engine } = setup(succeed);
    store.addSchedule({ id: '11', cron: '0 0 1 1 *' });
    const failed = store.addRun({ scheduleId: '11', status: 'failed', attempt: 4 });
    const again = await engine.retry(failed.id);
    await engine.waitForIdle();
    expect(store.runs.get(again.id)).toMatchObject({ trigger: 'retry', status: 'succeeded', attempt: 1 });
  });
});

describe('BackgroundEngine — simultaneous runs per app (CAP-pv-app-limits, RULE-pv-08)', () => {
  /** Queues one run per schedule so only the per-app cap can hold a run back. */
  function seedApp(store: MemoryRunStore, appId: string, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const id = `${appId}-${i}`;
      store.addSchedule({ id, appId, appSlug: `app-${appId}`, origin: 'app', cron: '0 0 1 1 *' });
      store.addRun({ scheduleId: id });
    }
  }

  function appEngine(store: MemoryRunStore, opts: Partial<ConstructorParameters<typeof BackgroundEngine>[0]> = {}) {
    const clock = new FakeClock('2026-10-01T10:00:05Z');
    const active = new Map<string, number>();
    const peak = new Map<string, number>();
    const engine = new BackgroundEngine({
      store,
      executors: {
        app: async ({ run }) => {
          const appId = run.appId!;
          const now = (active.get(appId) ?? 0) + 1;
          active.set(appId, now);
          peak.set(appId, Math.max(peak.get(appId) ?? 0, now));
          await new Promise<void>((resolve) => setImmediate(resolve));
          await new Promise<void>((resolve) => setImmediate(resolve));
          active.set(appId, (active.get(appId) ?? 1) - 1);
          return { ok: true, output: 'ok' };
        },
      },
      now: clock.now,
      timers: clock,
      ...opts,
    });
    return { engine, peak };
  }

  const statuses = (store: MemoryRunStore, appId: string) =>
    store
      .all()
      .filter((run) => run.appId === appId)
      .map((run) => run.status);

  it('AC-pv-41: runs of an app never pass its bg_max_concurrent_runs; the excess waits queued and runs later', async () => {
    const store = new MemoryRunStore();
    seedApp(store, '100', 5);
    seedApp(store, '200', 3);
    const asked: string[][] = [];
    const { engine, peak } = appEngine(store, {
      loadMaxConcurrentRuns: async (appIds) => {
        asked.push([...appIds].sort());
        return new Map([
          ['100', 2],
          ['200', 1],
        ]);
      },
    });

    const first = await engine.tick({ suspended: true });
    expect(first.started).toHaveLength(3);
    expect(asked[0]).toEqual(['100', '200']);
    expect(statuses(store, '100').filter((s) => s === 'running')).toHaveLength(2);
    expect(statuses(store, '100').filter((s) => s === 'queued')).toHaveLength(3);
    expect(statuses(store, '200').filter((s) => s === 'running')).toHaveLength(1);
    expect(statuses(store, '200').filter((s) => s === 'queued')).toHaveLength(2);

    await engine.waitForIdle();
    expect(statuses(store, '100')).toEqual(Array(5).fill('succeeded'));
    expect(statuses(store, '200')).toEqual(Array(3).fill('succeeded'));
    expect(peak.get('100')).toBeLessThanOrEqual(2);
    expect(peak.get('200')).toBeLessThanOrEqual(1);
  });

  it('AC-pv-41: the limit is read on every dispatch, so an edit applies to the next start', async () => {
    const store = new MemoryRunStore();
    seedApp(store, '300', 4);
    let limit = 1;
    const gates: Array<() => void> = [];
    const clock = new FakeClock('2026-10-01T10:00:05Z');
    const engine = new BackgroundEngine({
      store,
      executors: {
        app: () =>
          new Promise<RunExecutionResult>((resolve) => {
            gates.push(() => resolve({ ok: true }));
          }),
      },
      now: clock.now,
      timers: clock,
      loadMaxConcurrentRuns: async () => new Map([['300', limit]]),
    });
    const running = () => statuses(store, '300').filter((s) => s === 'running').length;

    const first = await engine.tick({ suspended: true });
    expect(first.started).toHaveLength(1);
    for (let i = 0; i < 20 && gates.length < 1; i += 1) await yieldNow();
    limit = 3;
    gates.shift()!();
    for (let i = 0; i < 50 && gates.length < 3; i += 1) await yieldNow();
    expect(running()).toBe(3);
    expect(statuses(store, '300').filter((s) => s === 'queued')).toHaveLength(0);

    while (gates.length > 0) gates.shift()!();
    await engine.waitForIdle();
    expect(statuses(store, '300')).toEqual(Array(4).fill('succeeded'));
  });

  it('AC-pv-41: when the limits cannot be read the fallback cap holds and the error is reported', async () => {
    const store = new MemoryRunStore();
    seedApp(store, '400', 3);
    const errors: string[] = [];
    const { engine, peak } = appEngine(store, {
      loadMaxConcurrentRuns: async () => {
        throw new Error('db down');
      },
      onError: (_err, context) => errors.push(context),
    });

    const first = await engine.tick({ suspended: true });
    expect(first.started).toHaveLength(1);
    await engine.waitForIdle();
    expect(peak.get('400')).toBeLessThanOrEqual(1);
    expect(statuses(store, '400')).toEqual(Array(3).fill('succeeded'));
    expect(errors).toContain('background concurrency limits');
  });
});
