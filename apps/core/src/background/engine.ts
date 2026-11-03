// The background engine (play-vivo, CAP-pv-run-engine, RULE-pv-01, RULE-pv-11).
//
// Nothing here loops on its own: every beat calls `tick()`, which plans what
// came due since the last beat (`planTick`), writes it with `dedup_key`
// uniqueness, releases the retries whose time came and dispatches what may
// start. Runs execute inside the core process, each with an AbortController
// bounded by the schedule's time limit (AC-pv-13). A failed attempt is retried
// after 1, 5 and 30 minutes and the last failure closes the run (AC-pv-12).
//
// Concurrency (AC-pv-14): `tick`, dispatch and the owner actions are
// serialized by an in-process lock — every beat reaches the single core
// process — and the store's unique `dedup_key` plus its guarded state changes
// keep a minute from running twice even without the lock.
//
// Restart (AC-pv-09, BR-pv-09): `recoverInterrupted()` runs at boot, before the
// core listens, and turns every run left `running` into a failed attempt with
// reason `interrupted` that follows the same retry policy.
//
// Suspension (hosted, RULE-pv-10, AC-pv-06): a beat with installation state
// `suspended` plans nothing and keeps the cursors, so the first `active` beat
// applies each schedule's missed policy over the whole gap. Until then the
// owner's "rodar agora" and "tentar de novo" are refused and the schedules
// read as paused with reason `installation_suspended` ("instalação suspensa").

import { appendAttemptOutput, type StoredOutput } from './output.js';
import type { AttemptOutcome, BackgroundRunStore, RunRecord, ScheduleCursor, ScheduleRecord } from './run-store.js';
import { planTick, selectDispatchable, type SchedulePlanCounts } from './schedule-plan.js';
import {
  clampTimeoutSeconds,
  retryDelayMs,
  type RunFailureReason,
  type RunOrigin,
  type RunStatus,
} from './types.js';

export interface RunExecutionContext {
  run: RunRecord;
  /** Null when the schedule was removed after the run was created. */
  schedule: ScheduleRecord | null;
  attempt: number;
  /** Aborted on time limit or when the owner cancels; executors must honor it. */
  signal: AbortSignal;
}

export interface RunExecutionResult {
  ok: boolean;
  output?: string;
  /** The executor already cut its output (streamed collectors). */
  outputTruncated?: boolean;
  httpStatus?: number | null;
  failureReason?: RunFailureReason;
}

export type RunExecutor = (ctx: RunExecutionContext) => Promise<RunExecutionResult>;

export interface EngineTimers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface BackgroundEngineOptions {
  store: BackgroundRunStore;
  /** One executor per origin: Play system tasks and app schedules. */
  executors: Partial<Record<RunOrigin, RunExecutor>>;
  now?: () => Date;
  /** Fallback simultaneous runs per app when the app has no stored limit; system runs are not capped. */
  maxConcurrentForApp?: (appId: string) => number;
  /**
   * Reads `bg_max_concurrent_runs` for the apps with queued runs, once per
   * dispatch (AC-pv-41, RULE-pv-08). Apps it leaves out use the fallback.
   */
  loadMaxConcurrentRuns?: (appIds: readonly string[]) => Promise<Map<string, number>>;
  timers?: EngineTimers;
  onError?: (err: unknown, context: string) => void;
  /** The app queues each tick serves: expired leases, then the route deliveries. */
  queues?: EngineQueues;
}

/** What the tick asks of the queue service (`QueueService` satisfies it). */
export interface EngineQueues {
  releaseExpiredLeases(): Promise<number>;
  deliverDue(): Promise<number>;
}

export interface TickOptions {
  /**
   * The installation is suspended (hosted, RULE-pv-10): nothing is planned and
   * the cursors stay put, so the first active beat applies the missed policy
   * over the whole gap. Retries and dispatch still happen.
   */
  suspended?: boolean;
}

export interface TickResult extends SchedulePlanCounts {
  /** Rows actually inserted (duplicates by dedup_key excluded). */
  materialized: number;
  /** Retries moved back to the queue. */
  released: number;
  /** Run ids started by this tick. */
  started: string[];
  errors: Array<{ scheduleId: string; message: string }>;
}

export interface RecoverResult {
  retried: number;
  failed: number;
}

export const DEFAULT_MAX_CONCURRENT_RUNS_PER_APP = 2;

/** `pausedReason` of every schedule while the hosted installation is suspended. */
export const INSTALLATION_SUSPENDED_REASON = 'installation_suspended';

/**
 * The schedules as the owner sees them while the installation is suspended:
 * every active one reads paused with "instalação suspensa". Schedules the
 * owner or the limits paused keep their own reason; nothing is stored.
 */
