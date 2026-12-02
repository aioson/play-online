import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';

import { detectDatabaseRequirement, type DatabaseRequirement } from '../app-database/database-requirement.js';
import type { AppDatabaseService, DatabasePlanDecision, ProvisionedAppDatabase } from '../app-database/app-database-service.js';
import type { AppRedisDecision, AppRedisService, ProvisionedAppRedis } from '../app-redis/app-redis-service.js';
import type { RedisRequirement } from '../app-redis/redis-requirement.js';
import type { AppDatabaseInstaller, AppRedisInstaller } from '../lifecycle/install.js';
import type { DockerBackingServices } from './app-backing-services.js';

export class DockerLifecycleBacking {
  constructor(
    private readonly prisma: Pick<PrismaClient, 'appDatabase' | 'appRedis'>,
    private readonly backing: DockerBackingServices,
  ) {}

  database(port: AppDatabaseService): AppDatabaseInstaller & Pick<AppDatabaseService, 'decidePlan' | 'provisionForRepository'> {
    return {
      playTarget: () => port.playTarget(),
      recordExternalForInstall: (input) => port.recordExternalForInstall(input),
      decidePlan: async (requirement: DatabaseRequirement): Promise<DatabasePlanDecision> => {
        const engine = requirement.engine === 'mysql' ? 'mysql' : 'postgresql';
        return {
          needed: requirement.needed, engine: requirement.engine, serverEngine: null,
          plan: requirement.needed ? 'managed_server' : null,
          databaseEngine: requirement.needed ? engine : null,
          ...(requirement.needed ? { serverKey: engine } : {}),
        };
      },
      detectInstallConflict: async () => null,
      provisionForInstall: ({ appId, slug, serverKey }) => this.provisionDatabase(appId, slug, serverKey ?? 'postgresql'),
      provisionForRepository: async ({ appId, slug, installDir }) => {
        const read = (path: string) => readFile(join(installDir, path), 'utf8').catch((err: NodeJS.ErrnoException) => {
          if (err.code !== 'ENOENT') throw err;
          return null;
        });
        const [prismaSchema, envExample] = await Promise.all([read('prisma/schema.prisma'), read('.env.example')]);
        const requirement = detectDatabaseRequirement({ prismaSchema, envExample });
        if (!requirement.needed) return null;
        return this.provisionDatabase(appId, slug, requirement.engine === 'mysql' ? 'mysql' : 'postgresql');
      },
    };
  }

  redis(port: AppRedisService): AppRedisInstaller & Pick<AppRedisService, 'decidePlan'> {
    return {
      decidePlan: async ({ needed }: RedisRequirement): Promise<AppRedisDecision> => ({ needed, plan: needed ? 'managed' : null }),
      recordExternalForInstall: (input) => port.recordExternalForInstall(input),
      provisionForInstall: async ({ appId, slug }): Promise<ProvisionedAppRedis> => {
        const redis = await this.backing.ensureRedis({ slug });
        if (!redis.variables) throw new Error('the app Redis has no connection configuration');
        await this.prisma.appRedis.create({
          data: { appId, kind: 'container', prefix: redis.variables['PROJECT_REDIS_KEY_PREFIX'] ?? '', username: 'default', host: redis.host },
        });
        // LifecycleInstall removes the labelled Docker resources in its rollback.
        return { variables: redis.variables, secrets: redis.secrets, remove: async () => undefined };
      },
    };
  }

  private async provisionDatabase(appId: bigint, slug: string, engine: 'mysql' | 'postgresql'): Promise<ProvisionedAppDatabase> {
    const db = await this.backing.ensureDatabase({ slug, engine, version: engine === 'mysql' ? '8.4' : '16' });
    if (!db.databaseUrl) throw new Error('the app database has no connection configuration');
    await this.prisma.appDatabase.create({
      data: { appId, kind: 'container', engine, databaseName: db.databaseName, username: db.username, host: db.host, port: db.port, ...db.admin },
    });
    return { databaseName: db.databaseName, engine, databaseUrl: db.databaseUrl, secrets: db.secrets, remove: async () => undefined };
  }
}
