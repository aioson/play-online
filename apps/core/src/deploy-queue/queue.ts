import type { PrismaClient } from '@prisma/client';

import { createBuildPlan } from '../builders/index.js';
import type { DockerCommandRunner } from '../docker/index.js';
import type { GitRepositorySourceInput } from '../git-sources/index.js';
import { DeploymentLogWriter, redactDeploymentLogMessage } from './log-writer.js';

export interface CreateDeploymentInput {
  environmentId: bigint;
  slug: string;
  name: string;
  actorUserId: string;
  gitSource: GitRepositorySourceInput;
  buildType: 'auto' | 'dockerfile';
  dockerfilePath: string;
}

export interface RunExistingDeploymentInput {
  serviceId: bigint;
  actorUserId: string;
  trigger: 'webhook' | 'retry';
  commitSha: string;
}

export class DeploymentConcurrencyError extends Error {
  constructor(serviceId: bigint) {
    super(`deployment already running for service '${serviceId.toString()}'`);
    this.name = 'DeploymentConcurrencyError';
  }
}

export class DeploymentQueue {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly dockerRunner: DockerCommandRunner,
  ) {}

  async createAndRun(input: CreateDeploymentInput) {
    const environment = await this.prisma.environment.findUnique({
      where: { id: input.environmentId },
      select: { id: true },
    });
    if (!environment) return null;

    const buildPlan = createBuildPlan({
      serviceSlug: input.slug,
      commitSha: input.gitSource.commitSha,
      buildType: input.buildType,
      dockerfilePath: input.dockerfilePath,
    });

    const service = await this.prisma.service.create({
      data: {
        environmentId: input.environmentId,
        slug: input.slug,
        name: input.name,
        type: 'application',
        runtime: 'docker',
        status: 'building',
        sourceKind: input.gitSource.sourceKind,
      },
    });

    await this.prisma.gitRepositorySource.create({
      data: {
        serviceId: service.id,
        sourceKind: input.gitSource.sourceKind,
        repositoryUrl: input.gitSource.repositoryUrl,
        repositoryOwner: input.gitSource.repositoryOwner,
        repositoryName: input.gitSource.repositoryName,
        branch: input.gitSource.branch,
        lastCommitSha: input.gitSource.commitSha,
      },
    });

    await this.prisma.buildConfig.create({
      data: {
        serviceId: service.id,
        buildType: input.buildType,
        dockerfilePath: input.dockerfilePath,
      },
    });

    const job = await this.prisma.deploymentJob.create({
      data: {
        serviceId: service.id,
        status: 'running',
        trigger: 'manual',
        sourceKind: input.gitSource.sourceKind,
        buildType: input.buildType,
        branch: input.gitSource.branch,
        commitSha: input.gitSource.commitSha,
        startedAt: new Date(),
      },
    });

    const logs = new DeploymentLogWriter(job.id, {
      create: (data) => this.prisma.deploymentLogLine.create({ data }),
    });
    await logs.system(`deploy started for ${input.gitSource.repositoryUrl}`);

    try {
      for (const command of buildPlan.commands) {
        const result = await this.dockerRunner.run(command, { timeoutMs: 15 * 60_000 });
        if (result.stdout.trim()) await logs.stdout(result.stdout.trim());
        if (result.stderr.trim()) await logs.stderr(result.stderr.trim());
      }

      const containerRef = `${input.slug}-${input.gitSource.commitSha.slice(0, 12)}`;
      const finishedJob = await this.prisma.deploymentJob.update({
        where: { id: job.id },
        data: {
          status: 'succeeded',
          imageRef: buildPlan.imageRef,
          containerRef,
          finishedAt: new Date(),
        },
      });
      const updatedService = await this.prisma.service.update({
        where: { id: service.id },
        data: { status: 'running' },
      });
      await logs.system(`deploy succeeded with image ${buildPlan.imageRef}`);
      return { service: updatedService, deployment: finishedJob };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const safeMessage = redactDeploymentLogMessage(message);
      const failedJob = await this.prisma.deploymentJob.update({
        where: { id: job.id },
        data: {
          status: 'failed',
          errorMessage: safeMessage,
          finishedAt: new Date(),
        },
      });
      const failedService = await this.prisma.service.update({
        where: { id: service.id },
        data: { status: 'failed' },
      });
      await logs.stderr(safeMessage);
      return { service: failedService, deployment: failedJob };
    }
  }

  async runExistingService(input: RunExistingDeploymentInput) {
    const existingJob = await this.prisma.deploymentJob.findFirst({
      where: { serviceId: input.serviceId, status: 'running' },
      select: { id: true },
    });
    if (existingJob) throw new DeploymentConcurrencyError(input.serviceId);

    const service = await this.prisma.service.findUnique({
      where: { id: input.serviceId },
      include: { gitSource: true, buildConfig: true },
    });
    if (!service || !service.gitSource || !service.buildConfig) return null;

    const previousStatus = service.status;
    const buildPlan = createBuildPlan({
      serviceSlug: service.slug,
      commitSha: input.commitSha,
      buildType: service.buildConfig.buildType,
      dockerfilePath: service.buildConfig.dockerfilePath,
    });

    await this.prisma.service.update({
      where: { id: service.id },
      data: { status: 'building' },
    });

    const job = await this.prisma.deploymentJob.create({
      data: {
        serviceId: service.id,
        status: 'running',
        trigger: input.trigger,
        sourceKind: service.gitSource.sourceKind,
        buildType: service.buildConfig.buildType,
        branch: service.gitSource.branch,
        commitSha: input.commitSha,
        startedAt: new Date(),
      },
    });

    const logs = new DeploymentLogWriter(job.id, {
      create: (data) => this.prisma.deploymentLogLine.create({ data }),
    });
    await logs.system(`deploy ${input.trigger} started for ${service.gitSource.repositoryUrl}`);

    try {
      for (const command of buildPlan.commands) {
        const result = await this.dockerRunner.run(command, { timeoutMs: 15 * 60_000 });
        if (result.stdout.trim()) await logs.stdout(result.stdout.trim());
        if (result.stderr.trim()) await logs.stderr(result.stderr.trim());
      }

      const containerRef = `${service.slug}-${input.commitSha.slice(0, 12)}`;
      const finishedJob = await this.prisma.deploymentJob.update({
        where: { id: job.id },
        data: {
          status: 'succeeded',
          imageRef: buildPlan.imageRef,
          containerRef,
          finishedAt: new Date(),
        },
      });
      const updatedService = await this.prisma.service.update({
        where: { id: service.id },
        data: { status: 'running' },
      });
      await logs.system(`deploy succeeded with image ${buildPlan.imageRef}`);
      return { service: updatedService, deployment: finishedJob };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const safeMessage = redactDeploymentLogMessage(message);
      const failedJob = await this.prisma.deploymentJob.update({
        where: { id: job.id },
        data: {
          status: 'failed',
          errorMessage: safeMessage,
          finishedAt: new Date(),
        },
      });
      const restoredService = await this.prisma.service.update({
        where: { id: service.id },
        data: { status: previousStatus },
      });
      await logs.stderr(safeMessage);
      return { service: restoredService, deployment: failedJob };
    }
  }
}
