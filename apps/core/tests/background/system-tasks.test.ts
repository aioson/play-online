import { describe, expect, it } from 'vitest';

import { occurrencesBetween, parseSchedule } from '@aioson-play-online/shared';

import { BackgroundEngine } from '../../src/background/engine.js';
import type {
  AttemptOutcome,
  BackgroundRunStore,
  CreateRunInput,
  RunRecord,
  ScheduleCursor,
  ScheduleRecord,
} from '../../src/background/run-store.js';
import type { PlannedRun } from '../../src/background/schedule-plan.js';
import {
  SYSTEM_TASKS,
  createSystemTaskExecutor,
  ensureSystemSchedules,
  systemTaskProbes,
  withSystemTaskProbes,
  type SystemTaskDeps,
} from '../../src/background/system-tasks.js';
import { ACTIVE_RUN_STATUSES, MAX_RUN_ATTEMPTS, type RunStatus } from '../../src/background/types.js';
import type { CertJobMaintenanceLike, CertJobRecord, CertJobStoreLike } from '../../src/cert-jobs/prisma-adapter.js';
import { CertJobScheduler } from '../../src/cert-jobs/scheduler.js';

// CAP-pv-system-tasks through the real engine: `cert_retry` only runs when a
// CertJob is due and keeps the recorded `next_retry_at` (AC-pv-15), a stuck
// CertJob is freed, the other tasks keep today's schedules and the revocation
// task only runs when a revocation is due (AC-pv-16), a paused task produces
// nothing, and the boot keeps the owner's pause.

// ---- in-memory run store (same guarantees as the Prisma one) --------------------------

class MemoryRunStore implements BackgroundRunStore {
  readonly schedules = new Map<string, ScheduleRecord>();
  readonly runs = new Map<string, RunRecord>();
  private nextId = 1;

