import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { QueueItemNotFoundError, QueueNotFoundError, type QueueActionInput } from '../../background/queue-service.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';

// play-vivo Phase 5 — an app's declared queues (CAP-pv-app-queues, IF-pv-12).
//
// - `list` is the Queues tab: consumer (`route:<path>` or `worker:<name>`),
//   items waiting, state (`active`, `paused`, `worker_down` when the
//   consuming worker is stopped or in crash loop) and the definitive failures
//   with time, item and error (AC-pv-34). An app without queues lists none.
// - `pause`, `resume`, `reprocessDead`, `discard` and `purge` are the owner's
//   actions; a declared queue is never created or deleted here (RULE-pv-04).
//   `purge` deletes the waiting items only and answers how many (`deleted`).
//
// Every owner action is audited as `background_owner_action` with
// `metadata.object = 'queue'`; `purge` and `reprocessDead` record the count
// (AC-pv-45). The actor comes from the authenticated transport, never from
// the body.

const slugField = z.string().min(1).max(64);
const nameField = z.string().min(1).max(64);
// The panel sends the owner's id in the body too; the transport's wins.
const actorField = z.string().min(1).max(64).optional();

const slugInput = z.object({ slug: slugField });
const queueActionInput = z.object({ slug: slugField, name: nameField, actorUserId: actorField });
const discardInput = queueActionInput.extend({ itemId: z.string().min(1).max(32) });

function toTrpcError(err: unknown): unknown {
  if (err instanceof QueueNotFoundError || err instanceof QueueItemNotFoundError) {
    return new TRPCError({ code: 'NOT_FOUND', message: err.message, cause: err });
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

function queues(ctx: Context) {
  return ctx.services.background.queueService;
}

function request(ctx: Context, input: { slug: string; name: string }): QueueActionInput {
  return {
    slug: input.slug,
    name: input.name,
    actorUserId: requireActorUserId(ctx),
    auditMetadata: actorAuditMetadata(ctx),
  };
}

export const appQueuesRouter = router({
  list: protectedProcedure.input(slugInput).query(({ ctx, input }) =>
    mapped(async () =>
      (await queues(ctx).list(input.slug)).map((queue) => ({
        ...queue,
        dead: queue.dead.map((item) => ({ ...item, error: item.error ?? '' })),
      })),
    ),
  ),

  pause: protectedProcedure
    .input(queueActionInput)
    .mutation(({ ctx, input }) => mapped(() => queues(ctx).pause(request(ctx, input)))),

  resume: protectedProcedure
    .input(queueActionInput)
    .mutation(({ ctx, input }) => mapped(() => queues(ctx).resume(request(ctx, input)))),

  reprocessDead: protectedProcedure
    .input(queueActionInput)
    .mutation(({ ctx, input }) => mapped(() => queues(ctx).reprocessDead(request(ctx, input)))),

  discard: protectedProcedure
    .input(discardInput)
    .mutation(({ ctx, input }) => mapped(() => queues(ctx).discard({ ...request(ctx, input), itemId: input.itemId }))),

  purge: protectedProcedure.input(queueActionInput).mutation(({ ctx, input }) =>
    mapped(async () => {
      const { count } = await queues(ctx).purge(request(ctx, input));
      return { ok: true as const, deleted: count };
    }),
  ),
});
