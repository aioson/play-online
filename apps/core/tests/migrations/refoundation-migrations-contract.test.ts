import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Contrato offline das migrations da refundação (0014–0016). O repo mantém três
// conjuntos: `migrations/` (default MySQL), `migrations-mysql/` (gêmeo usado
// pelo deploy MySQL) e `migrations-postgresql/` (dialeto Postgres, a
// alternativa suportada). Uma migration que entra só no default quebra
// silenciosamente a instalação Postgres — este teste é o que impede isso.

const here = dirname(fileURLToPath(import.meta.url));
const prismaRoot = join(here, '../../prisma');

const REFOUNDATION_MIGRATIONS = [
  '0014_app_display_columns',
  '0015_panel_security',
  '0016_managed_db_app_link',
] as const;

function read(set: string, name: string): string {
  return readFileSync(join(prismaRoot, set, name, 'migration.sql'), 'utf8');
}

describe('refoundation migrations 0014-0016', () => {
  it('ship in all three migration sets', () => {
    for (const name of REFOUNDATION_MIGRATIONS) {
      for (const set of ['migrations', 'migrations-mysql', 'migrations-postgresql']) {
        expect(
          existsSync(join(prismaRoot, set, name, 'migration.sql')),
          `${set}/${name} is missing`,
        ).toBe(true);
      }
    }
  });

  it('keep the MySQL twin byte-identical to the default set', () => {
    for (const name of REFOUNDATION_MIGRATIONS) {
      expect(read('migrations-mysql', name)).toBe(read('migrations', name));
    }
  });

  it('are additive only — no destructive DDL slipped in', () => {
    for (const name of REFOUNDATION_MIGRATIONS) {
      for (const set of ['migrations', 'migrations-postgresql']) {
        const sql = read(set, name).toUpperCase();
        expect(sql, `${set}/${name}`).not.toMatch(/DROP\s+TABLE/);
        expect(sql, `${set}/${name}`).not.toMatch(/DROP\s+COLUMN/);
        expect(sql, `${set}/${name}`).not.toMatch(/TRUNCATE/);
      }
    }
  });

  it('AC-refound-05: 0015 adds the panel security columns, tables and audit values', () => {
    const mysql = read('migrations', '0015_panel_security');
    const pg = read('migrations-postgresql', '0015_panel_security');

    for (const column of [
      'totp_secret_encrypted',
      'totp_secret_iv',
      'totp_secret_auth_tag',
      'totp_enabled_at',
    ]) {
      expect(mysql).toContain(column);
      expect(pg).toContain(column);
    }
    for (const table of ['panel_login_attempts', 'panel_recovery_codes']) {
      expect(mysql).toContain(table);
      expect(pg).toContain(table);
    }
    for (const action of ['panel_2fa_enrolled', 'panel_2fa_disabled', 'panel_login_throttled']) {
      expect(mysql).toContain(action);
      expect(pg).toContain(action);
    }
  });

  it('AC-refound-06: uninstalling an app must not orphan its managed database', () => {
    // ON DELETE SET NULL, never CASCADE: a cascade would delete the
    // database_services row together with the App and leave the Docker
    // container and volume running with no surface left to remove them.
    for (const set of ['migrations', 'migrations-postgresql']) {
      const sql = read(set, '0016_managed_db_app_link');
      expect(sql, set).toMatch(/database_services_app_id_fkey/);
      expect(sql.toUpperCase(), set).toContain('ON DELETE SET NULL');
      expect(sql.toUpperCase(), set).not.toContain('ON DELETE CASCADE');
    }
  });

  it('AC-refound-06: the Prisma schema agrees with the migration on SET NULL', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const relation = schema
      .split('\n')
      .find((line) => line.includes('app') && line.includes('references: [id]') && line.includes('App?'));

    expect(relation).toBeDefined();
    expect(relation).toContain('onDelete: SetNull');
  });
});
