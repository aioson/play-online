import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/logger.js';
import type { ServerAdminClient } from '../db-servers/admin-client.js';
import type { DumpService } from '../dumps/dump-service.js';
import { DumpError, type DumpCause } from '../dumps/sql-dump.js';
import { quoteMysql, quotePostgres } from '../sql-workbench/write-preview.js';
import type { SystemObjects } from '../sql-workbench/system-objects.js';
import { databaseNameProblem, type NameProblem } from './reserved-names.js';
import { hiddenDatabase, type AdminServer, type AppIndex } from './server-directory.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, RULE-bgr-08, RULE-bgr-19,
// RULE-bgr-24, AC-bgr-15, AC-bgr-38) — the "Bancos" tab of the server view.
//
// - The list: every database the system does not own, with its app, size and
//   tables.
// - "Criar banco": a valid, free name (RULE-bgr-24), utf8mb4 on MySQL; on
//   Postgres, `CONNECT` is revoked from `PUBLIC`, so only a user granted on it
//   enters (RULE-bgr-25).
// - "Apagar": never an app's database — that one leaves with the app's
//   uninstall (RULE-bgr-19); a standalone one only after the name typed back
//   and a dump written (RULE-bgr-08). A failed dump drops nothing.

export type ServerAdminReason = 'name_invalid' | 'name_taken' | 'app_database' | 'app_user' | 'not_found' | 'typed_name' | 'dump_failed' | 'app_user_access';

export class ServerAdminError extends Error {
  constructor(
    readonly reason: ServerAdminReason,
    message: string,
    readonly detail: { appSlug?: string; problem?: NameProblem; dumpCause?: DumpCause } = {},
  ) {
    super(message);
    this.name = 'ServerAdminError';
  }
}

export interface ServerDatabaseView {
  name: string;
  appSlug: string | null;
  sizeBytes: number | null;
  tables: number | null;
  /** Created by the server view (a standalone database). */
  createdHere: boolean;
}

export interface DatabaseAdminDeps {
  prisma: Pick<PrismaClient, 'standaloneDatabase'>;
  audit: AuditLogger;
  dumps: Pick<DumpService, 'dumpDatabase'>;
  system: SystemObjects;
}

export class DatabaseAdmin {
  constructor(private readonly deps: DatabaseAdminDeps) {}

  async list(server: AdminServer, apps: AppIndex): Promise<ServerDatabaseView[]> {
    const created = new Set((await this.deps.prisma.standaloneDatabase.findMany({ where: { serverKey: server.key }, select: { name: true } })).map((row) => row.name));
    const rows = server.engine === 'postgresql' ? await this.listPostgres(server) : await this.listMysql(server);
    return rows
      .filter((row) => !hiddenDatabase(this.deps.system, row.name))
      .map((row) => ({ ...row, appSlug: apps.databases.get(row.name) ?? null, createdHere: created.has(row.name) }));
  }

