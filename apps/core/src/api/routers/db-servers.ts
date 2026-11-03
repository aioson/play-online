import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { ServerActionError } from '../../db-servers/server-actions.js';
import { serverSignals } from '../../db-servers/server-signals.js';
import { protectedProcedure, requireActorUserId, router } from '../trpc.js';

// bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-sinais, IF-bgr-09,
// AC-bgr-20 to AC-bgr-25, AC-bgr-42) — Serviços' database servers. Errors
// carry a token the panel turns into copy: `install_form:<form>`,
// `apps_linked:<slug>,…`, `panel_server`, `not_applicable`, `not_installed`,
// `typed_name`, `maxmemory_range:<min>:<max>`. A dump that fails before
// deleting a server's data is an answer with its cause, not an error.

const helperKey = z.enum(['postgresql', 'mysql', 'redis-cache', 'redis-queue']);
const anyKey = z.enum(['panel', 'postgresql', 'mysql', 'redis-cache', 'redis-queue']);

const CODES: Record<ServerActionError['reason'], TRPCError['code']> = {
  install_form: 'PRECONDITION_FAILED',
  not_applicable: 'PRECONDITION_FAILED',
  panel_server: 'PRECONDITION_FAILED',
  apps_linked: 'PRECONDITION_FAILED',
  not_installed: 'PRECONDITION_FAILED',
  helper_unavailable: 'PRECONDITION_FAILED',
  typed_name: 'BAD_REQUEST',
  maxmemory_range: 'BAD_REQUEST',
  not_redis: 'BAD_REQUEST',
  dump_failed: 'INTERNAL_SERVER_ERROR',
};

function token(err: ServerActionError): string {
  if (err.reason === 'install_form') return `install_form:${err.detail.installForm ?? ''}`;
  if (err.reason === 'apps_linked') return `apps_linked:${(err.detail.apps ?? []).join(',')}`;
  if (err.reason === 'maxmemory_range') return `maxmemory_range:${err.detail.minMb ?? ''}:${err.detail.maxMb ?? ''}`;
  return err.reason;
}

/** A server action whose refusal reaches the panel as a token (also the wizard's `installServer`). */
export async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof ServerActionError) throw new TRPCError({ code: CODES[err.reason], message: token(err) });
    throw err;
  }
}

export const dbServersRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const servers = ctx.services.dbServers;
    return { installForm: servers.installForm(), servers: await servers.status.list() };
  }),

  /** AC-bgr-22: package, listen address, data folder, the credential (encrypted, never shown), cap and apps. */
  detail: protectedProcedure.input(z.object({ serverKey: anyKey })).query(async ({ ctx, input }) => {
    const { status, registry } = ctx.services.dbServers;
    const row = await status.row(input.serverKey);
    if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'server_not_found' });
    const record = await registry.get(input.serverKey);
    return {
      row,
      packageName: record?.packageName ?? null,
      listen: record ? `127.0.0.1:${record.port}` : null,
      dataDir: record?.dataDir ?? null,
      unit: record?.unit ?? null,
      credentialEncrypted: record?.hasAdminCredential ?? false,
      maxmemoryMb: record?.maxmemoryMb ?? null,
      installedAt: record?.installedAt?.toISOString() ?? null,
      removedAt: record?.removedAt?.toISOString() ?? null,
    };
  }),

  install: protectedProcedure.input(z.object({ serverKey: helperKey })).mutation(({ ctx, input }) => guard(() => ctx.services.dbServers.actions.install(input.serverKey, requireActorUserId(ctx)))),

  job: protectedProcedure.input(z.object({ id: z.string().regex(/^\d{1,19}$/) })).query(async ({ ctx, input }) => {
    const job = await ctx.services.dbServers.jobs.get(input.id);
    if (!job) throw new TRPCError({ code: 'NOT_FOUND', message: 'job_not_found' });
    return job;
  }),

  restart: protectedProcedure.input(z.object({ serverKey: helperKey })).mutation(({ ctx, input }) => guard(() => ctx.services.dbServers.actions.restart(input.serverKey, requireActorUserId(ctx)))),

  uninstall: protectedProcedure
    .input(z.object({ serverKey: helperKey, purgeData: z.boolean().default(false), typedName: z.string().max(64).optional() }))
    .mutation(async ({ ctx, input }) => {
      try {
        const job = await ctx.services.dbServers.actions.uninstall(input.serverKey, { purgeData: input.purgeData, ...(input.typedName !== undefined ? { typedName: input.typedName } : {}) }, requireActorUserId(ctx));
        return { ok: true as const, job };
      } catch (err) {
        if (err instanceof ServerActionError && err.reason === 'dump_failed') {
          return { ok: false as const, reason: 'dump_failed' as const, cause: err.detail.dumpCause ?? 'failed', message: err.message };
        }
        return guard(() => Promise.reject(err));
      }
    }),

  changeAdminPassword: protectedProcedure.input(z.object({ serverKey: helperKey })).mutation(async ({ ctx, input }) => {
    await guard(() => ctx.services.dbServers.actions.changeAdminPassword(input.serverKey, requireActorUserId(ctx)));
    return { ok: true as const };
  }),

  setMaxmemory: protectedProcedure
    // Only the shape here: the range (above what Redis uses, below the VPS
    // memory) is the domain's answer, a token naming both limits (AC-bgr-22).
    .input(z.object({ serverKey: helperKey, maxmemoryMb: z.number().int().nonnegative().max(2 ** 31) }))
    .mutation(({ ctx, input }) => guard(() => ctx.services.dbServers.actions.setMaxmemory(input.serverKey, input.maxmemoryMb, requireActorUserId(ctx)))),

  logs: protectedProcedure.input(z.object({ serverKey: anyKey })).query(async ({ ctx, input }) => ({ text: await guard(() => ctx.services.dbServers.actions.logs(input.serverKey)) })),

  /** AC-bgr-25: "Pede atenção". */
  attention: protectedProcedure.query(async ({ ctx }) => ({ signals: serverSignals(await ctx.services.dbServers.status.list()) })),
});
