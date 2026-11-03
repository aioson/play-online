import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Contrato offline da migration do banco-do-app (0026). Os três conjuntos —
// `migrations/` (default MySQL), `migrations-mysql/` (gêmeo do deploy MySQL) e
// `migrations-postgresql/` — precisam andar juntos: uma migration que entra só
// no default quebra a instalação Postgres em silêncio (mesma guarda de
// `gateway-ia-central-migrations-contract.test.ts`). Que ela APLICA num banco
// limpo nos dois providers é o `harness-migrate-fresh.mjs`.

const here = dirname(fileURLToPath(import.meta.url));
const prismaRoot = join(here, '../../prisma');
const MIGRATION = '0026_app_databases';
const NEW_AUDIT_VALUES = ['app_database_create', 'app_database_migrate', 'app_database_remove'];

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

describe('banco-do-app migration 0026', () => {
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

  it('AC-bda-03 (RULE-bda-02): app_databases has one row per app, cascades with it, and holds no password', () => {
    const mysql = statements('migrations', MIGRATION);
    const postgres = statements('migrations-postgresql', MIGRATION);
    expect(mysql).toMatch(/CREATE TABLE `app_databases`/);
    expect(mysql).toMatch(/UNIQUE INDEX `app_databases_app_id_key` \(`app_id`\)/);
    expect(mysql).toMatch(/FOREIGN KEY \(`app_id`\) REFERENCES `apps`\(`id`\)\s+ON DELETE CASCADE/);
    expect(postgres).toMatch(/CREATE TABLE "app_databases"/);
    expect(postgres).toMatch(/CREATE UNIQUE INDEX "app_databases_app_id_key" ON "app_databases"\("app_id"\)/);
    expect(postgres).toMatch(/FOREIGN KEY \("app_id"\) REFERENCES "apps"\("id"\) ON DELETE CASCADE/);
    for (const sql of [mysql, postgres]) {
      for (const column of ['kind', 'engine', 'database_name', 'username', 'host', 'port']) {
        expect(sql).toMatch(new RegExp(`["\`]${column}["\`]`));
      }
      expect(sql.toLowerCase()).not.toMatch(/password|secret/);
    }
  });

  it('AC-bda-01: install_sessions keeps the plan and the engine, both nullable', () => {
    expect(statements('migrations', MIGRATION)).toMatch(/ADD COLUMN `database_plan` VARCHAR\(16\) NULL/);
    expect(statements('migrations', MIGRATION)).toMatch(/ADD COLUMN `database_engine` VARCHAR\(16\) NULL/);
    expect(statements('migrations-postgresql', MIGRATION)).toMatch(/ALTER TABLE "install_sessions" ADD COLUMN "database_plan" VARCHAR\(16\);/);
    expect(statements('migrations-postgresql', MIGRATION)).toMatch(/ALTER TABLE "install_sessions" ADD COLUMN "database_engine" VARCHAR\(16\);/);
  });

  it('AC-bda-01: the wizard step `database` exists in both dialects, and the MySQL rewrite keeps every step', () => {
    const mysql = read('migrations', MIGRATION);
    const stepEnum = /MODIFY COLUMN `step` ENUM\(([^)]*)\)/.exec(mysql)?.[1] ?? '';
    const steps = [...stepEnum.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect(steps).toEqual(['url', 'envs', 'database', 'auth', 'review', 'installing', 'done', 'cancelled', 'error']);
    expect(mysql).toMatch(/NOT NULL DEFAULT 'url'/);
    expect(read('migrations-postgresql', MIGRATION)).toMatch(/ALTER TYPE "WizardStep" ADD VALUE IF NOT EXISTS 'database' AFTER 'envs'/);
  });

  it('AC-bda-15: adds the three audit values in both dialects', () => {
    for (const action of NEW_AUDIT_VALUES) {
      expect(read('migrations', MIGRATION), `mysql/${action}`).toContain(`'${action}'`);
      expect(read('migrations-postgresql', MIGRATION), `postgresql/${action}`).toMatch(
        new RegExp(`ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS '${action}'`),
      );
    }
  });

  it('the MySQL enum rewrite keeps every audit value 0025 had', () => {
    const previous = read('migrations', '0025_ai_platform_revocation');
    const current = read('migrations', MIGRATION);
    const values = [...previous.matchAll(/^\s*'([a-z0-9_]+)',?$/gm)].map((match) => match[1]);

    expect(values.length).toBeGreaterThan(50);
    for (const value of values) expect(current, value).toContain(`'${value}'`);
  });

  it('both schemas declare what the migration creates', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const postgresSchema = readFileSync(join(prismaRoot, 'schema.postgresql.prisma'), 'utf8');
    for (const source of [schema, postgresSchema]) {
      for (const action of NEW_AUDIT_VALUES) expect(source).toMatch(new RegExp(`^\\s+${action}$`, 'm'));
      expect(source).toContain('model AppDatabase');
      expect(source).toContain('@@map("app_databases")');
      expect(source).toMatch(/databasePlan\s+String\?\s+@map\("database_plan"\)/);
      expect(source).toMatch(/enum WizardStep \{[^}]*\bdatabase\b[^}]*\}/);
    }
  });
});
