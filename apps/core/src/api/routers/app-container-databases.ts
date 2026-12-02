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

export const appContainerDatabasesRouter = router({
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
