import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// Offline contract of the bancos-gerenciados migrations (0031 onward). The
// three sets — `migrations/` (default MySQL), `migrations-mysql/` (the MySQL
// deploy twin) and `migrations-postgresql/` — move together, as in
// `play-vivo-migrations-contract.test.ts`. Each later migration of the feature
// joins BGR_MIGRATIONS when its phase lands; that they APPLY on a clean
// database is `harness-migrate-fresh.mjs --expect=<name>`.

const here = dirname(fileURLToPath(import.meta.url));
const prismaRoot = join(here, '../../prisma');
const SETS = ['migrations', 'migrations-mysql', 'migrations-postgresql'] as const;
const WORKBENCH = '0031_sql_workbench';
const WRITES = '0032_workbench_writes';
const SERVER_VIEW = '0033_server_view_dumps';
const SERVERS = '0034_database_servers';
const APP_REDIS = '0035_app_redis';
const BGR_MIGRATIONS = [WORKBENCH, WRITES, SERVER_VIEW, SERVERS, APP_REDIS];

/** RULE-bgr-07 (F15): every audit value of the feature lands in 0031. */
const BGR_AUDIT_VALUES = [
  'db_write_unlock',
  'db_workbench_write',
  'db_workbench_ddl',
  'db_workbench_cells_apply',
  'db_export',
  'db_dump_create',
  'db_database_create',
  'db_database_drop',
  'db_user_create',
  'db_user_change',
  'db_user_drop',
  'redis_ttl_change',
  'redis_key_delete',
  'redis_console_write',
  'redis_flush',
  'db_server_install',
  'db_server_restart',
  'db_server_uninstall',
  'db_server_password_change',
  'db_server_maxmemory_change',
  'app_redis_create',
  'app_redis_remove',
];

function read(set: string, name: string): string {
  return readFileSync(join(prismaRoot, set, name, 'migration.sql'), 'utf8');
}

/** The DDL only: the `--` lines explain the change (the reverse SQL included). */
function statements(set: string, name: string): string {
  return read(set, name)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
}

function auditValues(sql: string): string[] {
  const body = /MODIFY COLUMN `action` ENUM\(([^)]*)\)/.exec(sql)?.[1] ?? '';
  return [...body.matchAll(/'([a-z0-9_]+)'/g)].map((match) => match[1] as string);
}

describe('bancos-gerenciados migrations', () => {
  it('ship in all three migration sets, the MySQL twin byte-identical', () => {
    for (const name of BGR_MIGRATIONS) {
      for (const set of SETS) {
        expect(existsSync(join(prismaRoot, set, name, 'migration.sql')), `${set}/${name} is missing`).toBe(true);
      }
      expect(read('migrations-mysql', name), name).toBe(read('migrations', name));
    }
  });

  it('are additive only — the reverse SQL lives in the header comments, never in the DDL', () => {
    for (const name of BGR_MIGRATIONS) {
      expect(read('migrations', name), name).toMatch(/-- Reverse \(manual\):/);
      expect(read('migrations-postgresql', name), name).toMatch(/-- Reverse \(manual\):/);
      for (const set of ['migrations', 'migrations-postgresql']) {
        const sql = statements(set, name).toUpperCase();
        expect(sql, `${set}/${name}`).not.toMatch(/DROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT)/);
        expect(sql, `${set}/${name}`).not.toMatch(/\bTRUNCATE\b/);
        expect(sql, `${set}/${name}`).not.toMatch(/\bDELETE\s+FROM/);
        expect(sql, `${set}/${name}`).not.toMatch(/\bUPDATE\s+[`"]/);
      }
    }
  });
});

describe('migration 0031_sql_workbench', () => {
  it('RULE-bgr-07: adds the 22 audit values of the feature and keeps every value 0027 had, in order', () => {
    const previous = auditValues(read('migrations', '0027_background_engine'));
    const current = auditValues(read('migrations', WORKBENCH));
    expect(previous.length).toBeGreaterThan(50);
    expect(current.slice(0, previous.length)).toEqual(previous);
    expect(current.slice(previous.length)).toEqual(BGR_AUDIT_VALUES);
    for (const value of BGR_AUDIT_VALUES) {
      expect(statements('migrations-postgresql', WORKBENCH)).toContain(`ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS '${value}';`);
    }
  });

  it('RULE-bgr-26: creates workbench_credentials, one user per server and database, the secret encrypted', () => {
    const mysql = statements('migrations', WORKBENCH);
    const postgres = statements('migrations-postgresql', WORKBENCH);
    expect(mysql).toContain('CREATE TABLE `workbench_credentials`');
    expect(postgres).toContain('CREATE TABLE "workbench_credentials"');
    for (const sql of [mysql, postgres]) {
      for (const column of ['server_key', 'database_name', 'username', 'secret_encrypted', 'secret_iv', 'secret_auth_tag']) {
        expect(sql, column).toMatch(new RegExp(`["\`]${column}["\`]`));
      }
      expect(sql).not.toMatch(/["`]password["`]/);
    }
    expect(mysql).toMatch(/UNIQUE INDEX `workbench_credentials_server_key_database_name_key`\(`server_key`, `database_name`\)/);
    expect(postgres).toMatch(/CREATE UNIQUE INDEX "workbench_credentials_server_key_database_name_key" ON "workbench_credentials"\("server_key", "database_name"\)/);
  });

  it('the Prisma schema and the audit union carry the same 22 values', () => {
    const schema = readFileSync(join(prismaRoot, 'schema.prisma'), 'utf8');
    const union = readFileSync(join(here, '../../src/audit/types.ts'), 'utf8');
    for (const value of BGR_AUDIT_VALUES) {
      expect(schema, value).toMatch(new RegExp(`^\\s+${value}$`, 'm'));
      expect(union, value).toContain(`'${value}'`);
    }
    expect(schema).toContain('model WorkbenchCredential {');
  });
});

describe('migration 0032_workbench_writes', () => {
  it('RULE-bgr-04: the write seal keeps the session hashed, the target, and when it ends or was closed', () => {
    for (const sql of [statements('migrations', WRITES), statements('migrations-postgresql', WRITES)]) {
      for (const column of ['session_hash', 'target_kind', 'target_key', 'actor_user_id', 'granted_at', 'expires_at', 'revoked_at']) {
        expect(sql, column).toMatch(new RegExp(`["\`]${column}["\`]`));
      }
    }
    expect(statements('migrations', WRITES)).toContain('CREATE TABLE `workbench_write_grants`');
    expect(statements('migrations-postgresql', WRITES)).toContain('CREATE TABLE "workbench_write_grants"');
  });

  it('AC-bgr-13: saved queries have a unique, case-folded name and room for a 1 MB command', () => {
    const mysql = statements('migrations', WRITES);
    const postgres = statements('migrations-postgresql', WRITES);
    expect(mysql).toMatch(/UNIQUE INDEX `saved_queries_name_key_key`\(`name_key`\)/);
    expect(postgres).toMatch(/CREATE UNIQUE INDEX "saved_queries_name_key_key" ON "saved_queries"\("name_key"\)/);
    expect(mysql).toMatch(/`sql_text` MEDIUMTEXT NOT NULL/);
    expect(postgres).toMatch(/"sql_text" TEXT NOT NULL/);
  });
});

