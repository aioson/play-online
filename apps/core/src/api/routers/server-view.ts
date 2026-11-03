import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { ServerAdminError, type ServerAdminReason } from '../../server-admin/database-admin.js';
import { DATABASE_NAME_MAX, USER_NAME_MAX } from '../../server-admin/reserved-names.js';
import { ServerViewLockedError, UnknownServerError } from '../../server-admin/server-view.js';
import { sessionKeyOf } from '../../sql-workbench/write-grants.js';
import { protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, IF-bgr-06, AC-bgr-14 to
// AC-bgr-16, AC-bgr-38) — Dados › Visão do servidor. Without the 10-minute
// grant of this session only `status` answers, with counts and no lists.
// Errors carry a stable token the panel turns into copy beside the field:
// `FORBIDDEN` without the grant, `CONFLICT` for a reserved or taken name,
// `BAD_REQUEST` for a malformed one, `PRECONDITION_FAILED` for an app's
// database or user, with `<reason>:<app slug>`. A dump that fails is an
// answer, not an error: `{ ok: false, reason: 'dump_failed', cause }`.

const serverKey = z.string().regex(/^[a-z0-9:_-]{1,64}$/, 'invalid server key');
const databaseName = z.string().max(DATABASE_NAME_MAX + 16);
const userName = z.string().max(USER_NAME_MAX + 48);
const access = z.enum(['read', 'full']);

function who(ctx: Context): { sessionKey: string; actorUserId: string } {
  const actorUserId = requireActorUserId(ctx);
  return { sessionKey: sessionKeyOf(actorUserId), actorUserId };
}

const CODES: Record<ServerAdminReason, TRPCError['code']> = {
  name_invalid: 'BAD_REQUEST',
  name_taken: 'CONFLICT',
  app_database: 'PRECONDITION_FAILED',
  app_user: 'PRECONDITION_FAILED',
  app_user_access: 'PRECONDITION_FAILED',
  not_found: 'NOT_FOUND',
  typed_name: 'BAD_REQUEST',
  dump_failed: 'INTERNAL_SERVER_ERROR',
};

/** `name_invalid:reserved`, `app_database:crm`, `name_taken`… — what the panel reads. */
function token(err: ServerAdminError): string {
  const detail = err.detail.problem ?? err.detail.appSlug;
  return detail ? `${err.reason}:${detail}` : err.reason;
}

async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof ServerViewLockedError) throw new TRPCError({ code: 'FORBIDDEN', message: 'locked' });
    if (err instanceof UnknownServerError) throw new TRPCError({ code: 'NOT_FOUND', message: 'server_not_found' });
    if (err instanceof ServerAdminError) {
      const code = err.reason === 'name_invalid' && err.detail.problem === 'reserved' ? 'CONFLICT' : CODES[err.reason];
      throw new TRPCError({ code, message: token(err) });
    }
    throw err;
  }
}

export const serverViewRouter = router({
  status: protectedProcedure.query(async ({ ctx }) => {
    const servers = await ctx.services.serverView.status(who(ctx).sessionKey);
    return {
      servers: servers.map((server) => ({ ...server, unlockedUntil: server.unlockedUntil?.toISOString() ?? null })),
      hidden: ctx.services.serverView.hidden(),
    };
  }),

  unlock: protectedProcedure.input(z.object({ serverKey })).mutation(async ({ ctx, input }) => {
    const granted = await guard(() => ctx.services.serverView.unlock(input.serverKey, who(ctx)));
    return { until: granted.until.toISOString() };
  }),

  databases: router({
    list: protectedProcedure.input(z.object({ serverKey })).query(({ ctx, input }) => guard(() => ctx.services.serverView.listDatabases(input.serverKey, who(ctx)))),
    create: protectedProcedure
      .input(z.object({ serverKey, name: databaseName }))
      .mutation(({ ctx, input }) => guard(() => ctx.services.serverView.createDatabase(input.serverKey, input.name, who(ctx)))),
    drop: protectedProcedure.input(z.object({ serverKey, name: databaseName, typedName: databaseName })).mutation(async ({ ctx, input }) => {
      try {
        const dropped = await ctx.services.serverView.dropDatabase(input.serverKey, { name: input.name, typedName: input.typedName }, who(ctx));
        return { ok: true as const, dumpFile: dropped.dumpFile };
      } catch (err) {
        if (err instanceof ServerAdminError && err.reason === 'dump_failed') {
          return { ok: false as const, reason: 'dump_failed' as const, cause: err.detail.dumpCause ?? 'failed', message: err.message };
        }
        return guard(() => Promise.reject(err));
      }
    }),
  }),

  users: router({
    list: protectedProcedure.input(z.object({ serverKey })).query(({ ctx, input }) => guard(() => ctx.services.serverView.listUsers(input.serverKey, who(ctx)))),
    create: protectedProcedure
      .input(z.object({ serverKey, name: userName, database: databaseName, access }))
      .mutation(({ ctx, input }) => guard(() => ctx.services.serverView.createUser(input.serverKey, { name: input.name, database: input.database, access: input.access }, who(ctx)))),
    changePassword: protectedProcedure
      .input(z.object({ serverKey, name: userName }))
      .mutation(({ ctx, input }) => guard(() => ctx.services.serverView.changePassword(input.serverKey, input.name, who(ctx)))),
    changeAccess: protectedProcedure
      .input(z.object({ serverKey, name: userName, database: databaseName, access }))
      .mutation(({ ctx, input }) => guard(() => ctx.services.serverView.changeAccess(input.serverKey, { name: input.name, database: input.database, access: input.access }, who(ctx)))),
    drop: protectedProcedure.input(z.object({ serverKey, name: userName })).mutation(async ({ ctx, input }) => {
      await guard(() => ctx.services.serverView.dropUser(input.serverKey, input.name, who(ctx)));
      return { ok: true as const };
    }),
  }),
});
