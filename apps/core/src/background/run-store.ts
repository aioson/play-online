// Persistence of background schedules and runs (play-vivo, CAP-pv-run-engine).
//
// Same shape as `PrismaCertJobStore`: the engine talks to an interface and the
// Prisma class is the production implementation. Every state change is an
// `updateMany` guarded by the state it leaves, so a run can only be claimed,
// finished or cancelled once, whoever gets there first (AC-pv-14). The unique
// `dedup_key` makes materializing the same occurrence twice a no-op
// (RULE-pv-11); a P2002 on a single insert means "already materialized".

import type { PrismaClient } from '@prisma/client';

import type { PlanSchedule, PlannedRun } from './schedule-plan.js';
import {
  ACTIVE_RUN_STATUSES,
  MAX_RUN_ATTEMPTS,
  clampTimeoutSeconds,
  type MissedPolicy,
  type OverlapPolicy,
  type RunFailureReason,
  type RunOrigin,
  type RunStatus,
  type RunTrigger,
} from './types.js';

export interface ScheduleRecord extends PlanSchedule {
  scheduleKey: string;
  origin: RunOrigin;
  name: string;
  appSlug: string | null;
  route: string | null;
  method: string;
  timeoutSeconds: number;
}

export interface RunRecord {
  id: string;
  scheduleId: string | null;
  appId: string | null;
  appSlug: string | null;
  origin: RunOrigin;
  name: string;
  trigger: RunTrigger;
  status: RunStatus;
  dedupKey: string | null;
  scheduledFor: Date;
  attempt: number;
  maxAttempts: number;
  timeoutSeconds: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  durationMs: number | null;
  nextAttemptAt: Date | null;
  failureReason: RunFailureReason | null;
  httpStatus: number | null;
  output: string | null;
  outputTruncated: boolean;
  createdAt: Date;
}

/** What the engine records when an attempt ends. */
export interface AttemptOutcome {
  finishedAt: Date;
  durationMs: number;
  output: string | null;
  outputTruncated: boolean;
  failureReason: RunFailureReason | null;
  httpStatus: number | null;
}

export interface ScheduleCursor {
  scheduleId: string;
  lastScheduledFor: Date | null;
  nextRunAt: Date | null;
}

export interface CreateRunInput {
  schedule: ScheduleRecord;
  trigger: Extract<RunTrigger, 'manual' | 'retry'>;
  scheduledFor: Date;
  dedupKey: string;
}

export interface BackgroundRunStore {
  listSchedules(): Promise<ScheduleRecord[]>;
  findSchedule(id: string): Promise<ScheduleRecord | null>;
  /** Schedules with a queued, running or retrying run (overlap policy). */
  activeScheduleIds(): Promise<Set<string>>;
  /** Inserts the planned rows; duplicates by `dedup_key` are skipped. Returns how many were new. */
  materialize(runs: readonly PlannedRun[], schedules: ReadonlyMap<string, ScheduleRecord>): Promise<number>;
  saveCursors(cursors: readonly ScheduleCursor[]): Promise<void>;
  /** A one-off run (owner's "rodar agora" or "tentar de novo"). Null when the key already exists. */
  createRun(input: CreateRunInput): Promise<RunRecord | null>;
  /** `retrying` runs whose `next_attempt_at` has come go back to `queued` with the next attempt. */
  releaseDueRetries(now: Date): Promise<number>;
  listByStatus(statuses: readonly RunStatus[]): Promise<RunRecord[]>;
  findRun(id: string): Promise<RunRecord | null>;
  /** `queued → running`; null when someone else claimed (or cancelled) it first. */
  claimQueued(id: string, now: Date): Promise<RunRecord | null>;
  /** `running → status` for a terminal end of the attempt. */
  finish(id: string, status: RunStatus, outcome: AttemptOutcome): Promise<boolean>;
  /** `running → retrying` with the time of the next attempt. */
  scheduleRetry(id: string, outcome: AttemptOutcome, nextAttemptAt: Date): Promise<boolean>;
  /** `queued | retrying → cancelled`. */
  cancelPending(id: string, now: Date): Promise<boolean>;
}

