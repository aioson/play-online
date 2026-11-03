import type { PrismaClient } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  decryptDatabaseSecret,
  encryptDatabaseSecret,
  generateDatabasePassword,
  MANAGED_DB_PORT_RANGE,
  ManagedDatabasePortExhaustedError,
  ManagedDatabaseProvisioner,
  removeManagedDatabase,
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
    app: {
      findUnique: vi.fn(async ({ where }: { where: { slug?: string } }) =>
        where.slug === 'demo-app' ? { id: 7n, slug: 'demo-app' } : null,
      ),
    },
    project: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 5n }),
    },
  } as unknown as PrismaClient;
}

/** Prisma stub whose databaseService.findMany reports the ports already taken. */
function withTakenPorts(prisma: PrismaClient, ports: number[]): PrismaClient {
  const target = prisma as unknown as { databaseService: Record<string, unknown> };
  target.databaseService.findMany = vi
    .fn()
    .mockResolvedValue(ports.map((publicPort) => ({ publicPort })));
  return prisma;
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
  // --- Refoundation Phase 4: banco gerenciado a serviço dos apps -----------
  // AC-refound-06 / RULE-refound-05.

  it('AC-refound-06 / RULE-refound-05: an app database publishes only on 127.0.0.1', async () => {
    const prisma = withTakenPorts(makePrismaStub(), []);
    const dockerRunner = makeDockerRunner();

    const result = await new ManagedDatabaseProvisioner(prisma, dockerRunner, async () => true).create({
      environmentId: 10n,
      slug: 'demo-app-db',
      name: 'Banco de demo-app',
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
      appId: 7n,
    });

    expect(result).not.toBeNull();
    const runArgs = (dockerRunner.run as unknown as { mock: { calls: [string[]][] } }).mock.calls
      .map(([args]) => args)
      .find((args) => args[0] === 'run')!;

    const publishIndex = runArgs.indexOf('-p');
    expect(publishIndex).toBeGreaterThan(-1);
    const publishSpec = runArgs[publishIndex + 1]!;
    expect(publishSpec.startsWith('127.0.0.1:')).toBe(true);
    expect(publishSpec).toMatch(/^127\.0\.0\.1:35\d\d:5432$/);
    // Never a wildcard bind — that would put the database on the public internet.
    expect(runArgs.join(' ')).not.toContain('0.0.0.0');
    expect(result!.database.publicPort).toBe(MANAGED_DB_PORT_RANGE.start);
    expect(result!.database.appId).toBe(7n);
  });

  it('AC-refound-06: a PaaS database (no appId) keeps publishing no port at all', async () => {
    const prisma = withTakenPorts(makePrismaStub(), []);
    const dockerRunner = makeDockerRunner();

    const result = await new ManagedDatabaseProvisioner(prisma, dockerRunner, async () => true).create({
      environmentId: 10n,
      slug: 'main-db',
      name: 'Main DB',
      engine: 'postgres',
      databaseName: 'appdb',
      username: 'appuser',
    });

    const runArgs = (dockerRunner.run as unknown as { mock: { calls: [string[]][] } }).mock.calls
      .map(([args]) => args)
      .find((args) => args[0] === 'run')!;

    expect(runArgs).not.toContain('-p');
    expect(result!.database.publicPort).toBeNull();
  });

  it('AC-refound-06: an occupied loopback port is skipped by the bind-check', async () => {
    const prisma = withTakenPorts(makePrismaStub(), [MANAGED_DB_PORT_RANGE.start]);
    const dockerRunner = makeDockerRunner();
    const probed: number[] = [];

    const result = await new ManagedDatabaseProvisioner(prisma, dockerRunner, async (port) => {
      probed.push(port);
      // 3501 is bound by something outside our records; 3502 is free.
      return port !== MANAGED_DB_PORT_RANGE.start + 1;
    }).create({
      environmentId: 10n,
      slug: 'demo-app-db',
      name: 'Banco de demo-app',
      engine: 'mariadb',
      databaseName: 'appdb',
      username: 'appuser',
      appId: 7n,
    });

    // The persisted port was never probed; the occupied one was rejected.
    expect(probed).toEqual([MANAGED_DB_PORT_RANGE.start + 1, MANAGED_DB_PORT_RANGE.start + 2]);
    expect(result!.database.publicPort).toBe(MANAGED_DB_PORT_RANGE.start + 2);
  });

  it('AC-refound-06: an exhausted range fails before touching Docker', async () => {
    const prisma = withTakenPorts(makePrismaStub(), []);
    const dockerRunner = makeDockerRunner();

    await expect(
      new ManagedDatabaseProvisioner(prisma, dockerRunner, async () => false).create({
        environmentId: 10n,
        slug: 'demo-app-db',
        name: 'Banco de demo-app',
        engine: 'postgres',
        databaseName: 'appdb',
        username: 'appuser',
        appId: 7n,
      }),
    ).rejects.toBeInstanceOf(ManagedDatabasePortExhaustedError);

    expect(dockerRunner.run).not.toHaveBeenCalled();
  });

  it('AC-refound-06: the H-01 rollback still removes container and volume for an app database', async () => {
    const prisma = withTakenPorts(makePrismaStub(), []);
    (prisma.databaseService.create as unknown as { mockRejectedValueOnce: (e: Error) => void })
      .mockRejectedValueOnce(new Error('database row write failed'));
    const dockerRunner = makeDockerRunner();

    await expect(
      new ManagedDatabaseProvisioner(prisma, dockerRunner, async () => true).create({
        environmentId: 10n,
        slug: 'demo-app-db',
        name: 'Banco de demo-app',
        engine: 'postgres',
        databaseName: 'appdb',
        username: 'appuser',
        appId: 7n,
      }),
    ).rejects.toThrow('database row write failed');

    expect(dockerRunner.run).toHaveBeenCalledWith(['rm', '-f', 'container-ref-from-docker'], {
      timeoutMs: 60_000,
    });
    expect(dockerRunner.run).toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-demo-app-db-data'], {
      timeoutMs: 60_000,
    });
  });

  it('AC-refound-06: the internal anchor is created once and reused afterwards', async () => {
    const prisma = makePrismaStub();
    const environment = (prisma as unknown as { environment: Record<string, unknown> }).environment;
    environment.findFirst = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ id: 11n });
    environment.create = vi.fn().mockResolvedValue({ id: 11n });

    const provisioner = new ManagedDatabaseProvisioner(prisma, makeDockerRunner(), async () => true);

    await expect(provisioner.ensureInternalEnvironment()).resolves.toBe(11n);
    await expect(provisioner.ensureInternalEnvironment()).resolves.toBe(11n);

    expect(environment.create).toHaveBeenCalledOnce();
  });
});

