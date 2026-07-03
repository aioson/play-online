import { TRPCError } from '@trpc/server';
import { createEnvironmentInputSchema, createProjectInputSchema } from '@aioson-play-online/shared';

import { ProjectRepository, ProjectService } from '../../projects/index.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

export const projectsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return new ProjectService(new ProjectRepository(ctx.services.prisma)).list();
  }),

  create: protectedProcedure.input(createProjectInputSchema).mutation(async ({ ctx, input }) => {
    const actorUserId = requireActorUserId(ctx);
    const project = await new ProjectService(new ProjectRepository(ctx.services.prisma)).create(input);
    ctx.services.audit.log({
      appSlug: '__paas__',
      action: 'paas_project_create',
      actorUserId,
      result: 'success',
      metadata: { ...actorAuditMetadata(ctx), projectId: project.id, slug: project.slug },
    });
    return project;
  }),

  createEnvironment: protectedProcedure
    .input(createEnvironmentInputSchema)
    .mutation(async ({ ctx, input }) => {
      const actorUserId = requireActorUserId(ctx);
      const environment = await new ProjectService(
        new ProjectRepository(ctx.services.prisma),
      ).createEnvironment({
        projectId: BigInt(input.projectId),
        slug: input.slug,
        name: input.name,
        kind: input.kind,
      });
      if (!environment) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: `project '${input.projectId}' not found`,
        });
      }
      ctx.services.audit.log({
        appSlug: '__paas__',
        action: 'paas_project_create',
        actorUserId,
        result: 'success',
        metadata: {
          ...actorAuditMetadata(ctx),
          projectId: input.projectId,
          environmentId: environment.id,
          environmentSlug: environment.slug,
        },
      });
      return environment;
    }),
});
