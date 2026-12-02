import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { credentialDetails } from '../../app-database/app-credential.js';
import { CellEditRequestError, MAX_CELL_EDITS } from '../../sql-workbench/cell-edits.js';
import type { CatalogDatabase, WorkbenchCatalog } from '../../sql-workbench/database-catalog.js';
import { sessionKeyOf, WorkbenchRequestError } from '../../sql-workbench/query-runner.js';
import { SAVED_QUERY_NAME_MAX, SavedQueryError } from '../../sql-workbench/saved-queries.js';
import { protectedProcedure, requireActorUserId, router, type Context } from '../trpc.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, CAP-bgr-modo-protegido,
// CAP-bgr-consultas-salvas, IF-bgr-01 to IF-bgr-05, RULE-bgr-04, RULE-bgr-05,
// AC-bgr-37) — Dados › Bancada. Thin on purpose: validate, delegate to the
// catalog, the query runner and the library, answer. Every procedure sits
// behind the internal secret; the panel calls them only with an active owner
// or co-administrator session. The session a tab, a write seal or a write
// belongs to is the `x-actor-user` header — never anything in the body.

const databaseKey = z
  .string()
  .max(96)
  .regex(/^(app:[a-z0-9][a-z0-9-]{0,63}|container:\d{1,19})$/, 'unknown database key');
const tabId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'invalid tab id');
/** The 1 MB limit is in bytes and the runner checks it; this is only the outer bound. */
const sql = z.string().max(2 * 1024 * 1024);
const tableRef = z.object({ schema: z.string().min(1).max(128).optional(), name: z.string().min(1).max(128) });
const confirmToken = z.string().max(128);
const savedQueryId = z.string().regex(/^\d{1,19}$/);
const cellValue = z.string().max(1024 * 1024).nullable();

export const sqlWorkbenchRouter = router({
  /** IF-bgr-01: the tree of origins, with this session's seals; no credential, URL or internal id. */
  catalog: protectedProcedure.query(async ({ ctx }) => {
    const catalog = await ctx.services.sqlWorkbench.catalog.list();
    const actor = ctx.actor.userId;
    const unlocked = actor ? await ctx.services.sqlWorkbench.grants.activeByKey(sessionKeyOf(actor), 'database') : new Map<string, Date>();
    return serializeCatalog(catalog, unlocked);
  }),

  /** IF-bgr-01: a database's tables, or one table's columns, keys and indexes (AC-bgr-43). */
  inspect: protectedProcedure.input(z.object({ databaseKey, table: tableRef.optional() })).query(async ({ ctx, input }) =>
    guard(() => ctx.services.sqlWorkbench.runner.inspect(input)),
  ),

  /** IF-bgr-02: one command in one tab. Refusals, confirmations, timeouts and server errors are results. */
  execute: protectedProcedure
    .input(z.object({ databaseKey, tabId, sql, confirmToken: confirmToken.optional() }))
    .mutation(async ({ ctx, input }) => guard(() => ctx.services.sqlWorkbench.runner.execute({ ...input, ...who(ctx) }))),

  /** IF-bgr-02: "Cancelar" — the tab's own session only. */
  cancel: protectedProcedure.input(z.object({ tabId })).mutation(async ({ ctx, input }) =>
    ctx.services.sqlWorkbench.runner.cancel({ tabId: input.tabId, sessionKey: who(ctx).sessionKey }),
  ),

  /** IF-bgr-03: what a write does and the token that lets it run (RULE-bgr-22). */
  preview: protectedProcedure.input(z.object({ databaseKey, sql })).mutation(async ({ ctx, input }) =>
    guard(() => ctx.services.sqlWorkbench.runner.previewWrite({ ...input, ...who(ctx) })),
  ),

  /** IF-bgr-03 "Liberar escrita": the panel already reauthenticated the person (RULE-bgr-04). */
  grantWrite: protectedProcedure.input(z.object({ databaseKey, typedName: z.string().max(128) })).mutation(async ({ ctx, input }) => {
    const granted = await guard(() => ctx.services.sqlWorkbench.runner.unlock({ ...input, ...who(ctx) }));
    return { until: granted.until.toISOString() };
  }),

  /** IF-bgr-03 "Voltar ao protegido". */
  revokeWrite: protectedProcedure.input(z.object({ databaseKey })).mutation(async ({ ctx, input }) => {
    await guard(() => ctx.services.sqlWorkbench.runner.lock({ databaseKey: input.databaseKey, sessionKey: who(ctx).sessionKey }));
    return { state: 'protected' as const };
  }),

  writeStatus: protectedProcedure.input(z.object({ databaseKey })).query(async ({ ctx, input }) => {
    const status = await guard(() => ctx.services.sqlWorkbench.runner.writeStatus({ databaseKey: input.databaseKey, sessionKey: who(ctx).sessionKey }));
    return status.state === 'unlocked' ? { state: 'unlocked' as const, until: status.until.toISOString() } : status;
  }),

  /** IF-bgr-04: "Aplicar alterações" of the grid (AC-bgr-10). */
  applyEdits: protectedProcedure
    .input(
      z.object({
        databaseKey,
        table: tableRef,
        primaryKey: z.string().min(1).max(128),
        edits: z
          .array(z.object({ pk: z.string().max(1024), column: z.string().min(1).max(128), original: cellValue, value: cellValue }))
          .min(1)
          .max(MAX_CELL_EDITS),
      }),
    )
    .mutation(async ({ ctx, input }) => guard(() => ctx.services.sqlWorkbench.runner.applyEdits({ ...input, ...who(ctx) }))),

  /** IF-bgr-05: the library of saved queries (AC-bgr-13). */
  savedQueries: router({
    list: protectedProcedure.query(({ ctx }) => ctx.services.sqlWorkbench.savedQueries.list()),
    create: protectedProcedure
      .input(z.object({ name: z.string().max(SAVED_QUERY_NAME_MAX * 4), databaseKey, sql }))
      .mutation(({ ctx, input }) => guard(() => ctx.services.sqlWorkbench.savedQueries.create({ ...input, actorUserId: requireActorUserId(ctx) }))),
    update: protectedProcedure
      .input(z.object({ id: savedQueryId, databaseKey, sql }))
      .mutation(({ ctx, input }) => guard(() => ctx.services.sqlWorkbench.savedQueries.update({ ...input, id: BigInt(input.id) }))),
    rename: protectedProcedure
      .input(z.object({ id: savedQueryId, name: z.string().max(SAVED_QUERY_NAME_MAX * 4) }))
      .mutation(({ ctx, input }) => guard(() => ctx.services.sqlWorkbench.savedQueries.rename({ id: BigInt(input.id), name: input.name }))),
    remove: protectedProcedure.input(z.object({ id: savedQueryId })).mutation(async ({ ctx, input }) => {
      await guard(() => ctx.services.sqlWorkbench.savedQueries.remove(BigInt(input.id)));
      return { ok: true as const };
    }),
  }),

  /** AC-bgr-04: the CSV export goes to the audit trail (RULE-bgr-07). */
  recordExport: protectedProcedure
    .input(z.object({ databaseKey, table: z.string().max(128).nullable(), rows: z.number().int().min(0).max(100_000) }))
    .mutation(async ({ ctx, input }) => {
      const actorUserId = requireActorUserId(ctx);
      await guard(() => ctx.services.sqlWorkbench.runner.recordExport({ ...input, actorUserId }));
      return { ok: true as const };
    }),
});

