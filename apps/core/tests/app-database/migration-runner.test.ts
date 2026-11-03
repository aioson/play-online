import { describe, expect, it, vi } from 'vitest';

import {
  APPLIED_MIGRATIONS_SQL,
  appliedMigrationsOf,
  failedMigrationOf,
  isPlayDatabaseTarget,
  migrationFolders,
  pendingMigrations,
  redactDatabaseSecrets,
  runAppMigrations,
} from '../../src/app-database/migration-runner.js';
import { parseDatabaseTarget } from '../../src/app-database/server-provisioner.js';
import type { ScriptRunner } from '../../src/lifecycle/ports.js';

// banco-do-app (CAP-bda-migrate) — `prisma migrate deploy` of an app runs
// against the app's database with the environment the caller gives, counts
// what Prisma applied (AC-bda-11), names the migration that failed without the
// password (AC-bda-07, AC-bda-15), and refuses the Play's own database
// (BR-bda-13, AC-bda-08).

const PLAY = parseDatabaseTarget('mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online');
const APP_PASSWORD = 'AppCanary_s3cr3t-pw_0123456789';
const APP_URL = `mysql://aioson_db_probe_1a2b3c4d:${APP_PASSWORD}@127.0.0.1:3306/aioson_app_db_probe`;

const APPLIED_STDOUT = [
  'Prisma schema loaded from prisma/schema.prisma',
  'Datasource "db": MySQL database "aioson_app_db_probe" at "127.0.0.1:3306"',
  '',
  '2 migrations found in prisma/migrations',
  '',
  'Applying migration `20260911000001_init`',
  'Applying migration `20260911000002_note_done`',
  '',
  'The following migration(s) have been applied:',
  '',
  'migrations/',
  '  └─ 20260911000001_init/',
  '    └─ migration.sql',
  '  └─ 20260911000002_note_done/',
  '    └─ migration.sql',
  '',
  'All migrations have been successfully applied.',
].join('\n');

const NONE_PENDING_STDOUT = [
  'Prisma schema loaded from prisma/schema.prisma',
  '1 migration found in prisma/migrations',
  '',
  'No pending migrations to apply.',
].join('\n');

const FAILED_STDERR = [
  'Error: P3018',
  '',
  'A migration failed to apply. New migrations cannot be applied before the error is recovered from.',
  '',
  'Migration name: 20260911000003_broken',
  '',
  'Database error code: 1064',
  '',
  'Database error:',
  `You have an error in your SQL syntax near 'NOT VALID SQL' (connection ${APP_URL})`,
].join('\n');

function scripts(result: { exitCode: number; stdout?: string; stderr?: string }): ScriptRunner {
  return {
    run: vi.fn().mockResolvedValue({ exitCode: result.exitCode, stdout: result.stdout ?? '', stderr: result.stderr ?? '', durationMs: 5 }),
    hasPackageJson: vi.fn().mockResolvedValue(true),
    hasNpmScript: vi.fn().mockResolvedValue(false),
    hasPrismaSchema: vi.fn().mockResolvedValue(true),
  };
}

