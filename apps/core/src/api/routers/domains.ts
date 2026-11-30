import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { bindDockerDomainInputSchema, type PaasDomainBindingDto } from '@aioson-play-online/shared';

import { buildDockerReverseProxyRoute } from '../../caddy/index.js';
import { detectPublicIp, normalizeDnsName, probeCname, probeDns } from '../../install-wizard/index.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';
import type { CaddyServices } from '../services.js';

const FQDN_REGEX = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * play-online-cloud Phase 2 (IF-cloud-07) — the edge host a hosted installation
 * sits behind. Absent (or empty) means the installation answers on its own
 * public IP, which is the behaviour of today (AC-refound-04).
 */
const EDGE_TARGET_ENV = 'PLAY_EDGE_TARGET';

/**
 * The same normalization `probe` applies to the expected CNAME, so the two
 * halves of the guide agree on what one host name is: `Edge.Example.com.` is
 * the canonical root-terminated form of `edge.example.com`, not a typo. Without
 * this the operator who writes the FQDN the way DNS tooling prints it would
 * take the whole guide down with a PRECONDITION_FAILED.
 */
const edgeTargetSchema = z
  .string()
  .transform(normalizeDnsName)
  .refine((value) => FQDN_REGEX.test(value));

/** What the client must publish in DNS: an A record here, or a CNAME to the edge. */
export type DomainTarget =
  | { kind: 'ip'; ip: string | null; source: 'env_override' | 'network_interface' | 'unavailable' }
  | { kind: 'cname'; target: string };

/**
 * BR-cloud-10. Reads `PLAY_EDGE_TARGET` once per call so a reinstall that adds
 * or drops the flag changes the guide without any other moving part.
 *
 * A malformed value is refused loudly, naming the variable (IF-cloud-07):
 * silently falling back to the IP would hand the client a guide that cannot
 * work, since the edge — not this machine — is what terminates their traffic.
 */
export function resolveDomainTarget(env: NodeJS.ProcessEnv = process.env): DomainTarget {
  const raw = env[EDGE_TARGET_ENV];
  if (raw === undefined || raw.trim() === '') {
    const detected = detectPublicIp();
    return { kind: 'ip', ip: detected.ip, source: detected.source };
  }

  const parsed = edgeTargetSchema.safeParse(raw);
  if (!parsed.success) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: `${EDGE_TARGET_ENV} is not a valid FQDN: '${raw.trim()}'`,
    });
  }
  return { kind: 'cname', target: parsed.data };
}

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
   * play-online-cloud Phase 2 (IF-cloud-04, AC-cloud-07) — what the guide asks
   * the client to publish. `publicIp` above stays as it is because it answers a
   * narrower question ("which IP is this machine?") that Settings and the
   * pre-edge guide still ask; this one answers the guide's actual question and
   * covers both modes (BR-cloud-10).
   */
  target: protectedProcedure.query((): DomainTarget => resolveDomainTarget()),

  /**
   * Valida a propagação do registro: o hostname já aponta para o destino que o
   * guia mostrou? Handler fino sobre os probes já testados do wizard —
   * `probeDns` para o modo IP (AC-refound-04) e `probeCname` para o modo borda
   * (AC-cloud-07). Um `kind` fora do enum é recusado pelo Zod antes do DNS.
   */
  probe: protectedProcedure
    .input(
      z.object({
        hostname: z.string().min(1).max(253),
        expected: z.discriminatedUnion('kind', [
          z.object({ kind: z.literal('ip'), value: z.string().min(1).max(45) }),
          z.object({ kind: z.literal('cname'), value: z.string().min(1).max(253) }),
        ]),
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

      if (input.expected.kind === 'cname') {
        const expected = normalizeDnsName(input.expected.value);
        const result = await probeCname(hostname, expected);
        return {
          hostname,
          status: result.status,
          resolvedValues: result.resolvedTargets,
          expected: { kind: 'cname' as const, value: result.expectedTarget },
        };
      }

      const expectedIp = input.expected.value.trim();
      const result = await probeDns(hostname, expectedIp);
      return {
        hostname,
        status: result.status,
        resolvedValues: result.resolvedIps,
        expected: { kind: 'ip' as const, value: result.expectedIp },
        // AC-pdvb-36: pointed through Cloudflare with the proxy on.
        proxied: result.proxied,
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