/** The session behind the call: the hashed header owns tabs and seals; the header itself signs the audit. */
function who(ctx: Context): { sessionKey: string; actorUserId: string } {
  const actorUserId = requireActorUserId(ctx);
  return { sessionKey: sessionKeyOf(actorUserId), actorUserId };
}

function serializeCatalog(catalog: WorkbenchCatalog, unlocked: Map<string, Date>) {
  return {
    hiddenSystem: catalog.hiddenSystem,
    ...(catalog.platformReason ? { platformReason: catalog.platformReason } : {}),
    origins: catalog.origins.map((origin) => ({
      kind: origin.kind,
      ...(origin.engine ? { engine: origin.engine } : {}),
      ...(origin.version ? { version: origin.version } : {}),
      ...(origin.host ? { host: origin.host, port: origin.port } : {}),
      databases: origin.databases.map((database) => serializeDatabase(database, unlocked.get(database.key))),
    })),
  };
}

function serializeDatabase(database: CatalogDatabase, until: Date | undefined) {
  return {
    key: database.key,
    name: database.name,
    origin: database.origin,
    engine: database.engine,
    appSlug: database.appSlug,
    ...(database.appLabel ? { appLabel: database.appLabel } : {}),
    ...(database.ref.kind === 'app_container' ? { credential: credentialDetails(database.ref) } : {}),
    ...(database.containerStatus ?? {}),
    ...(database.host ? { host: database.host } : {}),
    write: until ? { state: 'unlocked' as const, until: until.toISOString() } : { state: 'protected' as const },
  };
}

const REQUEST_CODES: Record<WorkbenchRequestError['code'], TRPCError['code']> = {
  not_found: 'NOT_FOUND',
  sql_too_large: 'BAD_REQUEST',
  tab_busy: 'BAD_REQUEST',
  typed_name_mismatch: 'BAD_REQUEST',
  write_locked: 'FORBIDDEN',
  token_invalid: 'PRECONDITION_FAILED',
};

/** Domain refusals become the IF-bgr error codes; anything else stays an internal error. */
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof WorkbenchRequestError) throw new TRPCError({ code: REQUEST_CODES[err.code], message: err.message, cause: err });
    if (err instanceof CellEditRequestError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message, cause: err });
    if (err instanceof SavedQueryError) {
      const code = err.reason === 'name_taken' ? 'CONFLICT' : err.reason === 'not_found' ? 'NOT_FOUND' : 'BAD_REQUEST';
      throw new TRPCError({ code, message: err.message, cause: err });
    }
    throw err;
  }
}