export function presentSchedulesForInstallation<T extends { state: 'active' | 'paused'; pausedReason: string | null; nextRunAt?: string | null }>(
  schedules: readonly T[],
  installationState: 'active' | 'suspended',
): T[] {
  if (installationState !== 'suspended') return [...schedules];
  return schedules.map((schedule) =>
    schedule.state === 'paused'
      ? schedule
      : {
          ...schedule,
          state: 'paused' as const,
          pausedReason: INSTALLATION_SUSPENDED_REASON,
          ...('nextRunAt' in schedule ? { nextRunAt: null } : {}),
        },
  );
}

const INTERRUPTED_OUTPUT = 'Execução interrompida: o core reiniciou enquanto ela rodava.';
const TIMED_OUT_OUTPUT = (seconds: number) => `Tempo limite de ${seconds} s estourado; execução interrompida.`;

const realTimers: EngineTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

interface InFlight {
  controller: AbortController;
  done: Promise<void>;
}

export class RunNotFoundError extends Error {
  constructor(what: 'run' | 'schedule', id: string) {
    super(`${what} ${id} not found`);
    this.name = 'RunNotFoundError';
  }
}

export class RunStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RunStateError';
  }
}

export class BackgroundEngine {
  private readonly store: BackgroundRunStore;
  private readonly executors: Partial<Record<RunOrigin, RunExecutor>>;
  private readonly now: () => Date;
  private readonly maxConcurrentForApp: (appId: string) => number;
  private readonly loadMaxConcurrentRuns: BackgroundEngineOptions['loadMaxConcurrentRuns'];
  private readonly timers: EngineTimers;
  private readonly onError: (err: unknown, context: string) => void;
  private readonly queues: EngineQueues | null;

  private lock: Promise<unknown> = Promise.resolve();
  /** Installation state of the last beat; a restarted core reads it again on the next beat. */
  private suspended = false;
  private readonly inFlight = new Map<string, InFlight>();
  private readonly pending = new Set<Promise<unknown>>();

  constructor(opts: BackgroundEngineOptions) {
    this.store = opts.store;
    this.executors = opts.executors;
    this.now = opts.now ?? (() => new Date());
    this.maxConcurrentForApp = opts.maxConcurrentForApp ?? (() => DEFAULT_MAX_CONCURRENT_RUNS_PER_APP);
    this.loadMaxConcurrentRuns = opts.loadMaxConcurrentRuns;
    this.timers = opts.timers ?? realTimers;
    this.onError = opts.onError ?? (() => {});
    this.queues = opts.queues ?? null;
  }

  /** Runs executing in this process right now. */
  get runningCount(): number {
    return this.inFlight.size;
  }

  /** The installation was suspended by the last beat (hosted, RULE-pv-10). */
  get installationSuspended(): boolean {
    return this.suspended;
  }

  /** One beat: plan, materialize, release retries, dispatch. Serialized. */
  tick(opts: TickOptions = {}): Promise<TickResult> {
    return this.withLock(async () => {
      this.suspended = opts.suspended === true;
      const now = this.now();
      const result: TickResult = {
        due: 0,
        recovered: 0,
        missed: 0,
        skipped: 0,
        materialized: 0,
        released: 0,
        started: [],
        errors: [],
      };

      if (!opts.suspended) {
        const schedules = await this.store.listSchedules();
        const byId = new Map(schedules.map((s) => [s.id, s]));
        const activeScheduleIds = await this.store.activeScheduleIds();
        const plan = planTick({ now, schedules, activeScheduleIds });
        result.materialized = await this.store.materialize(plan.runs, byId);
        const cursors: ScheduleCursor[] = plan.plans.map((p) => ({
          scheduleId: p.scheduleId,
          lastScheduledFor: p.lastScheduledFor,
          nextRunAt: p.nextRunAt,
        }));
        await this.store.saveCursors(cursors);
        Object.assign(result, plan.totals);
        result.errors = plan.errors;
      }

      result.released = await this.store.releaseDueRetries(now);
      result.started = await this.dispatch();
      if (this.queues) await this.tickQueues(this.queues);
      return result;
    });
  }

  /**
   * App queues on the beat (CAP-pv-app-queues): expired worker leases go back
   * (or to the failures) inside the lock; route deliveries run outside it, so
   * a slow consumer never holds the beat (each call has its own timeout).
   */
  private async tickQueues(queues: EngineQueues): Promise<void> {
    try {
      await queues.releaseExpiredLeases();
    } catch (err) {
      this.onError(err, 'background queue leases');
    }
    this.track(queues.deliverDue().catch((err) => this.onError(err, 'background queue delivery')));
  }

