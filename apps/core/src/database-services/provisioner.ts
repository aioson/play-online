import type { PrismaClient } from '@prisma/client';

import type { DockerCommandRunner } from '../docker/index.js';
import { encryptDatabaseSecret, generateDatabasePassword } from './secret-crypto.js';

export type DatabaseEngine = 'postgres' | 'mysql' | 'mariadb';

export interface CreateManagedDatabaseInput {
  environmentId: bigint;
  slug: string;
  name: string;
  engine: DatabaseEngine;
  databaseName: string;
  username: string;
}

const INTERNAL_NETWORK = 'aioson-play-online';

export class ManagedDatabaseProvisioner {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly dockerRunner: DockerCommandRunner,
  ) {}

  async create(input: CreateManagedDatabaseInput) {
    const environment = await this.prisma.environment.findUnique({
      where: { id: input.environmentId },
      select: { id: true },
    });
    if (!environment) return null;

    const password = generateDatabasePassword();
    const encrypted = encryptDatabaseSecret(password);
    const runtime = runtimeFor(input.engine, input.slug, input.databaseName, input.username, password);

    let volumeName: string | null = null;
    let containerRef: string | null = null;

    try {
      await this.dockerRunner.run(['volume', 'create', runtime.volumeName], { timeoutMs: 30_000 });
      volumeName = runtime.volumeName;

      const container = await this.dockerRunner.run(runtime.runArgs, { timeoutMs: 60_000 });
      containerRef = container.stdout.trim() || runtime.containerName;

      const service = await this.prisma.service.create({
        data: {
          environmentId: input.environmentId,
          slug: input.slug,
          name: input.name,
          type: 'database',
          runtime: 'docker',
          status: 'running',
          sourceKind: 'internal',
        },
      });

      const database = await this.prisma.databaseService.create({
        data: {
          serviceId: service.id,
          engine: input.engine,
          databaseName: input.databaseName,
          username: input.username,
          internalHostname: runtime.internalHostname,
          internalPort: runtime.internalPort,
          volumeName: runtime.volumeName,
          containerRef,
          publicPort: null,
          credentials: {
            create: {
              kind: 'primary',
              secretName: 'DATABASE_PASSWORD',
              secretEncrypted: encrypted.secretEncrypted,
              secretIv: encrypted.secretIv,
              secretAuthTag: encrypted.secretAuthTag,
            },
          },
        },
      });

      return { service, database };
    } catch (error) {
      await cleanupManagedDatabaseRuntime(this.dockerRunner, { containerRef, volumeName });
      throw error;
    }
  }

  async connectApplication(input: { applicationServiceId: bigint; databaseServiceId: bigint }) {
    const [application, databaseService] = await Promise.all([
      this.prisma.service.findUnique({
        where: { id: input.applicationServiceId },
        select: { id: true, type: true, environmentId: true },
      }),
      this.prisma.service.findUnique({
        where: { id: input.databaseServiceId },
        select: { id: true, type: true, environmentId: true, databaseService: true },
      }),
    ]);

    if (!application || application.type !== 'application') return null;
    if (!databaseService || databaseService.type !== 'database' || !databaseService.databaseService) return null;
    if (application.environmentId !== databaseService.environmentId) return null;

    return this.prisma.serviceNetworkBinding.create({
      data: {
        applicationServiceId: application.id,
        databaseServiceId: databaseService.id,
        databaseRecordId: databaseService.databaseService.id,
        internalHostname: databaseService.databaseService.internalHostname,
        envVarName: 'DATABASE_URL',
      },
    });
  }
}

async function cleanupManagedDatabaseRuntime(
  dockerRunner: DockerCommandRunner,
  runtime: { containerRef: string | null; volumeName: string | null },
) {
  if (runtime.containerRef) {
    try {
      await dockerRunner.run(['rm', '-f', runtime.containerRef], { timeoutMs: 60_000 });
    } catch {
      // Cleanup is best-effort so the original provisioning error remains the caller-visible failure.
    }
  }

  if (runtime.volumeName) {
    try {
      await dockerRunner.run(['volume', 'rm', runtime.volumeName], { timeoutMs: 60_000 });
    } catch {
      // Cleanup is best-effort so the original provisioning error remains the caller-visible failure.
    }
  }
}

function runtimeFor(
  engine: DatabaseEngine,
  slug: string,
  databaseName: string,
  username: string,
  password: string,
): {
  containerName: string;
  internalHostname: string;
  internalPort: number;
  volumeName: string;
  runArgs: string[];
} {
  const containerName = `aioson-db-${slug}`;
  const internalHostname = `${slug}.db.internal`;
  const volumeName = `aioson-db-${slug}-data`;

  if (engine === 'postgres') {
    return {
      containerName,
      internalHostname,
      internalPort: 5432,
      volumeName,
      runArgs: [
        'run',
        '-d',
        '--name',
        containerName,
        '--network',
        INTERNAL_NETWORK,
        '--network-alias',
        internalHostname,
        '-v',
        `${volumeName}:/var/lib/postgresql/data`,
        '-e',
        `POSTGRES_DB=${databaseName}`,
        '-e',
        `POSTGRES_USER=${username}`,
        '-e',
        `POSTGRES_PASSWORD=${password}`,
        'postgres:16-alpine',
      ],
    };
  }

  const image = engine === 'mariadb' ? 'mariadb:11' : 'mysql:8';
  return {
    containerName,
    internalHostname,
    internalPort: 3306,
    volumeName,
    runArgs: [
      'run',
      '-d',
      '--name',
      containerName,
      '--network',
      INTERNAL_NETWORK,
      '--network-alias',
      internalHostname,
      '-v',
      `${volumeName}:/var/lib/mysql`,
      '-e',
      `MYSQL_DATABASE=${databaseName}`,
      '-e',
      `MYSQL_USER=${username}`,
      '-e',
      `MYSQL_PASSWORD=${password}`,
      '-e',
      `MYSQL_ROOT_PASSWORD=${generateDatabasePassword()}`,
      image,
    ],
  };
}
