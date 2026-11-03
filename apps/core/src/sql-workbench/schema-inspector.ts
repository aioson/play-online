import type { DriverSession } from './drivers/session.js';
import type { SqlDialect } from './statement-classifier.js';

// bancos-gerenciados (AC-bgr-43, AC-bgr-01) — what the tree shows under a
// database: its tables (grouped by schema on PostgreSQL) and, for one table,
// its columns (name, type, null, default), primary key, foreign keys and
// indexes. Read with the database's own limited user, inside a read-only
// transaction, by parameterized queries over `information_schema` and the
// Postgres catalog. A table the user cannot read does not appear.

export interface TableSummary {
  schema?: string;
  name: string;
  kind: 'table' | 'view';
  /** The server's estimate; exact counts would scan every table. */
  rowsEstimate: number | null;
}

export interface ColumnDetail {
  name: string;
  type: string;
  nullable: boolean;
  default: string | null;
}

export interface TableDetail {
  schema?: string;
  name: string;
  columns: ColumnDetail[];
  primaryKey: string[];
  foreignKeys: Array<{ name: string; columns: string[]; references: string }>;
  indexes: Array<{ name: string; columns: string[]; unique: boolean }>;
}

export async function listTables(session: DriverSession, dialect: SqlDialect): Promise<TableSummary[]> {
  if (dialect === 'mysql') {
    const rows = await session.meta<{ name: string; type: string; estimate: unknown }>(
      `SELECT TABLE_NAME AS name, TABLE_TYPE AS type, TABLE_ROWS AS estimate
         FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`,
    );
    return rows.map((row) => ({
      name: String(row.name),
      kind: String(row.type).toUpperCase().includes('VIEW') ? 'view' : 'table',
      rowsEstimate: numberOrNull(row.estimate),
    }));
  }
  const rows = await session.meta<{ schema: string; name: string; kind: string; estimate: unknown }>(
    `SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind, c.reltuples::bigint AS estimate
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p', 'v', 'm')
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND n.nspname NOT LIKE 'pg\\_toast%' AND n.nspname NOT LIKE 'pg\\_temp%'
        AND has_table_privilege(c.oid, 'SELECT')
      ORDER BY n.nspname, c.relname`,
  );
  return rows.map((row) => ({
    schema: String(row.schema),
    name: String(row.name),
    kind: row.kind === 'v' || row.kind === 'm' ? 'view' : 'table',
    rowsEstimate: numberOrNull(row.estimate) === -1 ? null : numberOrNull(row.estimate),
  }));
}

export async function describeTable(
  session: DriverSession,
  dialect: SqlDialect,
  table: { schema?: string; name: string },
): Promise<TableDetail | null> {
  return dialect === 'mysql' ? describeMysql(session, table.name) : describePostgres(session, table.schema ?? 'public', table.name);
}

