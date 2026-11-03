import { TRPCError } from '@trpc/server';
import { nextOccurrences, parseSchedule } from '@aioson-play-online/shared';
import { z } from 'zod';

import { RunNotFoundError } from '../../background/engine.js';
import { DEFAULT_STAFF_MINUTES, MAX_STAFF_MINUTES } from '../../background/staff.js';
import {
  SYSTEM_TASK_NAMES,
  systemScheduleKey,
  systemTaskDefinition,
  type SystemTaskName,
} from '../../background/system-tasks.js';
import { actorAuditMetadata, protectedProcedure, router, type Context } from '../trpc.js';

// play-vivo Phase 1 — the Marca-passo surface (IF-pv-02, IF-pv-03, IF-pv-04).
//
// - `beat` is the one door the engine ticks through: the systemd timer (via the
//   `heartbeat` CLI), the operator's hosted scheduler and the owner's "Testar
//   batida agora" (`manual`, which never changes the state, AC-pv-05).
// - `heartbeatStatus` and `staff` read what the beats and runs left behind.
// - `systemTasks.*` pause, resume and run the Play's own tasks (AC-pv-17); they
//   cannot be created or deleted from here. Every owner action is audited as
//   `background_owner_action` with author, object and action (RULE-pv-12,
//   AC-pv-45).
//
// All procedures require X-Internal-Auth.

/** Audit slug of installation-wide background actions (no app owns them). */
export const BACKGROUND_AUDIT_SLUG = '__background__';

const MINUTE_MS = 60_000;

const beatInput = z.object({
  source: z.enum(['system', 'operator', 'manual']),
  installationState: z.enum(['active', 'suspended']).optional(),
});

const staffInput = z
  .object({
    minutes: z.number().int().min(1).max(MAX_STAFF_MINUTES).default(DEFAULT_STAFF_MINUTES),
    appSlug: z.string().min(1).max(64).optional(),
  })
  .default({});

const taskActionInput = z.object({
  key: z.string().min(1).max(64),
  actorUserId: z.string().min(1).max(64).optional(),
});

type TaskAction = 'pause' | 'resume' | 'run_now';

function iso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}

/** `cert_retry` or `system:cert_retry`; NOT_FOUND for anything else. */
function taskNameFrom(key: string): SystemTaskName {
  const name = key.startsWith('system:') ? key.slice('system:'.length) : key;
  if (!(SYSTEM_TASK_NAMES as readonly string[]).includes(name)) {
    throw new TRPCError({ code: 'NOT_FOUND', message: `unknown system task "${key}"` });
  }
  return name as SystemTaskName;
}

async function findTaskSchedule(ctx: Context, key: string) {
  const name = taskNameFrom(key);
  const row = await ctx.services.prisma.backgroundSchedule.findUnique({
    where: { scheduleKey: systemScheduleKey(name) },
  });
  // Without Caddy the certificate tasks are never created.
  if (!row || row.origin !== 'system') {
    throw new TRPCError({ code: 'NOT_FOUND', message: `system task "${name}" is not set up on this installation` });
  }
  return { name, row };
}

function requireActor(ctx: Context): string {
  // HTTP actor identity is injected from the authenticated panel session. Do
  // not let a body field rewrite who the audit says performed the action.
  const actor = ctx.actor.userId;
  if (!actor) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'missing actor attribution (x-actor-user header)' });
  }
  return actor;
}

function auditTaskAction(
  ctx: Context,
  input: { actorUserId: string; name: SystemTaskName; scheduleId: bigint; action: TaskAction; runId?: string },
): void {
  ctx.services.audit.log({
    appSlug: BACKGROUND_AUDIT_SLUG,
    action: 'background_owner_action',
    actorUserId: input.actorUserId,
    result: 'success',
    metadata: {
      ...actorAuditMetadata(ctx),
      object: 'system_task',
      objectKey: input.name,
      scheduleId: input.scheduleId.toString(),
      action: input.action,
      ...(input.runId ? { runId: input.runId } : {}),
    },
  });
}

function nextRunFor(row: { paused: boolean; nextRunAt: Date | null; cron: string; timezone: string }, now: Date) {
  if (row.paused) return null;
  if (row.nextRunAt && row.nextRunAt.getTime() > now.getTime()) return row.nextRunAt;
  try {
    return nextOccurrences(parseSchedule({ cron: row.cron, timezone: row.timezone }), 1, now)[0] ?? null;
  } catch {
    return row.nextRunAt;
  }
}

