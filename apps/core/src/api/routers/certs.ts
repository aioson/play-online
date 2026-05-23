import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { protectedProcedure, router } from '../trpc.js';
import type { CaddyServices } from '../services.js';

// Phase 2 — cert job queue surface. Reads from `cert_jobs` for the panel,
// and exposes a `refresh` mutation that pokes the watcher + scheduler
// out-of-band (used by `play-online cert-refresh` and the panel "Refresh"
// button).

function requireCaddy(caddy: CaddyServices | null): CaddyServices {
  if (!caddy) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'Caddy admin is not configured (CADDY_ADMIN_URL empty)',
    });
  }
  return caddy;
}

const certJobStatuses = ['pending', 'running', 'issued', 'failed', 'abandoned'] as const;

const jobsListInput = z
  .object({
    status: z.enum(certJobStatuses).optional(),
    hostname: z.string().min(1).max(253).optional(),
    take: z.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
  })
  .default({});

export const certsRouter = router({
  jobs: router({
    list: protectedProcedure.input(jobsListInput).query(async ({ ctx, input }) => {
      requireCaddy(ctx.services.caddy);
      const rows = await ctx.services.prisma.certJob.findMany({
        where: {
          ...(input.status ? { status: input.status } : {}),
          ...(input.hostname ? { hostname: input.hostname.toLowerCase() } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: input.take + 1,
        cursor: input.cursor ? { id: BigInt(input.cursor) } : undefined,
        skip: input.cursor ? 1 : 0,
      });
      const hasMore = rows.length > input.take;
      const items = hasMore ? rows.slice(0, -1) : rows;
      return {
        items: items.map((r) => ({
          ...r,
          id: r.id.toString(),
          appId: r.appId !== null ? r.appId.toString() : null,
          appDomainId: r.appDomainId !== null ? r.appDomainId.toString() : null,
        })),
        nextCursor: hasMore ? items.at(-1)!.id.toString() : null,
      };
    }),
  }),

  /**
   * Out-of-band reconciliation: forces the CertJobScheduler to run a tick
   * (process one job if due) and the CertWatcher to poll Caddy for current
   * cert metadata. Useful right after the operator fixed DNS or
   * provisioned a DNS-01 token.
   */
  refresh: protectedProcedure.mutation(async ({ ctx }) => {
    const caddy = requireCaddy(ctx.services.caddy);
    const [job, watch] = await Promise.all([
      caddy.certJobScheduler.runNow(),
      caddy.certWatcher.runNow(),
    ]);
    return {
      job: { outcome: job.outcome, jobId: job.jobId !== null ? job.jobId.toString() : null },
      watcher: { certsSeen: watch.certsSeen, rowsUpdated: watch.rowsUpdated },
    };
  }),
});
