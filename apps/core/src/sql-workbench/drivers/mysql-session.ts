import mysql from 'mysql2';
import type { Connection, FieldPacket, QueryError } from 'mysql2';

import type { WorkbenchTarget } from '../connection-resolver.js';
import { toCell, type ResultCollector } from '../result-limits.js';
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
// AC-bgr-07) — one workbench command against MySQL or MariaDB.
//
// Every read runs inside `START TRANSACTION READ ONLY` and is rolled back. The
// rows come one at a time (`typeCast: false`: the server's own text, decoded
// here) into the collector, and the moment it says stop the connection is
// destroyed — the server aborts the statement when the socket goes, and the
// read-only transaction goes with it. `multipleStatements` stays off, so the
// server itself refuses a second statement even if the classifier were fooled.
// Cancelling is the server's: `KILL QUERY <thread>` from a second connection
// of the same user.

const CONNECT_TIMEOUT_MS = 10_000;
/** `my_charset_bin`: the column's bytes are not text. */
const BINARY_CHARSET = 63;
/** MySQL reports JSON with the binary charset; it is text all the same. */
const JSON_TYPE = 245;
/** ER_QUERY_INTERRUPTED and ER_STATEMENT_TIMEOUT (MariaDB). */
const INTERRUPTED_CODES = new Set([1317, 1969, 3024]);
const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'PROTOCOL_CONNECTION_LOST',
]);

const NUMBER_TYPES = new Set([0, 1, 2, 3, 4, 5, 8, 9, 13, 246]);
const DATE_TYPES = new Set([7, 10, 11, 12, 14, 17, 18, 19]);

export const mysqlDriver: SqlDriver = {
  async open(target) {
    const connection = await connect(target);
    return new MysqlSession(connection, target);
  },

  async cancel(target, backendId) {
    const connection = await connect(target);
    try {
      await run(connection, `KILL QUERY ${Number(backendId)}`);
    } finally {
      connection.destroy();
    }
  },
};

class MysqlSession implements DriverSession {
  private alive = true;

  constructor(
    private connection: Connection,
    private readonly target: WorkbenchTarget,
  ) {
    connection.on('error', () => {
      this.alive = false;
    });
  }

  get backendId(): number | null {
    return this.connection.threadId ?? null;
  }

  async read(sql: string, collector: ResultCollector): Promise<ReadOutcome> {
    await run(this.connection, 'START TRANSACTION READ ONLY');
    const streamed = await this.stream(sql, collector);
    if (this.alive) await run(this.connection, 'ROLLBACK').catch(() => undefined);
    const collected = collector.result();
    const source = await this.sourceOf(streamed.fields);
    return { columns: streamed.columns, ...collected, ...(source ? { source } : {}) };
  }