  /**
   * Boot recovery (AC-pv-09): every run still `running` that this process is
   * not executing was cut by a restart. It becomes a failed attempt with
   * reason `interrupted` and follows the retry policy.
   */
  recoverInterrupted(): Promise<RecoverResult> {
    return this.withLock(async () => {
      const result: RecoverResult = { retried: 0, failed: 0 };
      const orphans = (await this.store.listByStatus(['running'])).filter((run) => !this.inFlight.has(run.id));
      for (const run of orphans) {
        const finishedAt = this.now();
        const outcome = this.outcome(run, finishedAt, INTERRUPTED_OUTPUT, false, 'interrupted', null);
        const status = await this.recordFailure(run, outcome);
        if (status === 'retrying') result.retried += 1;
        else if (status) result.failed += 1;
      }
      return result;
    });
  }

  /** The owner's "rodar agora": a manual run of the schedule, dispatched right away. */
  runNow(scheduleId: string): Promise<RunRecord> {
    return this.withLock(async () => {
      this.assertNotSuspended();
      const schedule = await this.store.findSchedule(scheduleId);
      if (!schedule) throw new RunNotFoundError('schedule', scheduleId);
      const now = this.now();
      const run = await this.store.createRun({
        schedule,
        trigger: 'manual',
        scheduledFor: now,
        dedupKey: `m:${schedule.id}:${now.getTime()}`,
      });
      if (!run) throw new RunStateError('a manual run was already requested this millisecond');
      await this.dispatch();
      return (await this.store.findRun(run.id)) ?? run;
    });
  }

  /** The owner's "tentar de novo" on a run that closed failed or timed out. */
  retry(runId: string): Promise<RunRecord> {
    return this.withLock(async () => {
      this.assertNotSuspended();
      const previous = await this.store.findRun(runId);
      if (!previous) throw new RunNotFoundError('run', runId);
      if (previous.status !== 'failed' && previous.status !== 'timed_out') {
        throw new RunStateError(`run ${runId} is ${previous.status}; only failed or timed out runs can be retried`);
      }
      const schedule = previous.scheduleId ? await this.store.findSchedule(previous.scheduleId) : null;
      if (!schedule) throw new RunNotFoundError('schedule', previous.scheduleId ?? '-');
      const now = this.now();
      const run = await this.store.createRun({
        schedule,
        trigger: 'retry',
        scheduledFor: now,
        dedupKey: `r:${previous.id}:${now.getTime()}`,
      });
      if (!run) throw new RunStateError('a retry was already requested this millisecond');
      await this.dispatch();
      return (await this.store.findRun(run.id)) ?? run;
    });
  }

  /**
   * Cancels a queued, retrying or running run. A running one is aborted and
   * closes as `cancelled` once its executor returns. False when the run was
   * already over.
   */
  async cancel(runId: string): Promise<boolean> {
    const running = this.inFlight.get(runId);
    if (running) {
      running.controller.abort('cancelled');
      await running.done;
      const run = await this.store.findRun(runId);
      return run?.status === 'cancelled';
    }
    return this.withLock(() => this.store.cancelPending(runId, this.now()));
  }

