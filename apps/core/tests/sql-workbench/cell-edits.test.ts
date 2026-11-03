import { describe, expect, it } from 'vitest';

import { applyCellEdits, CellEditRequestError, type CellEdit } from '../../src/sql-workbench/cell-edits.js';
import type { DriverSession, TransactionRunner } from '../../src/sql-workbench/drivers/session.js';

// bancos-gerenciados (AC-bgr-10, BR-bgr-23) — "Aplicar alterações": names
// checked against the catalog, values as parameters, every row re-read FOR
// UPDATE and compared; one row that changed or vanished rolls everything back.

interface Table {
  [pk: string]: Record<string, string | null>;
}

function fakeSession(table: Table) {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  let outcome: 'commit' | 'rollback' | null = null;
  const session = {
    backendId: 1,
    meta: async (sql: string) => {
      if (/information_schema\.COLUMNS/.test(sql)) {
        return [
          { name: 'id', type: 'int(11)', nullable: 'NO', dflt: null },
          { name: 'nome', type: 'varchar(80)', nullable: 'NO', dflt: null },
          { name: 'telefone', type: 'varchar(20)', nullable: 'YES', dflt: null },
        ];
      }
      if (/KEY_COLUMN_USAGE/.test(sql)) return [{ constraintName: 'PRIMARY', col: 'id', rtable: null, rcol: null }];
      return [];
    },
    transaction: async <T>(fn: (tx: TransactionRunner) => Promise<{ commit: boolean; result: T }>): Promise<T> => {
      const working: Table = JSON.parse(JSON.stringify(table));
      const tx: TransactionRunner = {
        rows: async (sql, params) => {
          statements.push({ sql, params });
          const row = working[String(params[0])];
          const columns = /SELECT (.+) FROM/.exec(sql)![1]!.split(', ').map((name) => name.replace(/`/g, ''));
          return row ? [columns.map((column) => row[column] ?? null)] : [];
        },
        exec: async (sql, params) => {
          statements.push({ sql, params });
          const sets = [...sql.matchAll(/`(\w+)` = \?/g)].map((m) => m[1]!);
          const key = String(params.at(-1));
          sets.forEach((column, i) => {
            if (column !== 'id') working[key]![column] = params[i] as string | null;
          });
          return 1;
        },
      };
      const { commit, result } = await fn(tx);
      outcome = commit ? 'commit' : 'rollback';
      if (commit) Object.assign(table, working);
      return result;
    },
  } as unknown as DriverSession;
  return { session, statements, outcome: () => outcome };
}

const ROWS = (): Table => ({
  '1': { id: '1', nome: 'Ana', telefone: null },
  '2': { id: '2', nome: 'Bruno', telefone: '(11) 9000-0000' },
});

const apply = (session: DriverSession, edits: CellEdit[], primaryKey = 'id') =>
  applyCellEdits(session, 'mysql', { table: { name: 'contatos' }, primaryKey, edits });

describe('applying cell edits (AC-bgr-10)', () => {
  it('applies the edits of each row in one transaction, values as parameters', async () => {
    const table = ROWS();
    const fake = fakeSession(table);
    const result = await apply(fake.session, [
      { pk: '1', column: 'telefone', original: null, value: '(11) 98812-4410' },
      { pk: '2', column: 'nome', original: 'Bruno', value: "Bruno O'Neil" },
    ]);
    expect(result).toEqual({ kind: 'applied', applied: 2, rows: 2 });
    expect(fake.outcome()).toBe('commit');
    expect(table['1']!.telefone).toBe('(11) 98812-4410');
    expect(table['2']!.nome).toBe("Bruno O'Neil");
    expect(fake.statements.map((s) => s.sql)).toEqual([
      'SELECT `telefone` FROM `contatos` WHERE `id` = ? FOR UPDATE',
      'SELECT `nome` FROM `contatos` WHERE `id` = ? FOR UPDATE',
      'UPDATE `contatos` SET `telefone` = ? WHERE `id` = ?',
      'UPDATE `contatos` SET `nome` = ? WHERE `id` = ?',
    ]);
    expect(fake.statements.some((s) => s.sql.includes("O'Neil"))).toBe(false);
  });

  it('BR-bgr-23: a row changed since it was read stops everything — nothing changes, the key is named', async () => {
    const table = ROWS();
    table['2']!.nome = 'Bruno (mudado por outro)';
    const fake = fakeSession(table);
    const result = await apply(fake.session, [
      { pk: '1', column: 'nome', original: 'Ana', value: 'Ana Ribeiro' },
      { pk: '2', column: 'nome', original: 'Bruno', value: 'Bruno C.' },
    ]);
    expect(result).toEqual({ kind: 'conflicts', conflicts: ['2'] });
    expect(fake.outcome()).toBe('rollback');
    expect(table['1']!.nome).toBe('Ana');
    expect(fake.statements.some((s) => s.sql.startsWith('UPDATE'))).toBe(false);
  });

  it('BR-bgr-23: a row that vanished is a conflict too', async () => {
    const fake = fakeSession(ROWS());
    expect(await apply(fake.session, [{ pk: '9', column: 'nome', original: 'Zé', value: 'José' }])).toEqual({ kind: 'conflicts', conflicts: ['9'] });
  });

  it('refuses a table without that single-column key, an unknown column, the key itself and too many edits — before any statement', async () => {
    const fake = fakeSession(ROWS());
    await expect(apply(fake.session, [{ pk: '1', column: 'nome', original: 'Ana', value: 'x' }], 'nome')).rejects.toBeInstanceOf(CellEditRequestError);
    await expect(apply(fake.session, [{ pk: '1', column: 'senha`; DROP TABLE x; --', original: null, value: 'x' }])).rejects.toMatchObject({ reason: 'unknown_column' });
    await expect(apply(fake.session, [{ pk: '1', column: 'id', original: '1', value: '3' }])).rejects.toMatchObject({ reason: 'edits_primary_key' });
    const many = Array.from({ length: 501 }, (_, i) => ({ pk: String(i), column: 'nome', original: null, value: 'x' }));
    await expect(apply(fake.session, many)).rejects.toMatchObject({ reason: 'too_many_edits' });
    expect(fake.statements).toEqual([]);
  });
});
