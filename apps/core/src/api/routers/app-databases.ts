import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { DumpError } from '../../dumps/sql-dump.js';
import { protectedProcedure, router } from '../trpc.js';

// banco-do-app (CAP-bda-settings, CAP-bda-external, IF-bda-04 to IF-bda-06,
// RULE-bda-09) — the card "Banco do app" on the app page. Thin on purpose:
// validate, delegate to `AppDatabaseService`, answer. Every procedure sits
// behind the internal secret like the rest of the app actions, and the panel
// only calls them with an active panel session (owner or co-administrator).
//
// Failures that are states of the owner — already has a database, the Play
// cannot serve it, a migration failed — come back as results with a reason,
// not as errors: the card has a different text for each.

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

const actorUserId = z.string().min(1).max(128);

/** A URL is checked by the tester (format, 2 048 characters); this is only the outer bound. */
const databaseUrl = z.string().max(8192);

export const appDatabasesRouter = router({
  status: protectedProcedure.input(z.object({ slug })).query(async ({ ctx, input }) => {
    const status = await ctx.services.appDatabases.status(input.slug);
    if (!status) throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
    return status;
  }),

  /**
   * "Criar banco". bancos-gerenciados (AC-bgr-28): when the server of the
   * app's engine is missing, the answer is `server_installing` with the job;
   * the card follows it and asks again once the server is up.
   */
  create: protectedProcedure.input(z.object({ slug, actorUserId })).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.appDatabases.create(input);
    if (!result.ok && result.reason === 'not_found') throw new TRPCError({ code: 'NOT_FOUND', message: result.message });
    return result;
  }),

  applyMigrations: protectedProcedure.input(z.object({ slug, actorUserId })).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.appDatabases.applyMigrations(input);
    if (!result.ok && result.reason === 'not_found') throw new TRPCError({ code: 'NOT_FOUND', message: result.message });
    return result;
  }),

  /**
   * bancos-gerenciados (CAP-bgr-dump, AC-bgr-18, IF-bgr-07): "Baixar dump" — the
   * dump of the app's database, audited as `db_export`, downloadable for 15
   * minutes through `GET /dumps/:id`. A dump that fails is an answer with its cause.
   */
  dump: protectedProcedure.input(z.object({ slug, actorUserId })).mutation(async ({ ctx, input }) => {
    try {
      const record = await ctx.services.appDatabases.dumpForApp(input);
      if (record === 'not_found') throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
      if (!record) return { ok: false as const, reason: 'no_database' as const, message: 'the Play keeps no database for this app' };
      return { ok: true as const, dumpId: record.id, file: record.file };
    } catch (err) {
      if (err instanceof DumpError) return { ok: false as const, reason: 'dump_failed' as const, cause: err.dumpCause, message: err.message };
      throw err;
    }
  }),

  /** bancos-gerenciados (RULE-bgr-02, AC-bgr-19): "Registrar para abrir na bancada". */
  registerExternal: protectedProcedure.input(z.object({ slug, actorUserId })).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.appDatabases.registerUnrecorded(input);
    if (!result.ok && result.reason === 'not_found') throw new TRPCError({ code: 'NOT_FOUND', message: result.message });
    return result;
  }),

  /** "Testar conexão" on the card; 10 a minute per app. The answer is a category. */
  testConnection: protectedProcedure.input(z.object({ slug, url: databaseUrl })).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.appDatabases.testConnectionForApp(input);
    if (result === 'not_found') throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
    if (result === 'not_offered') {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'this app takes no external connection now' });
    }
    return result;
  }),

  connectExternal: protectedProcedure
    .input(z.object({ slug, actorUserId, url: databaseUrl }))
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.services.appDatabases.connectExternal(input);
      if (!result.ok && result.reason === 'not_found') throw new TRPCError({ code: 'NOT_FOUND', message: result.message });
      return result;
    }),
});
