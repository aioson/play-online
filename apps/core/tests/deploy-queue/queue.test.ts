import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

import type { DockerCommandRunner } from '../../src/docker/index.js';
import { DeploymentConcurrencyError, DeploymentQueue } from '../../src/deploy-queue/queue.js';

type ServiceStatus =
  | 'draft'
  | 'queued'
  | 'building'
  | 'running'
  | 'stopped'
  | 'failed'
  | 'degraded'
  | 'archived';

interface ServiceRow {
  id: bigint;
  environmentId: bigint;
  slug: string;
  name: string;
  type: 'application';
  runtime: 'docker';
  status: ServiceStatus;
  sourceKind: 'github' | 'generic_git';
  appId: bigint | null;
  createdAt: Date;
  updatedAt: Date;
  gitSource?: GitSourceRow | null;
  buildConfig?: BuildConfigRow | null;
}

interface GitSourceRow {
  serviceId: bigint;
  sourceKind: 'github' | 'generic_git';
  repositoryUrl: string;
  repositoryOwner: string | null;
  repositoryName: string | null;
  branch: string;
  lastCommitSha: string;
}

interface BuildConfigRow {
  serviceId: bigint;
  buildType: 'auto' | 'dockerfile';
  dockerfilePath: string;
}

interface DeploymentJobRow {
  id: bigint;
  serviceId: bigint;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled';
  trigger: 'manual' | 'webhook' | 'retry';
  sourceKind: 'github' | 'generic_git';
  buildType: 'auto' | 'dockerfile';
  branch: string;
  commitSha: string;
  imageRef: string | null;
  containerRef: string | null;
  errorMessage: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
}

interface DeploymentLogLine {
  deploymentJobId: bigint;
  sequence: number;
  stream: 'system' | 'stdout' | 'stderr';
  message: string;
}

function makeService(overrides: Partial<ServiceRow> = {}): ServiceRow {
  const now = new Date('2026-06-04T00:00:00Z');
  return {
    id: 1n,
    environmentId: 10n,
    slug: 'demo',
    name: 'Demo',
    type: 'application',
    runtime: 'docker',
    status: 'running',
    sourceKind: 'github',
    appId: null,
    createdAt: now,
    updatedAt: now,
    gitSource: {
      serviceId: 1n,
      sourceKind: 'github',
      repositoryUrl: 'https://github.com/acme/demo.git',
      repositoryOwner: 'acme',
      repositoryName: 'demo',
      branch: 'main',
      lastCommitSha: '1111111111111111',
    },
    buildConfig: {
      serviceId: 1n,
      buildType: 'auto',
      dockerfilePath: 'Dockerfile',
    },
    ...overrides,
  };
}

function makeFakePrisma(seed: {
  service?: ServiceRow | null;
  runningJob?: { id: bigint } | null;
}) {
  const state = {
    service: seed.service ?? makeService(),
    jobs: [] as DeploymentJobRow[],
    logs: [] as DeploymentLogLine[],
    nextJobId: 1n,
  };

  const prisma = {
    deploymentJob: {
      findFirst: vi.fn(async () => seed.runningJob ?? null),
      create: vi.fn(async ({ data }: { data: Omit<DeploymentJobRow, 'id' | 'imageRef' | 'containerRef' | 'errorMessage' | 'finishedAt'> }) => {
        const row: DeploymentJobRow = {
          id: state.nextJobId++,
          imageRef: null,
          containerRef: null,
          errorMessage: null,
          finishedAt: null,
          ...data,
        };
        state.jobs.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<DeploymentJobRow> }) => {
        const row = state.jobs.find((job) => job.id === where.id);
        if (!row) throw new Error(`job ${where.id.toString()} not found`);
        Object.assign(row, data);
        return row;
      }),
    },
    service: {
      findUnique: vi.fn(async () => state.service),
      update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<ServiceRow> }) => {
        if (!state.service || state.service.id !== where.id) throw new Error('service not found');
        state.service = { ...state.service, ...data, updatedAt: new Date() };
        return state.service;
      }),
    },
    deploymentLogLine: {
      create: vi.fn(async ({ data }: { data: DeploymentLogLine }) => {
        state.logs.push(data);
        return data;
      }),
    },
  };

  return { prisma: prisma as unknown as PrismaClient, state, mocks: prisma };
}

function makeDockerRunner(opts: { fail?: boolean; stdout?: string; stderr?: string; errorMessage?: string } = {}): DockerCommandRunner {
  return {
    run: vi.fn(async () => {
      if (opts.fail) throw new Error(opts.errorMessage ?? 'docker build failed');
      return {
        stdout: opts.stdout ?? 'image built',
        stderr: opts.stderr ?? 'build warning',
      };
    }),
  };
}

