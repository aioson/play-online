import { createHmac } from 'node:crypto';

import { TRPCError } from '@trpc/server';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import type { CaddyRoute } from '../../src/caddy/index.js';
import { encryptDatabaseSecret } from '../../src/database-services/index.js';

const now = new Date('2026-06-03T00:00:00Z');
process.env.INTERNAL_API_SECRET = 'test-secret-for-managed-database-credentials';

function makeServicesStub(): AppServices {
  const postedRoutes: CaddyRoute[] = [];
  const webhookSecret = 'webhook-secret';
  const encryptedWebhookSecret = encryptDatabaseSecret(webhookSecret);
  const project = {
    id: 1n,
    slug: 'default',
    name: 'Default Project',
    description: null,
    status: 'active',
    defaultEnvironmentId: 10n,
    createdAt: now,
    updatedAt: now,
  };
  const environment = {
    id: 10n,
    projectId: 1n,
    slug: 'production',
    name: 'Production',
    kind: 'production',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  const service = {
    id: 20n,
    environmentId: 10n,
    slug: 'demo',
    name: 'Demo',
    type: 'application',
    runtime: 'pm2',
    status: 'draft',
    sourceKind: 'aioson_marketplace',
    appId: null,
    createdAt: now,
    updatedAt: now,
  };
  const dockerService = {
    ...service,
    id: 21n,
    slug: 'web',
    name: 'Web',
    runtime: 'docker',
    status: 'building',
    sourceKind: 'github',
  };
  const runningDockerService = {
    ...dockerService,
    status: 'running',
  };
  const databaseService = {
    ...service,
    id: 23n,
    slug: 'main-db',
    name: 'Main DB',
    type: 'database',
    runtime: 'docker',
    status: 'running',
    sourceKind: 'internal',
  };
  const databaseRecord = {
    id: 70n,
    serviceId: 23n,
    engine: 'postgres',
    databaseName: 'appdb',
    username: 'appuser',
    internalHostname: 'main-db.db.internal',
    internalPort: 5432,
    volumeName: 'aioson-db-main-db-data',
    containerRef: 'container-main-db',
    publicPort: null,
    createdAt: now,
    updatedAt: now,
  };
  const databaseRecordWithService = {
    ...databaseRecord,
    service: databaseService,
  };
  const backupJob = {
    id: 110n,
    databaseServiceId: 70n,
    status: 'running',
    artifactPath: null,
    errorMessage: null,
    startedAt: now,
    finishedAt: null,
  };
  const databaseBinding = {
    id: 80n,
    applicationServiceId: 21n,
    databaseServiceId: 23n,
    databaseRecordId: 70n,
    internalHostname: 'main-db.db.internal',
    envVarName: 'DATABASE_URL',
    createdAt: now,
  };
  const deploymentJob = {
    id: 30n,
    serviceId: 21n,
    status: 'running',
    trigger: 'manual',
    sourceKind: 'github',
    buildType: 'auto',
    branch: 'main',
    commitSha: 'abcdef1234567890',
    imageRef: null,
    containerRef: null,
    errorMessage: null,
    queuedAt: now,
    startedAt: now,
    finishedAt: null,
  };
  const succeededDeploymentJob = {
    ...deploymentJob,
    status: 'succeeded',
    imageRef: 'aioson-play/web:abcdef123456',
    containerRef: 'web-abcdef123456',
    finishedAt: now,
  };
  let lastCreatedDeploymentJob = deploymentJob;
  const domainBinding = {
    id: 90n,
    serviceId: 21n,
    hostname: 'web.example.com',
    caddyRouteId: 'play-online-web-route',
    targetHost: 'web-abcdef123456',
    targetPort: 3000,
    boundAt: now,
    removedAt: null,
    updatedAt: now,
    certificateState: {
      id: 91n,
      domainBindingId: 90n,
      status: 'pending',
      issuer: null,
      lastCheckedAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    },
  };
  const tx = {
    project: {
      create: vi.fn().mockResolvedValue({ ...project, defaultEnvironmentId: null }),
      update: vi.fn().mockResolvedValue(project),
    },
    environment: {
      create: vi.fn().mockResolvedValue(environment),
    },
  };

  return {
    prisma: {
      $transaction: vi.fn(async (cb: (txArg: typeof tx) => unknown) => cb(tx)),
      project: {
        findMany: vi.fn().mockResolvedValue([project]),
        findUnique: vi.fn().mockResolvedValue({ id: 1n }),
      },
      environment: {
        findUnique: vi.fn().mockResolvedValue({ id: 10n }),
        // Refoundation Phase 4: the internal anchor already exists in these tests.
        findFirst: vi.fn().mockResolvedValue({ id: 10n }),
        create: vi.fn().mockResolvedValue(environment),
      },
      service: {
        findMany: vi.fn().mockResolvedValue([service]),
        findUnique: vi
          .fn()
          .mockImplementation(({ where }: { where: { id: bigint } }) => {
            if (where.id === 21n) {
              return Promise.resolve({
                id: 21n,
                slug: 'web',
                name: 'Web',
                type: 'application',
                runtime: 'docker',
                status: 'running',
                sourceKind: 'github',
                appId: null,
                environmentId: 10n,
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
              });
            }
            if (where.id === 23n) {
              return Promise.resolve({
                id: 23n,
                type: 'database',
                environmentId: 10n,
                databaseService: databaseRecord,
              });
            }
            return Promise.resolve(null);
          }),
        create: vi.fn().mockImplementation(({ data }: { data: { type: string; sourceKind?: string; slug: string } }) => {
          if (data.type === 'database') return Promise.resolve({ ...databaseService, slug: data.slug, name: data.slug });
          if (data.sourceKind === 'github' || data.sourceKind === 'generic_git') {
            return Promise.resolve({ ...dockerService, slug: data.slug, sourceKind: data.sourceKind });
          }
          return Promise.resolve(service);
        }),
        update: vi.fn().mockResolvedValue(runningDockerService),
        // Refoundation Phase 4 (AC-refound-06): remover o banco de um app apaga
        // o service, e o cascade leva o DatabaseService junto.
        delete: vi.fn().mockResolvedValue(databaseService),
      },
      databaseService: {
        create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ ...databaseRecord, ...data, id: databaseRecord.id }),
        ),
        findUnique: vi.fn().mockResolvedValue(databaseRecordWithService),
        // Refoundation Phase 4: listByApp + loopback port allocation.
        findMany: vi.fn(async ({ where }: { where?: { appId?: bigint } } = {}) =>
          where?.appId === 7n ? [{ ...databaseRecord, appId: 7n, publicPort: 3500 }] : [],
        ),
      },
      app: {
        findUnique: vi.fn(async ({ where }: { where: { slug?: string } }) =>
          where.slug === 'demo-app' ? { id: 7n, slug: 'demo-app' } : null,
        ),
      },
      serviceNetworkBinding: {
        create: vi.fn().mockResolvedValue(databaseBinding),
      },
      gitRepositorySource: {
        create: vi.fn().mockResolvedValue({ id: 40n }),
      },
      buildConfig: {
        create: vi.fn().mockResolvedValue({ id: 50n }),
      },
      deploymentJob: {
        create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
          lastCreatedDeploymentJob = {
            ...deploymentJob,
            ...data,
            id: data.trigger === 'webhook' ? 32n : 30n,
            queuedAt: now,
            startedAt: data.startedAt instanceof Date ? data.startedAt : now,
            finishedAt: null,
            imageRef: null,
            containerRef: null,
            errorMessage: null,
          };
          return Promise.resolve(lastCreatedDeploymentJob);
        }),
        update: vi.fn().mockImplementation(({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) =>
          Promise.resolve({
            ...lastCreatedDeploymentJob,
            ...data,
            id: where.id,
          }),
        ),
        findMany: vi.fn().mockResolvedValue([succeededDeploymentJob]),
        findFirst: vi.fn().mockImplementation(({ where }: { where: { status?: string } }) => {
          if (where.status === 'running') return Promise.resolve(null);
          return Promise.resolve(succeededDeploymentJob);
        }),
      },
      deploymentLogLine: {
        create: vi.fn().mockResolvedValue({ id: 60n }),
      },
      domainBinding: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(domainBinding),
      },
      webhookEndpoint: {
        findUnique: vi.fn().mockResolvedValue({
          id: 100n,
          serviceId: 21n,
          secretEncrypted: encryptedWebhookSecret.secretEncrypted,
          secretIv: encryptedWebhookSecret.secretIv,
          secretAuthTag: encryptedWebhookSecret.secretAuthTag,
        }),
      },
      webhookEvent: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 101n }),
      },
      backupJob: {
        create: vi.fn().mockResolvedValue(backupJob),
        update: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({
            ...backupJob,
            ...data,
          }),
        ),
      },
    },
    audit: { log: vi.fn() },
    dockerRuntime: {
      check: vi.fn().mockResolvedValue({
        runtime: 'docker',
        status: 'healthy',
        version: '25.0.0',
        components: [],
      }),
    },
    dockerRunner: {
      run: vi.fn().mockResolvedValue({ stdout: 'container-main-db', stderr: '' }),
    },
    caddy: {
      admin: {
        postRoute: vi.fn().mockImplementation(async (route: CaddyRoute) => {
          postedRoutes.push(route);
          return { routeId: route['@id'] };
        }),
      },
      appDomainStore: {
        findActiveByHostname: vi.fn().mockResolvedValue(null),
      },
      hostnameLock: {
        withLock: vi.fn(async (_hostname: string, cb: () => unknown) => cb()),
      },
      proxy: null,
      certJobStore: null,
      certJobScheduler: null,
      certWatcher: null,
      __postedRoutes: postedRoutes,
    },
    installRoot: '/opt/aioson/play-online',
  } as unknown as AppServices;
}