describe('runAppMigrations', () => {
  it("AC-bda-08: runs prisma migrate deploy with the app's DATABASE_URL, in the app directory", async () => {
    const runner = scripts({ exitCode: 0, stdout: APPLIED_STDOUT });

    const result = await runAppMigrations({
      scripts: runner,
      installDir: '/opt/aioson/play-online/apps/db-probe',
      env: { DATABASE_URL: APP_URL, NODE_ENV: 'production' },
      playTarget: PLAY,
    });

    expect(result).toEqual({ ok: true, applied: 2, appliedNames: ['20260911000001_init', '20260911000002_note_done'] });
    expect(runner.run).toHaveBeenCalledWith({
      cwd: '/opt/aioson/play-online/apps/db-probe',
      command: 'npx',
      args: ['prisma', 'migrate', 'deploy'],
      env: { DATABASE_URL: APP_URL, NODE_ENV: 'production' },
    });
  });

  it('AC-bda-11: "No pending migrations to apply." is zero applied, not a failure', async () => {
    const result = await runAppMigrations({
      scripts: scripts({ exitCode: 0, stdout: NONE_PENDING_STDOUT }),
      installDir: '/x',
      env: { DATABASE_URL: APP_URL },
      playTarget: PLAY,
    });
    expect(result).toEqual({ ok: true, applied: 0, appliedNames: [] });
  });

  it('AC-bda-07 / AC-bda-15: a failed migration is named and the message carries neither URL nor password', async () => {
    const result = await runAppMigrations({
      scripts: scripts({ exitCode: 1, stderr: FAILED_STDERR }),
      installDir: '/x',
      env: { DATABASE_URL: APP_URL },
      playTarget: PLAY,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('migration_failed');
    expect(result.failedMigration).toBe('20260911000003_broken');
    expect(result.message).toContain('20260911000003_broken');
    expect(result.message).toContain('You have an error in your SQL syntax');
    expect(result.message).not.toContain(APP_PASSWORD);
    expect(result.message).not.toContain(APP_URL);
  });

  it("BR-bda-13 (AC-bda-08): a DATABASE_URL aimed at the Play's own database is refused and nothing runs", async () => {
    const runner = scripts({ exitCode: 0, stdout: APPLIED_STDOUT });

    const result = await runAppMigrations({
      scripts: runner,
      installDir: '/x',
      // The same server and database through the other loopback alias.
      env: { DATABASE_URL: 'mysql://someone:pw@localhost/aioson_play_online' },
      playTarget: PLAY,
    });

    expect(result).toMatchObject({ ok: false, reason: 'targets_play_database' });
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe('isPlayDatabaseTarget', () => {
  it('the same server and database is the Play; another database on the same server is not', () => {
    expect(isPlayDatabaseTarget('mysql://u:p@127.0.0.1:3306/aioson_play_online', PLAY)).toBe(true);
    expect(isPlayDatabaseTarget('mysql://u:p@localhost:3306/aioson_play_online', PLAY)).toBe(true);
    expect(isPlayDatabaseTarget('mysql://u:p@127.0.0.1:3306/aioson_app_db_probe', PLAY)).toBe(false);
    expect(isPlayDatabaseTarget('mysql://u:p@db.example.com:3306/aioson_play_online', PLAY)).toBe(false);
    expect(isPlayDatabaseTarget('mysql://u:p@127.0.0.1:3307/aioson_play_online', PLAY)).toBe(false);
    expect(isPlayDatabaseTarget('mysql://u:p@127.0.0.1:3306/aioson_play_online', null)).toBe(false);
  });
});

describe('Prisma output parsing and redaction', () => {
  it('counts the applied migrations and finds the failed one in both error shapes', () => {
    expect(appliedMigrationsOf(APPLIED_STDOUT)).toEqual(['20260911000001_init', '20260911000002_note_done']);
    expect(failedMigrationOf(FAILED_STDERR)).toBe('20260911000003_broken');
    expect(
      failedMigrationOf('Error: P3009\nmigrate found failed migrations in the target database\nThe `20260911000003_broken` migration started at 2026-09-11 10:00:00 UTC failed'),
    ).toBe('20260911000003_broken');
  });

  it('removes the URL and the password in its raw and encoded forms', () => {
    const url = 'mysql://u:p%40ss%2Fword@h:3306/d';
    const text = `failed at ${url}; password p@ss/word; encoded p%40ss%2Fword`;
    const redacted = redactDatabaseSecrets(text, url);
    expect(redacted).not.toContain('p@ss/word');
    expect(redacted).not.toContain('p%40ss%2Fword');
    expect(redacted).not.toContain(url);
  });
});

// bancos-gerenciados (CAP-bgr-card-app, AC-bgr-19): the card names the pending
// migrations — the build's folders with no finished row in `_prisma_migrations`.
describe('pending migrations (AC-bgr-19)', () => {
  it("lists the build's migration folders in Prisma's order, only those with a migration.sql", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'bgr-migrations-'));
    for (const name of ['20261001_init', '20261005_notes', '20261010_tags']) {
      mkdirSync(join(dir, 'prisma', 'migrations', name), { recursive: true });
      writeFileSync(join(dir, 'prisma', 'migrations', name, 'migration.sql'), '-- sql');
    }
    mkdirSync(join(dir, 'prisma', 'migrations', 'empty_folder'), { recursive: true });
    writeFileSync(join(dir, 'prisma', 'migrations', 'migration_lock.toml'), 'provider = "mysql"');
    expect(migrationFolders(dir)).toEqual(['20261001_init', '20261005_notes', '20261010_tags']);
    expect(migrationFolders(join(dir, 'nao-existe'))).toEqual([]);
  });

  it('pending are the folders without a finished row, in order', () => {
    const folders = ['20261001_init', '20261005_notes', '20261010_tags'];
    expect(pendingMigrations(folders, ['20261001_init'])).toEqual(['20261005_notes', '20261010_tags']);
    expect(pendingMigrations(folders, folders)).toEqual([]);
    expect(pendingMigrations(folders, [])).toEqual(folders);
  });

  it('only finished, not rolled back rows count as applied', () => {
    expect(APPLIED_MIGRATIONS_SQL).toContain('finished_at IS NOT NULL');
    expect(APPLIED_MIGRATIONS_SQL).toContain('rolled_back_at IS NULL');
  });
});
