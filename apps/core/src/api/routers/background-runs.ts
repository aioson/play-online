import { TRPCError } from '@trpc/server';
import { nextOccurrences, parseSchedule } from '@aioson-play-online/shared';
import { z } from 'zod';

import type { AttentionItem } from '../../background/attention.js';
import { RunNotFoundError, RunStateError } from '../../background/engine.js';
import {
  MAX_RUN_PAGE_SIZE,
  MAX_RUN_QUERY_LENGTH,
  RUN_PAGE_SIZE,
  RunQueryError,
  type RunDetail,
  type RunListItem,
} from '../../background/run-queries.js';
import { RUN_ORIGINS, RUN_STATUSES } from '../../background/types.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';
import { BACKGROUND_AUDIT_SLUG } from './background.js';

// play-vivo Phase 2 — the Runs screen (IF-pv-05, IF-pv-06).
//
// - `list`, `countNewer` and `get` read through `RunQueries` (AC-pv-22,
//   AC-pv-23); ids travel as strings.
// - `retry` and `cancel` go through the engine, so a retry is a new run of the
//   same schedule and a cancel aborts a running run or closes a pending one.
//   Each is audited as `background_owner_action` with author, object and
//   action (RULE-pv-12, AC-pv-45).
// - `summary` answers "Precisa de você" plus the Marca-passo and App schedules
//   blocks; the Queues block is filled by the queues phase.
//
// All procedures require X-Internal-Auth.

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

const filtersShape = {
  status: z.enum(RUN_STATUSES).optional(),
  origin: z.enum(RUN_ORIGINS).optional(),
  appSlug: z.string().min(1).max(64).optional(),
  q: z.string().max(MAX_RUN_QUERY_LENGTH).optional(),
};

const runId = z.string().regex(/^\d{1,19}$/, 'run id must be numeric');

const listInput = z
  .object({
    ...filtersShape,
    cursor: runId.optional(),
    limit: z.number().int().min(1).max(MAX_RUN_PAGE_SIZE).default(RUN_PAGE_SIZE),
  })
  .default({});

const countNewerInput = z.object({ ...filtersShape, afterId: runId });

const runActionInput = z.object({
  id: runId,
  // The audited author comes from the session header; the body field is
  // accepted for the panel's contract and never trusted.
  actorUserId: z.string().min(1).max(64).optional(),
});

function iso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}

function serializeItem(item: RunListItem) {
  return {
    ...item,
    scheduledFor: item.scheduledFor.toISOString(),
    startedAt: iso(item.startedAt),
    finishedAt: iso(item.finishedAt),
  };
}

function serializeDetail(detail: RunDetail) {
  return { ...detail, ...serializeItem(detail) };
}

function serializeAttention(item: AttentionItem) {
  return { ...item, since: item.since.toISOString() };
}