function makeCtx(authenticated: boolean, services: AppServices = makeServicesStub()): Context {
  // SF-04: actor derivado do transporte — testes simulam o painel com sessão.
  return { services, auth: { authenticated }, actor: { kind: 'panel', userId: 'usr_1' } };
}

function makeCtxWithoutActor(services: AppServices = makeServicesStub()): Context {
  return { services, auth: { authenticated: true }, actor: { kind: 'panel' } };
}

describe('PaaS router auth gating', () => {
  it('rejects unauthenticated runtime, project and service calls', async () => {
    const caller = appRouter.createCaller(makeCtx(false));

    await expect(caller.runtimes.dockerHealth({})).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.projects.list()).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.services.listByEnvironment({ environmentId: '10' })).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.deployments.listByService({ serviceId: '20' })).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.databases.create({
      environmentId: '10',
      slug: 'main-db',
      name: 'Main DB',
      actorUserId: 'usr_1',
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
    })).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.databases.destructiveAction({
      databaseServiceId: '70',
      action: 'delete',
      confirmation: 'DELETE main-db',
      actorUserId: 'usr_1',
    })).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.databases.backup({
      databaseServiceId: '70',
      actorUserId: 'usr_1',
    })).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.domains.bindDocker({
      serviceId: '21',
      hostname: 'web.example.com',
      targetPort: 3000,
      actorUserId: 'usr_1',
    })).rejects.toBeInstanceOf(TRPCError);
  });
});

