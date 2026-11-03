import mysql from 'mysql2/promise';
import pg from 'pg';

import { APPLIED_MIGRATIONS_SQL } from './migration-runner.js';
import { parseDatabaseTarget } from './server-provisioner.js';

// bancos-gerenciados (CAP-bgr-card-app, AC-bgr-19) — which migrations of the
// app already ran, read from `_prisma_migrations` of the app's own database
// with the app's own credential (never the Play's). A database without the
// table has applied none; a database that does not answer in 3 seconds is
// "unknown", and the card says so instead of inventing a count.

export type AppliedMigrationsReader = (url: string) => Promise<string[] | null>;

const CONNECT_TIMEOUT_MS = 3_000;

export const readAppliedMigrations: AppliedMigrationsReader = async (url) => {
  const target = parseDatabaseTarget(url);
  if (!target) return null;
  try {
    return target.provider === 'postgresql' ? await readPostgres(url) : await readMysql(url);
  } catch {
    return null;
  }
};

async function readMysql(url: string): Promise<string[]> {
  const connection = await mysql.createConnection({ uri: url, connectTimeout: CONNECT_TIMEOUT_MS });
  try {
    const [rows] = await connection.query(APPLIED_MIGRATIONS_SQL);
    return (rows as Array<{ name: unknown }>).map((row) => String(row.name));
  } catch (err) {
    if ((err as { code?: string }).code === 'ER_NO_SUCH_TABLE') return [];
    throw err;
  } finally {
    await connection.end().catch(() => undefined);
  }
}

async function readPostgres(url: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: CONNECT_TIMEOUT_MS, statement_timeout: CONNECT_TIMEOUT_MS });
  client.on('error', () => undefined);
  await client.connect();
  try {
    const result = await client.query(APPLIED_MIGRATIONS_SQL);
    return result.rows.map((row: { name: unknown }) => String(row.name));
  } catch (err) {
    if ((err as { code?: string }).code === '42P01') return [];
    throw err;
  } finally {
    await client.end().catch(() => undefined);
  }
}
