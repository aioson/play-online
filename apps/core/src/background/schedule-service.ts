// Owner actions on an app's declared schedules (play-vivo,
// CAP-pv-app-schedules, AC-pv-29, AC-pv-30, RULE-pv-04, RULE-pv-05,
// RULE-pv-12).
//
// `runNow` puts a manual run in the queue in the current minute (the engine
// dispatches it right away); `pause` / `resume` flip the owner's pause; and
// `adjust` changes only the timezone and the missed / overlap policies — the
// declared expression, route and method are read-only, and a declared
// schedule is never created or deleted here (the manifest owns that). A
// paused schedule refuses "rodar agora"; a schedule paused by a limit only
// comes back through the limits. Every action is audited as
// `background_owner_action` with `metadata.object = 'schedule'`.

import type { BackgroundSchedule, PrismaClient } from '@prisma/client';

import { isValidTimeZone, nextOccurrences, parseSchedule } from '@aioson-play-online/shared';

import type { AuditEvent } from '../audit/types.js';

import type { BackgroundEngine } from './engine.js';
import { isLimitPauseReason } from './limits.js';
import { MISSED_POLICIES, OVERLAP_POLICIES, type MissedPolicy, type OverlapPolicy } from './types.js';

export const OWNER_PAUSE_REASON = 'owner';

export type ScheduleAction = 'run_now' | 'pause' | 'resume' | 'adjust';

export class ScheduleNotFoundError extends Error {
  constructor(
    readonly slug: string,
    readonly scheduleName?: string,
  ) {
    super(scheduleName ? `schedule "${scheduleName}" not found in app "${slug}"` : `app "${slug}" not found`);
    this.name = 'ScheduleNotFoundError';
  }
}

/** The action does not apply to the schedule's current state. */
export class ScheduleStateError extends Error {
  constructor(
    readonly code: 'paused' | 'paused_by_limit',
    message: string,
  ) {
    super(message);
    this.name = 'ScheduleStateError';
  }
}

export class ScheduleAdjustError extends Error {
  constructor(
    readonly field: 'timezone' | 'missed' | 'overlap',
    message: string,
  ) {
    super(`${field}: ${message}`);
    this.name = 'ScheduleAdjustError';
  }
}

export interface ScheduleActionInput {
  slug: string;
  name: string;
  actorUserId: string;
  /** Extra audit fields from the transport (actor kind). */
  auditMetadata?: Record<string, unknown>;
}

export interface ScheduleAdjustInput extends ScheduleActionInput {
  timezone: string;
  missed: MissedPolicy;
  overlap: OverlapPolicy;
}

export interface AppScheduleView {
  id: string;
  name: string;
  route: string | null;
  method: string;
  cron: string;
  every: string | null;
  timezone: string;
  missed: string;
  overlap: string;
  timeoutSeconds: number;
  nextRunAt: string | null;
  lastRun: { id: string; status: string; at: string } | null;
  state: 'active' | 'paused';
  pausedReason: string | null;
}

export interface ScheduleServiceDeps {
  prisma: Pick<PrismaClient, 'app' | 'backgroundSchedule' | 'backgroundRun'>;
  engine: Pick<BackgroundEngine, 'runNow'>;
  audit: { log(event: AuditEvent): void };
  now?: () => Date;
}

type ScheduleRow = BackgroundSchedule;

function nextRunFor(row: { paused: boolean; nextRunAt: Date | null; cron: string; timezone: string }, now: Date) {
  if (row.paused) return null;
  if (row.nextRunAt && row.nextRunAt.getTime() > now.getTime()) return row.nextRunAt;
  try {
    return nextOccurrences(parseSchedule({ cron: row.cron, timezone: row.timezone }), 1, now)[0] ?? null;
  } catch {
    return row.nextRunAt;
  }
}

export class ScheduleService {
  private readonly prisma: ScheduleServiceDeps['prisma'];
  private readonly engine: ScheduleServiceDeps['engine'];
  private readonly audit: ScheduleServiceDeps['audit'];
  private readonly now: () => Date;

  constructor(deps: ScheduleServiceDeps) {
    this.prisma = deps.prisma;
    this.engine = deps.engine;
    this.audit = deps.audit;
    this.now = deps.now ?? (() => new Date());
  }

  /** The app's declared schedules in declared order, with next and last run. */
  async list(slug: string): Promise<AppScheduleView[]> {
    const app = await this.findApp(slug);
    const now = this.now();
    const rows = await this.prisma.backgroundSchedule.findMany({
      where: { appId: app.id, origin: 'app' },
      orderBy: [{ declaredOrder: 'asc' }, { id: 'asc' }],
    });
    return Promise.all(
      rows.map(async (row) => {
        const last = await this.prisma.backgroundRun.findFirst({
          where: { scheduleId: row.id },
          orderBy: [{ scheduledFor: 'desc' }, { id: 'desc' }],
          select: { id: true, status: true, scheduledFor: true, startedAt: true },
        });
        const next = nextRunFor(row, now);
        return {
          id: row.id.toString(),
          name: row.name,
          route: row.route,
          method: row.method,
          cron: row.cron,
          every: row.every,
          timezone: row.timezone,
          missed: row.missedPolicy,
          overlap: row.overlapPolicy,
          timeoutSeconds: row.timeoutSeconds,
          nextRunAt: next ? next.toISOString() : null,
          lastRun: last
            ? { id: last.id.toString(), status: last.status, at: (last.startedAt ?? last.scheduledFor).toISOString() }
            : null,
          state: row.paused ? ('paused' as const) : ('active' as const),
          pausedReason: row.pausedReason,
        };
      }),
    );
  }

