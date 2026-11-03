import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { presentSchedulesForInstallation, RunNotFoundError } from '../../background/engine.js';
import { AppLimitsError, AppNotFoundError } from '../../background/limits.js';
import {
  ScheduleAdjustError,
  ScheduleNotFoundError,
  ScheduleStateError,
} from '../../background/schedule-service.js';
import { MISSED_POLICIES, OVERLAP_POLICIES } from '../../background/types.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';

// play-vivo Phase 3 — an app's declared schedules and its background limits
// (IF-pv-11, CAP-pv-app-schedules, CAP-pv-app-limits).
//
// - `list` is the Agendas tab: name, route, expression, timezone, policies,
//   next and last run, state and pause reason (AC-pv-29).
// - `runNow`, `pause`, `resume` and `adjust` are the owner's actions; a
//   declared schedule is never created or deleted here and its expression is
//   read-only (AC-pv-30, RULE-pv-04, RULE-pv-05).
// - `limits.get` / `limits.set` are the Limites drawer; `set` refuses a value
//   out of range naming the field and re-pauses the schedules past the limit
//   in declared order (AC-pv-40).
//
// Every owner action is audited as `background_owner_action` (AC-pv-45). The
// actor comes from the authenticated transport, never from the body.

const slugField = z.string().min(1).max(64);
const nameField = z.string().min(1).max(64);
// The panel sends the owner's id in the body too; the transport's wins.
const actorField = z.string().min(1).max(64).optional();

const slugInput = z.object({ slug: slugField });

const scheduleActionInput = z.object({ slug: slugField, name: nameField, actorUserId: actorField });

const adjustInput = scheduleActionInput.extend({
  timezone: z.string().min(1).max(64),
  missed: z.enum(MISSED_POLICIES),
  overlap: z.enum(OVERLAP_POLICIES),
});

// Ranges are checked by `validateAppLimits` so the message names the field.
const limitsSetInput = z.object({
  slug: slugField,
  maxSchedules: z.number(),
  minIntervalMinutes: z.number(),
  maxConcurrentRuns: z.number(),
  actorUserId: actorField,
});

/** Maps the background services' errors to tRPC codes the panel branches on. */
function toTrpcError(err: unknown): unknown {
  if (err instanceof ScheduleNotFoundError || err instanceof AppNotFoundError || err instanceof RunNotFoundError) {
    return new TRPCError({ code: 'NOT_FOUND', message: err.message, cause: err });
  }
  if (err instanceof ScheduleStateError) {
    return new TRPCError({ code: 'CONFLICT', message: err.message, cause: err });
  }
  if (err instanceof ScheduleAdjustError) {
    return new TRPCError({ code: 'BAD_REQUEST', message: err.message, cause: err });
  }
  if (err instanceof AppLimitsError) {
    // One line per field: "<field>: <message>", first field first.
    return new TRPCError({
      code: 'BAD_REQUEST',
      message: err.errors.map((e) => `${e.field}: ${e.message}`).join('\n'),
      cause: err,
    });
  }
  return err;
}

async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    throw toTrpcError(err);
  }
}

function services(ctx: Context) {
  return ctx.services.background;
}

export const appSchedulesRouter = router({
  list: protectedProcedure.input(slugInput).query(({ ctx, input }) =>
    mapped(async () => {
      const [schedules, status] = await Promise.all([
        services(ctx).scheduleService.list(input.slug),
        services(ctx).heartbeat.heartbeatStatus(),
      ]);
      return presentSchedulesForInstallation(schedules, status.installationState);
    }),
  ),

  runNow: protectedProcedure.input(scheduleActionInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    const { runId } = await mapped(() =>
      services(ctx).scheduleService.runNow({
        slug: input.slug,
        name: input.name,
        actorUserId,
        auditMetadata: actorAuditMetadata(ctx),
      }),
    );
    return { ok: true as const, runId };
  }),

  pause: protectedProcedure.input(scheduleActionInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    await mapped(() =>
      services(ctx).scheduleService.pause({
        slug: input.slug,
        name: input.name,
        actorUserId,
        auditMetadata: actorAuditMetadata(ctx),
      }),
    );
    return { ok: true as const };
  }),

  resume: protectedProcedure.input(scheduleActionInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    await mapped(() =>
      services(ctx).scheduleService.resume({
        slug: input.slug,
        name: input.name,
        actorUserId,
        auditMetadata: actorAuditMetadata(ctx),
      }),
    );
    return { ok: true as const };
  }),

  adjust: protectedProcedure.input(adjustInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    await mapped(() =>
      services(ctx).scheduleService.adjust({
        slug: input.slug,
        name: input.name,
        timezone: input.timezone,
        missed: input.missed,
        overlap: input.overlap,
        actorUserId,
        auditMetadata: actorAuditMetadata(ctx),
      }),
    );
    return { ok: true as const };
  }),

  limits: router({
    get: protectedProcedure.input(slugInput).query(({ ctx, input }) =>
      mapped(() => services(ctx).limits.get(input.slug)),
    ),

    set: protectedProcedure.input(limitsSetInput).mutation(async ({ ctx, input }) => {
      const actorUserId = requireActorUserId(ctx);
      const result = await mapped(() =>
        services(ctx).limits.set(input.slug, {
          maxSchedules: input.maxSchedules,
          minIntervalMinutes: input.minIntervalMinutes,
          maxConcurrentRuns: input.maxConcurrentRuns,
        }),
      );
      const app = await ctx.services.prisma.app.findUnique({ where: { slug: input.slug }, select: { id: true } });
      ctx.services.audit.log({
        ...(app ? { appId: app.id } : {}),
        appSlug: input.slug,
        action: 'background_owner_action',
        actorUserId,
        result: 'success',
        metadata: {
          ...actorAuditMetadata(ctx),
          object: 'limits',
          objectKey: input.slug,
          action: 'set_limits',
          before: result.previous,
          after: {
            maxSchedules: result.limits.maxSchedules,
            minIntervalMinutes: result.limits.minIntervalMinutes,
            maxConcurrentRuns: result.limits.maxConcurrentRuns,
          },
          pauseChanges: result.changes.map((c) => ({
            scheduleId: c.id,
            paused: c.paused,
            pausedReason: c.pausedReason,
          })),
        },
      });
      return { ok: true as const, limits: result.limits };
    }),
  }),
});
