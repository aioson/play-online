import pg from 'pg';

import type { WorkbenchTarget } from '../connection-resolver.js';
import { toCell, type ResultCollector } from '../result-limits.js';
import { tokenize } from '../statement-classifier.js';
import {
  StatementCancelledError,
  WorkbenchUnreachableError,
  type ColumnMeta,
  type ColumnType,
  type DriverSession,
  type ReadOutcome,
  type SqlDriver,
  type TransactionRunner,
} from './session.js';

// bancos-gerenciados (RULE-bgr-03, RULE-bgr-06, AC-bgr-02, AC-bgr-03,
// AC-bgr-07, AC-bgr-43) — one workbench command against PostgreSQL.
//
// `BEGIN READ ONLY` and `SET LOCAL statement_timeout = '30s'`, then a SELECT
// is read through `DECLARE … NO SCROLL CURSOR` and `FETCH 50` until the
// collector says stop — `pg` would otherwise hold the whole result in memory.
// SHOW and EXPLAIN, which a cursor cannot wrap, answer directly. Every query
// goes through the extended protocol, which refuses a second statement at the
// server. Values come back as the server's text, never converted.

const CONNECT_TIMEOUT_MS = 10_000;
const FETCH_SIZE = 50;
const CURSOR = 'aioson_workbench';
const CURSOR_WORDS = new Set(['SELECT', 'WITH', 'TABLE', 'VALUES']);
const CONNECTION_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'ENOTFOUND', 'EAI_AGAIN']);
/** The server's text for every type. */
const RAW_TYPES = { getTypeParser: () => (value: string) => value };

const NUMBER_OIDS = new Set([20, 21, 23, 26, 700, 701, 790, 1700]);
const DATE_OIDS = new Set([1082, 1083, 1114, 1184, 1186, 1266]);
const JSON_OIDS = new Set([114, 3802]);

export const postgresDriver: SqlDriver = {
  async open(target) {
    const client = await connect(target);
    let pid: number | null = null;
    try {
      const result = await client.query<{ pid: number }>({ text: 'SELECT pg_backend_pid() AS pid', queryMode: 'extended' } as pg.QueryConfig);
      pid = Number(result.rows[0]?.pid ?? 0) || null;
    } catch (err) {
      await client.end().catch(() => undefined);
      throw translate(err, target);
    }
    return new PostgresSession(client, target, pid);
  },

  async cancel(target, backendId) {
    const client = await connect(target);
    try {
      await client.query({ text: 'SELECT pg_cancel_backend($1)', values: [backendId] });
    } finally {
      await client.end().catch(() => undefined);
    }
  },
};

class PostgresSession implements DriverSession {
  constructor(
    private readonly client: pg.Client,
    private readonly target: WorkbenchTarget,
    readonly backendId: number | null,
  ) {}

  async read(sql: string, collector: ResultCollector): Promise<ReadOutcome> {
    await this.begin();
    try {
      const first = tokenize(sql, 'postgresql').find((token) => token.kind === 'word')?.upper ?? '';
      const read = CURSOR_WORDS.has(first) ? await this.throughCursor(sql, collector) : await this.direct(sql, collector);
      const source = await this.sourceOf(read.fields);
      return { columns: read.fields.map(columnOf), ...collector.result(), ...(source ? { source } : {}) };
    } catch (err) {
      throw translate(err, this.target);
    } finally {
      await this.client.query('ROLLBACK').catch(() => undefined);
    }
  }

