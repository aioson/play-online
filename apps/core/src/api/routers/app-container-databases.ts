import { CopyRefused } from '../../app-database/container-copies.js';
import { RestoreRefused } from '../../app-database/container-restore.js';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';

const target = z.object({ databaseKey: z.string().max(68).regex(/^app:[a-z0-9][a-z0-9-]{0,63}$/) }).strict();

function access(ctx: Context) {
  const actor = requireActorUserId(ctx);
  const service = ctx.services.sqlWorkbench.appCredential;
  if (!service) throw new TRPCError({ code: 'NOT_FOUND' });
  return { service, actor };
}

async function installationOwner(ctx: Context, actor: string) {
  if (!actor.startsWith('session:')) return false;
  const session = await ctx.services.prisma.ownerSession.findFirst({
    where: { sessionId: actor.slice(8), revokedAt: null, expiresAt: { gt: new Date() } }, select: { ownerUserId: true },
  });
  const installation = await ctx.services.prisma.installation.findFirst({ select: { ownerUserId: true } });
  return !!session && session.ownerUserId === installation?.ownerUserId;
}

const copyId = z.string().min(1).max(128);
const restoreCopyId = z.string().regex(/^\d{1,19}$/).refine(id => BigInt(id) <= 9223372036854775807n);

function restoreService(ctx: Context) {
  if (!ctx.services.appRestore) throw new TRPCError({ code: 'NOT_FOUND' });
  return ctx.services.appRestore;
}

function auditDeniedRestore(ctx: Context, databaseKey: string, actor: string) {
  ctx.services.audit.log({ action: 'db_restore', result: 'fail', appSlug: databaseKey.slice(4),
    actorUserId: actor, metadata: { database: databaseKey, source: 'panel', outcome: 'denied' } });
}

function copies(ctx: Context) {
  const service = ctx.services.appCopies;
  if (!service) throw new TRPCError({ code: 'NOT_FOUND' });
  return service;
}
function removed(ctx: Context) {
  const service = ctx.services.removedCopies;
  if (!service) throw new TRPCError({ code: 'NOT_FOUND' });
  return service;
}
export const appContainerDatabasesRouter = router({
  restoreAccess: protectedProcedure.query(async ({ ctx }) => ({
    isOwner: await installationOwner(ctx, requireActorUserId(ctx)),
  })),
  restore: protectedProcedure.input(target.extend({ id: restoreCopyId, typedName: z.string().min(1).max(128) })).mutation(async ({ ctx, input }) => {
    const actor = requireActorUserId(ctx);
    if (!await installationOwner(ctx, actor)) {
      auditDeniedRestore(ctx, input.databaseKey, actor);
      throw new TRPCError({ code: 'FORBIDDEN' });
    }
    try {
      const { operationId, done } = await restoreService(ctx).start(input.databaseKey.slice(4), input.id, input.typedName, actor);
      void done.catch(() => undefined);
      return { ok: true as const, operationId };
    } catch (err) {
      if (err instanceof CopyRefused) return { ok: false as const, ...err.refusal };
      if (err instanceof RestoreRefused) return { ok: false as const, reason: err.reason };
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    }
  }),
  restoreStatus: protectedProcedure.input(target.extend({ operationId: z.string().min(8).max(64).regex(/^[a-z0-9-]+$/) })).query(async ({ ctx, input }) => {
    if (!await installationOwner(ctx, requireActorUserId(ctx))) throw new TRPCError({ code: 'FORBIDDEN' });
    return restoreService(ctx).status(input.databaseKey.slice(4), input.operationId);
  }),
  recordRestoreDenied: protectedProcedure.input(target).mutation(({ ctx, input }) => {
    auditDeniedRestore(ctx, input.databaseKey, requireActorUserId(ctx));
    return { ok: true };
  }),
  listCopies: protectedProcedure.input(target).query(({ ctx, input }) => {
    requireActorUserId(ctx);
    return copies(ctx).list(input.databaseKey.slice(4));
  }),
  createCopy: protectedProcedure.input(target).mutation(async ({ ctx, input }) => {
    const actor = requireActorUserId(ctx);
    try {
      const record = await copies(ctx).create(input.databaseKey.slice(4), actor);
      return { ok: true as const, id: record.id };
    } catch (err) {
      if (err instanceof CopyRefused) return { ok: false as const, ...err.refusal };
      throw err;
    }
  }),
  copyLink: protectedProcedure.input(target.extend({ id: copyId })).mutation(({ ctx, input }) =>
    copies(ctx).link(input.databaseKey.slice(4), input.id, requireActorUserId(ctx))),
  listRemoved: protectedProcedure.query(async ({ ctx }) => {
    const actor = requireActorUserId(ctx);
    return { entries: await removed(ctx).list(), isOwner: await installationOwner(ctx, actor) };
  }),
  removedLink: protectedProcedure.input(z.object({ id: copyId, name: z.string().max(132) }).strict()).mutation(({ ctx, input }) =>
    removed(ctx).link(input.id, input.name, requireActorUserId(ctx))),
  deleteRemoved: protectedProcedure.input(z.object({ id: copyId, typedName: z.string().max(255) }).strict()).mutation(async ({ ctx, input }) => {
    const actor = requireActorUserId(ctx);
    return removed(ctx).delete(input.id, input.typedName, actor, await installationOwner(ctx, actor));
  }),
  revealAppCredential: protectedProcedure.input(target).mutation(({ ctx, input }) => {
    const { service, actor } = access(ctx);
    return service.reveal(input.databaseKey, actor);
  }),
  rotateWorkbenchPassword: protectedProcedure.input(target).mutation(({ ctx, input }) => {
    const { service, actor } = access(ctx);
    return service.rotate(input.databaseKey, actor);
  }),
  recordDenied: protectedProcedure.input(target.extend({ operation: z.enum(['reveal', 'rotate']) })).mutation(async ({ ctx, input }) => {
    const { service, actor } = access(ctx);
    await service.denied(input.databaseKey, actor, input.operation);
    return { ok: true };
  }),
});
