import { TRPCError } from '@trpc/server';
import {
  createGenericGitDeploymentInputSchema,
  createGitHubDeploymentInputSchema,
  retryFailedDeploymentInputSchema,
  triggerWebhookDeploymentInputSchema,
  type CreateDeploymentServiceDto,
  type PaasDeploymentJobDto,
  type PaasServiceDto,
} from '@aioson-play-online/shared';
import { z } from 'zod';

import { DeploymentConcurrencyError, DeploymentQueue } from '../../deploy-queue/index.js';
import { verifyWebhookSignature } from '../../deploy-queue/webhook-auth.js';
import { createGenericGitSource, createGitHubSource } from '../../git-sources/index.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

export const deploymentsRouter = router({
  createFromGitHub: protectedProcedure
    .input(createGitHubDeploymentInputSchema)
    .mutation(async ({ ctx, input }): Promise<CreateDeploymentServiceDto> => {
      const actorUserId = requireActorUserId(ctx);
      const result = await new DeploymentQueue(ctx.services.prisma, ctx.services.dockerRunner).createAndRun({
        environmentId: BigInt(input.environmentId),
        slug: input.slug,
        name: input.name,
        actorUserId,
        gitSource: createGitHubSource(input),
        buildType: input.buildType,
        dockerfilePath: input.dockerfilePath,
      });
      if (!result) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: `environment '${input.environmentId}' not found`,
        });
      }
      ctx.services.audit.log({
        appSlug: result.service.slug,
        action: 'paas_deployment_create',
        actorUserId,
        result: result.deployment.status === 'succeeded' ? 'success' : 'fail',
        metadata: {
          ...actorAuditMetadata(ctx),
          serviceId: result.service.id.toString(),
          deploymentJobId: result.deployment.id.toString(),
          sourceKind: result.deployment.sourceKind,
          commitSha: result.deployment.commitSha,
        },
      });
      return serializeCreateResult(result);
    }),

  createFromGenericGit: protectedProcedure
    .input(createGenericGitDeploymentInputSchema)
    .mutation(async ({ ctx, input }): Promise<CreateDeploymentServiceDto> => {
      const actorUserId = requireActorUserId(ctx);
      const result = await new DeploymentQueue(ctx.services.prisma, ctx.services.dockerRunner).createAndRun({
        environmentId: BigInt(input.environmentId),
        slug: input.slug,
        name: input.name,
        actorUserId,
        gitSource: createGenericGitSource(input),
        buildType: input.buildType,
        dockerfilePath: input.dockerfilePath,
      });
      if (!result) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: `environment '${input.environmentId}' not found`,
        });
      }
      ctx.services.audit.log({
        appSlug: result.service.slug,
        action: 'paas_deployment_create',
        actorUserId,
        result: result.deployment.status === 'succeeded' ? 'success' : 'fail',
        metadata: {
          ...actorAuditMetadata(ctx),
          serviceId: result.service.id.toString(),
          deploymentJobId: result.deployment.id.toString(),
          sourceKind: result.deployment.sourceKind,
          commitSha: result.deployment.commitSha,
        },
      });
      return serializeCreateResult(result);
    }),

  triggerWebhook: protectedProcedure
    .input(triggerWebhookDeploymentInputSchema)
    .mutation(async ({ ctx, input }): Promise<CreateDeploymentServiceDto> => {
      const endpoint = await ctx.services.prisma.webhookEndpoint.findUnique({
        where: { serviceId: BigInt(input.serviceId) },
        select: {
          id: true,
          serviceId: true,
          secretEncrypted: true,
          secretIv: true,
          secretAuthTag: true,
        },
      });
      if (!endpoint) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `webhook endpoint for service '${input.serviceId}' not found` });
      }

      const existingDelivery = await ctx.services.prisma.webhookEvent.findFirst({
        where: { webhookEndpointId: endpoint.id, deliveryId: input.deliveryId },
        select: { id: true, status: true },
      });
      if (existingDelivery) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: `webhook delivery '${input.deliveryId}' already processed`,
        });
      }

      const validSignature = verifyWebhookSignature({
        body: input.body,
        signature: input.signature,
        secret: endpoint,
      });
      if (!validSignature) {
        await ctx.services.prisma.webhookEvent.create({
          data: {
            webhookEndpointId: endpoint.id,
            serviceId: endpoint.serviceId,
            deliveryId: input.deliveryId,
            status: 'rejected',
            errorMessage: 'invalid webhook signature',
          },
        });
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'invalid webhook signature' });
      }

      const payload = parseWebhookBody(input.body);
      await ctx.services.prisma.webhookEvent.create({
        data: {
          webhookEndpointId: endpoint.id,
          serviceId: endpoint.serviceId,
          deliveryId: input.deliveryId,
          status: 'accepted',
        },
      });

      let result: Awaited<ReturnType<DeploymentQueue['runExistingService']>>;
      try {
        result = await new DeploymentQueue(ctx.services.prisma, ctx.services.dockerRunner).runExistingService({
          serviceId: endpoint.serviceId,
          // SF-04: o ator de um deploy por webhook é o próprio webhook validado
          // por HMAC — nunca um usuário atribuído pelo body do provider.
          actorUserId: `webhook:${endpoint.id.toString()}`,
          trigger: 'webhook',
          commitSha: payload.commitSha,
        });
      } catch (err) {
        if (err instanceof DeploymentConcurrencyError) {
          throw new TRPCError({ code: 'CONFLICT', message: err.message });
        }
        throw err;
      }
      if (!result) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `service '${input.serviceId}' cannot be deployed from webhook` });
      }

      await ctx.services.prisma.webhookEvent.create({
        data: {
          webhookEndpointId: endpoint.id,
          serviceId: endpoint.serviceId,
          deliveryId: `${input.deliveryId}:queued`,
          status: 'queued',
        },
      });
      ctx.services.audit.log({
        appSlug: result.service.slug,
        action: 'paas_webhook_deploy',
        actorUserId: `webhook:${endpoint.id.toString()}`,
        result: result.deployment.status === 'succeeded' ? 'success' : 'fail',
        metadata: {
          actor_kind: 'webhook',
          actor_transport: 'http',
          serviceId: result.service.id.toString(),
          deploymentJobId: result.deployment.id.toString(),
          commitSha: result.deployment.commitSha,
          deliveryId: input.deliveryId,
        },
      });
      return serializeCreateResult(result);
    }),

  retryFailed: protectedProcedure
    .input(retryFailedDeploymentInputSchema)
    .mutation(async ({ ctx, input }): Promise<CreateDeploymentServiceDto> => {
      const actorUserId = requireActorUserId(ctx);
      const failedDeployment = await ctx.services.prisma.deploymentJob.findUnique({
        where: { id: BigInt(input.deploymentJobId) },
        include: { service: { select: { id: true, slug: true } } },
      });
      if (!failedDeployment) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `deployment job '${input.deploymentJobId}' not found` });
      }
      if (failedDeployment.status !== 'failed') {
        ctx.services.audit.log({
          appSlug: failedDeployment.service.slug,
          action: 'paas_deployment_create',
          actorUserId,
          result: 'fail',
          errorMessage: 'only failed deployments can be retried',
          metadata: {
            serviceId: failedDeployment.serviceId.toString(),
            deploymentJobId: failedDeployment.id.toString(),
            status: failedDeployment.status,
            trigger: 'retry',
          },
        });
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'only failed deployments can be retried' });
      }

      let result: Awaited<ReturnType<DeploymentQueue['runExistingService']>>;
      try {
        result = await new DeploymentQueue(ctx.services.prisma, ctx.services.dockerRunner).runExistingService({
          serviceId: failedDeployment.serviceId,
          actorUserId,
          trigger: 'retry',
          commitSha: failedDeployment.commitSha,
        });
      } catch (err) {
        if (err instanceof DeploymentConcurrencyError) {
          throw new TRPCError({ code: 'CONFLICT', message: err.message });
        }
        throw err;
      }
      if (!result) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: `deployment job '${input.deploymentJobId}' cannot be retried`,
        });
      }

      ctx.services.audit.log({
        appSlug: result.service.slug,
        action: 'paas_deployment_create',
        actorUserId,
        result: result.deployment.status === 'succeeded' ? 'success' : 'fail',
        metadata: {
          ...actorAuditMetadata(ctx),
          serviceId: result.service.id.toString(),
          deploymentJobId: result.deployment.id.toString(),
          retriedDeploymentJobId: failedDeployment.id.toString(),
          sourceKind: result.deployment.sourceKind,
          commitSha: result.deployment.commitSha,
          trigger: 'retry',
        },
      });
      return serializeCreateResult(result);
    }),

  listByService: protectedProcedure
    .input(z.object({ serviceId: z.string().regex(/^\d+$/), limit: z.number().min(1).max(50).default(20) }))
    .query(async ({ ctx, input }): Promise<PaasDeploymentJobDto[]> => {
      const rows = await ctx.services.prisma.deploymentJob.findMany({
        where: { serviceId: BigInt(input.serviceId) },
        orderBy: { queuedAt: 'desc' },
        take: input.limit,
      });
      return rows.map(serializeDeployment);
    }),
});