  /** Waits for every run in flight (and the dispatches they trigger). Used on shutdown and in tests. */
  async waitForIdle(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending]);
    }
  }

  // ---------------------------------------------------------------------------

  private assertNotSuspended(): void {
    if (this.suspended) throw new RunStateError('the installation is suspended; no new run starts until it resumes');
  }

  private withLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => undefined);
    return run;
  }

  private track<T>(promise: Promise<T>): Promise<T> {
    this.pending.add(promise);
    void promise.finally(() => this.pending.delete(promise)).catch(() => undefined);
    return promise;
  }

  /** Must run inside the lock. Claims what may start and launches it. */
  private async dispatch(): Promise<string[]> {
    const queued = await this.store.listByStatus(['queued']);
    if (queued.length === 0) return [];
    const running = await this.store.listByStatus(['running']);
    const ids = selectDispatchable({
      queued,
      running,
      maxConcurrentForApp: await this.appConcurrency(queued),
    });
    const started: string[] = [];
    for (const id of ids) {
      const claimed = await this.store.claimQueued(id, this.now());
      if (!claimed) continue;
      started.push(id);
      this.launch(claimed);
    }
    return started;
  }

  /**
   * The cap of each app with queued runs (AC-pv-41). Read fresh on every
   * dispatch, so an edit in the Limites drawer applies to the next start. When
   * the read fails the fallback holds: the excess waits, it never overflows.
   */
  private async appConcurrency(queued: readonly RunRecord[]): Promise<(appId: string) => number> {
    if (!this.loadMaxConcurrentRuns) return this.maxConcurrentForApp;
    const appIds = [...new Set(queued.map((run) => run.appId).filter((id): id is string => id !== null))];
    if (appIds.length === 0) return this.maxConcurrentForApp;
    let stored = new Map<string, number>();
    try {
      stored = await this.loadMaxConcurrentRuns(appIds);
    } catch (err) {
      this.onError(err, 'background concurrency limits');
    }
    return (appId) => {
      const limit = stored.get(appId);
      if (limit !== undefined && Number.isInteger(limit) && limit >= 1) return limit;
      // The stored cap can be as low as 1. If it cannot be read, using the
      // normal default (2) could exceed that cap; 1 is the safe fallback.
      return 1;
    };
  }

  private launch(run: RunRecord): void {
    const controller = new AbortController();
    const done = this.track(
      this.execute(run, controller)
        .catch((err) => this.onError(err, `background run ${run.id}`))
        .finally(() => {
          this.inFlight.delete(run.id);
          // BR-pv-05: a queued run of the same schedule starts right after.
          this.track(this.withLock(() => this.dispatch()).catch((err) => this.onError(err, 'background dispatch')));
        }),
    );
    this.inFlight.set(run.id, { controller, done });
  }

  private async execute(run: RunRecord, controller: AbortController): Promise<void> {
    const timeoutSeconds = clampTimeoutSeconds(run.timeoutSeconds);
    const startedAt = run.startedAt ?? this.now();
    const executor = this.executors[run.origin];

    // The time limit is armed before anything else awaits: it counts from the claim.
    const aborted = new Promise<'aborted'>((resolve) => {
      if (controller.signal.aborted) resolve('aborted');
      controller.signal.addEventListener('abort', () => resolve('aborted'), { once: true });
    });
    const timer = this.timers.set(() => controller.abort('timed_out'), timeoutSeconds * 1000);

    let result: RunExecutionResult | 'aborted';
    try {
      const schedule = run.scheduleId ? await this.store.findSchedule(run.scheduleId) : null;
      result = executor
        ? await Promise.race([
            executor({ run, schedule, attempt: run.attempt, signal: controller.signal }),
            aborted,
          ])
        : { ok: false, output: `Nenhum executor registrado para a origem "${run.origin}".`, failureReason: 'error' };
    } catch (err) {
      result = controller.signal.aborted
        ? 'aborted'
        : { ok: false, output: err instanceof Error ? err.message : String(err), failureReason: 'error' };
    } finally {
      this.timers.clear(timer);
    }

    const finishedAt = this.now();
    if (result === 'aborted' || controller.signal.aborted) {
      if (controller.signal.reason === 'cancelled') {
        const outcome = this.outcome(run, finishedAt, 'Cancelada pelo dono.', false, null, null, startedAt);
        await this.store.finish(run.id, 'cancelled', outcome);
        return;
      }
      const outcome = this.outcome(run, finishedAt, TIMED_OUT_OUTPUT(timeoutSeconds), false, 'timed_out', null, startedAt);
      await this.recordFailure(run, outcome);
      return;
    }

    const outcome = this.outcome(
      run,
      finishedAt,
      result.output ?? '',
      Boolean(result.outputTruncated),
      result.ok ? null : (result.failureReason ?? 'error'),
      result.httpStatus ?? null,
      startedAt,
    );
    if (result.ok) await this.store.finish(run.id, 'succeeded', outcome);
    else await this.recordFailure(run, outcome);
  }

  /**
   * A failed attempt: retried after the backoff while attempts remain
   * (AC-pv-12), otherwise closed as `failed` — or `timed_out` when the last
   * attempt ran out of time (AC-pv-13). Returns the status written, or null
   * when the run had already left `running`.
   */
  private async recordFailure(run: RunRecord, outcome: AttemptOutcome): Promise<RunStatus | null> {
    const delay = run.attempt < run.maxAttempts ? retryDelayMs(run.attempt) : null;
    if (delay !== null) {
      const nextAttemptAt = new Date(outcome.finishedAt.getTime() + delay);
      return (await this.store.scheduleRetry(run.id, outcome, nextAttemptAt)) ? 'retrying' : null;
    }
    const status: RunStatus = outcome.failureReason === 'timed_out' ? 'timed_out' : 'failed';
    return (await this.store.finish(run.id, status, outcome)) ? status : null;
  }

  private outcome(
    run: RunRecord,
    finishedAt: Date,
    chunk: string,
    chunkTruncated: boolean,
    failureReason: RunFailureReason | null,
    httpStatus: number | null,
    startedAt: Date = run.startedAt ?? finishedAt,
  ): AttemptOutcome {
    const previous: StoredOutput | null =
      run.output === null && !run.outputTruncated ? null : { output: run.output ?? '', truncated: run.outputTruncated };
    const stored = appendAttemptOutput(previous, run.attempt, chunk);
    return {
      finishedAt,
      durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
      output: stored.output,
      outputTruncated: stored.truncated || chunkTruncated,
      failureReason,
      httpStatus,
    };
  }
}
