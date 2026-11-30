import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import {
  PLATFORM_ADDRESS_KINDS,
  type PlatformAddressesState,
  type PlatformAddressResult,
} from '../../caddy/platform-addresses.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-37) — the addresses of
// the platform in Settings. Thin: the facts and the containers belong to
// `PlatformAddresses`; this validates, asks and records who asked.

export type PlatformAddressesView = ({ available: true } & PlatformAddressesState) | { available: false };

const kindSchema = z.enum(PLATFORM_ADDRESS_KINDS);

function refusal(result: Extract<PlatformAddressResult, { ok: false }>): TRPCError {
  // The code leads the message: the panel puts the right text beside the field.
  const code = result.code === 'host_invalid' ? 'BAD_REQUEST'
    : result.code === 'host_in_use' ? 'CONFLICT'
    : 'PRECONDITION_FAILED';
  return new TRPCError({ code, message: `${result.code}: ${result.detail}` });
}

export const platformAddressesRouter = router({
  state: protectedProcedure.query(async ({ ctx }): Promise<PlatformAddressesView> => {
    const addresses = ctx.services.playDesktop.docker?.platformAddresses;
    if (!addresses) return { available: false };
    return { available: true, ...(await addresses.state()) };
  }),

  set: protectedProcedure
    .input(z.object({ kind: kindSchema, host: z.string().min(1).max(253) }))
    .mutation(async ({ ctx, input }) => {
      const actorUserId = requireActorUserId(ctx);
      const addresses = ctx.services.playDesktop.docker?.platformAddresses;
      if (!addresses) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'unavailable: this Play Online has no platform addresses' });
      const result = await addresses.set(input.kind, input.host);
      // The domain actions of the audit, on the platform's own name: the enum
      // stays as the migration left it.
      ctx.services.audit.log({
        appId: null,
        appSlug: `platform-${input.kind}`,
        action: 'domain_bind',
        actorUserId,
        result: result.ok ? 'success' : 'fail',
        ...(result.ok ? {} : { errorMessage: result.detail }),
        metadata: { ...actorAuditMetadata(ctx), kind: input.kind, host: result.ok ? result.host : input.host.trim().toLowerCase() },
      });
      if (!result.ok) throw refusal(result);
      return result;
    }),

  clear: protectedProcedure
    .input(z.object({ kind: kindSchema }))
    .mutation(async ({ ctx, input }) => {
      const actorUserId = requireActorUserId(ctx);
      const addresses = ctx.services.playDesktop.docker?.platformAddresses;
      if (!addresses) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'unavailable: this Play Online has no platform addresses' });
      const result = await addresses.clear(input.kind);
      ctx.services.audit.log({
        appId: null,
        appSlug: `platform-${input.kind}`,
        action: 'domain_unbind',
        actorUserId,
        result: 'success',
        metadata: { ...actorAuditMetadata(ctx), kind: input.kind },
      });
      return result;
    }),
});