function parseWebhookBody(body: string): { commitSha: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'webhook body must be valid JSON' });
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('commitSha' in parsed) ||
    typeof (parsed as { commitSha: unknown }).commitSha !== 'string' ||
    !/^[a-f0-9]{7,40}$/i.test((parsed as { commitSha: string }).commitSha)
  ) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'webhook body must include commitSha' });
  }
  return { commitSha: (parsed as { commitSha: string }).commitSha };
}

function serializeCreateResult(result: {
  service: Parameters<typeof serializeService>[0];
  deployment: Parameters<typeof serializeDeployment>[0];
}): CreateDeploymentServiceDto {
  return {
    service: serializeService(result.service),
    deployment: serializeDeployment(result.deployment),
  };
}

function serializeService(row: {
  id: bigint;
  environmentId: bigint;
  slug: string;
  name: string;
  type: 'application' | 'database' | 'internal';
  runtime: 'pm2' | 'docker' | 'external';
  status: 'draft' | 'queued' | 'building' | 'running' | 'stopped' | 'failed' | 'degraded' | 'archived';
  sourceKind: 'aioson_marketplace' | 'github' | 'generic_git' | 'dockerfile' | 'internal' | null;
  appId: bigint | null;
  createdAt: Date;
  updatedAt: Date;
}): PaasServiceDto {
  return {
    id: row.id.toString(),
    environmentId: row.environmentId.toString(),
    slug: row.slug,
    name: row.name,
    type: row.type,
    runtime: row.runtime,
    status: row.status,
    sourceKind: row.sourceKind,
    appId: row.appId?.toString() ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeDeployment(row: {
  id: bigint;
  serviceId: bigint;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled';
  trigger: 'manual' | 'webhook' | 'retry';
  sourceKind: 'aioson_marketplace' | 'github' | 'generic_git' | 'dockerfile' | 'internal';
  buildType: 'auto' | 'dockerfile';
  branch: string;
  commitSha: string;
  imageRef: string | null;
  containerRef: string | null;
  errorMessage: string | null;
  queuedAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}): PaasDeploymentJobDto {
  return {
    id: row.id.toString(),
    serviceId: row.serviceId.toString(),
    status: row.status,
    trigger: row.trigger,
    sourceKind: serializeGitSourceKind(row.sourceKind),
    buildType: row.buildType,
    branch: row.branch,
    commitSha: row.commitSha,
    imageRef: row.imageRef,
    containerRef: row.containerRef,
    errorMessage: row.errorMessage,
    queuedAt: row.queuedAt,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}

function serializeGitSourceKind(
  sourceKind: 'aioson_marketplace' | 'github' | 'generic_git' | 'dockerfile' | 'internal',
): 'github' | 'generic_git' {
  if (sourceKind === 'github' || sourceKind === 'generic_git') return sourceKind;
  throw new Error(`deployment source '${sourceKind}' is not a Git source`);
}
