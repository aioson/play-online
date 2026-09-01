import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { bindDockerDomainInputSchema, type PaasDomainBindingDto } from '@aioson-play-online/shared';

import { buildDockerReverseProxyRoute } from '../../caddy/index.js';
import { detectPublicIp, probeDns } from '../../install-wizard/index.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';
import type { CaddyServices } from '../services.js';

const FQDN_REGEX = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function requireCaddy(caddy: CaddyServices | null): CaddyServices {
  if (!caddy) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'Caddy admin is not configured (CADDY_ADMIN_URL empty)',
    });
  }
  return caddy;
}

export const domainsRouter = router({
  /**
   * Refoundation Phase 2 (AC-refound-04) — o IP para onde o cliente aponta o
   * registro DNS. `ip: null` é resposta válida (BR-refound-08): o painel pede
   * o endereço ao operador em vez de exibir um palpite.
   */
  publicIp: protectedProcedure.query(() => {
    const detected = detectPublicIp();
    return { ip: detected.ip, source: detected.source };
  }),

  /**
   * Valida a propagação do registro: o hostname resolve para o IP do VPS?
   * Handler fino sobre o probeDns já testado do wizard.
   */
  probe: protectedProcedure
    .input(
      z.object({
        hostname: z.string().min(1).max(253),
        expectedIp: z.string().min(1).max(45),
      }),
    )
    .query(async ({ input }) => {
      const hostname = input.hostname.trim().toLowerCase();
      if (!FQDN_REGEX.test(hostname)) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'invalid hostname: must be lowercase FQDN',
        });
      }
      const result = await probeDns(hostname, input.expectedIp.trim());
      return {
        hostname,
        status: result.status,
        resolvedIps: result.resolvedIps,
        expectedIp: result.expectedIp,
      };
    }),

  bindDocker: protectedProcedure
    .input(bindDockerDomainInputSchema)
    .mutation(async ({ ctx, input }): Promise<PaasDomainBindingDto> => {
      const actorUserId = requireActorUserId(ctx);
      const caddy = requireCaddy(ctx.services.caddy);
      const hostname = input.hostname.toLowerCase();
      if (!FQDN_REGEX.test(hostname)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'invalid hostname: must be lowercase FQDN' });
      }

      const service = await ctx.services.prisma.service.findUnique({
        where: { id: BigInt(input.serviceId) },
        select: { id: true, slug: true, type: true, runtime: true, status: true },
      });
      if (!service || service.type !== 'application' || service.runtime !== 'docker') {
        throw new TRPCError({ code: 'NOT_FOUND', message: `Docker application service '${input.serviceId}' not found` });
      }

      const deployment = await ctx.services.prisma.deploymentJob.findFirst({
        where: { serviceId: service.id, status: 'succeeded', containerRef: { not: null } },
        orderBy: { finishedAt: 'desc' },
        select: { containerRef: true },
      });
      if (!deployment?.containerRef) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: `service '${service.slug}' has no succeeded Docker deployment with container reference`,
        });
      }
      const targetHost = deployment.containerRef;

      return caddy.hostnameLock.withLock(hostname, async () => {
        const existingAppDomain = await caddy.appDomainStore.findActiveByHostname(hostname);
        if (existingAppDomain) {
          throw new TRPCError({ code: 'CONFLICT', message: `hostname '${hostname}' is already bound to an app` });
        }
        const existingDomain = await ctx.services.prisma.domainBinding.findFirst({
          where: { hostname, removedAt: null },
          select: { id: true },
        });
        if (existingDomain) {
          throw new TRPCError({ code: 'CONFLICT', message: `hostname '${hostname}' is already bound to a service` });
        }

        const route = buildDockerReverseProxyRoute({
          slug: service.slug,
          hostname,
          targetHost,
          targetPort: input.targetPort,
        });
        const posted = await caddy.admin.postRoute(route);
        const row = await ctx.services.prisma.domainBinding.create({
          data: {
            serviceId: service.id,
            hostname,
            caddyRouteId: posted.routeId,
            targetHost,
            targetPort: input.targetPort,
            certificateState: { create: { status: 'pending' } },
          },
        });

        ctx.services.audit.log({
          appSlug: service.slug,
          action: 'domain_bind',
          actorUserId,
          result: 'success',
          metadata: {
            ...actorAuditMetadata(ctx),
            serviceId: service.id.toString(),
            domainBindingId: row.id.toString(),
            hostname,
            caddyRouteId: posted.routeId,
            targetHost,
            targetPort: input.targetPort,
            certificateStatus: 'pending',
          },
        });

        return serializeDomainBinding(row, 'pending');
      });
    }),
});

function serializeDomainBinding(row: {
  id: bigint;
  serviceId: bigint;
  hostname: string;
  caddyRouteId: string | null;
  targetHost: string;
  targetPort: number;
  boundAt: Date;
  removedAt: Date | null;
}, certificateStatus: 'pending' | 'active' | 'failed' | 'retrying' | 'http_only'): PaasDomainBindingDto {
  return {
    id: row.id.toString(),
    serviceId: row.serviceId.toString(),
    hostname: row.hostname,
    caddyRouteId: row.caddyRouteId,
    targetHost: row.targetHost,
    targetPort: row.targetPort,
    certificateStatus,
    boundAt: row.boundAt,
    removedAt: row.removedAt,
  };
}
