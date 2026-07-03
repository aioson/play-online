import type { PrismaClient } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  decryptDatabaseSecret,
  encryptDatabaseSecret,
  generateDatabasePassword,
  ManagedDatabaseProvisioner,
} from '../../src/database-services/index.js';
import type { DockerCommandRunner } from '../../src/docker/index.js';

const now = new Date('2026-06-04T00:00:00Z');

function makeDockerRunner(): DockerCommandRunner {
  return {
    run: vi.fn(async (args: string[]) => {
      if (args[0] === 'run') return { stdout: 'container-ref-from-docker\n', stderr: '' };
      return { stdout: '', stderr: '' };
    }),
  };
}

function makePrismaStub(opts: { environmentExists?: boolean } = {}) {
  const environmentExists = opts.environmentExists ?? true;
  const service = {
    id: 20n,
    environmentId: 10n,
    slug: 'main-db',
    name: 'Main DB',
    type: 'database',
    runtime: 'docker',
    status: 'running',
    sourceKind: 'internal',
    createdAt: now,
    updatedAt: now,
  };
  const database = {
    id: 30n,
    serviceId: 20n,
    engine: 'postgres',
    databaseName: 'appdb',
    username: 'appuser',
    internalHostname: 'main-db.db.internal',
    internalPort: 5432,
    volumeName: 'aioson-db-main-db-data',
    containerRef: 'container-ref-from-docker',
    publicPort: null,
    createdAt: now,
    updatedAt: now,
  };

  return {
    environment: {
      findUnique: vi.fn().mockResolvedValue(environmentExists ? { id: 10n } : null),
    },
    service: {
      create: vi.fn().mockResolvedValue(service),
      findUnique: vi.fn(async ({ where }: { where: { id: bigint } }) => {
        if (where.id === 21n) return { id: 21n, type: 'application', environmentId: 10n };
        if (where.id === 22n) return { id: 22n, type: 'application', environmentId: 999n };
        if (where.id === 20n) return { id: 20n, type: 'database', environmentId: 10n, databaseService: database };
        if (where.id === 99n) return { id: 99n, type: 'database', environmentId: 10n, databaseService: null };
        return null;
      }),
    },
    databaseService: {
      create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({
          ...database,
          ...data,
          id: 30n,
          createdAt: now,
          updatedAt: now,
        }),
      ),
    },
    serviceNetworkBinding: {
      create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 40n, ...data, createdAt: now }),
      ),
    },
  } as unknown as PrismaClient;
}

describe('managed database secret crypto', () => {
  beforeEach(() => {
    process.env.INTERNAL_API_SECRET = 'test-root-secret-for-managed-databases';
  });

  it('encrypts credentials at rest and decrypts only with the same root secret', () => {
    const encrypted = encryptDatabaseSecret('database-password');

    expect(encrypted.secretEncrypted).not.toContain('database-password');
    expect(decryptDatabaseSecret(encrypted)).toBe('database-password');
    expect(() => decryptDatabaseSecret(encrypted, 'different-root-secret')).toThrow();
  });

  it('requires a configured root secret and generates non-reused passwords', () => {
    const previous = process.env.INTERNAL_API_SECRET;
    delete process.env.INTERNAL_API_SECRET;

    expect(() => encryptDatabaseSecret('secret')).toThrow('INTERNAL_API_SECRET is required');
    expect(generateDatabasePassword()).not.toBe(generateDatabasePassword());

    process.env.INTERNAL_API_SECRET = previous;
  });
});

