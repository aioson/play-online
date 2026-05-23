import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { protectedProcedure, router } from '../trpc.js';
import type { CaddyServices } from '../services.js';

// Phase 2 — Caddy reverse-proxy router. Delegates to CaddyProxy (slice 17)
// for bind/unbind/status. Returns reasons mapped to standard tRPC codes so
// the panel can render the right error UI without parsing strings.

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

const hostname = z.string().min(1).max(253);

function requireCaddy(caddy: CaddyServices | null): CaddyServices {
  if (!caddy) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'Caddy admin is not configured (CADDY_ADMIN_URL empty)',
    });
  }
  return caddy;
}

const bindInput = z.object({
  slug,
  hostname,
  port: z.number().int().min(1).max(65_535),
  scheme: z.enum(['https', 'http']).optional(),
  disableHsts: z.boolean().optional(),
  actorUserId: z.string().min(1),
});

const unbindInput = z.object({
  slug,
  hostname,
  actorUserId: z.string().min(1),
});

const statusInput = z.object({
  slug,
  includeRemoved: z.boolean().default(false),
});

export const proxyRouter = router({
  bind: protectedProcedure.input(bindInput).mutation(async ({ ctx, input }) => {
    const caddy = requireCaddy(ctx.services.caddy);
    const result = await caddy.proxy.bind({
      slug: input.slug,
      hostname: input.hostname,
      port: input.port,
      ...(input.scheme !== undefined ? { scheme: input.scheme } : {}),
      ...(input.disableHsts !== undefined ? { disableHsts: input.disableHsts } : {}),
      actorUserId: input.actorUserId,
    });
    if (!result.ok) {
      throw new TRPCError({
        code: mapBindReason(result.reason),
        message: result.errorMessage,
        cause: result,
      });
    }
    return {
      ok: true,
      appDomainId: result.appDomainId.toString(),
      caddyRouteId: result.caddyRouteId,
      certStatus: result.certStatus,
    };
  }),

  unbind: protectedProcedure.input(unbindInput).mutation(async ({ ctx, input }) => {
    const caddy = requireCaddy(ctx.services.caddy);
    const result = await caddy.proxy.unbind(input);
    if (!result.ok) {
      throw new TRPCError({
        code: result.reason === 'domain_not_found' ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR',
        message: result.errorMessage,
        cause: result,
      });
    }
    return { ok: true, appDomainId: result.appDomainId.toString() };
  }),

  status: protectedProcedure.input(statusInput).query(async ({ ctx, input }) => {
    const caddy = requireCaddy(ctx.services.caddy);
    const rows = await caddy.proxy.status(input.slug, {
      includeRemoved: input.includeRemoved,
    });
    return rows.map((r) => ({
      id: r.id.toString(),
      appId: r.appId.toString(),
      hostname: r.hostname,
      scheme: r.scheme,
      caddyRouteId: r.caddyRouteId,
      certStatus: r.certStatus,
      certIssuer: r.certIssuer,
      certChallenge: r.certChallenge,
      lastRenewAt: r.lastRenewAt,
      expiresAt: r.expiresAt,
      boundAt: r.boundAt,
      removedAt: r.removedAt,
    }));
  }),
});

function mapBindReason(
  reason: 'app_not_found' | 'invalid_hostname' | 'hostname_taken' | 'caddy_unreachable',
): 'NOT_FOUND' | 'BAD_REQUEST' | 'CONFLICT' | 'BAD_GATEWAY' {
  switch (reason) {
    case 'app_not_found':
      return 'NOT_FOUND';
    case 'invalid_hostname':
      return 'BAD_REQUEST';
    case 'hostname_taken':
      return 'CONFLICT';
    case 'caddy_unreachable':
      return 'BAD_GATEWAY';
  }
}
