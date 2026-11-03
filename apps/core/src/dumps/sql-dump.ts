import { spawn as nodeSpawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17, AC-bgr-18) — one
// dump of one database, in the format the engine's own tool restores:
//
// - MySQL/MariaDB: `mysqldump` of the database alone (no `CREATE DATABASE`),
//   gzipped — `gunzip -c <file> | mysql <new_database>` restores it anywhere.
//   The credential goes in a `--defaults-extra-file` of mode 0600 next to the
//   dumps, removed when the dump ends.
// - PostgreSQL: `pg_dump --format=custom` — `pg_restore -d <new_database>`
//   restores it. The password goes in `PGPASSWORD`, never in the argv.
// - A database in a container of the old managed-database surface: the same
//   tools inside the container through `docker exec -e MYSQL_PWD` (or
//   `-e PGPASSWORD`), the value taken from the environment of the `docker`
//   process, so it is not in the argv either.
//
// A failure says its cause — disk full, server unreachable, client version,
// client missing — and removes the partial file.

export type DumpEngine = 'mysql' | 'mariadb' | 'postgresql';

export type DumpSource =
  | { via: 'tcp'; engine: DumpEngine; host: string; port: number; user: string; password: string; database: string }
  | { via: 'docker'; engine: DumpEngine; containerRef: string; user: string; password: string; database: string };

export type DumpCause = 'disk_full' | 'server_unreachable' | 'client_version' | 'client_missing' | 'failed';

const WHAT_TO_DO: Record<DumpCause, string> = {
  disk_full: 'free space on the disk of the Play and try again',
  server_unreachable: 'check that the database server is running (Serviços) and try again',
  client_version: 'the dump tool on the Play does not match the server version; update mariadb-client or postgresql-client',
  client_missing: 'install mariadb-client and postgresql-client on the Play (the installer does it) and try again',
  failed: 'read the cause above and try again',
};

export class DumpError extends Error {
  constructor(
    readonly dumpCause: DumpCause,
    detail: string,
  ) {
    super(`the dump failed (${dumpCause}): ${detail}. ${WHAT_TO_DO[dumpCause]}`);
    this.name = 'DumpError';
  }
}

