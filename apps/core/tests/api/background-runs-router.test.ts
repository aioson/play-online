// play-vivo Phase 2 — the `backgroundRuns` router (IF-pv-05, IF-pv-06).
// Same pattern as the other router tests: createCaller over a stubbed
// AppServices, no HTTP layer. Retry and cancel go through the real
// `BackgroundEngine` over an in-memory run store; the reads go through stubs
// of `RunQueries` / `AttentionService` (proved in their own tests).
//
// AC-pv-23: "Retentar agora" only on a failed run, "Cancelar execução" on a
//   running or queued run; the detail answers with dates as ISO strings.
// AC-pv-45: retry and cancel are audited as `background_owner_action` with
//   author, object and action (RULE-pv-12); the body cannot forge the author.
// AC-pv-21: `summary` carries the attention items.
// Without X-Internal-Auth every procedure is refused.

import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import { BACKGROUND_AUDIT_SLUG } from '../../src/api/routers/background.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import type { AttentionItem } from '../../src/background/attention.js';
import { BackgroundEngine, type RunExecutor } from '../../src/background/engine.js';
import { RunQueryError, type RunDetail, type RunPage } from '../../src/background/run-queries.js';
import type {
  AttemptOutcome,
  BackgroundRunStore,
  CreateRunInput,
  RunRecord,
  ScheduleRecord,
} from '../../src/background/run-store.js';
import type { RunStatus } from '../../src/background/types.js';

const T0 = new Date('2026-10-01T12:00:00Z');

const SCHEDULE: ScheduleRecord = {
  id: '1',
  scheduleKey: 'system:cert_retry',
  appId: null,
  appSlug: null,
  origin: 'system',
  name: 'cert_retry',
  route: null,
  method: 'POST',
  cron: '* * * * *',
  timezone: 'UTC',
  timeoutSeconds: 60,
  missedPolicy: 'skip',
  overlapPolicy: 'skip',
  paused: false,
  lastScheduledFor: null,
  createdAt: T0,
};

class MemoryRunStore implements BackgroundRunStore {
  runs: RunRecord[] = [];
  private nextId = 1;

  add(status: RunStatus, overrides: Partial<RunRecord> = {}): RunRecord {
    const run: RunRecord = {
      id: String(this.nextId++),
      scheduleId: SCHEDULE.id,
      appId: null,
      appSlug: null,
      origin: 'system',
      name: SCHEDULE.name,
      trigger: 'schedule',
      status,
      dedupKey: null,
      scheduledFor: T0,
      attempt: 1,
      maxAttempts: 4,
      timeoutSeconds: 60,
      startedAt: null,
      finishedAt: null,
      durationMs: null,
      nextAttemptAt: null,
      failureReason: null,
      httpStatus: null,
      output: null,
      outputTruncated: false,
      createdAt: T0,
      ...overrides,
    };
    this.runs.push(run);
    return run;
  }

  private byId(id: string) {
    return this.runs.find((run) => run.id === id);
  }

  async listSchedules() {
    return [SCHEDULE];
  }
  async findSchedule(id: string) {
    return id === SCHEDULE.id ? SCHEDULE : null;
  }
  async activeScheduleIds() {
    return new Set<string>();
  }
  async materialize() {
    return 0;
  }
  async saveCursors() {}
  async createRun(input: CreateRunInput) {
    return this.add('queued', { trigger: input.trigger, scheduledFor: input.scheduledFor, dedupKey: input.dedupKey });
  }
  async releaseDueRetries() {
    return 0;
  }
  async listByStatus(statuses: readonly RunStatus[]) {
    return this.runs.filter((run) => statuses.includes(run.status)).map((run) => ({ ...run }));
  }
  async findRun(id: string) {
    const run = this.byId(id);
    return run ? { ...run } : null;
  }
  async claimQueued(id: string, now: Date) {
    const run = this.byId(id);
    if (!run || run.status !== 'queued') return null;
    Object.assign(run, { status: 'running', startedAt: now });
    return { ...run };
  }
  async finish(id: string, status: RunStatus, outcome: AttemptOutcome) {
    const run = this.byId(id);
    if (!run || run.status !== 'running') return false;
    Object.assign(run, { status, ...outcome });
    return true;
  }
  async scheduleRetry(id: string, outcome: AttemptOutcome, nextAttemptAt: Date) {
    const run = this.byId(id);
    if (!run || run.status !== 'running') return false;
    Object.assign(run, { status: 'retrying', nextAttemptAt, ...outcome });
    return true;
  }
  async cancelPending(id: string, now: Date) {
    const run = this.byId(id);
    if (!run || (run.status !== 'queued' && run.status !== 'retrying')) return false;
    Object.assign(run, { status: 'cancelled', finishedAt: now });
    return true;
  }
}