describe('DeploymentQueue.runExistingService', () => {
  it('rejects concurrent deployments before mutating service state (AC-dip-013, AC-dip-PM-05)', async () => {
    const { prisma, state, mocks } = makeFakePrisma({
      service: makeService({ status: 'running' }),
      runningJob: { id: 99n },
    });
    const queue = new DeploymentQueue(prisma, makeDockerRunner());

    await expect(
      queue.runExistingService({
        serviceId: 1n,
        actorUserId: 'usr_owner',
        trigger: 'webhook',
        commitSha: 'abcdef1234567890',
      }),
    ).rejects.toBeInstanceOf(DeploymentConcurrencyError);

    expect(mocks.service.findUnique).not.toHaveBeenCalled();
    expect(mocks.service.update).not.toHaveBeenCalled();
    expect(state.jobs).toHaveLength(0);
    expect(state.service?.status).toBe('running');
  });

  it('creates a deployment job, runs the build plan and marks service running on success (AC-dip-010, AC-dip-011)', async () => {
    const { prisma, state } = makeFakePrisma({
      service: makeService({ status: 'stopped' }),
      runningJob: null,
    });
    const docker = makeDockerRunner();
    const queue = new DeploymentQueue(prisma, docker);

    const result = await queue.runExistingService({
      serviceId: 1n,
      actorUserId: 'usr_owner',
      trigger: 'webhook',
      commitSha: 'abcdef1234567890',
    });

    expect(result?.service.status).toBe('running');
    expect(result?.deployment).toMatchObject({
      status: 'succeeded',
      trigger: 'webhook',
      commitSha: 'abcdef1234567890',
      imageRef: 'aioson-play/demo:abcdef123456',
      containerRef: 'demo-abcdef123456',
    });
    expect(docker.run).toHaveBeenCalledWith(
      ['build', '-t', 'aioson-play/demo:abcdef123456', '.'],
      { timeoutMs: 15 * 60_000 },
    );
    expect(state.logs.map((line) => `${line.sequence}:${line.stream}`)).toEqual([
      '1:system',
      '2:stdout',
      '3:stderr',
      '4:system',
    ]);
  });

  it('redacts repository credentials and command output before persisting logs (AC-dip-010, AC-dip-PM-05)', async () => {
    const { prisma, state } = makeFakePrisma({
      service: makeService({
        gitSource: {
          serviceId: 1n,
          sourceKind: 'github',
          repositoryUrl: 'https://ghp_abcdefghijklmnopqrstuvwxyz@github.com/acme/demo.git',
          repositoryOwner: 'acme',
          repositoryName: 'demo',
          branch: 'main',
          lastCommitSha: '1111111111111111',
        },
      }),
      runningJob: null,
    });
    const queue = new DeploymentQueue(
      prisma,
      makeDockerRunner({
        stdout: 'build output token=ghp_abcdefghijklmnopqrstuvwxyz',
        stderr: 'DATABASE_URL=mysql://user:pass@db.internal/app',
      }),
    );

    await queue.runExistingService({
      serviceId: 1n,
      actorUserId: 'usr_owner',
      trigger: 'webhook',
      commitSha: 'abcdef1234567890',
    });

    const messages = state.logs.map((line) => line.message).join('\n');
    expect(messages).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz');
    expect(messages).not.toContain('user:pass');
    expect(messages).toContain('https://[redacted]@github.com/acme/demo.git');
    expect(messages).toContain('token=[redacted]');
    expect(messages).toContain('mysql://[redacted]@db.internal/app');
  });

  it('marks the job failed and restores the previous service status when build fails (AC-dip-014)', async () => {
    const { prisma, state } = makeFakePrisma({
      service: makeService({ status: 'degraded' }),
      runningJob: null,
    });
    const queue = new DeploymentQueue(prisma, makeDockerRunner({ fail: true }));

    const result = await queue.runExistingService({
      serviceId: 1n,
      actorUserId: 'usr_owner',
      trigger: 'retry',
      commitSha: 'abcdef1234567890',
    });

    expect(result?.service.status).toBe('degraded');
    expect(result?.deployment).toMatchObject({
      status: 'failed',
      trigger: 'retry',
      errorMessage: 'docker build failed',
    });
    expect(state.logs).toContainEqual(
      expect.objectContaining({
        stream: 'stderr',
        message: 'docker build failed',
      }),
    );
  });

  it('redacts failed deployment error messages stored on the job and in stderr logs (AC-dip-010)', async () => {
    const { prisma, state } = makeFakePrisma({
      service: makeService({ status: 'degraded' }),
      runningJob: null,
    });
    const queue = new DeploymentQueue(
      prisma,
      makeDockerRunner({
        fail: true,
        errorMessage: 'docker login failed password=super-secret-token',
      }),
    );

    const result = await queue.runExistingService({
      serviceId: 1n,
      actorUserId: 'usr_owner',
      trigger: 'retry',
      commitSha: 'abcdef1234567890',
    });

    expect(result?.deployment.errorMessage).toBe('docker login failed password=[redacted]');
    expect(state.logs).toContainEqual(
      expect.objectContaining({
        stream: 'stderr',
        message: 'docker login failed password=[redacted]',
      }),
    );
  });

  it('returns null for services without Git source or build config', async () => {
    const { prisma, state } = makeFakePrisma({
      service: makeService({ gitSource: null }),
      runningJob: null,
    });
    const queue = new DeploymentQueue(prisma, makeDockerRunner());

    const result = await queue.runExistingService({
      serviceId: 1n,
      actorUserId: 'usr_owner',
      trigger: 'webhook',
      commitSha: 'abcdef1234567890',
    });

    expect(result).toBeNull();
    expect(state.jobs).toHaveLength(0);
    expect(state.logs).toHaveLength(0);
  });
});
