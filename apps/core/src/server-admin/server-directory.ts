import type { PrismaClient } from '@prisma/client';

import { parseDatabaseTarget, userHostsFor, type PlayServerProvisioner, type SqlClientLike } from '../app-database/server-provisioner.js';
import { repositoryDatabaseOf } from '../app-database/unrecorded-database.js';
import { postgresAdminClient, prismaAdminClient, urlForDatabase, type AdminEngine, type ServerAdminClient } from '../db-servers/admin-client.js';
import type { ServerAccess } from '../db-servers/server-access.js';
import type { ServerRegistry } from '../db-servers/server-registry.js';
import type { DumpSource } from '../dumps/sql-dump.js';
import { isSystemDatabase, isSystemUser, type SystemObjects } from '../sql-workbench/system-objects.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, RULE-bgr-01, RULE-bgr-25,
// AC-bgr-14) — the database servers the server view administers: the Play's
// own (key `play`) and, from Phase 4, the ones the Play installs. Each comes
// with its administrator connection, the hosts its users enter by, and the
// connection details its dumps use. The server view never shows the system's
// databases and users, nor the workbench's own users.

export interface AdminServer {
  key: string;
  engine: AdminEngine;
  version: string | null;
  /** RULE-bgr-25: the hosts a user created here enters by — the same as an app's user. */
  userHosts: string[];
  /** The administrator connection. On Postgres, to one database (grants live inside each). */
  admin(database?: string): Promise<ServerAdminClient>;
  /** The administrator credential the dump tools use, for one database. */
  dumpSource(database: string): DumpSource;
}

/** The apps behind databases and users of a server: an app's own never leave through the server view (RULE-bgr-19). */
export interface AppIndex {
  databases: Map<string, string>;
  users: Map<string, string>;
}

/** What the server view hides beside the system objects: the servers' own catalogs and the workbench's users. */
const SERVER_DATABASES = new Set(['information_schema', 'postgres', 'template0', 'template1']);
/** `mysql`@`localhost` is MariaDB's own administrator over the socket (10.4+). */
const SERVER_USERS = new Set(['mysql', 'mariadb.sys', 'mysql.sys', 'mysql.session', 'mysql.infoschema', 'debian-sys-maint', '']);

export function hiddenDatabase(system: SystemObjects, name: string): boolean {
  return SERVER_DATABASES.has(name.toLowerCase()) || isSystemDatabase(system, name);
}

export function hiddenUser(system: SystemObjects, name: string): boolean {
  const value = name.toLowerCase();
  return SERVER_USERS.has(value) || value.startsWith('pg_') || value.startsWith('aioson_wb_') || isSystemUser(system, name);
}

export interface ServerDirectoryDeps {
  prisma: Pick<PrismaClient, 'appDatabase' | 'app'>;
  provisioner: Pick<PlayServerProvisioner, 'checkPlayServerCapability' | 'playTarget'>;
  sql: SqlClientLike;
  /** The core's own `DATABASE_URL`: the Play's server and its administrator credential. */
  playDatabaseUrl: string | undefined;
  /** Phase 4: the SQL servers the Play installed, with their administrator credential. */
  installed?: {
    registry: Pick<ServerRegistry, 'list' | 'adminCredential'>;
    access: ServerAccess;
  };
}

export class ServerDirectory {
  constructor(private readonly deps: ServerDirectoryDeps) {}

  async list(): Promise<AdminServer[]> {
    const play = await this.playServer();
    return [...(play ? [play] : []), ...(await this.installedServers())];
  }

  /** PostgreSQL and MySQL the root helper installed (key = the helper's server key). */
  private async installedServers(): Promise<AdminServer[]> {
    const installed = this.deps.installed;
    if (!installed) return [];
    const records = (await installed.registry.list()).filter((record) => record.state === 'installed' && (record.key === 'postgresql' || record.key === 'mysql'));
    const servers: AdminServer[] = [];
    for (const record of records) {
      const credential = await installed.registry.adminCredential(record.key).catch(() => null);
      if (!credential) continue;
      const engine: AdminEngine = record.engine === 'postgresql' ? 'postgresql' : record.engine === 'mariadb' ? 'mariadb' : 'mysql';
      servers.push({
        key: record.key,
        engine,
        version: record.version,
        userHosts: engine === 'postgresql' ? ['127.0.0.1'] : ['localhost', '127.0.0.1'],
        admin: (database?: string) => installed.access.sql(record, credential, database),
        dumpSource: (database: string) => ({ via: 'tcp', engine, host: '127.0.0.1', port: credential.port, user: credential.user, password: credential.password, database }),
      });
    }
    return servers;
  }

  async find(key: string): Promise<AdminServer | null> {
    return (await this.list()).find((server) => server.key === key) ?? null;
  }

  /** Which app owns which database and user on the Play's server. */
  async appIndex(): Promise<AppIndex> {
    const index: AppIndex = { databases: new Map(), users: new Map() };
    const rows = await this.deps.prisma.appDatabase.findMany({ where: { kind: 'play_server' }, select: { databaseName: true, username: true, app: { select: { slug: true } } } });
    for (const row of rows) {
      index.databases.set(row.databaseName, row.app.slug);
      index.users.set(row.username, row.app.slug);
    }
    const playDatabase = this.deps.provisioner.playTarget()?.database ?? null;
    const repository = await this.deps.prisma.app.findMany({ where: { installSource: 'github' }, select: { slug: true, installSource: true, manifestSnapshot: true } });
    for (const app of repository) {
      const name = repositoryDatabaseOf(app, playDatabase);
      if (name) index.databases.set(name, app.slug);
    }
    return index;
  }

  private async playServer(): Promise<AdminServer | null> {
    const url = this.deps.playDatabaseUrl;
    const target = parseDatabaseTarget(url);
    if (!url || !target) return null;
    const credential = new URL(url);
    const user = decodeURIComponent(credential.username);
    const password = decodeURIComponent(credential.password);
    const engine: AdminEngine = target.provider === 'postgresql' ? 'postgresql' : (await this.deps.provisioner.checkPlayServerCapability()).engine === 'mariadb' ? 'mariadb' : 'mysql';
    const version = await this.version(engine).catch(() => null);
    return {
      key: 'play',
      engine,
      version,
      userHosts: userHostsFor(target.host),
      admin: async (database?: string) =>
        engine === 'postgresql' ? postgresAdminClient(urlForDatabase(url, database ?? target.database)) : prismaAdminClient(this.deps.sql, engine),
      dumpSource: (database: string) => ({ via: 'tcp', engine, host: target.host, port: target.port, user, password, database }),
    };
  }

  private async version(engine: AdminEngine): Promise<string | null> {
    const query = engine === 'postgresql' ? 'SHOW server_version' : 'SELECT VERSION() AS version';
    const rows = await this.deps.sql.$queryRawUnsafe<Array<Record<string, unknown>>>(query);
    const raw = String(Object.values(rows[0] ?? {})[0] ?? '');
    return raw ? (/^[\d.]+/.exec(raw)?.[0] ?? raw) : null;
  }
}