  addSchedule(partial: Partial<ScheduleRecord> & { id: string; name: string }): ScheduleRecord {
    const task = SYSTEM_TASKS.find((t) => t.name === partial.name);
    const schedule: ScheduleRecord = {
      scheduleKey: `system:${partial.name}`,
      appId: null,
      appSlug: null,
      origin: 'system',
      route: null,
      method: 'POST',
      cron: task?.cron ?? '* * * * *',
      timezone: 'UTC',
      timeoutSeconds: task?.timeoutSeconds ?? 60,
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

  all(): RunRecord[] {
    return [...this.runs.values()];
  }

  private insert(schedule: ScheduleRecord, partial: Partial<RunRecord>): RunRecord {
    const id = String(this.nextId++);
    const run: RunRecord = {
      id,
      scheduleId: schedule.id,
      appId: null,
      appSlug: null,
      origin: schedule.origin,
      name: schedule.name,
      trigger: 'schedule',
      status: 'queued',
      dedupKey: null,
      scheduledFor: new Date(),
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
      createdAt: new Date(),
      ...partial,
    };
    this.runs.set(id, run);
    return run;
  }

  private hasKey(key: string | null) {
    return key !== null && this.all().some((r) => r.dedupKey === key);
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
  async materialize(runs: readonly PlannedRun[], schedules: ReadonlyMap<string, ScheduleRecord>) {
    let created = 0;
    for (const planned of runs) {
      const schedule = schedules.get(planned.scheduleId);
      if (!schedule || this.hasKey(planned.dedupKey)) continue;
      this.insert(schedule, {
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
      ...this.insert(input.schedule, { trigger: input.trigger, dedupKey: input.dedupKey, scheduledFor: input.scheduledFor }),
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
      .map((r) => ({ ...r }));
  }
  async findRun(id: string) {
    const r = this.runs.get(id);
    return r ? { ...r } : null;
  }
  private guarded(id: string, from: readonly RunStatus[], patch: Partial<RunRecord>) {
    const r = this.runs.get(id);
    if (!r || !from.includes(r.status)) return false;
    Object.assign(r, patch);
    return true;
  }
  async claimQueued(id: string, now: Date) {
    if (!this.guarded(id, ['queued'], { status: 'running', startedAt: now })) return null;
    return { ...this.runs.get(id)! };
  }
  async finish(id: string, status: RunStatus, outcome: AttemptOutcome) {
    return this.guarded(id, ['running'], { status, nextAttemptAt: null, ...outcome });
  }
  async scheduleRetry(id: string, outcome: AttemptOutcome, nextAttemptAt: Date) {
    return this.guarded(id, ['running'], { status: 'retrying', nextAttemptAt, ...outcome });
  }
  async cancelPending(id: string, now: Date) {
    return this.guarded(id, ['queued', 'retrying'], { status: 'cancelled', finishedAt: now });
  }
}

// ---- in-memory CertJob store ------------------------------------------------------------

class MemoryCertJobs implements CertJobStoreLike, CertJobMaintenanceLike {
  readonly jobs = new Map<bigint, CertJobRecord>();
  private nextId = 1n;

  add(partial: Partial<CertJobRecord>): CertJobRecord {
    const id = this.nextId++;
    const job: CertJobRecord = {
      id,
      appId: 1n,
      appDomainId: id,
      hostname: `d${id}.example.com`,
      status: 'pending',
      challenge: 'http_01',
      attempts: 0,
      maxAttempts: 6,
      lastAttemptAt: null,
      nextRetryAt: null,
      lastError: null,
      createdAt: new Date('2026-09-30T00:00:00Z'),
      updatedAt: new Date('2026-09-30T00:00:00Z'),
      ...partial,
    };
    this.jobs.set(id, job);
    return job;
  }

  constructor(private readonly now: () => Date) {}

  async enqueue(): Promise<CertJobRecord> {
    throw new Error('not used');
  }
  async claimNextPending(now: Date) {
    const due = [...this.jobs.values()]
      .filter((j) => j.status === 'pending' && j.nextRetryAt && j.nextRetryAt <= now)
      .sort((a, b) => a.nextRetryAt!.getTime() - b.nextRetryAt!.getTime())[0];
    if (!due) return null;
    Object.assign(due, { status: 'running', updatedAt: this.now() });
    return { ...due };
  }
  async markIssued(id: bigint, completedAt: Date) {
    Object.assign(this.jobs.get(id)!, { status: 'issued', lastAttemptAt: completedAt });
  }
  async markFailedRetry(input: { id: bigint; attempts: number; nextRetryAt: Date; lastError: string; lastAttemptAt: Date }) {
    Object.assign(this.jobs.get(input.id)!, { status: 'pending', ...input });
  }
  async markAbandoned(input: { id: bigint; attempts: number; lastError: string; lastAttemptAt: Date }) {
    Object.assign(this.jobs.get(input.id)!, { status: 'abandoned', ...input });
  }
  async abandonByDomain() {
    return 0;
  }
  async findById(id: bigint) {
    return this.jobs.get(id) ?? null;
  }
  async releaseStale(olderThan: Date) {
    let count = 0;
    for (const j of this.jobs.values()) {
      if (j.status === 'running' && j.updatedAt < olderThan) {
        j.status = 'pending';
        count += 1;
      }
    }
    return count;
  }
  async countDuePending(now: Date) {
    return [...this.jobs.values()].filter((j) => j.status === 'pending' && j.nextRetryAt && j.nextRetryAt <= now).length;
  }
}

// ---- harness ----------------------------------------------------------------------------

function harness(startIso: string) {
  const clock = { ms: Date.parse(startIso) };
  const now = () => new Date(clock.ms);
  const runStore = new MemoryRunStore();
  const certJobs = new MemoryCertJobs(now);
  const certAttempts: bigint[] = [];
  const scheduler = new CertJobScheduler({
    store: certJobs,
    appDomainStore: {} as never,
    executor: async (job) => {
      certAttempts.push(job.id);
      return { kind: 'failed', lastError: 'acme: still failing' };
    },
    audit: { log: () => {} },
    now,
  });
  const due = { revocations: 0 };
  const calls: string[] = [];
  const deps: SystemTaskDeps = {
    certificates: {
      scheduler,
      jobs: certJobs,
      watcher: {
        runNow: async () => {
          calls.push('cert_watch');
          return { certsSeen: 2, rowsUpdated: 1 };
        },
      },
    },
    auditRetention: {
      run: async (at) => {
        calls.push('audit_retention');
        return { cutoff: new Date(at.getTime() - 90 * 86_400_000), deleted: 4 };
      },
    },
    aiRevocation: {
      worker: {
        runNow: async () => {
          calls.push('ai_revocation');
          const report = { confirmed: due.revocations, retried: 0, abandoned: 0 };
          due.revocations = 0;
          return report;
        },
      },
      store: { listDue: async () => Array.from({ length: due.revocations }, () => ({}) as never) },
    },
    runsRetention: {
      run: async () => {
        calls.push('runs_retention');
        return { runsCutoff: now(), beatsCutoff: now(), runsDeleted: 3, beatsDeleted: 10 };
      },
    },
    dumpsRetention: {
      prune: async () => {
        calls.push('dumps_retention');
        return { removed: 2 };
      },
    },
    now,
  };
  const engine = new BackgroundEngine({
    store: withSystemTaskProbes(runStore, systemTaskProbes(deps)),
    executors: { system: createSystemTaskExecutor(deps) },
    now,
  });
  const tickAt = async (iso: string) => {
    clock.ms = Date.parse(iso);
    const result = await engine.tick();
    await engine.waitForIdle();
    return result;
  };
  return { clock, now, runStore, certJobs, certAttempts, engine, deps, due, calls, tickAt };
}

const runsOf = (store: MemoryRunStore, name: string) => store.all().filter((r) => r.name === name);

describe('ensureSystemSchedules', () => {
  function fakePrisma() {
    const rows = new Map<string, Record<string, unknown>>();
    return {
      rows,
      prisma: {
        backgroundSchedule: {
          async upsert(args: { where: { scheduleKey: string }; create: Record<string, unknown>; update: Record<string, unknown> }) {
            const current = rows.get(args.where.scheduleKey);
            const next = current ? { ...current, ...args.update } : { ...args.create };
            rows.set(args.where.scheduleKey, next);
            return next;
          },
        },
      },
    };
  }

  it('creates the six system tasks in UTC and keeps a pause made by the owner', async () => {
    const { rows, prisma } = fakePrisma();
    const names = await ensureSystemSchedules(prisma, { certificates: true });
    expect(names).toEqual(['cert_retry', 'cert_watch', 'audit_retention', 'ai_revocation', 'runs_retention', 'dumps_retention']);
    expect(rows.get('system:cert_retry')).toMatchObject({ origin: 'system', cron: '* * * * *', timezone: 'UTC', paused: false });

    rows.get('system:audit_retention')!.paused = true;
    await ensureSystemSchedules(prisma, { certificates: true });
    expect(rows.get('system:audit_retention')!.paused).toBe(true);
    expect(rows.size).toBe(6);
  });

  it('does not create the certificate tasks without Caddy', async () => {
    const { rows, prisma } = fakePrisma();
    const names = await ensureSystemSchedules(prisma, { certificates: false });
    expect(names).toEqual(['audit_retention', 'ai_revocation', 'runs_retention', 'dumps_retention']);
    expect([...rows.keys()]).not.toContain('system:cert_retry');
    expect([...rows.keys()]).not.toContain('system:cert_watch');
  });
});

describe('cert_retry (AC-pv-15)', () => {
  it('only produces a run when a CertJob is due, and the attempt keeps the recorded schedule', async () => {
    const h = harness('2026-10-01T10:00:05Z');
    h.runStore.addSchedule({ id: '1', name: 'cert_retry', lastScheduledFor: new Date('2026-10-01T10:00:00Z') });
    // A domain fell to HTTP-only before the update: two attempts done, the
    // third recorded for 10:10.
    const job = h.certJobs.add({ attempts: 2, nextRetryAt: new Date('2026-10-01T10:10:00Z') });

    await h.tickAt('2026-10-01T10:01:05Z');
    await h.tickAt('2026-10-01T10:05:05Z');
    expect(runsOf(h.runStore, 'cert_retry')).toHaveLength(0);
    expect(h.certAttempts).toEqual([]);

    await h.tickAt('2026-10-01T10:10:05Z');
    const runs = runsOf(h.runStore, 'cert_retry');
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'succeeded', origin: 'system' });
    expect(runs[0]!.output).toContain('Tentativas de certificado: 1');
    expect(h.certAttempts).toEqual([job.id]);
    // The count went on from 2 (not restarted) and the next attempt follows
    // the existing policy: the 4th attempt comes 1 h later.
    expect(h.certJobs.jobs.get(job.id)).toMatchObject({
      status: 'pending',
      attempts: 3,
      nextRetryAt: new Date('2026-10-01T11:10:05Z'),
    });

    await h.tickAt('2026-10-01T10:11:05Z');
    expect(runsOf(h.runStore, 'cert_retry')).toHaveLength(1);
  });

  it('frees a CertJob stuck in running for more than 15 min and retries it', async () => {
    const h = harness('2026-10-01T10:00:05Z');
    h.runStore.addSchedule({ id: '1', name: 'cert_retry', lastScheduledFor: new Date('2026-10-01T10:00:00Z') });
    const stuck = h.certJobs.add({
      status: 'running',
      attempts: 1,
      nextRetryAt: new Date('2026-10-01T09:30:00Z'),
      updatedAt: new Date('2026-10-01T09:40:00Z'),
    });
    const recent = h.certJobs.add({
      status: 'running',
      attempts: 1,
      nextRetryAt: new Date('2026-10-01T09:58:00Z'),
      updatedAt: new Date('2026-10-01T09:58:00Z'),
    });

    await h.tickAt('2026-10-01T10:01:05Z');

    expect(h.certAttempts).toEqual([stuck.id]);
    expect(h.certJobs.jobs.get(stuck.id)).toMatchObject({ status: 'pending', attempts: 2 });
    expect(h.certJobs.jobs.get(recent.id)!.status).toBe('running');
    expect(runsOf(h.runStore, 'cert_retry')).toHaveLength(1);
  });

  it('records no missed rows for a gap and a single run when work is due', async () => {
    const h = harness('2026-10-01T10:00:05Z');
    h.runStore.addSchedule({ id: '1', name: 'cert_retry', lastScheduledFor: new Date('2026-10-01T10:00:00Z') });
    h.certJobs.add({ nextRetryAt: new Date('2026-10-01T10:03:00Z') });

    await h.tickAt('2026-10-01T10:20:05Z');

    const runs = runsOf(h.runStore, 'cert_retry');
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe('succeeded');
  });

  it('"Rodar agora" runs even without due work', async () => {
    const h = harness('2026-10-01T10:00:05Z');
    h.runStore.addSchedule({ id: '1', name: 'cert_retry', lastScheduledFor: new Date('2026-10-01T10:00:00Z') });
    await h.engine.runNow('1');
    await h.engine.waitForIdle();
    const runs = runsOf(h.runStore, 'cert_retry');
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ trigger: 'manual', status: 'succeeded' });
    expect(runs[0]!.output).toContain('Tentativas de certificado: 0');
  });
});

describe('the other system tasks (AC-pv-16)', () => {
  it("keep today's schedules: watcher every 6 h, audit retention 03:00 UTC, revocation every 10 min, runs retention 03:30 UTC", () => {
    const day = (name: string) => {
      const task = SYSTEM_TASKS.find((t) => t.name === name)!;
      return occurrencesBetween(
        parseSchedule({ cron: task.cron, timezone: 'UTC' }),
        new Date('2026-09-30T23:59:59Z'),
        new Date('2026-10-01T23:59:59Z'),
      ).map((d) => d.toISOString().slice(11, 16));
    };
    expect(day('cert_watch')).toEqual(['00:00', '06:00', '12:00', '18:00']);
    expect(day('audit_retention')).toEqual(['03:00']);
    expect(day('ai_revocation')).toHaveLength(144);
    expect(day('runs_retention')).toEqual(['03:30']);
    // bancos-gerenciados (RULE-bgr-08): the dumps live 7 days, pruned at 04:00 UTC.
    expect(day('dumps_retention')).toEqual(['04:00']);
    expect(SYSTEM_TASKS.every((t) => t.timeoutSeconds <= 900)).toBe(true);
  });

  it('run through the engine with their history', async () => {
    const h = harness('2026-10-01T02:59:05Z');
    h.runStore.addSchedule({ id: '2', name: 'cert_watch', lastScheduledFor: new Date('2026-10-01T00:00:00Z') });
    h.runStore.addSchedule({ id: '3', name: 'audit_retention', lastScheduledFor: new Date('2026-09-30T03:00:00Z') });
    h.runStore.addSchedule({ id: '5', name: 'runs_retention', lastScheduledFor: new Date('2026-09-30T03:30:00Z') });
    h.runStore.addSchedule({ id: '6', name: 'dumps_retention', lastScheduledFor: new Date('2026-09-30T04:00:00Z') });

    await h.tickAt('2026-10-01T03:00:05Z');
    await h.tickAt('2026-10-01T03:30:05Z');
    await h.tickAt('2026-10-01T04:00:05Z');

    expect(h.calls).toEqual(['audit_retention', 'runs_retention', 'dumps_retention']);
    expect(runsOf(h.runStore, 'dumps_retention')[0]).toMatchObject({ status: 'succeeded' });
    expect(runsOf(h.runStore, 'dumps_retention')[0]!.output).toBe('Dumps apagados (mais de 7 dias): 2.');
    expect(runsOf(h.runStore, 'audit_retention')[0]).toMatchObject({ status: 'succeeded' });
    expect(runsOf(h.runStore, 'audit_retention')[0]!.output).toContain('4 registros');
    expect(runsOf(h.runStore, 'runs_retention')[0]!.output).toContain('Execuções apagadas (mais de 90 dias): 3');
    expect(runsOf(h.runStore, 'cert_watch')).toHaveLength(0);
  });

  it('the revocation task only runs when a revocation pending from before the update is due', async () => {
    const h = harness('2026-10-01T10:00:05Z');
    h.runStore.addSchedule({ id: '4', name: 'ai_revocation', lastScheduledFor: new Date('2026-10-01T10:00:00Z') });

    await h.tickAt('2026-10-01T10:10:05Z');
    expect(runsOf(h.runStore, 'ai_revocation')).toHaveLength(0);

    h.due.revocations = 1;
    await h.tickAt('2026-10-01T10:20:05Z');
    const runs = runsOf(h.runStore, 'ai_revocation');
    expect(runs).toHaveLength(1);
    expect(runs[0]!.output).toContain('1 confirmadas');
    expect(h.calls).toEqual(['ai_revocation']);
  });

  it('a paused system task produces no run', async () => {
    const h = harness('2026-10-01T02:59:05Z');
    h.runStore.addSchedule({ id: '3', name: 'audit_retention', paused: true, lastScheduledFor: new Date('2026-09-30T03:00:00Z') });
    await h.tickAt('2026-10-01T03:00:05Z');
    expect(h.runStore.all()).toHaveLength(0);
    expect(h.calls).toEqual([]);
  });

  it('without Caddy a leftover certificate task reports the reason instead of crashing', async () => {
    const h = harness('2026-10-01T05:59:05Z');
    const executor = createSystemTaskExecutor({ ...h.deps, certificates: null });
    const result = await executor({
      run: { name: 'cert_watch' } as RunRecord,
      schedule: null,
      attempt: 1,
      signal: new AbortController().signal,
    }).catch((err: Error) => ({ ok: false, output: err.message }));
    expect(result.ok).toBe(false);
    expect(result.output).toContain('Caddy');
  });
});
