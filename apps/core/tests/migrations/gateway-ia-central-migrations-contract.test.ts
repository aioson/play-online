import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Contrato offline da migration do gateway-ia-central (0025). O repo mantém
// três conjuntos: `migrations/` (default MySQL), `migrations-mysql/` (gêmeo
// usado pelo deploy MySQL) e `migrations-postgresql/` (dialeto Postgres). Uma
// migration que entra só no default quebra a instalação Postgres em silêncio —
// a mesma guarda de `licenca-por-workspace-migrations-contract.test.ts`.

const here = dirname(fileURLToPath(import.meta.url));
const prismaRoot = join(here, '../../prisma');
const MIGRATION = '0025_ai_platform_revocation';
const NEW_AUDIT_VALUES = [
  'ai_credential_revoked',
  'ai_credential_revoke_failed',
  'ai_credential_revoke_abandoned',
  'ai_platform_reconnected',
];

function read(set: string, name: string): string {
  return readFileSync(join(prismaRoot, set, name, 'migration.sql'), 'utf8');
}

/** Só o DDL: as linhas `--` explicam a mudança (inclusive o SQL reverso). */
function statements(set: string, name: string): string {
  return read(set, name)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
}

describe('gateway-ia-central migration 0025', () => {
  it('ships in all three migration sets', () => {
    for (const set of ['migrations', 'migrations-mysql', 'migrations-postgresql']) {
      expect(existsSync(join(prismaRoot, set, MIGRATION, 'migration.sql')), `${set}/${MIGRATION} is missing`).toBe(true);
    }
  });

  it('keeps the MySQL twin byte-identical to the default set', () => {
    expect(read('migrations-mysql', MIGRATION)).toBe(read('migrations', MIGRATION));
  });

  it('is additive only — the reverse SQL lives in comments, never in the DDL', () => {
    for (const set of ['migrations', 'migrations-postgresql']) {
      const sql = statements(set, MIGRATION).toUpperCase();
      expect(sql, set).not.toMatch(/DROP\s+TABLE/);
      expect(sql, set).not.toMatch(/DROP\s+COLUMN/);
      expect(sql, set).not.toMatch(/TRUNCATE/);
      expect(sql, set).not.toMatch(/\bUPDATE\s+[`"]/);
    }
  });

  it('AC-gic-16: creates the pending revocation queue in both dialects', () => {
    expect(statements('migrations', MIGRATION)).toMatch(/CREATE TABLE `pending_ai_revocations`/);
    expect(statements('migrations-postgresql', MIGRATION)).toMatch(/CREATE TABLE "pending_ai_revocations"/);
    for (const set of ['migrations', 'migrations-postgresql']) {
      const sql = statements(set, MIGRATION);
      // The credential only ever goes in encrypted: three columns, no plain one.
      for (const column of ['credential_encrypted', 'credential_iv', 'credential_auth_tag', 'next_attempt_at', 'first_failed_at']) {
        expect(sql, `${set}/${column}`).toContain(column);
      }
      expect(sql, set).not.toMatch(/["`]credential["`]/);
    }
  });

  it('AC-gic-23: adds a nullable ai_platform_state to apps and install_sessions', () => {
    expect(statements('migrations', MIGRATION)).toMatch(/ALTER TABLE `apps` ADD COLUMN `ai_platform_state` VARCHAR\(32\) NULL/);
    expect(statements('migrations', MIGRATION)).toMatch(/ALTER TABLE `install_sessions` ADD COLUMN `ai_platform_state` VARCHAR\(32\) NULL/);
    expect(statements('migrations-postgresql', MIGRATION)).toMatch(/ALTER TABLE "apps" ADD COLUMN "ai_platform_state" VARCHAR\(32\);/);
    expect(statements('migrations-postgresql', MIGRATION)).toMatch(/ALTER TABLE "install_sessions" ADD COLUMN "ai_platform_state" VARCHAR\(32\);/);
  });

  it('adds the four audit values in both dialects', () => {
    for (const action of NEW_AUDIT_VALUES) {
      expect(read('migrations', MIGRATION), `mysql/${action}`).toContain(`'${action}'`);
      expect(read('migrations-postgresql', MIGRATION), `postgresql/${action}`).toMatch(
        new RegExp(`ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS '${action}'`),
      );
    }
  });

  it('the MySQL enum rewrite keeps every value 0024 had', () => {
    const previous = read('migrations', '0024_installation_workspace_link');
    const current = read('migrations', MIGRATION);
    const values = [...previous.matchAll(/^\s*'([a-z0-9_]+)',?$/gm)].map((match) => match[1]);

    expect(values.length).toBeGreaterThan(40);
    for (const value of values) expect(current, value).toContain(`'${value}'`);
  });

  it('the schema declares the same four values the migration adds', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const postgresSchema = readFileSync(join(prismaRoot, 'schema.postgresql.prisma'), 'utf8');
    for (const action of NEW_AUDIT_VALUES) {
      expect(schema).toMatch(new RegExp(`^\\s+${action}$`, 'm'));
      expect(postgresSchema).toMatch(new RegExp(`^\\s+${action}$`, 'm'));
    }
    expect(postgresSchema).toContain('model PendingAiRevocation');
  });
});
