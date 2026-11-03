import mysql from 'mysql2/promise';
import pg from 'pg';

import type { SqlClientLike } from '../app-database/server-provisioner.js';

// bancos-gerenciados (RULE-bgr-26, CAP-bgr-bancada-sql, CAP-bgr-visao-servidor)
// — the administrator connection of a database server, behind one interface.
//
// It serves the fixed actions only: creating the workbench's own user, and
// (later) the server view and the Services page. It never reaches the query
// runner: the workbench opens an app's database with a user limited to it.
//
// - The Play's own server: the core's Prisma connection, as `banco-do-app`
//   already uses it to create app databases.
// - A database on the Play's own Postgres server: Postgres grants live inside
//   each database, so the same credential connects to that database.
// - Servers the Play installs (Phase 4): `pg` or `mysql2` with the encrypted
//   administrator credential.

export type AdminEngine = 'mysql' | 'mariadb' | 'postgresql';

export interface ServerAdminClient {
  readonly engine: AdminEngine;
  /** A parameterized read; placeholders are `?` on MySQL and `$1` on Postgres. */
  query<T extends Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** A statement; identifiers are validated by the caller before they reach the text. */
  execute(sql: string, params?: unknown[]): Promise<void>;
  close(): Promise<void>;
}

/** The Play's own server, through the core's Prisma connection. Closing it is a no-op: the connection is the core's. */
export function prismaAdminClient(sql: SqlClientLike, engine: AdminEngine): ServerAdminClient {
  return {
    engine,
    async query<T extends Record<string, unknown>>(text: string, params: unknown[] = []) {
      return sql.$queryRawUnsafe<T[]>(text, ...params);
    },
    async execute(text: string, params: unknown[] = []) {
      await sql.$executeRawUnsafe(text, ...params);
    },
    async close() {
      /* the core's own connection stays open */
    },
  };
}

/** A Postgres connection with an administrator credential, to one database. */
export async function postgresAdminClient(url: string): Promise<ServerAdminClient> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000, application_name: 'aioson-admin' });
  client.on('error', () => undefined);
  await client.connect();
  return {
    engine: 'postgresql',
    async query<T extends Record<string, unknown>>(text: string, params: unknown[] = []) {
      const result = await client.query(text, params);
      return result.rows as T[];
    },
    async execute(text: string, params: unknown[] = []) {
      await client.query(text, params);
    },
    async close() {
      await client.end().catch(() => undefined);
    },
  };
}

/** A MySQL/MariaDB connection with an administrator credential (a server the Play installed). */
export async function mysqlAdminClient(url: string, engine: 'mysql' | 'mariadb' = 'mysql'): Promise<ServerAdminClient> {
  const connection = await mysql.createConnection({ uri: url, connectTimeout: 10_000, multipleStatements: false });
  connection.on('error', () => undefined);
  return {
    engine,
    async query<T extends Record<string, unknown>>(text: string, params: unknown[] = []) {
      const [rows] = await connection.query(text, params);
      return rows as T[];
    },
    async execute(text: string, params: unknown[] = []) {
      await connection.query(text, params);
    },
    async close() {
      await connection.end().catch(() => undefined);
    },
  };
}

/** The same server URL pointed at another database. */
export function urlForDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${encodeURIComponent(database)}`;
  return parsed.toString();
}
