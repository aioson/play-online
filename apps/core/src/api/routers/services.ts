import { TRPCError } from '@trpc/server';
import { createServiceInputSchema } from '@aioson-play-online/shared';
import { z } from 'zod';

import { PaasServiceService, ServiceRepository } from '../../services/index.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

export const servicesRouter = router({
  listByEnvironment: protectedProcedure
    .input(z.object({ environmentId: z.string().regex(/^\d+$/) }))
    .query(async ({ ctx, input }) => {
      return new PaasServiceService(new ServiceRepository(ctx.services.prisma)).listByEnvironment(
        BigInt(input.environmentId),
      );
    }),

  create: protectedProcedure.input(createServiceInputSchema).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    const service = await new PaasServiceService(new ServiceRepository(ctx.services.prisma)).create({
      environmentId: BigInt(input.environmentId),
      slug: input.slug,
      name: input.name,
      type: input.type,
      runtime: input.runtime,
      status: input.status,
      ...(input.sourceKind !== undefined ? { sourceKind: input.sourceKind } : {}),
      ...(input.appId !== undefined ? { appId: BigInt(input.appId) } : {}),
    });
    if (!service) {
      throw new TRPCError({
        code: 'NOT_FOUND',
        message: `environment '${input.environmentId}' not found`,
      });
    }
    ctx.services.audit.log({
      appSlug: service.slug,
      action: 'paas_service_create',
      actorUserId,
      result: 'success',
      metadata: {
        ...actorAuditMetadata(ctx),
        serviceId: service.id,
        environmentId: service.environmentId,
        type: service.type,
        runtime: service.runtime,
      },
    });
    return service;
  }),
});
