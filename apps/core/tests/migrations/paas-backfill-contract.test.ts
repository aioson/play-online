import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Contrato offline do backfill PaaS (migration 0008): garante que os dois
// migration sets preservam os dados legados e mantêm o backfill idempotente.
// A aplicação real contra MariaDB/Postgres é coberta pelos jobs de CI
// `migrations-mysql`/`migrations-postgres` e pela validação live (C-06).

const here = dirname(fileURLToPath(import.meta.url));

const MIGRATIONS = [
  {
    provider: 'mysql',
    path: join(here, '../../prisma/migrations-mysql/0008_dokploy_paas_foundation/migration.sql'),
    servicesInsert: 'INSERT INTO `services`',
    appsSource: 'FROM `apps`',
    appIdColumn: '`app_id`',
  },
  {
    provider: 'postgresql',
    path: join(here, '../../prisma/migrations-postgresql/0008_dokploy_paas_foundation/migration.sql'),
    servicesInsert: 'INSERT INTO "services"',
    appsSource: 'FROM "apps"',
    appIdColumn: '"app_id"',
  },
] as const;

describe('PaaS foundation migration backfill contract (AC-dip-005, AC-dip-PM-03)', () => {
  for (const migration of MIGRATIONS) {
    describe(`${migration.provider} migration set`, () => {
      const sql = readFileSync(migration.path, 'utf8');

      it('backfills existing App records into services preserving app_id linkage', () => {
        expect(sql).toContain(migration.servicesInsert);
        expect(sql).toContain(migration.appsSource);
        expect(sql).toContain(migration.appIdColumn);
      });

      it('creates the default project and production environment idempotently', () => {
        expect(sql).toMatch(/'default'/);
        expect(sql).toMatch(/'production'/);
        expect(sql).toMatch(/NOT EXISTS/i);
      });

      it('contains no destructive statement against legacy app data', () => {
        expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
        expect(sql).not.toMatch(/\bTRUNCATE\b/i);
        expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
      });
    });
  }
});