/** An executor that holds every run until released or aborted. */
function heldExecutor() {
  const releases: Array<() => void> = [];
  const executor: RunExecutor = ({ signal }) =>
    new Promise((resolve) => {
      releases.push(() => resolve({ ok: true, output: 'done' }));
      signal.addEventListener('abort', () => resolve({ ok: false }), { once: true });
    });
  return { executor, releaseAll: () => releases.splice(0).forEach((release) => release()) };
}

function setup() {
  const store = new MemoryRunStore();
  const held = heldExecutor();
  const engine = new BackgroundEngine({ store, executors: { system: held.executor }, now: () => T0 });
  const auditLog = vi.fn();

  const page: RunPage = {
    items: [
      {
        id: '7',
        origin: 'app',
        name: 'digest',
        appSlug: 'blog',
        status: 'failed',
        trigger: 'schedule',
        scheduledFor: T0,
        startedAt: T0,
        finishedAt: new Date(T0.getTime() + 1500),
        durationMs: 1500,
        attempt: 4,
        maxAttempts: 4,
      },
    ],
    total: 41,
    nextCursor: '7',
  };
  const detail: RunDetail = {
    ...page.items[0]!,
    target: '/jobs/digest',
    timezone: 'America/Sao_Paulo',
    timeoutSeconds: 60,
    failureReason: 'error',
    httpStatus: 500,
    output: 'tail',
    outputTruncated: true,
    policies: { missed: 'catch_up_once', overlap: 'skip' },
  };
  const attentionItems: AttentionItem[] = [
    { kind: 'run_failed', target: 'cert_retry', actions: ['retry', 'view_output'], runId: '3', origin: 'system', status: 'failed', since: T0 },
    { kind: 'domain_http_only', target: 'blog.example.com', actions: ['view_task'], appSlug: 'blog', since: T0 },
  ];
  const runQueries = {
    listRuns: vi.fn(async () => page),
    countNewer: vi.fn(async () => 3),
    getRun: vi.fn(async (id: string) => (id === '7' ? detail : null)),
  };
  const attention = { items: vi.fn(async () => attentionItems) };
  const heartbeat = {
    heartbeatStatus: vi.fn(async () => ({
      state: 'beating',
      missed: [{ from: new Date(Date.now() - 10 * 60_000), to: new Date(Date.now() - 7 * 60_000), minutes: 3 }],
    })),
  };
  const prisma = {
    backgroundSchedule: {
      findMany: async () => [
        { appId: 5n, cron: '*/15 * * * *', timezone: 'UTC', paused: false },
        { appId: 5n, cron: '0 3 * * *', timezone: 'UTC', paused: true },
        { appId: 6n, cron: 'not a cron', timezone: 'UTC', paused: false },
      ],
    },
  };

  const services = {
    prisma,
    audit: { log: auditLog },
    workerSupervisor: { crashLoopItems: vi.fn(async (): Promise<AttentionItem[]> => []) },
    background: { engine, runStore: store, runQueries, attention, heartbeat, certificates: false },
  } as unknown as AppServices;

  const ctx = (authenticated = true, actorUserId: string | null = 'owner-1'): Context => ({
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(actorUserId ? { userId: actorUserId } : {}) },
  });
  return {
    caller: appRouter.createCaller(ctx()),
    anonymous: appRouter.createCaller(ctx(false)),
    missingActor: appRouter.createCaller(ctx(true, null)),
    store,
    engine,
    held,
    runQueries,
    auditLog,
    workerSupervisor: services.workerSupervisor,
  };
}