type PrismaScheduleRow = Awaited<ReturnType<PrismaClient['backgroundSchedule']['findFirstOrThrow']>> & {
  app?: { slug: string } | null;
};
type PrismaRunRow = Awaited<ReturnType<PrismaClient['backgroundRun']['findFirstOrThrow']>>;

function toBigInt(id: string): bigint {
  return BigInt(id);
}

function toScheduleRecord(row: PrismaScheduleRow): ScheduleRecord {
  return {
    id: row.id.toString(),
    scheduleKey: row.scheduleKey,
    appId: row.appId?.toString() ?? null,
    appSlug: row.app?.slug ?? null,
    origin: row.origin as RunOrigin,
    name: row.name,
    route: row.route,
    method: row.method,
    cron: row.cron,
    timezone: row.timezone,
    timeoutSeconds: clampTimeoutSeconds(row.timeoutSeconds),
    missedPolicy: row.missedPolicy as MissedPolicy,
    overlapPolicy: row.overlapPolicy as OverlapPolicy,
    paused: row.paused,
    lastScheduledFor: row.lastScheduledFor,
    createdAt: row.createdAt,
  };
}

function toRunRecord(row: PrismaRunRow): RunRecord {
  return {
    id: row.id.toString(),
    scheduleId: row.scheduleId?.toString() ?? null,
    appId: row.appId?.toString() ?? null,
    appSlug: row.appSlug,
    origin: row.origin as RunOrigin,
    name: row.name,
    trigger: row.trigger as RunTrigger,
    status: row.status as RunStatus,
    dedupKey: row.dedupKey,
    scheduledFor: row.scheduledFor,
    attempt: row.attempt,
    maxAttempts: row.maxAttempts,
    timeoutSeconds: row.timeoutSeconds,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    durationMs: row.durationMs,
    nextAttemptAt: row.nextAttemptAt,
    failureReason: row.failureReason as RunFailureReason | null,
    httpStatus: row.httpStatus,
    output: row.output,
    outputTruncated: row.outputTruncated,
    createdAt: row.createdAt,
  };
}

export function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: unknown })?.code === 'P2002'; // Prisma "Unique constraint failed".
}

function outcomeData(outcome: AttemptOutcome) {
  return {
    finishedAt: outcome.finishedAt,
    durationMs: outcome.durationMs,
    output: outcome.output,
    outputTruncated: outcome.outputTruncated,
    failureReason: outcome.failureReason,
    httpStatus: outcome.httpStatus,
  };
}

export class PrismaBackgroundRunStore implements BackgroundRunStore {
  constructor(private readonly prisma: PrismaClient) {}