describe('runtimes router', () => {
  it('returns Docker runtime health through the service boundary (AC-dip-002, AC-dip-PM-02)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.runtimes.dockerHealth({});

    expect(result.status).toBe('healthy');
    expect(services.dockerRuntime.check).toHaveBeenCalledWith({
      networkName: 'aioson-play-online',
      volumeRoot: '/opt/aioson/play-online/docker-volumes',
      caddyAdminUrl: 'http://127.0.0.1:2019/config/',
    });
  });

  it('enableDocker creates or reuses the internal network and audits the action (AC-dip-PM-02)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.runtimes.enableDocker({ actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    expect(services.dockerRunner.run).toHaveBeenCalledWith(
      ['network', 'inspect', 'aioson-play-online'],
      { timeoutMs: 10_000 },
    );
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        appSlug: '__runtime__',
        action: 'docker_runtime_enable',
        actorUserId: 'usr_1',
        result: 'success',
      }),
    );
  });
});

describe('projects router', () => {
  it('creates a project with a production default environment (AC-dip-004, AC-dip-PM-03)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.projects.create({
      slug: 'bookstore',
      name: 'Bookstore',
      actorUserId: 'usr_1',
    });

    expect(result.id).toBe('1');
    expect(result.defaultEnvironmentId).toBe('10');
    expect(services.prisma.$transaction).toHaveBeenCalledOnce();
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        appSlug: '__paas__',
        action: 'paas_project_create',
        actorUserId: 'usr_1',
      }),
    );
  });

  it('rejects creating an environment for a missing project (AC-dip-004)', async () => {
    const services = makeServicesStub();
    (services.prisma.project.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.projects.createEnvironment({
        projectId: '999',
        actorUserId: 'usr_1',
        slug: 'production',
        name: 'Production',
        kind: 'production',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('services router', () => {
  it('rejects orphan service creation when the environment is missing (AC-dip-003, AC-dip-PM-03)', async () => {
    const services = makeServicesStub();
    (services.prisma.environment.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.services.create({
        environmentId: '999',
        slug: 'demo',
        name: 'Demo',
        type: 'application',
        runtime: 'pm2',
        actorUserId: 'usr_1',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('deployments router', () => {
  it('creates a GitHub Docker service and persists branch, commit, logs and runtime refs (AC-dip-006, AC-dip-011, AC-dip-PM-04)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.deployments.createFromGitHub({
      environmentId: '10',
      slug: 'web',
      name: 'Web',
      actorUserId: 'usr_1',
      repositoryOwner: 'aioson',
      repositoryName: 'web',
      branch: 'main',
      commitSha: 'abcdef1234567890',
      buildType: 'auto',
      dockerfilePath: 'Dockerfile',
    });

    expect(result.service.runtime).toBe('docker');
    expect(result.deployment.branch).toBe('main');
    expect(result.deployment.commitSha).toBe('abcdef1234567890');
    expect(result.deployment.imageRef).toBe('aioson-play/web:abcdef123456');
    expect(result.deployment.containerRef).toBe('web-abcdef123456');
    expect(services.prisma.gitRepositorySource.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          repositoryUrl: 'https://github.com/aioson/web.git',
          sourceKind: 'github',
          lastCommitSha: 'abcdef1234567890',
        }),
      }),
    );
    expect(services.prisma.deploymentLogLine.create).toHaveBeenCalled();
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'paas_deployment_create',
        actorUserId: 'usr_1',
        result: 'success',
      }),
    );
  });

  it('creates a generic Git service with Dockerfile fallback without GitHub APIs (AC-dip-007, AC-dip-008, AC-dip-PM-04)', async () => {
    const services = makeServicesStub();
    (services.prisma.service.create as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 22n,
      environmentId: 10n,
      slug: 'api',
      name: 'API',
      type: 'application',
      runtime: 'docker',
      status: 'building',
      sourceKind: 'generic_git',
      appId: null,
      createdAt: now,
      updatedAt: now,
    });
    (services.prisma.service.update as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 22n,
      environmentId: 10n,
      slug: 'api',
      name: 'API',
      type: 'application',
      runtime: 'docker',
      status: 'running',
      sourceKind: 'generic_git',
      appId: null,
      createdAt: now,
      updatedAt: now,
    });
    (services.prisma.deploymentJob.create as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 31n,
      serviceId: 22n,
      status: 'running',
      trigger: 'manual',
      sourceKind: 'generic_git',
      buildType: 'dockerfile',
      branch: 'main',
      commitSha: '1234567890abcdef',
      imageRef: null,
      containerRef: null,
      errorMessage: null,
      queuedAt: now,
      startedAt: now,
      finishedAt: null,
    });
    (services.prisma.deploymentJob.update as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 31n,
      serviceId: 22n,
      status: 'succeeded',
      trigger: 'manual',
      sourceKind: 'generic_git',
      buildType: 'dockerfile',
      branch: 'main',
      commitSha: '1234567890abcdef',
      imageRef: 'aioson-play/api:1234567890ab',
      containerRef: 'api-1234567890ab',
      errorMessage: null,
      queuedAt: now,
      startedAt: now,
      finishedAt: now,
    });
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.deployments.createFromGenericGit({
      environmentId: '10',
      slug: 'api',
      name: 'API',
      actorUserId: 'usr_1',
      repositoryUrl: 'https://git.example.com/team/api.git',
      branch: 'main',
      commitSha: '1234567890abcdef',
      buildType: 'dockerfile',
      dockerfilePath: 'Dockerfile',
    });

    expect(result.deployment.sourceKind).toBe('generic_git');
    expect(result.deployment.buildType).toBe('dockerfile');
    expect(services.prisma.gitRepositorySource.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          repositoryUrl: 'https://git.example.com/team/api.git',
          repositoryOwner: null,
          repositoryName: null,
        }),
      }),
    );
  });

  it.each([
    'https://localhost/repo.git',
    'https://127.0.0.1/repo.git',
    'https://10.0.0.5/team/repo.git',
    'https://172.16.0.5/team/repo.git',
    'https://192.168.1.10/team/repo.git',
    'https://169.254.169.254/latest/meta-data/repo.git',
    'ssh://git@127.0.0.1/repo.git',
    'ssh://git@10.0.0.5/team/repo.git',
    'git@localhost:repo.git',
    'git@192.168.1.10:team/repo.git',
  ])('rejects generic Git URLs pointing to blocked hosts (AC-dip-007): %s', async (repositoryUrl) => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.deployments.createFromGenericGit({
        environmentId: '10',
        slug: 'bad',
        name: 'Bad',
        actorUserId: 'usr_1',
        repositoryUrl,
        branch: 'main',
        commitSha: '1234567890abcdef',
        buildType: 'dockerfile',
        dockerfilePath: 'Dockerfile',
      }),
    ).rejects.toThrow('repositoryUrl host is not allowed');
  });

  it.each([
    'https://token:secret@git.example.com/team/private.git',
    'https://token@git.example.com/team/private.git',
    'ssh://git:secret@git.example.com/team/private.git',
  ])('rejects generic Git URLs with embedded credentials (AC-dip-007): %s', async (repositoryUrl) => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.deployments.createFromGenericGit({
        environmentId: '10',
        slug: 'bad',
        name: 'Bad',
        actorUserId: 'usr_1',
        repositoryUrl,
        branch: 'main',
        commitSha: '1234567890abcdef',
        buildType: 'dockerfile',
        dockerfilePath: 'Dockerfile',
      }),
    ).rejects.toThrow('repositoryUrl must not contain credentials');

    expect(services.prisma.gitRepositorySource.create).not.toHaveBeenCalled();
  });

  it('rejects unsigned or invalid webhook deploy requests before queueing (AC-dip-012, AC-dip-PM-05)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.deployments.triggerWebhook({
        serviceId: '21',
        deliveryId: 'delivery-1',
        signature: 'sha256=bad',
        body: JSON.stringify({ commitSha: 'abcdef1234567890' }),
        actorUserId: 'usr_1',
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

    expect(services.prisma.webhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serviceId: 21n,
        deliveryId: 'delivery-1',
        status: 'rejected',
        errorMessage: 'invalid webhook signature',
      }),
    });
    expect(services.prisma.deploymentJob.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate webhook delivery before creating another deployment job (AC-dip-012)', async () => {
    const services = makeServicesStub();
    (services.prisma.webhookEvent.findFirst as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 101n,
      status: 'queued',
    });
    const body = JSON.stringify({ commitSha: 'feedface1234567' });
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.deployments.triggerWebhook({
        serviceId: '21',
        deliveryId: 'delivery-2',
        signature: signWebhook(body, 'webhook-secret'),
        body,
        actorUserId: 'usr_1',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    expect(services.prisma.webhookEvent.findFirst).toHaveBeenCalledWith({
      where: { webhookEndpointId: 100n, deliveryId: 'delivery-2' },
      select: { id: true, status: true },
    });
    expect(services.prisma.webhookEvent.create).not.toHaveBeenCalled();
    expect(services.prisma.deploymentJob.create).not.toHaveBeenCalled();
  });

  it('accepts a signed webhook deploy and queues a service redeploy (AC-dip-012)', async () => {
    const services = makeServicesStub();
    const body = JSON.stringify({ commitSha: 'feedface1234567' });
    const signature = signWebhook(body, 'webhook-secret');
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.deployments.triggerWebhook({
      serviceId: '21',
      deliveryId: 'delivery-2',
      signature,
      body,
      actorUserId: 'usr_1',
    });

    expect(result.deployment.trigger).toBe('webhook');
    expect(result.deployment.commitSha).toBe('feedface1234567');
    expect(services.prisma.deploymentJob.findFirst).toHaveBeenCalledWith({
      where: { serviceId: 21n, status: 'running' },
      select: { id: true },
    });
    expect(services.prisma.deploymentJob.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          serviceId: 21n,
          trigger: 'webhook',
          commitSha: 'feedface1234567',
        }),
      }),
    );
    expect(services.prisma.webhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serviceId: 21n,
        deliveryId: 'delivery-2',
        status: 'accepted',
      }),
    });
    expect(services.prisma.webhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serviceId: 21n,
        deliveryId: 'delivery-2:queued',
        status: 'queued',
      }),
    });
  });

  it('prevents per-service deploy concurrency for webhook deploys (AC-dip-013)', async () => {
    const services = makeServicesStub();
    (services.prisma.deploymentJob.findFirst as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ id: 999n });
    const body = JSON.stringify({ commitSha: 'feedface1234567' });
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.deployments.triggerWebhook({
        serviceId: '21',
        deliveryId: 'delivery-3',
        signature: signWebhook(body, 'webhook-secret'),
        body,
        actorUserId: 'usr_1',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('keeps the previous healthy service state when a webhook deploy fails (AC-dip-014, AC-dip-PM-05)', async () => {
    const services = makeServicesStub();
    (services.dockerRunner.run as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('docker build failed'));
    (services.prisma.deploymentJob.update as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 32n,
      serviceId: 21n,
      status: 'failed',
      trigger: 'webhook',
      sourceKind: 'github',
      buildType: 'auto',
      branch: 'main',
      commitSha: 'feedface1234567',
      imageRef: null,
      containerRef: null,
      errorMessage: 'docker build failed',
      queuedAt: now,
      startedAt: now,
      finishedAt: now,
    });
    const body = JSON.stringify({ commitSha: 'feedface1234567' });
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.deployments.triggerWebhook({
      serviceId: '21',
      deliveryId: 'delivery-4',
      signature: signWebhook(body, 'webhook-secret'),
      body,
      actorUserId: 'usr_1',
    });

    expect(result.deployment.status).toBe('failed');
    expect(services.prisma.service.update).toHaveBeenNthCalledWith(1, {
      where: { id: 21n },
      data: { status: 'building' },
    });
    expect(services.prisma.service.update).toHaveBeenNthCalledWith(2, {
      where: { id: 21n },
      data: { status: 'running' },
    });
  });
});