describe('backgroundRuns reads (AC-pv-22, AC-pv-23)', () => {
  it('lists a page with ISO dates, passing filters, cursor and the 20 default', async () => {
    const { caller, runQueries } = setup();
    const page = await caller.backgroundRuns.list({ status: 'failed', origin: 'app', appSlug: 'blog', q: 'digest', cursor: '30' });
    expect(runQueries.listRuns).toHaveBeenCalledWith({
      filters: { status: 'failed', origin: 'app', appSlug: 'blog', q: 'digest' },
      cursor: '30',
      limit: 20,
    });
    expect(page).toMatchObject({ total: 41, nextCursor: '7' });
    expect(page.items[0]).toMatchObject({ id: '7', scheduledFor: T0.toISOString(), finishedAt: '2026-10-01T12:00:01.500Z' });
  });

  it('refuses a search text above 200 characters and maps a query error to BAD_REQUEST', async () => {
    const { caller, runQueries } = setup();
    await expect(caller.backgroundRuns.list({ q: 'x'.repeat(201) })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(runQueries.listRuns).not.toHaveBeenCalled();
    runQueries.listRuns.mockRejectedValueOnce(new RunQueryError('bad'));
    await expect(caller.backgroundRuns.list()).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('counts newer runs under the same filters', async () => {
    const { caller, runQueries } = setup();
    expect(await caller.backgroundRuns.countNewer({ afterId: '7', status: 'failed' })).toEqual({ count: 3 });
    expect(runQueries.countNewer).toHaveBeenCalledWith('7', { status: 'failed' });
  });

  it('returns the detail or NOT_FOUND', async () => {
    const { caller } = setup();
    expect(await caller.backgroundRuns.get({ id: '7' })).toMatchObject({
      target: '/jobs/digest',
      timezone: 'America/Sao_Paulo',
      startedAt: T0.toISOString(),
      outputTruncated: true,
      policies: { missed: 'catch_up_once', overlap: 'skip' },
    });
    await expect(caller.backgroundRuns.get({ id: '8' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(caller.backgroundRuns.get({ id: 'x' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('backgroundRuns.retry (AC-pv-23, AC-pv-45)', () => {
  it('starts a new run of the same schedule and audits author, object and action', async () => {
    const { caller, store, held, auditLog, engine } = setup();
    const failed = store.add('failed');
    const result = await caller.backgroundRuns.retry({ id: failed.id, actorUserId: 'forged-user' });
    expect(result.ok).toBe(true);
    const retried = store.runs.find((run) => run.id === result.runId)!;
    expect(retried).toMatchObject({ trigger: 'retry', scheduleId: SCHEDULE.id, status: 'running' });
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        appSlug: BACKGROUND_AUDIT_SLUG,
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        result: 'success',
        metadata: expect.objectContaining({
          object: 'run',
          objectKey: 'cert_retry',
          runId: failed.id,
          newRunId: result.runId,
          action: 'retry',
        }),
      }),
    );
    held.releaseAll();
    await engine.waitForIdle();
    expect(store.runs.find((run) => run.id === result.runId)!.status).toBe('succeeded');
  });

  it('refuses a run that did not fail, an unknown run and a missing author, without auditing', async () => {
    const { caller, missingActor, store, auditLog } = setup();
    const ok = store.add('succeeded');
    await expect(caller.backgroundRuns.retry({ id: ok.id })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(caller.backgroundRuns.retry({ id: '99' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const failed = store.add('failed');
    await expect(missingActor.backgroundRuns.retry({ id: failed.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(auditLog).not.toHaveBeenCalled();
    expect(store.runs).toHaveLength(2);
  });
});

describe('backgroundRuns.cancel (AC-pv-23, AC-pv-45)', () => {
  it('cancels a queued run and audits it', async () => {
    const { caller, store, auditLog } = setup();
    const queued = store.add('queued');
    expect(await caller.backgroundRuns.cancel({ id: queued.id })).toEqual({ ok: true, runId: queued.id });
    expect(store.runs[0]!.status).toBe('cancelled');
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        metadata: expect.objectContaining({ object: 'run', runId: queued.id, action: 'cancel' }),
      }),
    );
  });

  it('cancels a running run by aborting it', async () => {
    const { caller, store, engine } = setup();
    const scheduled = await engine.runNow(SCHEDULE.id);
    expect(store.runs.find((run) => run.id === scheduled.id)!.status).toBe('running');
    expect(await caller.backgroundRuns.cancel({ id: scheduled.id })).toEqual({ ok: true, runId: scheduled.id });
    expect(store.runs.find((run) => run.id === scheduled.id)).toMatchObject({
      status: 'cancelled',
      output: 'Cancelada pelo dono.',
    });
  });

  it('answers CONFLICT for a run already over and NOT_FOUND for an unknown one, without auditing', async () => {
    const { caller, store, auditLog } = setup();
    const done = store.add('succeeded');
    await expect(caller.backgroundRuns.cancel({ id: done.id })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(caller.backgroundRuns.cancel({ id: '99' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(auditLog).not.toHaveBeenCalled();
  });
});

describe('backgroundRuns.summary (AC-pv-21)', () => {
  it('AC-pv-38: includes current crash-loop decisions alongside failures and removes cleared workers on the next poll', async () => {
    const { caller, workerSupervisor } = setup();
    const worker: AttentionItem = {
      kind: 'worker_crash_loop', target: 'probe-worker', appSlug: 'bg-probe',
      actions: ['restart', 'keep_stopped', 'view_logs'], since: T0,
    };
    vi.mocked(workerSupervisor.crashLoopItems).mockResolvedValueOnce([worker]).mockResolvedValueOnce([]);

    const summary = await caller.backgroundRuns.summary();
    expect(summary.attention).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'run_failed', runId: '3' }),
      expect.objectContaining({ kind: 'domain_http_only', target: 'blog.example.com' }),
      { ...worker, since: T0.toISOString() },
    ]));
    expect(summary.attention.filter(item => item.kind === 'worker_crash_loop')).toHaveLength(1);
    expect((await caller.backgroundRuns.summary()).attention.some(item => item.kind === 'worker_crash_loop')).toBe(false);
  });

  it('returns the attention items and the heartbeat and schedules blocks', async () => {
    const { caller } = setup();
    const summary = await caller.backgroundRuns.summary();
    expect(summary.attention).toEqual([
      expect.objectContaining({ kind: 'run_failed', runId: '3', actions: ['retry', 'view_output'], since: T0.toISOString() }),
      expect.objectContaining({ kind: 'domain_http_only', target: 'blog.example.com', actions: ['view_task'] }),
    ]);
    expect(summary.heartbeat).toEqual({ state: 'beating', missedLast24h: 3 });
    expect(summary.schedules.schedules).toBe(3);
    expect(summary.schedules.apps).toBe(2);
    // Every 15 minutes: 4 occurrences in the next hour; the paused and the broken schedules add none.
    expect(summary.schedules.nextHourRuns).toBe(4);
    expect(summary.queues).toEqual({});
  });
});

describe('backgroundRuns without X-Internal-Auth', () => {
  it('refuses every procedure', async () => {
    const { anonymous, store, auditLog } = setup();
    const failed = store.add('failed');
    await expect(anonymous.backgroundRuns.list()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.backgroundRuns.countNewer({ afterId: '1' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.backgroundRuns.get({ id: failed.id })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.backgroundRuns.retry({ id: failed.id })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.backgroundRuns.cancel({ id: failed.id })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.backgroundRuns.summary()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(store.runs).toHaveLength(1);
    expect(auditLog).not.toHaveBeenCalled();
  });
});