// banco-do-app (CAP-bda-uninstall, AC-bda-12) — one removal for the
// destructive action of the databases router and for the uninstall.
describe('removeManagedDatabase', () => {
  const APP_DATABASE = { serviceId: 23n, containerRef: 'aioson-db-flow-deck-db', volumeName: 'aioson-db-flow-deck-db-data', appId: 7n };

  function removalPrisma() {
    return {
      service: { delete: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}) },
    } as unknown as PrismaClient & { service: { delete: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> } };
  }

  function dockerFailing(stderr: string): DockerCommandRunner {
    return {
      run: vi.fn(async () => {
        throw Object.assign(new Error(`Command failed: docker\n${stderr}`), { stderr });
      }),
    };
  }

  it('AC-bda-12: an app database deleted for good loses container, volume and record', async () => {
    const prisma = removalPrisma();
    const dockerRunner = makeDockerRunner();

    await expect(removeManagedDatabase(prisma, dockerRunner, APP_DATABASE, 'delete')).resolves.toEqual({ status: 'archived', recordRemoved: true });

    expect(dockerRunner.run).toHaveBeenNthCalledWith(1, ['rm', '-f', 'aioson-db-flow-deck-db'], { timeoutMs: 60_000 });
    expect(dockerRunner.run).toHaveBeenNthCalledWith(2, ['volume', 'rm', 'aioson-db-flow-deck-db-data'], { timeoutMs: 60_000 });
    expect(prisma.service.delete).toHaveBeenCalledWith({ where: { id: 23n } });
    expect(prisma.service.update).not.toHaveBeenCalled();
  });

  it('cleanup keeps the volume, and a PaaS database keeps its archived record', async () => {
    const prisma = removalPrisma();
    const dockerRunner = makeDockerRunner();

    await expect(removeManagedDatabase(prisma, dockerRunner, APP_DATABASE, 'cleanup')).resolves.toEqual({ status: 'stopped', recordRemoved: false });
    expect(dockerRunner.run).toHaveBeenCalledTimes(1);

    await expect(removeManagedDatabase(prisma, dockerRunner, { ...APP_DATABASE, appId: null }, 'delete')).resolves.toEqual({ status: 'archived', recordRemoved: false });
    expect(prisma.service.update).toHaveBeenLastCalledWith({ where: { id: 23n }, data: { status: 'archived' } });
    expect(prisma.service.delete).not.toHaveBeenCalled();
  });

  it('a container and a volume already gone count as removed, so a second attempt finishes the first', async () => {
    const prisma = removalPrisma();
    const gone: DockerCommandRunner = {
      run: vi.fn(async (args: string[]) => {
        const stderr = args[0] === 'rm' ? 'Error response from daemon: No such container: aioson-db-flow-deck-db' : 'Error response from daemon: get aioson-db-flow-deck-db-data: no such volume';
        throw Object.assign(new Error(`Command failed: docker ${args.join(' ')}\n${stderr}`), { stderr });
      }),
    };

    await expect(removeManagedDatabase(prisma, gone, APP_DATABASE, 'delete')).resolves.toEqual({ status: 'archived', recordRemoved: true });
    expect(prisma.service.delete).toHaveBeenCalledOnce();
  });

  it('any other Docker failure stops the removal with the record still there', async () => {
    const prisma = removalPrisma();

    await expect(removeManagedDatabase(prisma, dockerFailing('Cannot connect to the Docker daemon at unix:///var/run/docker.sock'), APP_DATABASE, 'delete')).rejects.toThrow(/Cannot connect/);
    expect(prisma.service.delete).not.toHaveBeenCalled();
    expect(prisma.service.update).not.toHaveBeenCalled();
  });
});