function signWebhook(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

describe('databases router', () => {
  it('creates a managed Postgres database with encrypted credentials and persistent volume (AC-dip-016, AC-dip-PM-06)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.create({
      environmentId: '10',
      slug: 'main-db',
      name: 'Main DB',
      actorUserId: 'usr_1',
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
    });

    expect(result.database.engine).toBe('postgres');
    expect(result.database.volumeName).toBe('aioson-db-main-db-data');
    expect(result.database.publicPort).toBeNull();
    expect(services.dockerRunner.run).toHaveBeenCalledWith(['volume', 'create', 'aioson-db-main-db-data'], {
      timeoutMs: 30_000,
    });
    expect(services.dockerRunner.run).toHaveBeenCalledWith(
      expect.arrayContaining([
        'run',
        '-d',
        '--network',
        'aioson-play-online',
        '--network-alias',
        'main-db.db.internal',
        'postgres:16-alpine',
      ]),
      { timeoutMs: 60_000 },
    );
    const runArgs = (services.dockerRunner.run as ReturnType<typeof vi.fn>).mock.calls[1][0] as string[];
    expect(runArgs).not.toContain('-p');
    expect(services.prisma.databaseService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          publicPort: null,
          credentials: {
            create: expect.objectContaining({
              secretName: 'DATABASE_PASSWORD',
              secretEncrypted: expect.any(String),
              secretIv: expect.any(String),
              secretAuthTag: expect.any(String),
            }),
          },
        }),
      }),
    );
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'paas_database_create',
        actorUserId: 'usr_1',
        result: 'success',
      }),
    );
  });

  it('creates a managed MariaDB database without public port exposure (AC-dip-017, AC-dip-018)', async () => {
    const services = makeServicesStub();
    (services.prisma.service.create as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 24n,
      environmentId: 10n,
      slug: 'mysql-db',
      name: 'MySQL DB',
      type: 'database',
      runtime: 'docker',
      status: 'running',
      sourceKind: 'internal',
      appId: null,
      createdAt: now,
      updatedAt: now,
    });
    (services.prisma.databaseService.create as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 71n,
      serviceId: 24n,
      engine: 'mariadb',
      databaseName: 'appdb',
      username: 'appuser',
      internalHostname: 'mysql-db.db.internal',
      internalPort: 3306,
      volumeName: 'aioson-db-mysql-db-data',
      containerRef: 'container-mysql-db',
      publicPort: null,
      createdAt: now,
      updatedAt: now,
    });
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.create({
      environmentId: '10',
      slug: 'mysql-db',
      name: 'MySQL DB',
      actorUserId: 'usr_1',
      engine: 'mariadb',
      databaseName: 'appdb',
      username: 'appuser',
    });

    expect(result.database.engine).toBe('mariadb');
    expect(result.database.internalPort).toBe(3306);
    expect(result.database.publicPort).toBeNull();
    const runArgs = (services.dockerRunner.run as ReturnType<typeof vi.fn>).mock.calls[1][0] as string[];
    expect(runArgs).not.toContain('-p');
    expect(runArgs).toContain('mariadb:11');
  });

  it('binds an application service to a managed database through internal hostname (AC-dip-019)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.connectApplication({
      applicationServiceId: '21',
      databaseServiceId: '23',
      actorUserId: 'usr_1',
    });

    expect(result.internalHostname).toBe('main-db.db.internal');
    expect(result.envVarName).toBe('DATABASE_URL');
    expect(services.prisma.serviceNetworkBinding.create).toHaveBeenCalledWith({
      data: {
        applicationServiceId: 21n,
        databaseServiceId: 23n,
        databaseRecordId: 70n,
        internalHostname: 'main-db.db.internal',
        envVarName: 'DATABASE_URL',
      },
    });
  });

  it('rejects destructive database actions without the exact confirmation phrase and audits the attempt (AC-dip-025, AC-dip-PM-08)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.databases.destructiveAction({
        databaseServiceId: '70',
        action: 'delete',
        confirmation: 'delete main-db',
        actorUserId: 'usr_1',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(services.dockerRunner.run).not.toHaveBeenCalledWith(['rm', '-f', 'container-main-db'], expect.anything());
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'paas_database_destructive_action',
        actorUserId: 'usr_1',
        result: 'fail',
        errorMessage: "confirmation must be 'DELETE main-db'",
      }),
    );
  });

  it('executes a confirmed destructive database delete and writes audit log (AC-dip-025)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.destructiveAction({
      databaseServiceId: '70',
      action: 'delete',
      confirmation: 'DELETE main-db',
      actorUserId: 'usr_1',
    });

    expect(result).toEqual({ ok: true, status: 'archived' });
    expect(services.dockerRunner.run).toHaveBeenCalledWith(['rm', '-f', 'container-main-db'], { timeoutMs: 60_000 });
    expect(services.dockerRunner.run).toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-main-db-data'], { timeoutMs: 60_000 });
    expect(services.prisma.service.update).toHaveBeenCalledWith({
      where: { id: 23n },
      data: { status: 'archived' },
    });
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'paas_database_destructive_action',
        actorUserId: 'usr_1',
        result: 'success',
      }),
    );
  });

  it('creates a visible manual database backup job result (AC-dip-024, AC-dip-PM-08)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.backup({
      databaseServiceId: '70',
      actorUserId: 'usr_1',
    });

    expect(result.status).toBe('succeeded');
    expect(result.artifactPath).toContain('/opt/aioson/play-online/backups/main-db-110.sql');
    expect(services.prisma.backupJob.create).toHaveBeenCalledWith({
      data: {
        databaseServiceId: 70n,
        status: 'running',
      },
    });
    expect(services.dockerRunner.run).toHaveBeenCalledWith(
      ['exec', 'container-main-db', 'sh', '-lc', 'pg_dump appdb > /opt/aioson/play-online/backups/main-db-110.sql'],
      { timeoutMs: 15 * 60_000 },
    );
    expect(services.prisma.backupJob.update).toHaveBeenCalledWith({
      where: { id: 110n },
      data: expect.objectContaining({
        status: 'succeeded',
        artifactPath: '/opt/aioson/play-online/backups/main-db-110.sql',
        finishedAt: expect.any(Date),
      }),
    });
  });

  it('keeps a visible failed backup job result when Docker backup fails (AC-dip-024)', async () => {
    const services = makeServicesStub();
    (services.dockerRunner.run as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('backup failed'));
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.backup({
      databaseServiceId: '70',
      actorUserId: 'usr_1',
    });

    expect(result.status).toBe('failed');
    expect(result.errorMessage).toBe('backup failed');
    expect(services.prisma.backupJob.update).toHaveBeenCalledWith({
      where: { id: 110n },
      data: expect.objectContaining({
        status: 'failed',
        errorMessage: 'backup failed',
        finishedAt: expect.any(Date),
      }),
    });
  });
});

