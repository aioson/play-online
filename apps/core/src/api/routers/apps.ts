import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { protectedProcedure, router } from '../trpc.js';

// All mutations require X-Internal-Auth. Inputs are validated by Zod; the
// router delegates business logic to lifecycle orchestrators (slices 6 + 7)
// and exposes read queries directly off Prisma.

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

const installInput = z.object({
  manifest: z.union([z.string(), z.record(z.string(), z.unknown())]),
  source: z.string().min(1),
  actorUserId: z.string().min(1),
  env: z.record(z.string(), z.string()).default({}),
  readyTimeoutMs: z.number().int().positive().optional(),
  pm2Script: z
    .object({
      command: z.string().min(1),
      args: z.array(z.string()),
    })
    .optional(),
  /** Phase 2 — optional public hostname to bind via Caddy after pm2_start. */
  hostname: z.string().min(1).max(253).optional(),
  /** Opt out of HSTS for the hostname above. */
  disableHsts: z.boolean().optional(),
});

const slugActor = z.object({
  slug,
  actorUserId: z.string().min(1),
});

const updateInput = installInput.extend({
  slug,
});

export const appsRouter = router({
  list: protectedProcedure
    .input(
      z
        .object({
          status: z
            .enum(['installing', 'running', 'stopped', 'error', 'uninstalling'])
            .optional(),
          take: z.number().int().min(1).max(200).default(50),
          cursor: z.string().optional(), // app id as bigint-string
        })
        .default({}),
    )
    .query(async ({ ctx, input }) => {
      const rows = await ctx.services.prisma.app.findMany({
        where: input.status ? { status: input.status } : undefined,
        orderBy: { updatedAt: 'desc' },
        take: input.take + 1,
        cursor: input.cursor ? { id: BigInt(input.cursor) } : undefined,
        skip: input.cursor ? 1 : 0,
        select: {
          id: true,
          slug: true,
          version: true,
          status: true,
          installedAt: true,
          lastStartedAt: true,
          updatedAt: true,
        },
      });
      const hasMore = rows.length > input.take;
      const items = hasMore ? rows.slice(0, -1) : rows;
      return {
        items: items.map((r) => ({ ...r, id: r.id.toString() })),
        nextCursor: hasMore ? items.at(-1)!.id.toString() : null,
      };
    }),

  bySlug: protectedProcedure
    .input(z.object({ slug }))
    .query(async ({ ctx, input }) => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        include: {
          ports: { select: { processName: true, port: true, kind: true, boundAt: true } },
          runtime: {
            select: {
              pm2ProcessId: true,
              lastSeen: true,
              crashState: true,
              restartCount60s: true,
              lastCrashError: true,
              updatedAt: true,
            },
          },
        },
      });
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
      }
      return {
        ...app,
        id: app.id.toString(),
      };
    }),

  install: protectedProcedure.input(installInput).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.install.install({
      manifest: input.manifest,
      source: input.source,
      actorUserId: input.actorUserId,
      env: input.env,
      installRoot: ctx.services.installRoot,
      readyTimeoutMs: input.readyTimeoutMs,
      pm2Script: input.pm2Script,
      ...(input.hostname !== undefined ? { hostname: input.hostname } : {}),
      ...(input.disableHsts !== undefined ? { disableHsts: input.disableHsts } : {}),
    });
    if (!result.ok) {
      throw new TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: `install failed at ${result.failedStep}: ${result.errorMessage}`,
        cause: result,
      });
    }
    return { ...result, appId: result.appId.toString() };
  }),

  uninstall: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.uninstall.uninstall(input);
    if (!result.ok) {
      const code = result.reason === 'app_not_found' ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR';
      throw new TRPCError({
        code,
        message: result.errorMessage ?? result.reason,
        cause: result,
      });
    }
    return result;
  }),

  start: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    return ctx.services.restart.start(input);
  }),

  stop: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    return ctx.services.restart.stop(input);
  }),

  restart: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    return ctx.services.restart.restart(input);
  }),

  update: protectedProcedure.input(updateInput).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.update.update({
      slug: input.slug,
      manifest: input.manifest,
      source: input.source,
      actorUserId: input.actorUserId,
      env: input.env,
      installRoot: ctx.services.installRoot,
      readyTimeoutMs: input.readyTimeoutMs,
      pm2Script: input.pm2Script,
    });
    if (!result.ok) {
      throw new TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: `update failed at ${result.failedStep}: ${result.errorMessage}`,
        cause: result,
      });
    }
    return result;
  }),
});