  async create(server: AdminServer, apps: AppIndex, input: { name: string; actorUserId: string }): Promise<ServerDatabaseView> {
    const name = input.name.trim();
    const problem = databaseNameProblem(name);
    if (problem) throw new ServerAdminError('name_invalid', `the database name is not accepted (${problem})`, { problem });
    if (apps.databases.has(name) || hiddenDatabase(this.deps.system, name) || (await this.exists(server, name))) {
      throw new ServerAdminError('name_taken', `a database named '${name}' already exists on this server`);
    }
    const admin = await server.admin();
    try {
      if (server.engine === 'postgresql') {
        await admin.execute(`CREATE DATABASE ${quotePostgres(name)}`);
        await admin.execute(`REVOKE CONNECT ON DATABASE ${quotePostgres(name)} FROM PUBLIC`);
      } else {
        await admin.execute(`CREATE DATABASE ${quoteMysql(name)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      }
    } catch (err) {
      this.audit('db_database_create', input.actorUserId, 'fail', { server: server.key, database: name }, errorClass(err));
      throw err;
    } finally {
      await admin.close();
    }
    await this.deps.prisma.standaloneDatabase.create({ data: { serverKey: server.key, name, createdBy: input.actorUserId } }).catch((err: unknown) => {
      if ((err as { code?: string }).code !== 'P2002') throw err;
    });
    this.audit('db_database_create', input.actorUserId, 'success', { server: server.key, database: name });
    return { name, appSlug: null, sizeBytes: 0, tables: 0, createdHere: true };
  }

  /** Writes the dump first; drops only when it is on disk (BR-bgr-15). */
  async drop(server: AdminServer, apps: AppIndex, input: { name: string; typedName: string; actorUserId: string }): Promise<{ dumpFile: string }> {
    const name = input.name;
    if (hiddenDatabase(this.deps.system, name)) throw new ServerAdminError('not_found', `no database named '${name}' on this server`);
    const appSlug = apps.databases.get(name);
    if (appSlug) {
      throw new ServerAdminError('app_database', `'${name}' is the database of the app ${appSlug}; it leaves when the app is uninstalled, from the app's page`, { appSlug });
    }
    if (input.typedName.trim() !== name) throw new ServerAdminError('typed_name', 'the typed name does not match the database');
    if (!(await this.exists(server, name))) throw new ServerAdminError('not_found', `no database named '${name}' on this server`);

    let dumpFile: string;
    try {
      ({ file: dumpFile } = await this.deps.dumps.dumpDatabase({ source: server.dumpSource(name), serverKey: server.key, reason: 'drop_database', actorUserId: input.actorUserId }));
    } catch (err) {
      const dumpCause = err instanceof DumpError ? err.dumpCause : 'failed';
      this.audit('db_database_drop', input.actorUserId, 'fail', { server: server.key, database: name, cause: dumpCause }, `dump failed: ${dumpCause}`);
      throw new ServerAdminError('dump_failed', err instanceof Error ? err.message : String(err), { dumpCause });
    }

    const admin = await server.admin();
    try {
      await admin.execute(server.engine === 'postgresql' ? `DROP DATABASE ${quotePostgres(name)} WITH (FORCE)` : `DROP DATABASE ${quoteMysql(name)}`);
    } catch (err) {
      this.audit('db_database_drop', input.actorUserId, 'fail', { server: server.key, database: name, dumpFile }, errorClass(err));
      throw err;
    } finally {
      await admin.close();
    }
    await this.deps.prisma.standaloneDatabase.deleteMany({ where: { serverKey: server.key, name } });
    this.audit('db_database_drop', input.actorUserId, 'success', { server: server.key, database: name, dumpFile });
    return { dumpFile };
  }

  async exists(server: AdminServer, name: string): Promise<boolean> {
    const admin = await server.admin();
    try {
      const rows =
        server.engine === 'postgresql'
          ? await admin.query<{ n: unknown }>('SELECT count(*) AS n FROM pg_database WHERE datname = $1', [name])
          : await admin.query<{ n: unknown }>('SELECT COUNT(*) AS n FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [name]);
      return Number(rows[0]?.n ?? 0) > 0;
    } finally {
      await admin.close();
    }
  }

  private async listMysql(server: AdminServer): Promise<Array<Omit<ServerDatabaseView, 'appSlug' | 'createdHere'>>> {
    const admin = await server.admin();
    try {
      const rows = await admin.query<{ name: unknown; size: unknown; tables: unknown }>(
        "SELECT s.SCHEMA_NAME AS name, COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH), 0) AS size, COUNT(t.TABLE_NAME) AS tables FROM information_schema.SCHEMATA s LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = s.SCHEMA_NAME AND t.TABLE_TYPE = 'BASE TABLE' GROUP BY s.SCHEMA_NAME ORDER BY s.SCHEMA_NAME",
      );
      return rows.map((row) => ({ name: String(row.name), sizeBytes: Number(row.size ?? 0), tables: Number(row.tables ?? 0) }));
    } finally {
      await admin.close();
    }
  }

  private async listPostgres(server: AdminServer): Promise<Array<Omit<ServerDatabaseView, 'appSlug' | 'createdHere'>>> {
    const admin = await server.admin();
    let rows: Array<{ name: unknown; size: unknown }>;
    try {
      rows = await admin.query(
        "SELECT datname AS name, CASE WHEN has_database_privilege(datname, 'CONNECT') THEN pg_database_size(datname) END AS size FROM pg_database WHERE NOT datistemplate AND datallowconn ORDER BY datname",
      );
    } finally {
      await admin.close();
    }
    const visible = rows.map((row) => String(row.name)).filter((name) => !hiddenDatabase(this.deps.system, name));
    return Promise.all(
      rows
        .filter((row) => visible.includes(String(row.name)))
        .map(async (row) => ({ name: String(row.name), sizeBytes: row.size === null ? null : Number(row.size), tables: await this.postgresTables(server, String(row.name)) })),
    );
  }

  private async postgresTables(server: AdminServer, database: string): Promise<number | null> {
    let admin: ServerAdminClient | null = null;
    try {
      admin = await server.admin(database);
      const rows = await admin.query<{ n: unknown }>("SELECT count(*) AS n FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')");
      return Number(rows[0]?.n ?? 0);
    } catch {
      return null;
    } finally {
      await admin?.close();
    }
  }

  private audit(action: 'db_database_create' | 'db_database_drop', actorUserId: string, result: 'success' | 'fail', metadata: Record<string, unknown>, errorMessage?: string): void {
    this.deps.audit.log({ appSlug: '__server__', action, actorUserId, result, ...(errorMessage ? { errorMessage } : {}), metadata });
  }
}

/** RULE-bgr-07: the class of a server error, never its message. */
export function errorClass(err: unknown): string {
  const code = (err as { code?: unknown; errno?: unknown })?.code ?? (err as { errno?: unknown })?.errno;
  return `server error${code !== undefined ? ` ${String(code)}` : ''}`;
}
