import { playDatabaseKeySchema, type PlayDatabaseAccess } from '@aioson-play-online/shared';
import type { PrismaClient } from '@prisma/client';
import type { AuditLogger } from '../audit/logger.js';
import type { ContainerDatabaseRef } from '../app-database/container-database.js';
import { CredentialUnavailableError, type ConnectionResolver } from '../sql-workbench/connection-resolver.js';
import type { DatabaseCatalog } from '../sql-workbench/database-catalog.js';
import type { SqlDriver } from '../sql-workbench/drivers/session.js';
import { AppNotFoundError } from './apps-view.js';
import { PlayChannelRefusal } from './publish.js';

export class DatabaseAccess {
  constructor(
    private readonly catalog: Pick<DatabaseCatalog, 'find'>,
    private readonly prisma: Pick<PrismaClient, 'app'>,
    private readonly resolver: Pick<ConnectionResolver, 'resolveAppContainer'>,
    private readonly drivers: Record<'mysql' | 'postgresql', Pick<SqlDriver, 'open'>>,
    private readonly audit: Pick<AuditLogger, 'log'>,
  ) {}

  async ref(key: string): Promise<ContainerDatabaseRef> {
    const missing = () => new PlayChannelRefusal('database_not_found', 'unknown app database', 404);
    if (!playDatabaseKeySchema.safeParse(key).success) throw missing();
    const entry = await this.catalog.find(key);
    if (entry?.ref.kind === 'app_container') return entry.ref;
    const slug = key.slice(4);
    if (!entry && !await this.prisma.app.findUnique({ where: { slug }, select: { id: true } })) throw new AppNotFoundError(slug);
    throw missing();
  }

  async grant(key: string, actorUserId: string, knownId?: string): Promise<Omit<PlayDatabaseAccess, 'schema'>> {
    const ref = await this.ref(key);
    const event = { appId: ref.appId, appSlug: ref.slug, actorUserId, action: 'db_access_grant' as const,
      metadata: { source: 'tunnel', database: ref.databaseName } };
    try {
      const { target, credentialId } = await this.resolver.resolveAppContainer(ref);
      if (knownId !== undefined && knownId !== credentialId) throw new PlayChannelRefusal('credential_rotated', 'request fresh database access', 409);
      const session = await this.drivers[ref.engine].open(target);
      let version: string;
      try {
        const sql = ref.engine === 'postgresql' ? "SELECT current_setting('server_version') AS version" : 'SELECT VERSION() AS version';
        const [row] = await session.meta<{ version: string }>(sql);
        const parsed = row?.version?.match(/^\d+(?:\.\d+)+/)?.[0];
        if (!parsed) throw new Error('no server version');
        version = parsed;
      } finally { await session.close(); }
      this.audit.log({ ...event, result: 'success' });
      return { ...target, engine: ref.engine, engine_version: version, credential_id: credentialId };
    } catch (err) {
      this.audit.log({ ...event, result: 'fail' });
      if (err instanceof PlayChannelRefusal) throw err;
      if (err instanceof CredentialUnavailableError && err.reason === 'database_stopped') {
        throw new PlayChannelRefusal('database_stopped', 'the database is stopped', 409);
      }
      throw new PlayChannelRefusal('database_unreachable', 'the database could not be reached', 503);
    }
  }
}