describe('migration 0033_server_view_dumps', () => {
  it('RULE-bgr-19: a database the server view created is recorded once per server and name', () => {
    const mysql = statements('migrations', SERVER_VIEW);
    const postgres = statements('migrations-postgresql', SERVER_VIEW);
    expect(mysql).toContain('CREATE TABLE `standalone_databases`');
    expect(postgres).toContain('CREATE TABLE "standalone_databases"');
    expect(mysql).toMatch(/UNIQUE INDEX `standalone_databases_server_key_name_key`\(`server_key`, `name`\)/);
    expect(postgres).toMatch(/CREATE UNIQUE INDEX "standalone_databases_server_key_name_key" ON "standalone_databases"\("server_key", "name"\)/);
  });

  it('RULE-bgr-08: each dump is recorded with its target, reason, file and removal — never a credential', () => {
    for (const sql of [statements('migrations', SERVER_VIEW), statements('migrations-postgresql', SERVER_VIEW)]) {
      for (const column of ['server_key', 'target_kind', 'target', 'app_slug', 'reason', 'file_name', 'size_bytes', 'created_by', 'created_at', 'removed_at']) {
        expect(sql, column).toMatch(new RegExp(`["\`]${column}["\`]`));
      }
      expect(sql).not.toMatch(/password|secret/i);
    }
    expect(statements('migrations', SERVER_VIEW)).toContain('INDEX `database_dumps_created_at_idx`(`created_at`)');
  });
});

describe('migration 0034_database_servers', () => {
  it('RULE-bgr-10/12: one row per server key, the admin credential only encrypted', () => {
    for (const sql of [statements('migrations', SERVERS), statements('migrations-postgresql', SERVERS)]) {
      for (const column of ['server_key', 'engine', 'state', 'version', 'port', 'unit', 'data_dir', 'admin_user', 'admin_secret_encrypted', 'admin_secret_iv', 'admin_secret_auth_tag', 'maxmemory_mb', 'removed_at']) {
        expect(sql, column).toMatch(new RegExp(`["\`]${column}["\`]`));
      }
      expect(sql).not.toMatch(/["`]admin_password["`]|["`]password["`]/);
    }
    expect(statements('migrations', SERVERS)).toContain('UNIQUE INDEX `database_servers_server_key_key`(`server_key`)');
  });

  it('RULE-bgr-23: a running job holds a unique active key, so a second install finds it', () => {
    expect(statements('migrations', SERVERS)).toContain('UNIQUE INDEX `database_server_jobs_active_key_key`(`active_key`)');
    expect(statements('migrations-postgresql', SERVERS)).toContain('CREATE UNIQUE INDEX "database_server_jobs_active_key_key" ON "database_server_jobs"("active_key")');
  });
});

describe('migration 0035_app_redis', () => {
  it('RULE-bgr-13: one Redis per app, removed with it, with user and prefix — never a password nor a URL', () => {
    for (const sql of [statements('migrations', APP_REDIS), statements('migrations-postgresql', APP_REDIS)]) {
      for (const column of ['app_id', 'kind', 'prefix', 'username', 'host', 'redis_plan']) {
        expect(sql, column).toMatch(new RegExp(`["\`]${column}["\`]`));
      }
      expect(sql).not.toMatch(/["`](password|url|secret)["`]/i);
      expect(sql).toMatch(/ON DELETE CASCADE/);
    }
    expect(statements('migrations', APP_REDIS)).toContain('UNIQUE INDEX `app_redis_app_id_key` (`app_id`)');
  });
});
