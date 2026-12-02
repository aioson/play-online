import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Contrato offline das migrations do canal Projetos (0017-0018).
//
// O repo mantém três conjuntos: `migrations/` (default MySQL),
// `migrations-mysql/` (gêmeo usado pelo deploy MySQL) e
// `migrations-postgresql/` (dialeto Postgres, a alternativa suportada) — o
// cabeçalho de `schema.postgresql.prisma` declara essa convenção. Uma migration
// que entra só no default quebra silenciosamente a instalação Postgres.
//
// `refoundation-migrations-contract.test.ts` prova isso para 0014-0016, mas com
// a lista de nomes fixa: uma migration nova passa por fora dele sem falhar
// nada. A última guarda deste arquivo fecha esse buraco varrendo o diretório em
// vez de enumerar nomes, para que a próxima migration não repita a omissão.

const here = dirname(fileURLToPath(import.meta.url));
const prismaRoot = join(here, '../../prisma');
const SETS = ['migrations', 'migrations-mysql', 'migrations-postgresql'] as const;
const CHANNEL_MIGRATIONS = ['0017_delivery_channel', '0018_pending_delivery'] as const;

function read(set: string, name: string): string {
  return readFileSync(join(prismaRoot, set, name, 'migration.sql'), 'utf8');
}

function migrationNames(set: string): string[] {
  return readdirSync(join(prismaRoot, set), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

describe('delivery channel migrations 0017-0018', () => {
  it('AC-pdc-01 / AC-pdc-03: ship in all three migration sets', () => {
    for (const name of CHANNEL_MIGRATIONS) {
      for (const set of SETS) {
        expect(
          existsSync(join(prismaRoot, set, name, 'migration.sql')),
          `${set}/${name} is missing — a Postgres or MySQL install would not get it`,
        ).toBe(true);
      }
    }
  });

  it('keep the MySQL twin byte-identical to the default set', () => {
    for (const name of CHANNEL_MIGRATIONS) {
      expect(read('migrations-mysql', name), name).toBe(read('migrations', name));
    }
  });

  it('are additive only — no destructive DDL slipped in', () => {
    for (const name of CHANNEL_MIGRATIONS) {
      for (const set of SETS) {
        const sql = read(set, name).toUpperCase();
        expect(sql, `${set}/${name}`).not.toMatch(/DROP\s+TABLE/);
        expect(sql, `${set}/${name}`).not.toMatch(/DROP\s+COLUMN/);
        expect(sql, `${set}/${name}`).not.toMatch(/TRUNCATE/);
      }
    }
  });

  it('RULE-pdc-11: 0017 defaults the channel to off, so no installed app changes behaviour', () => {
    for (const set of SETS) {
      const sql = read(set, '0017_delivery_channel');
      expect(sql, set).toContain('delivery_channel_enabled');
      expect(sql, set).toContain('delivery_channel_enabled_at');
      expect(sql.toUpperCase(), set).toContain('DEFAULT FALSE');
    }
  });

  it('AC-pdc-04: 0018 deduplicates in the database, not in memory', () => {
    for (const set of SETS) {
      const sql = read(set, '0018_pending_delivery');
      expect(sql, set).toContain('pending_deliveries_app_id_delivery_id_key');
      expect(sql.toUpperCase(), set).toContain('CREATE UNIQUE INDEX');
    }
  });

  it('the pendency does not outlive its app — CASCADE, deliberately', () => {
    for (const set of SETS) {
      const sql = read(set, '0018_pending_delivery').toUpperCase();
      expect(sql, set).toContain('PENDING_DELIVERIES_APP_ID_FKEY');
      expect(sql, set).toContain('ON DELETE CASCADE');
    }
  });

  it('uses each provider dialect rather than the MySQL one twice', () => {
    const pg = read('migrations-postgresql', '0018_pending_delivery');
    const mysql = read('migrations', '0018_pending_delivery');

    // Backticks are MySQL quoting and a syntax error in Postgres. Only the
    // statements are measured: the comments quote column names in backticks on
    // purpose, and a comment cannot break a migration.
    const statements = pg
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    expect(statements, 'the Postgres twin must not carry MySQL backtick quoting').not.toContain('`');
    expect(pg).toContain('BIGSERIAL');
    expect(pg).toContain('TIMESTAMP(3)');

    expect(mysql).toContain('AUTO_INCREMENT');
    expect(mysql).toContain('DATETIME(3)');
  });

  it('every migration in the default set has a twin in both providers', () => {
    // The guard that does not need updating: the sets are compared by
    // enumeration, so a migration added to `migrations/` alone fails here even
    // when nobody names it in a test — which is exactly how 0017 and 0018 got
    // in with no twin and no failure.
    //
    // The two GitHub OAuth gaps (0006, 0007) that were pinned here were ported
    // by canal-repositorio: no allowance is left in either provider.
    const known = new Set(migrationNames('migrations'));
    for (const set of ['migrations-mysql', 'migrations-postgresql'] as const) {
      const present = new Set(migrationNames(set));
      const missing = [...known].filter((name) => !present.has(name));
      expect(missing, `${set} is missing: ${missing.join(', ')}`).toEqual([]);
    }
  });

  it('AC-CRP-15: the Postgres GitHub twins end in the shape the Prisma model declares', () => {
    // A native PostgreSQL install reached the Repository channel with no
    // `github_connections` table (P2021). The expected shape comes from
    // `model GitHubConnection` in schema.postgresql.prisma: BIGSERIAL-style id,
    // unique `github_login`, `is_active` default true, TIMESTAMP(3) clocks.
    const created = read('migrations-postgresql', '0006_github_oauth');
    const multi = read('migrations-postgresql', '0007_github_multi_account');
    const statements = (sql: string) =>
      sql
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('--'))
        .join('\n');

    for (const sql of [created, multi]) {
      expect(statements(sql), 'Postgres twins carry no MySQL backtick quoting').not.toContain('`');
      expect(statements(sql)).not.toMatch(/AUTO_INCREMENT|DATETIME|MODIFY COLUMN/);
    }
    expect(created).toContain('CREATE TABLE "github_connections"');
    for (const column of ['"access_token" VARCHAR(255) NOT NULL', '"github_login" VARCHAR(64) NOT NULL', '"avatar_url" VARCHAR(512)', '"connected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP', '"updated_at" TIMESTAMP(3) NOT NULL']) {
      expect(created).toContain(column);
    }
    expect(multi).toContain(`ALTER COLUMN "id" SET DEFAULT nextval('"github_connections_id_seq"')`);
    expect(multi).toContain('OWNED BY "github_connections"."id"');
    expect(multi).toContain('ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true');
    expect(multi).toContain('CREATE UNIQUE INDEX "github_connections_github_login_key" ON "github_connections"("github_login")');
  });
});