/** Maps the read-side and engine errors to tRPC codes. */
function rethrow(err: unknown): never {
  if (err instanceof RunQueryError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
  if (err instanceof RunNotFoundError) throw new TRPCError({ code: 'NOT_FOUND', message: err.message });
  if (err instanceof RunStateError) throw new TRPCError({ code: 'CONFLICT', message: err.message });
  throw err;
}

function auditRunAction(
  ctx: Context,
  input: { actorUserId: string; action: 'retry' | 'cancel'; run: { id: string; name: string; appSlug: string | null }; newRunId?: string },
): void {
  ctx.services.audit.log({
    appSlug: input.run.appSlug ?? BACKGROUND_AUDIT_SLUG,
    action: 'background_owner_action',
    actorUserId: input.actorUserId,
    result: 'success',
    metadata: {
      ...actorAuditMetadata(ctx),
      object: 'run',
      objectKey: input.run.name,
      runId: input.run.id,
      action: input.action,
      ...(input.newRunId ? { newRunId: input.newRunId } : {}),
    },
  });
}

/** Minutes without a beat in the last 24 h, clipped to the window. */
function missedLast24h(intervals: ReadonlyArray<{ from: Date; to: Date }>, now: Date): number {
  const windowStart = now.getTime() - DAY_MS;
  let minutes = 0;
  for (const interval of intervals) {
    const from = Math.max(interval.from.getTime(), windowStart);
    const to = Math.min(interval.to.getTime(), now.getTime());
    if (to > from) minutes += Math.round((to - from) / 60_000);
  }
  return minutes;
}

async function schedulesBlock(ctx: Context, now: Date) {
  const rows = await ctx.services.prisma.backgroundSchedule.findMany({
    where: { origin: 'app' },
    select: { appId: true, cron: true, timezone: true, paused: true },
  });
  const horizon = now.getTime() + HOUR_MS;
  let nextHourRuns = 0;
  for (const row of rows) {
    if (row.paused) continue;
    try {
      const upcoming = nextOccurrences(parseSchedule({ cron: row.cron, timezone: row.timezone }), 61, now);
      nextHourRuns += upcoming.filter((at) => at.getTime() <= horizon).length;
    } catch {
      // A schedule that no longer parses runs nothing; the app tab reports it.
    }
  }
  return {
    schedules: rows.length,
    apps: new Set(rows.map((row) => row.appId?.toString()).filter(Boolean)).size,
    nextHourRuns,
  };
}

export const backgroundRunsRouter = router({
  /** IF-pv-05 — one page of runs, newest first, with the filter total. */
  list: protectedProcedure.input(listInput).query(async ({ ctx, input }) => {
    const { cursor, limit, ...filters } = input;
    try {
      const page = await ctx.services.background.runQueries.listRuns({ filters, cursor, limit });
      return { items: page.items.map(serializeItem), total: page.total, nextCursor: page.nextCursor };
    } catch (err) {
      rethrow(err);
    }
  }),

  /** IF-pv-05 — how many runs matching the filters arrived after `afterId`. */
  countNewer: protectedProcedure.input(countNewerInput).query(async ({ ctx, input }) => {
    const { afterId, ...filters } = input;
    try {
      return { count: await ctx.services.background.runQueries.countNewer(afterId, filters) };
    } catch (err) {
      rethrow(err);
    }
  }),

  /** IF-pv-05 — the run with its output, target, timezone and policies. */
  get: protectedProcedure.input(z.object({ id: runId })).query(async ({ ctx, input }) => {
    let detail: RunDetail | null;
    try {
      detail = await ctx.services.background.runQueries.getRun(input.id);
    } catch (err) {
      rethrow(err);
    }
    if (!detail) throw new TRPCError({ code: 'NOT_FOUND', message: `run ${input.id} not found` });
    return serializeDetail(detail);
  }),

  /** "Retentar agora": a new run of the same schedule; only failed or timed out runs. */
  retry: protectedProcedure.input(runActionInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    const { engine, runStore } = ctx.services.background;
    const previous = await runStore.findRun(input.id);
    if (!previous) throw new TRPCError({ code: 'NOT_FOUND', message: `run ${input.id} not found` });
    try {
      const run = await engine.retry(input.id);
      auditRunAction(ctx, { actorUserId, action: 'retry', run: previous, newRunId: run.id });
      return { ok: true as const, runId: run.id };
    } catch (err) {
      rethrow(err);
    }
  }),

  /** "Cancelar execução": a queued, retrying or running run. */
  cancel: protectedProcedure.input(runActionInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    const { engine, runStore } = ctx.services.background;
    const run = await runStore.findRun(input.id);
    if (!run) throw new TRPCError({ code: 'NOT_FOUND', message: `run ${input.id} not found` });
    const cancelled = await engine.cancel(input.id);
    if (!cancelled) {
      const current = await runStore.findRun(input.id);
      throw new TRPCError({
        code: 'CONFLICT',
        message: `run ${input.id} is ${current?.status ?? run.status}; only queued, retrying or running runs can be cancelled`,
      });
    }
    auditRunAction(ctx, { actorUserId, action: 'cancel', run });
    return { ok: true as const, runId: run.id };
  }),

  /** IF-pv-06 — "Precisa de você" and the summary blocks. */
  summary: protectedProcedure.query(async ({ ctx }) => {
    const now = new Date();
    const [attention, workers, heartbeat, schedules] = await Promise.all([
      ctx.services.background.attention.items(),
      ctx.services.workerSupervisor.crashLoopItems(),
      ctx.services.background.heartbeat.heartbeatStatus(),
      schedulesBlock(ctx, now),
    ]);
    return {
      attention: [...attention, ...workers].map(serializeAttention),
      heartbeat: { state: heartbeat.state, missedLast24h: missedLast24h(heartbeat.missed, now) },
      schedules,
      queues: {},
    };
  }),
});