  /** "Rodar agora": a manual run in the current minute. Refused while paused. */
  async runNow(input: ScheduleActionInput): Promise<{ runId: string }> {
    const { app, row } = await this.findSchedule(input.slug, input.name);
    if (row.paused) {
      throw new ScheduleStateError('paused', `schedule "${row.name}" is paused; resume it before running it now`);
    }
    const run = await this.engine.runNow(row.id.toString());
    this.log(input, app, row, 'run_now', { runId: run.id });
    return { runId: run.id };
  }

  async pause(input: ScheduleActionInput): Promise<void> {
    const { app, row } = await this.findSchedule(input.slug, input.name);
    // A limit pause becomes the owner's: the owner's intent wins over the limit's.
    await this.prisma.backgroundSchedule.update({
      where: { id: row.id },
      data: { paused: true, pausedReason: OWNER_PAUSE_REASON },
    });
    this.log(input, app, row, 'pause', { previousReason: row.pausedReason });
  }

  async resume(input: ScheduleActionInput): Promise<void> {
    const { app, row } = await this.findSchedule(input.slug, input.name);
    if (row.paused && isLimitPauseReason(row.pausedReason)) {
      throw new ScheduleStateError(
        'paused_by_limit',
        `schedule "${row.name}" is paused by the app limits (${row.pausedReason}); change the limits to resume it`,
      );
    }
    await this.prisma.backgroundSchedule.update({
      where: { id: row.id },
      // Resuming starts from now: occurrences of the paused period are not caught up.
      data: { paused: false, pausedReason: null, ...(row.paused ? { lastScheduledFor: this.now() } : {}) },
    });
    this.log(input, app, row, 'resume');
  }

  /** Timezone and policies only; the declared expression stays read-only (RULE-pv-05). */
  async adjust(input: ScheduleAdjustInput): Promise<void> {
    if (typeof input.timezone !== 'string' || !isValidTimeZone(input.timezone)) {
      throw new ScheduleAdjustError('timezone', `unknown IANA timezone "${String(input.timezone)}"`);
    }
    if (!(MISSED_POLICIES as readonly string[]).includes(input.missed)) {
      throw new ScheduleAdjustError('missed', `must be one of ${MISSED_POLICIES.join(', ')}`);
    }
    if (!(OVERLAP_POLICIES as readonly string[]).includes(input.overlap)) {
      throw new ScheduleAdjustError('overlap', `must be one of ${OVERLAP_POLICIES.join(', ')}`);
    }
    const { app, row } = await this.findSchedule(input.slug, input.name);
    const now = this.now();
    const timezoneChanged = row.timezone !== input.timezone;
    await this.prisma.backgroundSchedule.update({
      where: { id: row.id },
      data: {
        timezone: input.timezone,
        missedPolicy: input.missed,
        overlapPolicy: input.overlap,
        ...(timezoneChanged
          ? {
              lastScheduledFor: now,
              nextRunAt: nextOccurrences(parseSchedule({ cron: row.cron, timezone: input.timezone }), 1, now)[0] ?? null,
            }
          : {}),
      },
    });
    this.log(input, app, row, 'adjust', {
      before: { timezone: row.timezone, missed: row.missedPolicy, overlap: row.overlapPolicy },
      after: { timezone: input.timezone, missed: input.missed, overlap: input.overlap },
    });
  }

  private async findApp(slug: string): Promise<{ id: bigint; slug: string }> {
    const app = await this.prisma.app.findUnique({ where: { slug }, select: { id: true, slug: true } });
    if (!app) throw new ScheduleNotFoundError(slug);
    return app;
  }

  private async findSchedule(slug: string, name: string): Promise<{ app: { id: bigint; slug: string }; row: ScheduleRow }> {
    const app = await this.findApp(slug);
    const row = await this.prisma.backgroundSchedule.findFirst({ where: { appId: app.id, origin: 'app', name } });
    if (!row) throw new ScheduleNotFoundError(slug, name);
    return { app, row };
  }

  private log(
    input: ScheduleActionInput,
    app: { id: bigint; slug: string },
    row: ScheduleRow,
    action: ScheduleAction,
    extra: Record<string, unknown> = {},
  ): void {
    this.audit.log({
      appId: app.id,
      appSlug: app.slug,
      action: 'background_owner_action',
      actorUserId: input.actorUserId,
      result: 'success',
      metadata: {
        ...(input.auditMetadata ?? {}),
        object: 'schedule',
        objectKey: row.name,
        scheduleId: row.id.toString(),
        route: row.route,
        action,
        ...extra,
      },
    });
  }
}
