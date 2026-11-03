import type { Cell } from './result-limits.js';
import type { DriverSession } from './drivers/session.js';
import { describeTable } from './schema-inspector.js';
import type { SqlDialect } from './statement-classifier.js';
import { quoteMysql, quotePostgres } from './write-preview.js';

// bancos-gerenciados (AC-bgr-10, BR-bgr-23) — "Aplicar alterações" of the
// grid. The table, its single-column primary key and every edited column are
// checked against the server's own catalog before any name is quoted into a
// statement; values and keys always go as bound parameters.
//
// Inside one transaction each edited row is read again by its key `FOR
// UPDATE` and compared, column by column, with the value the grid had read.
// A row that changed or vanished since then stops everything: the transaction
// is rolled back, nothing changes, and the answer names the conflicting keys
// so the owner can reload.

export const MAX_CELL_EDITS = 500;

export interface CellEdit {
  pk: string;
  column: string;
  /** The value the grid showed, as text; null for NULL. */
  original: string | null;
  /** The new value, as text; null for NULL. */
  value: string | null;
}

export type ApplyEditsResult = { kind: 'applied'; applied: number; rows: number } | { kind: 'conflicts'; conflicts: string[] };

/** Why the edits cannot even be tried; the router answers BAD_REQUEST. */
export class CellEditRequestError extends Error {
  constructor(
    readonly reason: 'table_not_found' | 'primary_key_mismatch' | 'unknown_column' | 'too_many_edits' | 'edits_primary_key',
    message: string,
  ) {
    super(message);
    this.name = 'CellEditRequestError';
  }
}

export async function applyCellEdits(
  session: DriverSession,
  dialect: SqlDialect,
  input: { table: { schema?: string; name: string }; primaryKey: string; edits: CellEdit[] },
): Promise<ApplyEditsResult> {
  if (input.edits.length === 0) return { kind: 'applied', applied: 0, rows: 0 };
  if (input.edits.length > MAX_CELL_EDITS) throw new CellEditRequestError('too_many_edits', `at most ${MAX_CELL_EDITS} edits at once`);

  const detail = await describeTable(session, dialect, input.table);
  if (!detail) throw new CellEditRequestError('table_not_found', `the table ${input.table.name} does not exist`);
  if (detail.primaryKey.length !== 1 || detail.primaryKey[0] !== input.primaryKey) {
    throw new CellEditRequestError('primary_key_mismatch', 'the table has no single-column primary key with that name');
  }
  const columns = new Set(detail.columns.map((column) => column.name));
  for (const edit of input.edits) {
    if (!columns.has(edit.column)) throw new CellEditRequestError('unknown_column', `the table has no column ${edit.column}`);
    if (edit.column === input.primaryKey) throw new CellEditRequestError('edits_primary_key', 'the primary key is not edited from the grid');
  }

  const quote = dialect === 'mysql' ? quoteMysql : quotePostgres;
  const table = dialect === 'mysql' ? quote(detail.name) : `${quote(detail.schema ?? 'public')}.${quote(detail.name)}`;
  const pk = quote(input.primaryKey);
  const byRow = groupByRow(input.edits);
  const placeholder = (n: number) => (dialect === 'mysql' ? '?' : `$${n}`);

  return session.transaction<ApplyEditsResult>(async (tx) => {
    const conflicts: string[] = [];
    for (const [key, edits] of byRow) {
      const names = edits.map((edit) => edit.column);
      const current = await tx.rows(
        `SELECT ${names.map(quote).join(', ')} FROM ${table} WHERE ${pk} = ${placeholder(1)} FOR UPDATE`,
        [key],
      );
      const row = current[0];
      if (!row || current.length !== 1 || edits.some((edit, i) => !sameValue(row[i], edit.original))) conflicts.push(key);
    }
    if (conflicts.length > 0) return { commit: false, result: { kind: 'conflicts', conflicts } };

    let applied = 0;
    for (const [key, edits] of byRow) {
      const assignments = edits.map((edit, i) => `${quote(edit.column)} = ${placeholder(i + 1)}`).join(', ');
      await tx.exec(`UPDATE ${table} SET ${assignments} WHERE ${pk} = ${placeholder(edits.length + 1)}`, [...edits.map((edit) => edit.value), key]);
      applied += edits.length;
    }
    return { commit: true, result: { kind: 'applied', applied, rows: byRow.size } };
  });
}

/** One entry per row; the last edit of a cell wins. */
function groupByRow(edits: CellEdit[]): Map<string, CellEdit[]> {
  const rows = new Map<string, Map<string, CellEdit>>();
  for (const edit of edits) {
    const row = rows.get(edit.pk) ?? new Map<string, CellEdit>();
    row.set(edit.column, edit);
    rows.set(edit.pk, row);
  }
  return new Map([...rows].map(([key, cells]) => [key, [...cells.values()]]));
}

function sameValue(current: Cell | undefined, original: string | null): boolean {
  if (current === undefined) return false;
  if (current === null || original === null) return current === original;
  return typeof current === 'string' && current === original;
}
