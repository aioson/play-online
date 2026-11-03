import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Contrato offline da migration da licenca-por-workspace (0024). O repo mantém
// três conjuntos: `migrations/` (default MySQL), `migrations-mysql/` (gêmeo
// usado pelo deploy MySQL) e `migrations-postgresql/` (dialeto Postgres, a
// alternativa suportada). Uma migration que entra só no default quebra
// silenciosamente a instalação Postgres — esta guarda é o que impede isso, do
// mesmo jeito que `refoundation-migrations-contract.test.ts` faz para 0014–0016.

const here = dirname(fileURLToPath(import.meta.url));
const prismaRoot = join(here, '../../prisma');
const MIGRATION = '0024_installation_workspace_link';

function read(set: string, name: string): string {
  return readFileSync(join(prismaRoot, set, name, 'migration.sql'), 'utf8');
}

/** Só o DDL: as linhas `--` explicam a mudança e não a executam. */
function statements(set: string, name: string): string {
  return read(set, name)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
}

describe('licenca-por-workspace migration 0024', () => {
  it('ships in all three migration sets', () => {
    for (const set of ['migrations', 'migrations-mysql', 'migrations-postgresql']) {
      expect(
        existsSync(join(prismaRoot, set, MIGRATION, 'migration.sql')),
        `${set}/${MIGRATION} is missing`,
      ).toBe(true);
    }
  });

  it('keeps the MySQL twin byte-identical to the default set', () => {
    expect(read('migrations-mysql', MIGRATION)).toBe(read('migrations', MIGRATION));
  });

  it('is additive only — no destructive DDL slipped in', () => {
    for (const set of ['migrations', 'migrations-postgresql']) {
      const sql = statements(set, MIGRATION).toUpperCase();
      expect(sql, `${set}/${MIGRATION}`).not.toMatch(/DROP\s+TABLE/);
      expect(sql, `${set}/${MIGRATION}`).not.toMatch(/DROP\s+COLUMN/);
      expect(sql, `${set}/${MIGRATION}`).not.toMatch(/TRUNCATE/);
    }
  });

  it('AC-lpw-09: adds a nullable installations.project_id in both dialects', () => {
    const mysql = statements('migrations', MIGRATION);
    const pg = statements('migrations-postgresql', MIGRATION);

    expect(mysql).toMatch(/ALTER TABLE `installations` ADD COLUMN `project_id` VARCHAR\(64\) NULL/);
    expect(pg).toMatch(/ALTER TABLE "installations" ADD COLUMN "project_id" VARCHAR\(64\);/);
    // Nullable is the whole point: an instalação that never linked a workspace
    // is a valid row, so no NOT NULL on the new column and no backfill anywhere.
    expect(pg.toUpperCase()).not.toContain('NOT NULL');
    expect(mysql.toUpperCase()).not.toContain('UPDATE `INSTALLATIONS`');
  });

  it('AC-lpw-11: leaves vps_hostname alone — linking must not erase the machine', () => {
    for (const set of ['migrations', 'migrations-postgresql']) {
      expect(statements(set, MIGRATION), set).not.toContain('vps_hostname');
    }
  });

  it('AC-lpw-09 / AC-lpw-14: adds the three audit values in both dialects', () => {
    const mysql = read('migrations', MIGRATION);
    const pg = read('migrations-postgresql', MIGRATION);

    for (const action of [
      'panel_workspace_linked',
      'panel_workspace_link_failed',
      'panel_session_revoked',
    ]) {
      expect(mysql, `mysql/${action}`).toContain(action);
      expect(pg, `postgresql/${action}`).toContain(action);
    }
  });

  it('the MySQL enum rewrite keeps every value the previous migration had', () => {
    // MySQL redefines the whole ENUM on every add, so a dropped value is a
    // silent data loss on rows that already carry it. 0023 is the baseline.
    const previous = read('migrations', '0023_provisioning_audit');
    const current = read('migrations', MIGRATION);
    const values = [...previous.matchAll(/^\s*'([a-z0-9_]+)',?$/gm)].map((m) => m[1]);

    expect(values.length).toBeGreaterThan(40);
    for (const value of values) {
      expect(current, `0024 dropped '${value}'`).toContain(`'${value}'`);
    }
  });

  it('both Prisma schemas carry the column and the three audit values', () => {
    for (const schema of ['schema.prisma', 'schema.postgresql.prisma']) {
      const text = readFileSync(join(prismaRoot, schema), 'utf8');
      expect(text, schema).toContain('@map("project_id")');
      for (const action of [
        'panel_workspace_linked',
        'panel_workspace_link_failed',
        'panel_session_revoked',
      ]) {
        expect(text, `${schema}/${action}`).toContain(action);
      }
    }
  });
});
