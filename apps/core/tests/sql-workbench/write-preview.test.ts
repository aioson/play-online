import { describe, expect, it } from 'vitest';

import type { DriverSession } from '../../src/sql-workbench/drivers/session.js';
import { classifyStatement } from '../../src/sql-workbench/statement-classifier.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';
import { ConfirmTokens, measureEffect } from '../../src/sql-workbench/write-preview.js';

// bancos-gerenciados (RULE-bgr-22, AC-bgr-09, OQ-bgr-04) — before a write the
// owner sees its effect, counted on a table the server's catalog confirms;
// the confirmation token is bound to the session, the database and the exact
// SQL, and lasts 2 minutes.

const SYSTEM = systemObjectsFor();

/** A session whose catalog has `contatos` (42 rows) and `notas` (7 rows); it records what it was asked. */
function fakeSession(dialect: 'mysql' | 'postgresql') {
  const asked: string[] = [];
  const session = {
    backendId: 1,
    meta: async (sql: string) => {
      asked.push(sql);
      if (/information_schema\.TABLES|pg_class/.test(sql)) {
        return dialect === 'mysql'
          ? [{ name: 'contatos', type: 'BASE TABLE', estimate: 40 }, { name: 'notas', type: 'BASE TABLE', estimate: 7 }]
          : [{ schema: 'public', name: 'contatos', kind: 'r', estimate: 40 }, { schema: 'crm', name: 'notas', kind: 'r', estimate: 7 }];
      }
      if (/COUNT\(\*\)/.test(sql)) return [{ n: /contatos/.test(sql) ? 42 : 7 }];
      return [];
    },
  } as unknown as DriverSession;
  return { session, asked };
}

const effect = async (sql: string, dialect: 'mysql' | 'postgresql' = 'mysql') => {
  const { session, asked } = fakeSession(dialect);
  return { effect: await measureEffect(session, dialect, classifyStatement(sql, dialect, SYSTEM)), asked };
};

describe('the effect of a write (RULE-bgr-22, AC-bgr-09)', () => {
  it('an UPDATE or DELETE without WHERE says how many rows it reaches', async () => {
    expect((await effect("UPDATE contatos SET telefone = '1'")).effect).toEqual({ kind: 'rows_affected', count: 42 });
    expect((await effect('DELETE FROM contatos')).effect).toEqual({ kind: 'rows_affected', count: 42 });
  });

  it('a DROP TABLE or TRUNCATE says how many rows go', async () => {
    expect((await effect('DROP TABLE notas')).effect).toEqual({ kind: 'rows_removed', count: 7 });
    expect((await effect('TRUNCATE TABLE contatos')).effect).toEqual({ kind: 'rows_removed', count: 42 });
  });

  it('with a WHERE, an INSERT or other DDL, nothing is counted', async () => {
    const where = await effect('UPDATE contatos SET a = 1 WHERE id = 3');
    expect(where.effect).toEqual({ kind: 'rows_affected' });
    expect(where.asked).toEqual([]);
    expect((await effect('INSERT INTO contatos (nome) VALUES (1)')).effect).toEqual({ kind: 'rows_affected' });
    expect((await effect('CREATE INDEX i ON contatos (nome)')).effect).toEqual({ kind: 'ddl' });
  });

  it('counts only a table the catalog confirms, quoted; an unknown name is not counted and never reaches a query', async () => {
    const known = await effect('DELETE FROM contatos');
    expect(known.asked.at(-1)).toBe('SELECT COUNT(*) AS n FROM `contatos`');
    const unknown = await effect('DELETE FROM `x`; DROP TABLE contatos -- `');
    expect(unknown.effect.kind).not.toBe('rows_removed');
    const missing = await effect('DELETE FROM nao_existe');
    expect(missing.effect).toEqual({ kind: 'rows_affected' });
    expect(missing.asked.some((sql) => sql.includes('nao_existe'))).toBe(false);
  });

  it('on PostgreSQL the count names the schema the catalog gave', async () => {
    const result = await effect('DROP TABLE crm.notas', 'postgresql');
    expect(result.effect).toEqual({ kind: 'rows_removed', count: 7 });
    expect(result.asked.at(-1)).toBe('SELECT COUNT(*) AS n FROM "crm"."notas"');
  });
});

describe('the confirmation token (AC-bgr-09)', () => {
  const subject = { sessionKey: 'a'.repeat(64), databaseKey: 'app:crm', sql: 'DELETE FROM contatos' };

  it('is valid for the same session, database and SQL, for 2 minutes', () => {
    let now = 1_760_000_000_000;
    const tokens = new ConfirmTokens({ now: () => now });
    const token = tokens.issue(subject);
    expect(tokens.verify(token, subject)).toBe(true);
    now += 2 * 60 * 1000 + 1;
    expect(tokens.verify(token, subject)).toBe(false);
  });

  it('does not run another SQL, another database or another session', () => {
    const tokens = new ConfirmTokens();
    const token = tokens.issue(subject);
    expect(tokens.verify(token, { ...subject, sql: 'DELETE FROM contatos WHERE id = 1' })).toBe(false);
    expect(tokens.verify(token, { ...subject, databaseKey: 'app:other' })).toBe(false);
    expect(tokens.verify(token, { ...subject, sessionKey: 'b'.repeat(64) })).toBe(false);
  });

  it('a token from another process, a forged one or none at all is refused', () => {
    const token = new ConfirmTokens().issue(subject);
    expect(new ConfirmTokens().verify(token, subject)).toBe(false);
    expect(new ConfirmTokens().verify(undefined, subject)).toBe(false);
    expect(new ConfirmTokens().verify('9999999999999.forged', subject)).toBe(false);
  });
});