describe('domains router', () => {
  it('binds a Docker application domain through Caddy and exposes pending certificate state (AC-dip-021, AC-dip-PM-07)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.domains.bindDocker({
      serviceId: '21',
      hostname: 'Web.Example.COM',
      targetPort: 3000,
      actorUserId: 'usr_1',
    });

    expect(result.hostname).toBe('web.example.com');
    expect(result.targetHost).toBe('web-abcdef123456');
    expect(result.targetPort).toBe(3000);
    expect(result.certificateStatus).toBe('pending');
    expect(services.caddy?.appDomainStore.findActiveByHostname).toHaveBeenCalledWith('web.example.com');
    expect(services.prisma.domainBinding.findFirst).toHaveBeenCalledWith({
      where: { hostname: 'web.example.com', removedAt: null },
      select: { id: true },
    });
    expect(services.caddy?.admin.postRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        match: [{ host: ['web.example.com'] }],
        handle: expect.arrayContaining([
          expect.objectContaining({
            handler: 'reverse_proxy',
            upstreams: [{ dial: 'web-abcdef123456:3000' }],
          }),
        ]),
      }),
    );
    expect(services.prisma.domainBinding.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          serviceId: 21n,
          hostname: 'web.example.com',
          targetHost: 'web-abcdef123456',
          targetPort: 3000,
          certificateState: { create: { status: 'pending' } },
        }),
      }),
    );
  });

  it('rejects a Docker domain when the hostname is already active for a legacy app (AC-dip-021)', async () => {
    const services = makeServicesStub();
    (services.caddy!.appDomainStore.findActiveByHostname as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 1n,
      appId: 1n,
    });
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.domains.bindDocker({
        serviceId: '21',
        hostname: 'web.example.com',
        targetPort: 3000,
        actorUserId: 'usr_1',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('does not persist a domain binding when the Caddy route post fails (AC-dip-023)', async () => {
    const services = makeServicesStub();
    (services.caddy!.admin.postRoute as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('caddy admin unreachable'),
    );
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.domains.bindDocker({
        serviceId: '21',
        hostname: 'web.example.com',
        targetPort: 3000,
        actorUserId: 'usr_1',
      }),
    ).rejects.toThrow();

    expect(services.prisma.domainBinding.create).not.toHaveBeenCalled();
  });
});

