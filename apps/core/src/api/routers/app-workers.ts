import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { AppNotFoundError } from '../../background/limits.js';
import { WorkerNotFoundError, type WorkerActionInput } from '../../background/worker-supervisor.js';
import { OperationBusyError } from '../../operations/operation-store.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';

// play-vivo Phase 4 — an app's declared workers (CAP-pv-app-workers).
//
// - `list` is the Workers tab: command, declared and live memory, restarts
//   and state (`running`, `stopped`, `crash_loop`) (AC-pv-39).
// - `restart`, `start` (religar), `stop` and `keepStopped` are the owner's
//   actions; a declared worker is never created or deleted here (RULE-pv-04).
//   `start` on a crash-looped worker clears its count: if it falls five times
//   in 60 s again, the Play stops it again (AC-pv-38, RULE-pv-07).
// - `logs` reads the worker's own stdout and stderr tail.
//
// Every owner action is audited as `background_owner_action` (AC-pv-45). The
// actor comes from the authenticated transport, never from the body.

const slugField = z.string().min(1).max(64);
const nameField = z.string().min(1).max(64);
// The panel sends the owner's id in the body too; the transport's wins.
const actorField = z.string().min(1).max(64).optional();

const slugInput = z.object({ slug: slugField });
const workerActionInput = z.object({ slug: slugField, name: nameField, actorUserId: actorField });
const logsInput = z.object({
  slug: slugField,
  name: nameField,
  lines: z.number().int().min(1).max(500).default(200),
});

function toTrpcError(err: unknown): unknown {
  if (err instanceof OperationBusyError) return new TRPCError({ code: 'CONFLICT', message: err.message });
  if (err instanceof WorkerNotFoundError || err instanceof AppNotFoundError) {
    return new TRPCError({ code: 'NOT_FOUND', message: err.message, cause: err });
  }
  if (err instanceof Error && err.message === 'invalid worker name') {
    return new TRPCError({ code: 'BAD_REQUEST', message: err.message, cause: err });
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

type OwnerAction = 'restart' | 'start' | 'stop' | 'keepStopped';

function ownerAction(action: OwnerAction) {
  return protectedProcedure.input(workerActionInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    const request: WorkerActionInput = {
      slug: input.slug,
      name: input.name,
      actorUserId,
      auditMetadata: actorAuditMetadata(ctx),
    };
    const operations = ctx.services.playDesktop?.docker?.operations;
    const work = () => supervisor(ctx)[action](request);
    await mapped(() => operations ? operations.runAppAction(input.slug, work) : work());
    return { ok: true as const };
  });
}

function supervisor(ctx: Context) {
  return ctx.services.workerSupervisor;
}

export const appWorkersRouter = router({
  list: protectedProcedure.input(slugInput).query(({ ctx, input }) => mapped(() => supervisor(ctx).list(input.slug))),

  restart: ownerAction('restart'),
  start: ownerAction('start'),
  stop: ownerAction('stop'),
  keepStopped: ownerAction('keepStopped'),

  logs: protectedProcedure
    .input(logsInput)
    .query(({ ctx, input }) => mapped(() => supervisor(ctx).logs(input.slug, input.name, input.lines))),
});