async function describeMysql(session: DriverSession, name: string): Promise<TableDetail | null> {
  const columns = await session.meta<{ name: string; type: string; nullable: string; dflt: unknown }>(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS dflt
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
    [name],
  );
  if (columns.length === 0) return null;
  const keys = await session.meta<{ constraintName: string; col: string; rtable: unknown; rcol: unknown }>(
    `SELECT CONSTRAINT_NAME AS constraintName, COLUMN_NAME AS col, REFERENCED_TABLE_NAME AS rtable, REFERENCED_COLUMN_NAME AS rcol
       FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
      ORDER BY CONSTRAINT_NAME, ORDINAL_POSITION`,
    [name],
  );
  const stats = await session.meta<{ name: string; col: string; nonUnique: unknown }>(
    `SELECT INDEX_NAME AS name, COLUMN_NAME AS col, NON_UNIQUE AS nonUnique
       FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
      ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    [name],
  );

  const foreign = new Map<string, { columns: string[]; table: string; referenced: string[] }>();
  const primaryKey: string[] = [];
  for (const key of keys) {
    if (key.constraintName === 'PRIMARY') primaryKey.push(String(key.col));
    else if (key.rtable) {
      const entry = foreign.get(key.constraintName) ?? { columns: [], table: String(key.rtable), referenced: [] };
      entry.columns.push(String(key.col));
      entry.referenced.push(String(key.rcol ?? ''));
      foreign.set(key.constraintName, entry);
    }
  }
  const indexes = new Map<string, { columns: string[]; unique: boolean }>();
  for (const stat of stats) {
    const entry = indexes.get(stat.name) ?? { columns: [], unique: Number(stat.nonUnique) === 0 };
    entry.columns.push(String(stat.col ?? '(expr)'));
    indexes.set(stat.name, entry);
  }

  return {
    name,
    columns: columns.map((column) => ({
      name: String(column.name),
      type: String(column.type),
      nullable: String(column.nullable).toUpperCase() === 'YES',
      default: column.dflt === null || column.dflt === undefined ? null : String(column.dflt),
    })),
    primaryKey,
    foreignKeys: [...foreign].map(([constraint, entry]) => ({
      name: constraint,
      columns: entry.columns,
      references: `${entry.table}(${entry.referenced.join(', ')})`,
    })),
    indexes: [...indexes].map(([index, entry]) => ({ name: index, ...entry })),
  };
}

async function describePostgres(session: DriverSession, schema: string, name: string): Promise<TableDetail | null> {
  const relation = await session.meta<{ oid: unknown }>(
    `SELECT c.oid AS oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1 AND c.relname = $2 AND has_table_privilege(c.oid, 'SELECT')`,
    [schema, name],
  );
  const oid = relation[0]?.oid;
  if (oid === undefined || oid === null) return null;

  const columns = await session.meta<{ name: string; type: string; nullable: boolean; dflt: string | null }>(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable,
            pg_get_expr(d.adbin, d.adrelid) AS dflt
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE a.attrelid = $1 AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`,
    [oid],
  );
  const primary = await session.meta<{ col: string }>(
    `SELECT a.attname AS col FROM pg_index i
       JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = $1 AND i.indisprimary
      ORDER BY array_position(i.indkey::int2[], a.attnum)`,
    [oid],
  );
  const foreign = await session.meta<{ name: string; cols: string; rtable: string; rcols: string }>(
    `SELECT con.conname AS name,
            (SELECT string_agg(a.attname, ',' ORDER BY k.ord) FROM unnest(con.conkey) WITH ORDINALITY k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum) AS cols,
            con.confrelid::regclass::text AS rtable,
            (SELECT string_agg(a.attname, ',' ORDER BY k.ord) FROM unnest(con.confkey) WITH ORDINALITY k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum) AS rcols
       FROM pg_constraint con WHERE con.conrelid = $1 AND con.contype = 'f' ORDER BY con.conname`,
    [oid],
  );
  const indexes = await session.meta<{ name: string; is_unique: boolean; cols: string }>(
    `SELECT ic.relname AS name, i.indisunique AS is_unique,
            (SELECT string_agg(COALESCE(a.attname, '(expr)'), ',' ORDER BY k.ord)
               FROM unnest(i.indkey::int2[]) WITH ORDINALITY k(attnum, ord)
               LEFT JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum) AS cols
       FROM pg_index i JOIN pg_class ic ON ic.oid = i.indexrelid WHERE i.indrelid = $1 ORDER BY ic.relname`,
    [oid],
  );

  return {
    schema,
    name,
    columns: columns.map((column) => ({
      name: String(column.name),
      type: String(column.type),
      nullable: Boolean(column.nullable),
      default: column.dflt ?? null,
    })),
    primaryKey: primary.map((row) => String(row.col)),
    foreignKeys: foreign.map((row) => ({
      name: String(row.name),
      columns: String(row.cols ?? '').split(',').filter(Boolean),
      references: `${row.rtable}(${String(row.rcols ?? '').split(',').filter(Boolean).join(', ')})`,
    })),
    indexes: indexes.map((row) => ({
      name: String(row.name),
      unique: Boolean(row.is_unique),
      columns: String(row.cols ?? '').split(',').filter(Boolean),
    })),
  };
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
