import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import type { DriverSession } from './drivers/session.js';
import { listTables } from './schema-inspector.js';
import type { Classification, SqlDialect } from './statement-classifier.js';

// bancos-gerenciados (RULE-bgr-22, AC-bgr-09, OQ-bgr-04) — before a write
// runs, the owner sees what it does: the command, the table and the effect —
// on an UPDATE or DELETE without WHERE, how many rows it reaches; on a DROP
// TABLE or TRUNCATE, how many rows go. The count runs in a read-only
// transaction, on a table name checked against the server's own catalog
// before it is quoted into the query.
//
// The confirmation is a token bound to the session, the database and the
// exact SQL (its sha256), valid for 2 minutes and signed with a key that
// lives only in this process: a write without one is never sent.

export const CONFIRM_TOKEN_TTL_MS = 2 * 60 * 1000;

export type WriteEffect = { kind: 'rows_affected'; count?: number } | { kind: 'rows_removed'; count?: number } | { kind: 'ddl' };

export interface WritePreview {
  statement: string;
  table: string | null;
  effect: WriteEffect;
  confirmToken: string;
}

interface TokenSubject {
  sessionKey: string;
  databaseKey: string;
  sql: string;
}

export class ConfirmTokens {
  private readonly key: Buffer;
  private readonly now: () => number;
  private readonly ttlMs: number;

  constructor(opts: { key?: Buffer; now?: () => number; ttlMs?: number } = {}) {
    this.key = opts.key ?? randomBytes(32);
    this.now = opts.now ?? Date.now;
    this.ttlMs = opts.ttlMs ?? CONFIRM_TOKEN_TTL_MS;
  }

  issue(subject: TokenSubject): string {
    const expires = this.now() + this.ttlMs;
    return `${expires}.${this.sign(subject, expires)}`;
  }

  /** The token was issued here, for this session, database and SQL, and has not expired. */
  verify(token: string | undefined, subject: TokenSubject): boolean {
    const match = /^(\d{10,16})\.([A-Za-z0-9_-]{43})$/.exec(token ?? '');
    if (!match) return false;
    const expires = Number(match[1]);
    if (!Number.isFinite(expires) || expires < this.now()) return false;
    const expected = Buffer.from(this.sign(subject, expires));
    const given = Buffer.from(match[2]!);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private sign(subject: TokenSubject, expires: number): string {
    const sqlHash = createHash('sha256').update(subject.sql).digest('hex');
    return createHmac('sha256', this.key)
      .update(`${subject.sessionKey}|${subject.databaseKey}|${sqlHash}|${expires}`)
      .digest('base64url');
  }
}

/** What the write does, measured where the RULE asks for a number. */
export async function measureEffect(session: DriverSession, dialect: SqlDialect, classification: Classification): Promise<WriteEffect> {
  const word = classification.word;
  const counts = (word === 'UPDATE' || word === 'DELETE') && classification.hasWhere === false;
  const removes = word === 'DROP TABLE' || word === 'TRUNCATE';
  if (classification.class === 'ddl' && !removes) return { kind: 'ddl' };
  if (!counts && !removes) return { kind: 'rows_affected' };
  const count = classification.table ? await countRows(session, dialect, classification.table) : undefined;
  const kind = removes ? 'rows_removed' : 'rows_affected';
  return count === undefined ? { kind } : { kind, count };
}

/** `COUNT(*)` of a table the server's catalog confirms; `undefined` when it does not exist. */
async function countRows(session: DriverSession, dialect: SqlDialect, table: { schema?: string; name: string }): Promise<number | undefined> {
  const tables = await listTables(session, dialect);
  const found =
    dialect === 'mysql'
      ? tables.find((item) => item.name === table.name)
      : (tables.find((item) => item.name === table.name && item.schema === (table.schema ?? 'public')) ??
        (table.schema ? undefined : tables.find((item) => item.name === table.name)));
  if (!found) return undefined;
  const target = dialect === 'mysql' ? quoteMysql(found.name) : `${quotePostgres(found.schema ?? 'public')}.${quotePostgres(found.name)}`;
  const rows = await session.meta<{ n: unknown }>(`SELECT COUNT(*) AS n FROM ${target}`);
  const n = Number(rows[0]?.n ?? Number.NaN);
  return Number.isFinite(n) ? n : undefined;
}

export function quoteMysql(name: string): string {
  return `\`${name.replace(/`/g, '``')}\``;
}

export function quotePostgres(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}