export const backgroundRouter = router({
  /** IF-pv-02 — one beat: ticks the engine and records it. */
  beat: protectedProcedure.input(beatInput).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.background.heartbeat.beat(input);
    return {
      beatId: result.beat.id,
      at: result.receivedAt.toISOString(),
      coreMs: result.responseMs,
      due: result.tick.due,
      recovered: result.tick.recovered,
      skipped: result.tick.missed,
    };
  }),

  /** IF-pv-03 — Batendo / Atrasado / Parado, missed intervals and the repair command. */
  heartbeatStatus: protectedProcedure.query(async ({ ctx }) => {
    const status = await ctx.services.background.heartbeat.heartbeatStatus();
    return {
      state: status.state,
      mode: status.mode,
      lastBeatAt: iso(status.lastBeatAt),
      lastBeatSource: status.lastBeatSource,
      minutesSinceBeat: status.minutesSinceLastBeat,
      waitingCount: status.waiting,
      missedBeats: status.missed.map((interval) => ({
        from: interval.from.toISOString(),
        to: interval.to.toISOString(),
        count: interval.minutes,
        reason: interval.reason,
      })),
      ...(status.lastReturn
        ? {
            lastRecovery: {
              recovered: status.lastReturn.recovered,
              skipped: status.lastReturn.skipped,
              at: status.lastReturn.at.toISOString(),
            },
          }
        : {}),
      ...(status.repairCommand ? { repairCommand: status.repairCommand } : {}),
      installationState: status.installationState,
    };
  }),

  /** IF-pv-03 — the staff: one entry per minute with its beat and run notes. */
  staff: protectedProcedure.input(staffInput).query(async ({ ctx, input }) => {
    if (input.appSlug) {
      const app = await ctx.services.prisma.app.findUnique({ where: { slug: input.appSlug }, select: { id: true } });
      if (!app) throw new TRPCError({ code: 'NOT_FOUND', message: `app "${input.appSlug}" not found` });
    }
    const window = await ctx.services.background.staff.staffWindow(input);
    const beatMinutes = new Set(window.beats.map((tick) => tick.minute.getTime()));
    const minutes: Array<{
      minute: string;
      beat: boolean;
      notes: Array<{ runId: string; status: string; name: string; origin: string; appSlug: string | null }>;
    }> = [];
    const index = new Map<number, (typeof minutes)[number]>();
    for (let at = window.from.getTime(); at < window.to.getTime(); at += MINUTE_MS) {
      const entry = { minute: new Date(at).toISOString(), beat: beatMinutes.has(at), notes: [] };
      minutes.push(entry);
      index.set(at, entry);
    }
    for (const note of window.notes) {
      index.get(note.minute.getTime())?.notes.push({
        runId: note.runId,
        status: note.status,
        name: note.name,
        origin: note.origin,
        appSlug: note.appSlug,
      });
    }
    return { minutes };
  }),

  /** IF-pv-04 — the Play's own tasks. No create, no delete. */
  systemTasks: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const now = new Date();
      const rows = await ctx.services.prisma.backgroundSchedule.findMany({
        where: { origin: 'system' },
        orderBy: [{ declaredOrder: 'asc' }, { id: 'asc' }],
      });
      return Promise.all(
        rows.map(async (row) => {
          const last = await ctx.services.prisma.backgroundRun.findFirst({
            where: { scheduleId: row.id },
            orderBy: [{ scheduledFor: 'desc' }, { id: 'desc' }],
            select: { id: true, status: true, scheduledFor: true, startedAt: true },
          });
          return {
            key: row.name,
            label: systemTaskDefinition(row.name)?.label ?? row.name,
            cron: row.cron,
            timezone: row.timezone,
            state: row.paused ? 'paused' : 'active',
            nextRunAt: iso(nextRunFor(row, now)),
            lastRun: last
              ? { id: last.id.toString(), status: last.status, at: (last.startedAt ?? last.scheduledFor).toISOString() }
              : null,
          };
        }),
      );
    }),

    pause: protectedProcedure.input(taskActionInput).mutation(async ({ ctx, input }) => {
      const actorUserId = requireActor(ctx);
      const { name, row } = await findTaskSchedule(ctx, input.key);
      await ctx.services.prisma.backgroundSchedule.update({
        where: { id: row.id },
        data: { paused: true, pausedReason: 'owner' },
      });
      auditTaskAction(ctx, { actorUserId, name, scheduleId: row.id, action: 'pause' });
      return { ok: true as const };
    }),

    resume: protectedProcedure.input(taskActionInput).mutation(async ({ ctx, input }) => {
      const actorUserId = requireActor(ctx);
      const { name, row } = await findTaskSchedule(ctx, input.key);
      await ctx.services.prisma.backgroundSchedule.update({
        where: { id: row.id },
        data: { paused: false, pausedReason: null },
      });
      auditTaskAction(ctx, { actorUserId, name, scheduleId: row.id, action: 'resume' });
      return { ok: true as const };
    }),

    runNow: protectedProcedure.input(taskActionInput).mutation(async ({ ctx, input }) => {
      const actorUserId = requireActor(ctx);
      const { name, row } = await findTaskSchedule(ctx, input.key);
      try {
        const run = await ctx.services.background.engine.runNow(row.id.toString());
        auditTaskAction(ctx, { actorUserId, name, scheduleId: row.id, action: 'run_now', runId: run.id });
        return { ok: true as const, runId: run.id };
      } catch (err) {
        if (err instanceof RunNotFoundError) throw new TRPCError({ code: 'NOT_FOUND', message: err.message });
        throw err;
      }
    }),
  }),
});