  async listSchedules(): Promise<ScheduleRecord[]> {
    const rows = await this.prisma.backgroundSchedule.findMany({
      include: { app: { select: { slug: true } } },
      orderBy: [{ origin: 'asc' }, { declaredOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toScheduleRecord);
  }

  async findSchedule(id: string): Promise<ScheduleRecord | null> {
    const row = await this.prisma.backgroundSchedule.findFirst({
      where: { id: toBigInt(id) },
      include: { app: { select: { slug: true } } },
    });
    return row ? toScheduleRecord(row) : null;
  }

  async activeScheduleIds(): Promise<Set<string>> {
    const rows = await this.prisma.backgroundRun.findMany({
      where: { status: { in: [...ACTIVE_RUN_STATUSES] }, scheduleId: { not: null } },
      select: { scheduleId: true },
      distinct: ['scheduleId'],
    });
    return new Set(rows.map((row) => row.scheduleId!.toString()));
  }

  async materialize(runs: readonly PlannedRun[], schedules: ReadonlyMap<string, ScheduleRecord>): Promise<number> {
    const data = runs.flatMap((run) => {
      const schedule = schedules.get(run.scheduleId);
      if (!schedule) return [];
      const terminal = run.status !== 'queued';
      return [
        {
          scheduleId: toBigInt(run.scheduleId),
          appId: run.appId ? toBigInt(run.appId) : null,
          appSlug: schedule.appSlug,
          origin: schedule.origin,
          name: schedule.name,
          trigger: run.trigger,
          status: run.status,
          dedupKey: run.dedupKey,
          scheduledFor: run.scheduledFor,
          attempt: 1,
          maxAttempts: MAX_RUN_ATTEMPTS,
          timeoutSeconds: schedule.timeoutSeconds,
          finishedAt: terminal ? run.scheduledFor : null,
        },
      ];
    });
    if (data.length === 0) return 0;
    // `skipDuplicates` turns a dedup_key collision into "already there"
    // (RULE-pv-11): a concurrent tick that materialized the same minute wins
    // and this one inserts only what is new.
    const result = await this.prisma.backgroundRun.createMany({ data, skipDuplicates: true });
    return result.count;
  }

  async saveCursors(cursors: readonly ScheduleCursor[]): Promise<void> {
    for (const cursor of cursors) {
      await this.prisma.backgroundSchedule.updateMany({
        where: { id: toBigInt(cursor.scheduleId) },
        data: { lastScheduledFor: cursor.lastScheduledFor, nextRunAt: cursor.nextRunAt },
      });
    }
  }

  async createRun(input: CreateRunInput): Promise<RunRecord | null> {
    try {
      const row = await this.prisma.backgroundRun.create({
        data: {
          scheduleId: toBigInt(input.schedule.id),
          appId: input.schedule.appId ? toBigInt(input.schedule.appId) : null,
          appSlug: input.schedule.appSlug,
          origin: input.schedule.origin,
          name: input.schedule.name,
          trigger: input.trigger,
          status: 'queued',
          dedupKey: input.dedupKey,
          scheduledFor: input.scheduledFor,
          attempt: 1,
          maxAttempts: MAX_RUN_ATTEMPTS,
          timeoutSeconds: input.schedule.timeoutSeconds,
        },
      });
      return toRunRecord(row);
    } catch (err) {
      if (isUniqueViolation(err)) return null;
      throw err;
    }
  }

  async releaseDueRetries(now: Date): Promise<number> {
    const result = await this.prisma.backgroundRun.updateMany({
      where: { status: 'retrying', nextAttemptAt: { lte: now } },
      data: { status: 'queued', attempt: { increment: 1 }, nextAttemptAt: null },
    });
    return result.count;
  }

  async listByStatus(statuses: readonly RunStatus[]): Promise<RunRecord[]> {
    const rows = await this.prisma.backgroundRun.findMany({
      where: { status: { in: [...statuses] } },
      orderBy: [{ scheduledFor: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toRunRecord);
  }

  async findRun(id: string): Promise<RunRecord | null> {
    const row = await this.prisma.backgroundRun.findFirst({ where: { id: toBigInt(id) } });
    return row ? toRunRecord(row) : null;
  }

  async claimQueued(id: string, now: Date): Promise<RunRecord | null> {
    const result = await this.prisma.backgroundRun.updateMany({
      where: { id: toBigInt(id), status: 'queued' },
      data: { status: 'running', startedAt: now, finishedAt: null, durationMs: null },
    });
    if (result.count === 0) return null;
    return this.findRun(id);
  }

  async finish(id: string, status: RunStatus, outcome: AttemptOutcome): Promise<boolean> {
    const result = await this.prisma.backgroundRun.updateMany({
      where: { id: toBigInt(id), status: 'running' },
      data: { status, nextAttemptAt: null, ...outcomeData(outcome) },
    });
    return result.count === 1;
  }

  async scheduleRetry(id: string, outcome: AttemptOutcome, nextAttemptAt: Date): Promise<boolean> {
    const result = await this.prisma.backgroundRun.updateMany({
      where: { id: toBigInt(id), status: 'running' },
      data: { status: 'retrying', nextAttemptAt, ...outcomeData(outcome) },
    });
    return result.count === 1;
  }

  async cancelPending(id: string, now: Date): Promise<boolean> {
    const result = await this.prisma.backgroundRun.updateMany({
      where: { id: toBigInt(id), status: { in: ['queued', 'retrying'] } },
      data: { status: 'cancelled', finishedAt: now, nextAttemptAt: null },
    });
    return result.count === 1;
  }
}