describe('SF-04 actor provenance', () => {
  it('rejects PaaS mutations without transport actor attribution (SF-04)', async () => {
    const caller = appRouter.createCaller(makeCtxWithoutActor());

    await expect(
      caller.projects.create({ slug: 'no-actor', name: 'No Actor' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      caller.runtimes.enableDocker({ networkName: 'aioson-play-online' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('audits the transport actor and ignores forged body actorUserId (SF-04)', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await caller.projects.create({
      slug: 'provenance',
      name: 'Provenance',
      // Forja: campo extra no body não existe mais no schema e é descartado.
      ...({ actorUserId: 'usr_forged' } as Record<string, unknown>),
    });

    const audit = services.audit.log as ReturnType<typeof vi.fn>;
    const event = audit.mock.calls.at(-1)?.[0];
    expect(event.actorUserId).toBe('usr_1');
    expect(event.metadata.actor_kind).toBe('panel');
    expect(event.metadata.actor_transport).toBe('http');
  });
});

describe('managed databases for apps (Refoundation Phase 4)', () => {
  it('AC-refound-06: createForApp returns the credential once and a loopback connection string', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.createForApp({
      appSlug: 'demo-app',
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
    });

    expect(result.appSlug).toBe('demo-app');
    expect(result.envVarName).toBe('DATABASE_URL');
    expect(result.password).toBeTruthy();
    // RULE-refound-05: never a public address.
    expect(result.connectionString.startsWith('postgresql://')).toBe(true);
    expect(result.connectionString).toContain('@127.0.0.1:');
    expect(result.connectionString).not.toContain('0.0.0.0');
    expect(result.connectionString).toContain(encodeURIComponent(result.password));
    // The listing DTO never carries the secret back.
    expect(JSON.stringify(result.database)).not.toContain(result.password);

    const audit = (services.audit.log as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];
    expect(audit.action).toBe('paas_database_create');
    expect(audit.metadata.scope).toBe('app');
    expect(audit.appSlug).toBe('demo-app');
  });

  it('AC-refound-06: an unknown app is rejected before any Docker work', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(
      caller.databases.createForApp({
        appSlug: 'ghost-app',
        engine: 'postgres',
        databaseName: 'appdb',
        username: 'appuser',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    expect(services.dockerRunner.run).not.toHaveBeenCalled();
  });

  it('AC-refound-06: listByApp returns the app databases without any credential', async () => {
    const caller = appRouter.createCaller(makeCtx(true));

    const rows = await caller.databases.listByApp({ appSlug: 'demo-app' });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ engine: 'postgres', publicPort: 3500 });
    expect(JSON.stringify(rows)).not.toContain('password');
    expect(JSON.stringify(rows)).not.toContain('secret');
  });

  it('AC-refound-06: listByApp rejects an unknown app', async () => {
    const caller = appRouter.createCaller(makeCtx(true));

    await expect(caller.databases.listByApp({ appSlug: 'ghost-app' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('AC-refound-06: removing an app database deletes the record, so the app can create another one', async () => {
    const services = makeServicesStub();
    // Um banco criado por createForApp: tem appId e porta loopback publicada.
    (services.prisma.databaseService.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 70n,
      serviceId: 23n,
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
      internalHostname: 'main-db.db.internal',
      internalPort: 5432,
      volumeName: 'aioson-db-main-db-data',
      containerRef: 'container-main-db',
      publicPort: 3500,
      appId: 7n,
      service: { id: 23n, slug: 'main-db', status: 'running' },
    });
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.databases.destructiveAction({
      databaseServiceId: '70',
      action: 'delete',
      confirmation: 'DELETE main-db',
      actorUserId: 'usr_1',
    });

    expect(result).toEqual({ ok: true, status: 'archived' });
    expect(services.dockerRunner.run).toHaveBeenCalledWith(['rm', '-f', 'container-main-db'], { timeoutMs: 60_000 });
    expect(services.dockerRunner.run).toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-main-db-data'], { timeoutMs: 60_000 });
    // O container e o volume já não existem: manter a linha faria o detalhe do
    // app listar um banco fantasma, prenderia a porta 3500 e ocuparia o slug
    // `main-db`, bloqueando qualquer criação seguinte.
    expect(services.prisma.service.delete).toHaveBeenCalledWith({ where: { id: 23n } });
    expect(services.prisma.service.update).not.toHaveBeenCalled();

    const audit = (services.audit.log as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];
    expect(audit.metadata.recordRemoved).toBe(true);
    expect(audit.metadata.appId).toBe('7');
  });

  it('AC-refound-06: a PaaS database without an app keeps the archive semantics', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await caller.databases.destructiveAction({
      databaseServiceId: '70',
      action: 'delete',
      confirmation: 'DELETE main-db',
      actorUserId: 'usr_1',
    });

    expect(services.prisma.service.delete).not.toHaveBeenCalled();
    expect(services.prisma.service.update).toHaveBeenCalledWith({
      where: { id: 23n },
      data: { status: 'archived' },
    });
  });

  it('AC-refound-06: both procedures reject unauthenticated callers', async () => {
    const caller = appRouter.createCaller(makeCtx(false));

    await expect(
      caller.databases.createForApp({
        appSlug: 'demo-app',
        engine: 'postgres',
        databaseName: 'appdb',
        username: 'appuser',
      }),
    ).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.databases.listByApp({ appSlug: 'demo-app' })).rejects.toBeInstanceOf(TRPCError);
  });
});
