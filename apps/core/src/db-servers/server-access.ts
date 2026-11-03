import { mysqlAdminClient, postgresAdminClient, type ServerAdminClient } from './admin-client.js';
import { openRedisAdmin, type RedisAdmin, type RedisAdminOpener } from './redis-client.js';
import type { AdminCredential, ServerRecord } from './server-registry.js';

// bancos-gerenciados (CAP-bgr-servidores, AC-bgr-20, AC-bgr-21, AC-bgr-22) —
// the administrator connection of a server the Play installed, from the
// credential the registry decrypts: the login that proves an install worked,
// the version the server reports, and what the Services row measures. Always
// on 127.0.0.1 (RULE-bgr-09).

export interface SqlUsage {
  databases: number;
  dataBytes: number;
}

export interface ServerAccess {
  sql(record: ServerRecord, credential: AdminCredential, database?: string): Promise<ServerAdminClient>;
  redis(credential: AdminCredential): Promise<RedisAdmin>;
}

export function sqlAdminUrl(engine: ServerRecord['engine'], credential: AdminCredential, database?: string): string {
  const user = encodeURIComponent(credential.user);
  const password = encodeURIComponent(credential.password);
  return engine === 'postgresql'
    ? `postgresql://${user}:${password}@127.0.0.1:${credential.port}/${encodeURIComponent(database ?? 'postgres')}`
    : `mysql://${user}:${password}@127.0.0.1:${credential.port}/${database ? encodeURIComponent(database) : ''}`;
}

export function serverAccess(opts: { openRedis?: RedisAdminOpener } = {}): ServerAccess {
  return {
    sql: (record, credential, database) =>
      record.engine === 'postgresql'
        ? postgresAdminClient(sqlAdminUrl('postgresql', credential, database))
        : mysqlAdminClient(sqlAdminUrl(record.engine, credential, database), record.engine === 'mariadb' ? 'mariadb' : 'mysql'),
    redis: (credential) => (opts.openRedis ?? openRedisAdmin)({ port: credential.port, user: credential.user, password: credential.password }),
  };
}

/** The version the server reports — the proof the administrator login works. */
export async function readVersion(access: ServerAccess, record: ServerRecord, credential: AdminCredential): Promise<string | null> {
  if (record.engine === 'redis') {
    const redis = await access.redis(credential);
    try {
      return await redis.version();
    } finally {
      await redis.close();
    }
  }
  const sql = await access.sql(record, credential);
  try {
    const rows = await sql.query<Record<string, unknown>>(record.engine === 'postgresql' ? 'SHOW server_version' : 'SELECT VERSION() AS version');
    const raw = String(Object.values(rows[0] ?? {})[0] ?? '');
    return /^[\d.]+/.exec(raw)?.[0] ?? (raw || null);
  } finally {
    await sql.close();
  }
}

/** Databases (not the system's) and the bytes they hold, for the Services row. */
export async function readSqlUsage(access: ServerAccess, record: ServerRecord, credential: AdminCredential): Promise<SqlUsage> {
  const sql = await access.sql(record, credential);
  try {
    const rows =
      record.engine === 'postgresql'
        ? await sql.query<{ n: unknown; bytes: unknown }>(
            "SELECT count(*) AS n, COALESCE(sum(pg_database_size(datname)), 0) AS bytes FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres'",
          )
        : await sql.query<{ n: unknown; bytes: unknown }>(
            "SELECT COUNT(DISTINCT s.SCHEMA_NAME) AS n, COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH), 0) AS bytes FROM information_schema.SCHEMATA s LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = s.SCHEMA_NAME WHERE s.SCHEMA_NAME NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys')",
          );
    return { databases: Number(rows[0]?.n ?? 0), dataBytes: Number(rows[0]?.bytes ?? 0) };
  } finally {
    await sql.close();
  }
}