  async meta<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.begin();
    try {
      const result = await this.client.query({ text: sql, values: params, queryMode: 'extended' } as pg.QueryConfig);
      return result.rows as T[];
    } catch (err) {
      throw translate(err, this.target);
    } finally {
      await this.client.query('ROLLBACK').catch(() => undefined);
    }
  }

  async write(sql: string): Promise<{ affected: number }> {
    await this.client.query('BEGIN');
    try {
      await this.client.query("SET LOCAL statement_timeout = '30s'");
      const result = await this.client.query({ text: sql, queryMode: 'extended' } as pg.QueryConfig);
      await this.client.query('COMMIT');
      return { affected: Number(result.rowCount ?? 0) };
    } catch (err) {
      await this.client.query('ROLLBACK').catch(() => undefined);
      throw translate(err, this.target);
    }
  }

  async transaction<T>(fn: (tx: TransactionRunner) => Promise<{ commit: boolean; result: T }>): Promise<T> {
    await this.client.query('BEGIN');
    const tx: TransactionRunner = {
      rows: async (sql, params) => {
        const result = await this.client.query({ text: sql, values: params, rowMode: 'array', types: RAW_TYPES } as pg.QueryArrayConfig);
        return result.rows.map((row) => row.map((value) => toCell(value)));
      },
      exec: async (sql, params) => Number((await this.client.query({ text: sql, values: params })).rowCount ?? 0),
    };
    try {
      await this.client.query("SET LOCAL statement_timeout = '30s'");
      const { commit, result } = await fn(tx);
      await this.client.query(commit ? 'COMMIT' : 'ROLLBACK');
      return result;
    } catch (err) {
      await this.client.query('ROLLBACK').catch(() => undefined);
      throw translate(err, this.target);
    }
  }

  async close(): Promise<void> {
    await this.client.end().catch(() => undefined);
  }

  private async begin(): Promise<void> {
    await this.client.query('BEGIN READ ONLY');
    await this.client.query("SET LOCAL statement_timeout = '30s'");
  }

  private async throughCursor(sql: string, collector: ResultCollector): Promise<{ fields: pg.FieldDef[] }> {
    // The statement is already proven to be one SELECT; a trailing `;` or
    // comment is harmless inside DECLARE, and the extended protocol refuses
    // anything that would make it two.
    await this.client.query({ text: `DECLARE ${CURSOR} NO SCROLL CURSOR FOR ${sql}`, queryMode: 'extended' } as pg.QueryConfig);
    let fields: pg.FieldDef[] = [];
    for (;;) {
      const batch = await this.client.query({
        text: `FETCH ${FETCH_SIZE} FROM ${CURSOR}`,
        rowMode: 'array',
        types: RAW_TYPES,
        queryMode: 'extended',
      } as pg.QueryArrayConfig);
      if (fields.length === 0) fields = batch.fields;
      let more = true;
      for (const row of batch.rows) {
        if (!collector.add(row)) {
          more = false;
          break;
        }
      }
      if (!more || batch.rows.length < FETCH_SIZE) break;
    }
    await this.client.query(`CLOSE ${CURSOR}`).catch(() => undefined);
    return { fields };
  }

  private async direct(sql: string, collector: ResultCollector): Promise<{ fields: pg.FieldDef[] }> {
    const result = await this.client.query({ text: sql, rowMode: 'array', types: RAW_TYPES, queryMode: 'extended' } as pg.QueryArrayConfig);
    for (const row of result.rows) if (!collector.add(row)) break;
    return { fields: result.fields ?? [] };
  }

  /** The one table every column came from, and its single-column primary key (AC-bgr-10). */
  private async sourceOf(fields: pg.FieldDef[]): Promise<ReadOutcome['source'] | undefined> {
    const tables = new Set(fields.map((field) => field.tableID));
    if (fields.length === 0 || tables.size !== 1 || fields[0]!.tableID === 0) return undefined;
    try {
      const result = await this.client.query<{ schema: string; name: string; pk: string | null }>({
        text: `SELECT n.nspname AS schema, c.relname AS name,
                 (SELECT string_agg(a.attname, ',') FROM pg_index i
                    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
                   WHERE i.indrelid = c.oid AND i.indisprimary) AS pk
               FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = $1`,
        values: [fields[0]!.tableID],
      });
      const row = result.rows[0];
      if (!row) return undefined;
      const pk = row.pk && !row.pk.includes(',') ? row.pk : null;
      return { schema: row.schema, table: row.name, primaryKey: pk };
    } catch {
      return undefined;
    }
  }
}

async function connect(target: WorkbenchTarget): Promise<pg.Client> {
  const client = new pg.Client({
    host: target.host,
    port: target.port,
    user: target.user,
    password: target.password,
    database: target.database,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    application_name: 'aioson-workbench',
  });
  // A socket error after the command must not reach the process as unhandled.
  client.on('error', () => undefined);
  try {
    await client.connect();
  } catch (err) {
    await client.end().catch(() => undefined);
    throw translate(err, target, true);
  }
  return client;
}

function columnOf(field: pg.FieldDef): ColumnMeta {
  return { name: field.name, type: typeOf(field.dataTypeID) };
}

function typeOf(oid: number): ColumnType {
  if (NUMBER_OIDS.has(oid)) return 'number';
  if (DATE_OIDS.has(oid)) return 'date';
  if (JSON_OIDS.has(oid)) return 'json';
  if (oid === 16) return 'bool';
  if (oid === 17) return 'binary';
  return 'text';
}

function translate(err: unknown, target: WorkbenchTarget, connecting = false): Error {
  if (err instanceof WorkbenchUnreachableError || err instanceof StatementCancelledError) return err;
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && CONNECTION_CODES.has(code)) return new WorkbenchUnreachableError(target.host, target.port, code);
  const message = err instanceof Error ? err.message : String(err);
  if (connecting && /timeout|terminated/i.test(message)) return new WorkbenchUnreachableError(target.host, target.port, 'timeout');
  if (code === '57014') return new StatementCancelledError();
  return new Error(target.password ? message.split(target.password).join('***') : message);
}
