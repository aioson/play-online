import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { ScriptRunner } from '../lifecycle/ports.js';
import { parseDatabaseTarget, type PlayDatabaseTarget } from './server-provisioner.js';

// banco-do-app (CAP-bda-migrate, RULE-bda-01, BR-bda-13, AC-bda-07, AC-bda-08,
// AC-bda-11) — `prisma migrate deploy` of an app, against the app's database
// and never the Play's.
//
// The environment is the caller's: the install hands the app's `DATABASE_URL`
// in, and the runner underneath no longer lets the core's own one leak into
// the child (`ExecFileScriptRunner`). What this module adds is the refusal
// when the URL points at the Play's own database, the count of what was
// applied, and an error that names the failed migration without the password.

const MAX_MESSAGE = 4096;

export interface RunAppMigrationsInput {
  scripts: ScriptRunner;
  installDir: string;
  /** The environment of the migrate — its `DATABASE_URL` is the app's database. */
  env: Record<string, string>;
  /** The Play's own database; a migrate aimed at it is refused (BR-bda-13). */
  playTarget: PlayDatabaseTarget | null;
  timeoutMs?: number;
}

export type RunAppMigrationsResult =
  | { ok: true; applied: number; appliedNames: string[] }
  | {
      ok: false;
      reason: 'targets_play_database' | 'migration_failed';
      failedMigration?: string;
      /** Never carries the password or the connection URL (RULE-bda-04). */
      message: string;
    };

export async function runAppMigrations(input: RunAppMigrationsInput): Promise<RunAppMigrationsResult> {
  const databaseUrl = input.env['DATABASE_URL'];
  if (databaseUrl && isPlayDatabaseTarget(databaseUrl, input.playTarget)) {
    return {
      ok: false,
      reason: 'targets_play_database',
      message: "the app's DATABASE_URL points at the Play's own database; its migrations were not run",
    };
  }

  const result = await input.scripts.run({
    cwd: input.installDir,
    command: 'npx',
    args: ['prisma', 'migrate', 'deploy'],
    env: input.env,
    ...(input.timeoutMs ? { timeoutMs: input.timeoutMs } : {}),
  });

  const output = `${result.stdout}\n${result.stderr}`;
  if (result.exitCode !== 0) {
    const failedMigration = failedMigrationOf(output);
    const detail = redactDatabaseSecrets(truncate(result.stderr.trim() || result.stdout.trim()), databaseUrl);
    return {
      ok: false,
      reason: 'migration_failed',
      ...(failedMigration ? { failedMigration } : {}),
      message: `prisma migrate deploy failed (exit=${result.exitCode})${failedMigration ? ` at ${failedMigration}` : ''}: ${detail}`,
    };
  }

  const appliedNames = appliedMigrationsOf(result.stdout);
  return { ok: true, applied: appliedNames.length, appliedNames };
}

/**
 * The same server and the same database as the Play's (BR-bda-13). Loopback
 * aliases are one host; the port defaults by engine.
 */
export function isPlayDatabaseTarget(url: string, playTarget: PlayDatabaseTarget | null): boolean {
  if (!playTarget) return false;
  const target = parseDatabaseTarget(url);
  if (!target) return false;
  return (
    target.provider === playTarget.provider &&
    sameHost(target.host, playTarget.host) &&
    target.port === playTarget.port &&
    target.database === playTarget.database
  );
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function sameHost(a: string, b: string): boolean {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return left === right || (LOOPBACK.has(left) && LOOPBACK.has(right));
}

/**
 * bancos-gerenciados (CAP-bgr-card-app, AC-bgr-19): the migrations of the
 * app's build — the folders of `prisma/migrations` that hold a
 * `migration.sql`, in the order Prisma applies them.
 */
export function migrationFolders(installDir: string): string[] {
  const root = join(installDir, 'prisma', 'migrations');
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'migration.sql')))
    .map((entry) => entry.name)
    .sort();
}

export async function isolatedMigrationFolders(installDir: string, runtime?: import('../app-runtime/client.js').AppRuntimeClient): Promise<string[]> {
  if (!runtime) return migrationFolders(installDir);
  const { app } = await runtime.scope(installDir);
  if (!await runtime.file<boolean>(app, 'exists', 'prisma/migrations')) return [];
  const names = await runtime.file<string[]>(app, 'list', 'prisma/migrations');
  const folders: string[] = [];
  for (const name of names) if (await runtime.file<boolean>(app, 'exists', `prisma/migrations/${name}/migration.sql`)) folders.push(name);
  return folders.sort();
}

/** The folders with no finished, not rolled back row in `_prisma_migrations`. */
export function pendingMigrations(folders: readonly string[], applied: readonly string[]): string[] {
  const done = new Set(applied);
  return folders.filter((name) => !done.has(name));
}

/** The query of the applied migrations, for a table that may not exist yet. */
export const APPLIED_MIGRATIONS_SQL = 'SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL';

/** The migrations Prisma reported as applied, in order. */
export function appliedMigrationsOf(stdout: string): string[] {
  return [...stdout.matchAll(/Applying migration `([^`]+)`/g)].map((match) => match[1]!);
}

/** The migration Prisma names when `migrate deploy` stops (P3018 or P3009). */
export function failedMigrationOf(output: string): string | undefined {
  return (
    /Migration name:\s*(\S+)/.exec(output)?.[1] ??
    /The `([^`]+)` migration started at .* failed/.exec(output)?.[1] ??
    undefined
  );
}

/** Removes the connection URL and its password (raw and encoded) from a text. */
export function redactDatabaseSecrets(text: string, databaseUrl: string | undefined): string {
  if (!databaseUrl) return text;
  let out = text.split(databaseUrl).join('***');
  const password = passwordOf(databaseUrl);
  if (password) {
    for (const form of new Set([password, safeDecode(password), encodeURIComponent(safeDecode(password))])) {
      if (form) out = out.split(form).join('***');
    }
  }
  return out;
}

function passwordOf(url: string): string {
  try {
    return new URL(url).password;
  } catch {
    return '';
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function truncate(text: string): string {
  return text.length <= MAX_MESSAGE ? text : `${text.slice(0, MAX_MESSAGE)}\n…(truncated)`;
}