export interface DumpProcess {
  stdout: Readable;
  stderr: Readable;
  on(event: 'close', listener: (code: number | null) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
}

export type SpawnLike = (command: string, args: string[], options: { env: NodeJS.ProcessEnv }) => DumpProcess;

export interface DumpCommand {
  command: string;
  args: string[];
  /** Added to the environment of the child; the password lives here, never in `args`. */
  env: Record<string, string>;
}

const NAME = /^[A-Za-z0-9_$][A-Za-z0-9_$.-]{0,127}$/;
const MYSQL_FLAGS = ['--single-transaction', '--quick', '--routines', '--triggers', '--no-tablespaces', '--hex-blob', '--default-character-set=utf8mb4'];
const POSTGRES_FLAGS = ['--format=custom', '--no-owner', '--no-privileges'];

export function dumpExtension(engine: DumpEngine): '.sql.gz' | '.dump' {
  return engine === 'postgresql' ? '.dump' : '.sql.gz';
}

/** The command line of a dump. `defaultsFile` is the MySQL option file over TCP. */
export function dumpCommand(source: DumpSource, defaultsFile?: string): DumpCommand {
  for (const value of [source.user, source.database, ...(source.via === 'docker' ? [source.containerRef] : [])]) {
    if (!NAME.test(value)) throw new DumpError('failed', `refusing an unsafe name '${value}'`);
  }
  const postgres = source.engine === 'postgresql';
  if (source.via === 'docker') {
    const variable = postgres ? 'PGPASSWORD' : 'MYSQL_PWD';
    const tool = postgres ? ['pg_dump', ...POSTGRES_FLAGS, '-U', source.user, source.database] : ['mysqldump', '-u', source.user, ...MYSQL_FLAGS, source.database];
    return { command: 'docker', args: ['exec', '-e', variable, source.containerRef, ...tool], env: { [variable]: source.password } };
  }
  if (postgres) {
    return {
      command: 'pg_dump',
      args: [...POSTGRES_FLAGS, '-h', source.host, '-p', String(source.port), '-U', source.user, '-d', source.database],
      env: { PGPASSWORD: source.password, PGCONNECT_TIMEOUT: '10' },
    };
  }
  if (!defaultsFile) throw new Error('a MySQL dump over TCP needs its defaults file');
  return { command: 'mysqldump', args: [`--defaults-extra-file=${defaultsFile}`, ...MYSQL_FLAGS, source.database], env: {} };
}

/** The `[client]` option file of `mysqldump`: the password quoted, never on the command line. */
export function mysqlDefaults(source: Extract<DumpSource, { via: 'tcp' }>): string {
  const quote = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return ['[client]', `user=${quote(source.user)}`, `password=${quote(source.password)}`, `host=${quote(source.host)}`, `port=${source.port}`, ''].join('\n');
}

/** The cause of a failed dump, from the tool's stderr and the error of the file write. */
export function classifyDumpFailure(stderr: string, err?: unknown): DumpCause {
  const code = (err as { code?: string } | undefined)?.code;
  if (code === 'ENOSPC' || /no space left|disk full|errcode: 28/i.test(stderr)) return 'disk_full';
  if (code === 'ENOENT' && (err as { syscall?: string } | undefined)?.syscall?.startsWith('spawn')) return 'client_missing';
  if (/can't connect|connection refused|could not connect|unknown (mysql|mariadb) server host|could not translate host name|timeout expired|lost connection|is the server running|no such container|is not running/i.test(stderr)) {
    return 'server_unreachable';
  }
  if (/server version mismatch|aborting because of server version|unknown variable|unknown option|column[_ ]statistics|unsupported version/i.test(stderr)) return 'client_version';
  return 'failed';
}

export interface RunSqlDumpDeps {
  spawn?: SpawnLike;
  /** Where the MySQL option file is written: the dumps folder (mode 0700). */
  scratchDir: string;
}

/** Writes the dump to `outPath` (mode 0600) and returns its size. Throws `DumpError`. */
export async function runSqlDump(source: DumpSource, outPath: string, deps: RunSqlDumpDeps): Promise<{ bytes: number }> {
  const spawn = deps.spawn ?? ((command, args, options) => nodeSpawn(command, args, { env: options.env, stdio: ['ignore', 'pipe', 'pipe'] }) as DumpProcess);
  const defaultsFile = source.via === 'tcp' && source.engine !== 'postgresql' ? join(deps.scratchDir, `.dump-${randomBytes(8).toString('hex')}.cnf`) : undefined;
  try {
    if (defaultsFile && source.via === 'tcp') await writeFile(defaultsFile, mysqlDefaults(source), { mode: 0o600, flag: 'wx' });
    const command = dumpCommand(source, defaultsFile);
    const child = spawn(command.command, command.args, { env: { ...process.env, ...command.env } });
    await streamDump(child, outPath, source.engine !== 'postgresql');
    return { bytes: (await stat(outPath)).size };
  } catch (err) {
    await rm(outPath, { force: true }).catch(() => undefined);
    if (err instanceof DumpError) throw err;
    throw new DumpError(classifyDumpFailure('', err), err instanceof Error ? err.message : String(err));
  } finally {
    if (defaultsFile) await rm(defaultsFile, { force: true }).catch(() => undefined);
  }
}

async function streamDump(child: DumpProcess, outPath: string, gzip: boolean): Promise<void> {
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    if (stderr.length < 4096) stderr += chunk.toString('utf8');
  });
  const exited = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  const out: Writable = createWriteStream(outPath, { mode: 0o600, flags: 'wx' });
  const written = gzip ? pipeline(child.stdout, createGzip(), out) : pipeline(child.stdout, out);
  let code: number | null;
  try {
    [code] = await Promise.all([exited, written]);
  } catch (err) {
    throw new DumpError(classifyDumpFailure(stderr, err), firstLine(stderr) || (err instanceof Error ? err.message : String(err)));
  }
  if (code !== 0) throw new DumpError(classifyDumpFailure(stderr), firstLine(stderr) || `the dump tool exited with code ${code}`);
}

function firstLine(text: string): string {
  return text.split('\n').map((line) => line.trim()).find(Boolean)?.slice(0, 300) ?? '';
}