  async meta<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await run(this.connection, 'START TRANSACTION READ ONLY');
    try {
      const rows = await new Promise<T[]>((resolve, reject) => {
        this.connection.query({ sql, values: params }, (err, result) => (err ? reject(err) : resolve(result as T[])));
      });
      return rows;
    } finally {
      await run(this.connection, 'ROLLBACK').catch(() => undefined);
    }
  }

  async write(sql: string): Promise<{ affected: number }> {
    await run(this.connection, 'START TRANSACTION');
    try {
      const result = await new Promise<{ affectedRows?: number }>((resolve, reject) => {
        this.connection.query(sql, (err, answer) => (err ? reject(err) : resolve(answer as { affectedRows?: number })));
      });
      await run(this.connection, 'COMMIT');
      return { affected: Number(result.affectedRows ?? 0) };
    } catch (err) {
      if (this.alive) await run(this.connection, 'ROLLBACK').catch(() => undefined);
      throw translate(err, this.target);
    }
  }

  async transaction<T>(fn: (tx: TransactionRunner) => Promise<{ commit: boolean; result: T }>): Promise<T> {
    await run(this.connection, 'START TRANSACTION');
    const tx: TransactionRunner = {
      rows: (sql, params) =>
        new Promise((resolve, reject) => {
          this.connection.query({ sql, values: params, rowsAsArray: true, typeCast: false }, (err, rows, fields) => {
            if (err) return reject(err);
            const list = (rows as unknown[][]) ?? [];
            const meta = (fields as FieldPacket[] | undefined) ?? [];
            resolve(list.map((row) => row.map((value, i) => toCell(decode(value, meta[i])))));
          });
        }),
      exec: (sql, params) =>
        new Promise((resolve, reject) => {
          this.connection.query({ sql, values: params }, (err, answer) => (err ? reject(err) : resolve(Number((answer as { affectedRows?: number }).affectedRows ?? 0))));
        }),
    };
    try {
      const { commit, result } = await fn(tx);
      await run(this.connection, commit ? 'COMMIT' : 'ROLLBACK');
      return result;
    } catch (err) {
      if (this.alive) await run(this.connection, 'ROLLBACK').catch(() => undefined);
      throw translate(err, this.target);
    }
  }

  async close(): Promise<void> {
    if (!this.alive) return;
    this.alive = false;
    await new Promise<void>((resolve) => this.connection.end(() => resolve()));
  }

  private stream(sql: string, collector: ResultCollector): Promise<{ columns: ColumnMeta[]; fields: FieldPacket[] }> {
    return new Promise((resolve, reject) => {
      let fields: FieldPacket[] = [];
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve({ columns: fields.map(columnOf), fields });
      };
      const query = this.connection.query({ sql, rowsAsArray: true, typeCast: false });
      query.on('fields', (received: FieldPacket[]) => {
        // A statement can answer with several result sets (SHOW …); the grid shows the first.
        if (fields.length === 0) fields = received ?? [];
      });
      query.on('result', (row: unknown) => {
        if (settled || !Array.isArray(row)) return;
        if (!collector.add(row.map((value, i) => decode(value, fields[i])))) {
          // Stop reading: the server aborts the statement when the socket goes.
          this.alive = false;
          this.connection.destroy();
          finish();
        }
      });
      query.on('error', (err: QueryError) => {
        if (settled) return;
        settled = true;
        reject(translate(err, this.target));
      });
      query.on('end', finish);
    });
  }

  /** The one table every column came from, and its primary key when it has a single-column one (AC-bgr-10). */
  private async sourceOf(fields: FieldPacket[]): Promise<ReadOutcome['source'] | undefined> {
    const tables = new Set(fields.map((field) => field.orgTable).filter(Boolean));
    if (fields.length === 0 || tables.size !== 1 || fields.some((field) => !field.orgTable)) return undefined;
    const table = [...tables][0]!;
    let session: MysqlSession = this;
    let opened = false;
    try {
      if (!this.alive) {
        session = new MysqlSession(await connect(this.target), this.target);
        opened = true;
      }
      const rows = await session.meta<{ name: string }>(
        `SELECT k.COLUMN_NAME AS name FROM information_schema.KEY_COLUMN_USAGE k
          WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = ? AND k.CONSTRAINT_NAME = 'PRIMARY'`,
        [table],
      );
      return { table, primaryKey: rows.length === 1 ? String(rows[0]!.name) : null };
    } catch {
      return { table, primaryKey: null };
    } finally {
      if (opened) await session.close().catch(() => undefined);
    }
  }
}

function connect(target: WorkbenchTarget): Promise<Connection> {
  return new Promise((resolve, reject) => {
    const connection = mysql.createConnection({
      host: target.host,
      port: target.port,
      user: target.user,
      password: target.password,
      database: target.database,
      connectTimeout: CONNECT_TIMEOUT_MS,
      multipleStatements: false,
      supportBigNumbers: true,
      bigNumberStrings: true,
      dateStrings: true,
      charset: 'utf8mb4',
    });
    connection.connect((err) => {
      if (err) {
        connection.destroy();
        reject(translate(err, target));
        return;
      }
      resolve(connection);
    });
  });
}

function run(connection: Connection, sql: string): Promise<void> {
  return new Promise((resolve, reject) => {
    connection.query(sql, (err) => (err ? reject(err) : resolve()));
  });
}

/** The server's text for a value; binary columns (not JSON) as `\x` hex. */
function decode(value: unknown, field: FieldPacket | undefined): unknown {
  if (value === null || value === undefined) return null;
  if (!Buffer.isBuffer(value)) return value;
  const binary = field?.characterSet === BINARY_CHARSET && field.columnType !== JSON_TYPE && !NUMBER_TYPES.has(field.columnType ?? -1) && !DATE_TYPES.has(field.columnType ?? -1);
  return binary ? value : value.toString('utf8');
}

function columnOf(field: FieldPacket): ColumnMeta {
  return { name: field.name, type: typeOf(field) };
}

function typeOf(field: FieldPacket): ColumnType {
  const type = field.columnType ?? -1;
  if (NUMBER_TYPES.has(type)) return 'number';
  if (DATE_TYPES.has(type)) return 'date';
  if (type === JSON_TYPE) return 'json';
  if (type === 16) return 'binary';
  if (field.characterSet === BINARY_CHARSET && type >= 249 && type <= 254) return 'binary';
  return 'text';
}

function translate(err: unknown, target: WorkbenchTarget): Error {
  const code = (err as { code?: unknown }).code;
  const errno = Number((err as { errno?: unknown }).errno);
  if (typeof code === 'string' && CONNECTION_CODES.has(code)) {
    return new WorkbenchUnreachableError(target.host, target.port, code);
  }
  if (INTERRUPTED_CODES.has(errno)) return new StatementCancelledError();
  const message = err instanceof Error ? err.message : String(err);
  return new Error(target.password ? message.split(target.password).join('***') : message);
}
