import { TRPCError } from '@trpc/server';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';

const now = new Date('2026-06-17T00:00:00Z');

function makeCtx(services: Partial<AppServices>): Context {
  return {
    auth: { authenticated: true },
    services: services as AppServices,
    // SF-04: actor derivado do transporte — testes simulam o painel com sessão.
    actor: { kind: 'panel', userId: 'usr_1' },
  };
}

function makeAudit() {
  return { log: vi.fn() };
}

function makeDockerRunner(outputs: Array<{ stdout: string; stderr?: string }> = []) {
  const run = vi.fn(async () => {
    return outputs.shift() ?? { stdout: '', stderr: '' };
  });
  return { run };
}

describe('PaaS Gate D corrections', () => {
  it('queues a retry only for a failed deployment job (AC-dip-015)', async () => {
    const dockerRunner = makeDockerRunner([
      { stdout: 'built image', stderr: '' },
      { stdout: 'container started', stderr: '' },
    ]);
    const audit = makeAudit();
    const deploymentJob = {
      id: 30n,
      serviceId: 21n,
      status: 'failed',
      trigger: 'manual',
      sourceKind: 'github',
      buildType: 'auto',
      branch: 'main',
      commitSha: 'abcdef1234567890',
      imageRef: null,
      containerRef: null,
      errorMessage: 'build failed',
      queuedAt: now,
      startedAt: now,
      finishedAt: now,
      service: { id: 21n, slug: 'web' },
    };
    const service = {
      id: 21n,
      environmentId: 10n,
      slug: 'web',
      name: 'Web',
      type: 'application',
      runtime: 'docker',
      status: 'failed',
      sourceKind: 'github',
      appId: null,
      createdAt: now,
      updatedAt: now,
      gitSource: {
        id: 40n,
        serviceId: 21n,
        sourceKind: 'github',
        repositoryUrl: 'https://github.com/aioson/web.git',
        repositoryOwner: 'aioson',
        repositoryName: 'web',
        branch: 'main',
        lastCommitSha: 'abcdef1234567890',
        createdAt: now,
        updatedAt: now,
      },
      buildConfig: {
        id: 50n,
        serviceId: 21n,
        buildType: 'auto',
        dockerfilePath: 'Dockerfile',
        buildCommand: null,
        startCommand: null,
        outputDirectory: null,
        createdAt: now,
        updatedAt: now,
      },
    };
    const succeededJob = {
      ...deploymentJob,
      id: 31n,
      status: 'succeeded',
      trigger: 'retry',
      imageRef: 'aioson-play/web:abcdef123456',
      containerRef: 'web-abcdef123456',
    };
    const services = {
      dockerRunner,
      audit,
      prisma: {
        deploymentJob: {
          findUnique: vi.fn().mockResolvedValue(deploymentJob),
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ ...deploymentJob, id: 31n, status: 'running', trigger: 'retry' }),
          update: vi.fn().mockResolvedValue(succeededJob),
        },
        deploymentLogLine: {
          create: vi.fn().mockResolvedValue({ id: 1n }),
        },
        service: {
          findUnique: vi.fn().mockResolvedValue(service),
          update: vi.fn().mockResolvedValue({ ...service, status: 'running' }),
        },
      },
    };

    const caller = appRouter.createCaller(makeCtx(services));
    const result = await caller.deployments.retryFailed({ deploymentJobId: '30', actorUserId: 'usr_1' });

    expect(result.deployment.trigger).toBe('retry');
    expect(services.prisma.deploymentJob.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ trigger: 'retry', commitSha: 'abcdef1234567890' }) }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'paas_deployment_create',
        actorUserId: 'usr_1',
        result: 'success',
        metadata: expect.objectContaining({ trigger: 'retry', retriedDeploymentJobId: '30' }),
      }),
    );
  });

  it('rejects retry for a deployment that is not failed (AC-dip-015)', async () => {
    const services = {
      dockerRunner: makeDockerRunner(),
      audit: makeAudit(),
      prisma: {
        deploymentJob: {
          findUnique: vi.fn().mockResolvedValue({
            id: 30n,
            serviceId: 21n,
            status: 'succeeded',
            commitSha: 'abcdef1234567890',
            service: { id: 21n, slug: 'web' },
          }),
        },
      },
    };

    const caller = appRouter.createCaller(makeCtx(services));

    await expect(caller.deployments.retryFailed({ deploymentJobId: '30', actorUserId: 'usr_1' })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });
  });

  it('reads bounded database logs and redacts secret-like values (AC-dip-020)', async () => {
    const dockerRunner = makeDockerRunner([
      {
        stdout: 'ready password=super-secret\nconnected',
        stderr: 'token=ghp_12345678901234567890',
      },
    ]);
    const services = {
      dockerRunner,
      audit: makeAudit(),
      prisma: {
        databaseService: {
          findUnique: vi.fn().mockResolvedValue({
            id: 70n,
            serviceId: 23n,
            containerRef: 'container-main-db',
            service: { id: 23n, slug: 'main-db' },
          }),
        },
      },
    };

    const caller = appRouter.createCaller(makeCtx(services));
    const result = await caller.databases.logs({ databaseServiceId: '70', tail: 50 });

    expect(dockerRunner.run).toHaveBeenCalledWith(['logs', '--tail', '50', 'container-main-db'], { timeoutMs: 30_000 });
    expect(result.lines.map((line) => line.message).join('\n')).not.toContain('super-secret');
    expect(result.lines.map((line) => line.message).join('\n')).not.toContain('ghp_12345678901234567890');
    expect(result.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stream: 'stdout', message: 'ready password=[redacted]' }),
        expect.objectContaining({ stream: 'stderr', message: 'token=[redacted]' }),
      ]),
    );
  });

  it('returns not found for missing database logs target (AC-dip-020)', async () => {
    const services = {
      dockerRunner: makeDockerRunner(),
      audit: makeAudit(),
      prisma: {
        databaseService: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      },
    };

    const caller = appRouter.createCaller(makeCtx(services));

    await expect(caller.databases.logs({ databaseServiceId: '999' })).rejects.toBeInstanceOf(TRPCError);
  });

  it('previews cleanup impact without deleting active database volumes (AC-dip-026, AC-dip-PM-08)', async () => {
    const dockerRunner = makeDockerRunner([
      { stdout: 'aioson-db-main-db-data\naioson-db-old-data\nunrelated-volume', stderr: '' },
    ]);
    const services = {
      dockerRunner,
      audit: makeAudit(),
      prisma: {
        databaseService: {
          findMany: vi.fn().mockResolvedValue([
            { id: 70n, volumeName: 'aioson-db-main-db-data', service: { slug: 'main-db', status: 'running' } },
          ]),
        },
      },
    };

    const caller = appRouter.createCaller(makeCtx(services));
    const result = await caller.databases.cleanupVolumes({ actorUserId: 'usr_1', dryRun: true });

    expect(result.dryRun).toBe(true);
    expect(result.protectedVolumes).toEqual([
      expect.objectContaining({ volumeName: 'aioson-db-main-db-data', reason: 'active_database_service' }),
    ]);
    expect(result.removableVolumes).toEqual([expect.objectContaining({ volumeName: 'aioson-db-old-data' })]);
    expect(dockerRunner.run).not.toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-main-db-data'], expect.anything());
  });

  it('executes cleanup only for removable volumes and audits active-volume protection (AC-dip-027)', async () => {
    const dockerRunner = makeDockerRunner([
      { stdout: 'aioson-db-main-db-data\naioson-db-old-data', stderr: '' },
      { stdout: 'aioson-db-old-data', stderr: '' },
    ]);
    const audit = makeAudit();
    const services = {
      dockerRunner,
      audit,
      prisma: {
        databaseService: {
          findMany: vi.fn().mockResolvedValue([
            { id: 70n, volumeName: 'aioson-db-main-db-data', service: { slug: 'main-db', status: 'running' } },
          ]),
        },
      },
    };

    const caller = appRouter.createCaller(makeCtx(services));
    const result = await caller.databases.cleanupVolumes({ actorUserId: 'usr_1', dryRun: false });

    expect(result.removedVolumes).toEqual([expect.objectContaining({ volumeName: 'aioson-db-old-data' })]);
    expect(dockerRunner.run).toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-old-data'], { timeoutMs: 60_000 });
    expect(dockerRunner.run).not.toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-main-db-data'], expect.anything());
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'paas_database_destructive_action',
        result: 'success',
        metadata: expect.objectContaining({
          dryRun: false,
          protectedVolumeCount: 1,
          removedVolumeCount: 1,
        }),
      }),
    );
  });

  it('surfaces disk and container resource warnings (AC-dip-028, AC-dip-PM-08)', async () => {
    const dockerRunner = makeDockerRunner([
      { stdout: '{"Type":"Images","Size":"60GB"}\n{"Type":"Local Volumes","Size":"5GB"}', stderr: '' },
      { stdout: '{"Name":"web","CPUPerc":"91.5%","MemPerc":"82.0%"}', stderr: '' },
    ]);
    const services = {
      dockerRunner,
      audit: makeAudit(),
      prisma: {},
    };

    const caller = appRouter.createCaller(makeCtx(services));
    const result = await caller.runtimes.resourceSnapshot({
      dockerDiskUsageWarningBytes: 50 * 1024 * 1024 * 1024,
      containerCpuWarningPercent: 90,
      containerMemoryWarningPercent: 80,
    });

    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'disk', subject: 'docker' }),
        expect.objectContaining({ kind: 'cpu', subject: 'web' }),
        expect.objectContaining({ kind: 'memory', subject: 'web' }),
      ]),
    );
  });
});