describe('ManagedDatabaseProvisioner', () => {
  beforeEach(() => {
    process.env.INTERNAL_API_SECRET = 'test-root-secret-for-managed-databases';
  });

  it('does not touch Docker when the target environment is missing', async () => {
    const prisma = makePrismaStub({ environmentExists: false });
    const dockerRunner = makeDockerRunner();

    const result = await new ManagedDatabaseProvisioner(prisma, dockerRunner).create({
      environmentId: 404n,
      slug: 'main-db',
      name: 'Main DB',
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
    });

    expect(result).toBeNull();
    expect(dockerRunner.run).not.toHaveBeenCalled();
    expect(prisma.service.create).not.toHaveBeenCalled();
  });

  it('creates Postgres on the internal Docker network with encrypted credentials and no public port (AC-dip-016, AC-dip-018)', async () => {
    const prisma = makePrismaStub();
    const dockerRunner = makeDockerRunner();

    const result = await new ManagedDatabaseProvisioner(prisma, dockerRunner).create({
      environmentId: 10n,
      slug: 'main-db',
      name: 'Main DB',
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
    });

    expect(result?.database.publicPort).toBeNull();
    expect(dockerRunner.run).toHaveBeenNthCalledWith(1, ['volume', 'create', 'aioson-db-main-db-data'], {
      timeoutMs: 30_000,
    });

    const runArgs = vi.mocked(dockerRunner.run).mock.calls[1]![0];
    expect(runArgs).toEqual(
      expect.arrayContaining([
        'run',
        '-d',
        '--name',
        'aioson-db-main-db',
        '--network',
        'aioson-play-online',
        '--network-alias',
        'main-db.db.internal',
        '-v',
        'aioson-db-main-db-data:/var/lib/postgresql/data',
        'POSTGRES_DB=appdb',
        'POSTGRES_USER=appuser',
        'postgres:16-alpine',
      ]),
    );
    expect(runArgs).not.toContain('-p');

    const databaseCreate = vi.mocked(prisma.databaseService.create).mock.calls[0]![0];
    const credential = databaseCreate.data.credentials.create;
    const passwordArg = runArgs.find((arg) => arg.startsWith('POSTGRES_PASSWORD='))!;
    const dockerPassword = passwordArg.slice('POSTGRES_PASSWORD='.length);

    expect(databaseCreate.data).toEqual(
      expect.objectContaining({
        internalHostname: 'main-db.db.internal',
        internalPort: 5432,
        publicPort: null,
        containerRef: 'container-ref-from-docker',
      }),
    );
    expect(credential.secretEncrypted).not.toContain(dockerPassword);
    expect(decryptDatabaseSecret(credential)).toBe(dockerPassword);
  });

  it('creates MySQL-compatible databases without host port bindings (AC-dip-017, AC-dip-018)', async () => {
    const prisma = makePrismaStub();
    const dockerRunner = makeDockerRunner();

    await new ManagedDatabaseProvisioner(prisma, dockerRunner).create({
      environmentId: 10n,
      slug: 'mysql-db',
      name: 'MySQL DB',
      engine: 'mysql',
      databaseName: 'appdb',
      username: 'appuser',
    });

    const runArgs = vi.mocked(dockerRunner.run).mock.calls[1]![0];
    expect(runArgs).not.toContain('-p');
    expect(runArgs).toEqual(
      expect.arrayContaining([
        '--network',
        'aioson-play-online',
        '--network-alias',
        'mysql-db.db.internal',
        'MYSQL_DATABASE=appdb',
        'MYSQL_USER=appuser',
        'mysql:8',
      ]),
    );
    expect(runArgs.some((arg) => arg.startsWith('MYSQL_PASSWORD='))).toBe(true);
    expect(runArgs.some((arg) => arg.startsWith('MYSQL_ROOT_PASSWORD='))).toBe(true);
  });

  it('H-01: removes created Docker container and volume when database persistence fails', async () => {
    const prisma = makePrismaStub();
    const dockerRunner = makeDockerRunner();
    vi.mocked(prisma.databaseService.create).mockRejectedValueOnce(new Error('database write failed'));

    await expect(
      new ManagedDatabaseProvisioner(prisma, dockerRunner).create({
        environmentId: 10n,
        slug: 'main-db',
        name: 'Main DB',
        engine: 'postgres',
        databaseName: 'appdb',
        username: 'appuser',
      }),
    ).rejects.toThrow('database write failed');

    expect(dockerRunner.run).toHaveBeenCalledWith(['rm', '-f', 'container-ref-from-docker'], {
      timeoutMs: 60_000,
    });
    expect(dockerRunner.run).toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-main-db-data'], {
      timeoutMs: 60_000,
    });
  });

  it('H-01: removes created Docker container and volume when service persistence fails', async () => {
    const prisma = makePrismaStub();
    const dockerRunner = makeDockerRunner();
    vi.mocked(prisma.service.create).mockRejectedValueOnce(new Error('service write failed'));

    await expect(
      new ManagedDatabaseProvisioner(prisma, dockerRunner).create({
        environmentId: 10n,
        slug: 'main-db',
        name: 'Main DB',
        engine: 'postgres',
        databaseName: 'appdb',
        username: 'appuser',
      }),
    ).rejects.toThrow('service write failed');

    expect(prisma.databaseService.create).not.toHaveBeenCalled();
    expect(dockerRunner.run).toHaveBeenCalledWith(['rm', '-f', 'container-ref-from-docker'], {
      timeoutMs: 60_000,
    });
    expect(dockerRunner.run).toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-main-db-data'], {
      timeoutMs: 60_000,
    });
  });

  it('binds only same-environment application and database services through the internal hostname (AC-dip-019, AC-dip-PM-06)', async () => {
    const prisma = makePrismaStub();
    const dockerRunner = makeDockerRunner();
    const provisioner = new ManagedDatabaseProvisioner(prisma, dockerRunner);

    await expect(provisioner.connectApplication({ applicationServiceId: 21n, databaseServiceId: 20n })).resolves.toEqual(
      expect.objectContaining({
        applicationServiceId: 21n,
        databaseServiceId: 20n,
        databaseRecordId: 30n,
        internalHostname: 'main-db.db.internal',
        envVarName: 'DATABASE_URL',
      }),
    );
    await expect(provisioner.connectApplication({ applicationServiceId: 22n, databaseServiceId: 20n })).resolves.toBeNull();
    await expect(provisioner.connectApplication({ applicationServiceId: 21n, databaseServiceId: 99n })).resolves.toBeNull();

    expect(prisma.serviceNetworkBinding.create).toHaveBeenCalledOnce();
  });
});
