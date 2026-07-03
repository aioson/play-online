import { z } from 'zod';

import { protectedProcedure, router } from '../trpc.js';

const actionEnum = z.enum([
  'install',
  'uninstall',
  'start',
  'stop',
  'restart',
  'update',
  'env_change',
  'status_change',
  'crash_loop_triggered',
  'domain_bind',
  'domain_unbind',
  'cert_issued',
  'cert_failed',
  'cert_renewed',
  'cert_abandoned',
  'panel_first_run',
  'panel_login',
  'panel_login_rejected',
  'panel_logout',
  'panel_session_expired',
  'wizard_started',
  'wizard_completed',
  'wizard_cancelled',
  'deploy_triggered',
  'deploy_success',
  'deploy_failed',
  'docker_runtime_enable',
  'docker_runtime_check',
  'paas_project_create',
  'paas_service_create',
]);

const resultEnum = z.enum(['success', 'partial', 'fail']);

const queryInput = z
  .object({
    appSlug: z.string().max(64).optional(),
    action: actionEnum.optional(),
    result: resultEnum.optional(),
    /** Lower bound (inclusive) on timestamp. */
    from: z.coerce.date().optional(),
    /** Upper bound (exclusive). */
    to: z.coerce.date().optional(),
    take: z.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(), // audit row id as bigint-string
  })
  .default({});

export const auditRouter = router({
  query: protectedProcedure.input(queryInput).query(async ({ ctx, input }) => {
    const rows = await ctx.services.prisma.installAuditLog.findMany({
      where: {
        appSlug: input.appSlug,
        action: input.action,
        result: input.result,
        timestamp:
          input.from || input.to
            ? {
                ...(input.from ? { gte: input.from } : {}),
                ...(input.to ? { lt: input.to } : {}),
              }
            : undefined,
      },
      orderBy: { timestamp: 'desc' },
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
        appId: r.appId === null ? null : r.appId.toString(),
      })),
      nextCursor: hasMore ? items.at(-1)!.id.toString() : null,
    };
  }),
});
