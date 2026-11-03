import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { RedisWorkbenchError, type RedisWorkbenchErrorCode } from '../../redis-workbench/key-browser.js';
import { MAX_TTL_SECONDS } from '../../redis-workbench/key-mutations.js';
import { sessionKeyOf } from '../../sql-workbench/write-grants.js';
import { protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, IF-bgr-13) — "Dados › Redis".
// Behind the internal secret like every panel call; the session a seal belongs
// to is the hashed `x-actor-user` header, never anything in the body. A refusal
// travels as `<code>: <message>` (`dump_failed:<cause>: …` for a dump), which
// the panel turns into text.

const server = z.enum(['cache', 'queue']);
const prefix = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9-]{0,62}:$/, 'prefix must be <slug>:');
const key = z.string().min(1).max(4096);
const typedName = z.string().max(128);

export const redisWorkbenchRouter = router({
  servers: protectedProcedure.query(async ({ ctx }) => ctx.services.redisWorkbench.overview(who(ctx).sessionKey)),

  keys: protectedProcedure
    .input(z.object({ server, prefix, cursor: z.string().max(24).optional(), match: z.string().max(200).optional(), type: z.string().max(16).nullish() }))
    .query(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.keys({ server: input.server, prefix: input.prefix, filter: input.match ?? '', type: input.type ?? null, ...(input.cursor ? { cursor: input.cursor } : {}) }))),

  value: protectedProcedure.input(z.object({ server, prefix, key })).query(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.value(input))),

  metrics: protectedProcedure.input(z.object({ server, prefix })).query(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.metrics(input))),

  grantWrite: protectedProcedure.input(z.object({ server, prefix, typedName })).mutation(async ({ ctx, input }) => {
    const granted = await guard(() => ctx.services.redisWorkbench.grantWrite(input, who(ctx)));
    return { until: granted.until.toISOString() };
  }),

  revokeWrite: protectedProcedure.input(z.object({ server, prefix })).mutation(async ({ ctx, input }) => {
    await guard(() => ctx.services.redisWorkbench.revokeWrite(input, who(ctx)));
    return { state: 'protected' as const };
  }),

  setTtl: protectedProcedure
    .input(z.object({ server, prefix, key, ttlSeconds: z.number().int().min(1).max(MAX_TTL_SECONDS).nullable() }))
    .mutation(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.setTtl(input, who(ctx)))),

  deleteKey: protectedProcedure.input(z.object({ server, prefix, key })).mutation(async ({ ctx, input }) => {
    const deleted = await guard(() => ctx.services.redisWorkbench.deleteKey(input, who(ctx)));
    return { undoToken: deleted.undoToken, until: deleted.until.toISOString() };
  }),

  undoDelete: protectedProcedure
    .input(z.object({ undoToken: z.string().min(16).max(64) }))
    .mutation(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.undoDelete(input, who(ctx)))),

  flushPrefix: protectedProcedure
    .input(z.object({ server, prefix, typedName }))
    .mutation(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.flushPrefix(input, who(ctx)))),

  flushServer: protectedProcedure
    .input(z.object({ server, prefix, typedName }))
    .mutation(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.flushServer(input, who(ctx)))),

  console: protectedProcedure
    .input(z.object({ server, prefix, command: z.string().min(1).max(2000) }))
    .mutation(async ({ ctx, input }) => guard(() => ctx.services.redisWorkbench.console(input, who(ctx)))),
});

function who(ctx: Context): { sessionKey: string; actorUserId: string } {
  const actorUserId = requireActorUserId(ctx);
  return { sessionKey: sessionKeyOf(actorUserId), actorUserId };
}

const CODES: Record<RedisWorkbenchErrorCode, TRPCError['code']> = {
  not_found: 'NOT_FOUND',
  pattern_invalid: 'BAD_REQUEST',
  type_invalid: 'BAD_REQUEST',
  cursor_invalid: 'BAD_REQUEST',
  key_outside_prefix: 'BAD_REQUEST',
  key_missing: 'NOT_FOUND',
  ttl_invalid: 'BAD_REQUEST',
  undo_expired: 'CONFLICT',
  key_expired: 'CONFLICT',
  key_exists: 'CONFLICT',
  write_locked: 'FORBIDDEN',
  typed_name_mismatch: 'BAD_REQUEST',
  credential_unavailable: 'PRECONDITION_FAILED',
  server_unreachable: 'PRECONDITION_FAILED',
  dump_failed: 'PRECONDITION_FAILED',
};

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof RedisWorkbenchError) {
      const code = err.code === 'dump_failed' ? `dump_failed:${err.cause_ ?? 'failed'}` : err.code;
      throw new TRPCError({ code: CODES[err.code], message: `${code}: ${err.message}`, cause: err });
    }
    throw err;
  }
}
