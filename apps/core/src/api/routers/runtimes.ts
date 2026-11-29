import { TRPCError } from '@trpc/server';
import {
  dockerRuntimeHealthInputSchema,
  resourceSnapshotInputSchema,
  type PaasResourceSnapshotDto,
} from '@aioson-play-online/shared';
import { z } from 'zod';

import { ensureDockerNetwork } from '../../docker/network.js';
import { DockerResourceSnapshotReader } from '../../maintenance/resource-snapshot.js';
import { AppIsolationService } from '../../app-runtime/migration-service.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

const enableInput = z.object({
  networkName: z.string().min(1).max(128).default('aioson-play-online'),
});

export const runtimesRouter = router({
  isolationStatus: protectedProcedure.query(({ ctx }) => new AppIsolationService(ctx.services).status()),
  isolationResume: protectedProcedure.mutation(async ({ ctx }) => {
    const result = await new AppIsolationService(ctx.services).resume();
    if (result.ready) await ctx.services.resurrect.resurrect({ actorUserId: requireActorUserId(ctx) });
    return result;
  }),
  dockerHealth: protectedProcedure
    .input(dockerRuntimeHealthInputSchema)
    .query(async ({ ctx, input }) => {
      return ctx.services.dockerRuntime.check({
        networkName: input.networkName,
        volumeRoot: input.volumeRoot,
        // Caddy's local admin is a private Unix socket. The authenticated
        // installation health probe checks it through the normal admin client.
        caddyAdminUrl: undefined,
      });
    }),

  resourceSnapshot: protectedProcedure
    .input(resourceSnapshotInputSchema)
    .query(async ({ ctx, input }): Promise<PaasResourceSnapshotDto> => {
      return new DockerResourceSnapshotReader(ctx.services.dockerRunner).read(input);
    }),

  enableDocker: protectedProcedure.input(enableInput).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    const result = await ensureDockerNetwork(ctx.services.dockerRunner, input.networkName);
    if (!result.ok) {
      ctx.services.audit.log({
        appSlug: '__runtime__',
        action: 'docker_runtime_enable',
        actorUserId,
        result: 'fail',
        errorMessage: result.detail,
        metadata: { ...actorAuditMetadata(ctx), runtime: 'docker', networkName: input.networkName },
      });
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: `Docker network could not be enabled: ${result.detail}`,
      });
    }

    ctx.services.audit.log({
      appSlug: '__runtime__',
      action: 'docker_runtime_enable',
      actorUserId,
      result: 'success',
      metadata: { ...actorAuditMetadata(ctx), runtime: 'docker', networkName: input.networkName, created: result.created },
    });

    return { ok: true as const, networkName: input.networkName, created: result.created };
  }),
});
