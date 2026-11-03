import { EventEmitter } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { gunzipSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import {
  classifyDumpFailure,
  dumpCommand,
  DumpError,
  dumpExtension,
  mysqlDefaults,
  runSqlDump,
  type DumpProcess,
  type DumpSource,
  type SpawnLike,
} from '../../src/dumps/sql-dump.js';

// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17, AC-bgr-18) — the
// dump command never carries the password in its argv, the option file is
// gone when the dump ends, and a failure names its cause and leaves no file.

const CANARY = 'canario-S3nh4-que-nunca-aparece';
const MYSQL: DumpSource = { via: 'tcp', engine: 'mariadb', host: '127.0.0.1', port: 3306, user: 'aioson', password: CANARY, database: 'relatorios_bi' };
const POSTGRES: DumpSource = { via: 'tcp', engine: 'postgresql', host: '127.0.0.1', port: 5432, user: 'aioson', password: CANARY, database: 'relatorios_bi' };
const CONTAINER: DumpSource = { via: 'docker', engine: 'mariadb', containerRef: 'aioson-db-crm', user: 'app', password: CANARY, database: 'crm' };

interface Call {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  defaults?: string;
}

function fakeSpawn(behaviour: { stdout?: string; stderr?: string; code?: number; error?: NodeJS.ErrnoException }, calls: Call[]): SpawnLike {
  return (command, args, options) => {
    const defaultsArg = args.find((arg) => arg.startsWith('--defaults-extra-file='));
    const defaultsPath = defaultsArg?.slice('--defaults-extra-file='.length);
    calls.push({ command, args, env: options.env, ...(defaultsPath ? { defaults: readFileSync(defaultsPath, 'utf8') } : {}) });
    const child = new EventEmitter() as EventEmitter & DumpProcess;
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    Object.assign(child, { stdout, stderr });
    setImmediate(() => {
      if (behaviour.error) {
        child.emit('error', behaviour.error);
        stdout.end();
        stderr.end();
        return;
      }
      if (behaviour.stderr) stderr.write(behaviour.stderr);
      stdout.end(behaviour.stdout ?? '');
      stderr.end();
      setImmediate(() => child.emit('close', behaviour.code ?? 0));
    });
    return child;
  };
}

function scratch(): string {
  return mkdtempSync(join(tmpdir(), 'bgr-dump-'));
}

describe('the dump command', () => {
  it('MySQL over TCP: the credential in a --defaults-extra-file, the database alone', () => {
    const command = dumpCommand(MYSQL, '/opt/aioson/play-online/dumps/.dump-1.cnf');
    expect(command.command).toBe('mysqldump');
    expect(command.args[0]).toBe('--defaults-extra-file=/opt/aioson/play-online/dumps/.dump-1.cnf');
    expect(command.args.at(-1)).toBe('relatorios_bi');
    expect(command.args).toContain('--single-transaction');
    expect(command.args).not.toContain('--databases');
    expect(JSON.stringify(command)).not.toContain(CANARY);
  });

  it('PostgreSQL: pg_dump in the custom format, the password in PGPASSWORD only', () => {
    const command = dumpCommand(POSTGRES);
    expect(command.command).toBe('pg_dump');
    expect(command.args).toContain('--format=custom');
    expect(command.args.join(' ')).not.toContain(CANARY);
    expect(command.env).toEqual({ PGPASSWORD: CANARY, PGCONNECT_TIMEOUT: '10' });
  });

  it('a container: docker exec -e NAME, the value from the environment of docker', () => {
    const command = dumpCommand(CONTAINER);
    expect(command.command).toBe('docker');
    expect(command.args.slice(0, 4)).toEqual(['exec', '-e', 'MYSQL_PWD', 'aioson-db-crm']);
    expect(command.args.join(' ')).not.toContain(CANARY);
    expect(command.env).toEqual({ MYSQL_PWD: CANARY });
    expect(dumpCommand({ ...CONTAINER, engine: 'postgresql' }).args.slice(0, 5)).toEqual(['exec', '-e', 'PGPASSWORD', 'aioson-db-crm', 'pg_dump']);
  });

  it('refuses a name that could become a flag or a second argument', () => {
    for (const database of ['--all-databases', 'a b', 'a;b', '']) {
      expect(() => dumpCommand({ ...MYSQL, database }, '/x.cnf')).toThrow(DumpError);
    }
  });

  it('the option file quotes the password', () => {
    expect(mysqlDefaults({ ...MYSQL, password: 'a"b\\c' } as Extract<DumpSource, { via: 'tcp' }>)).toContain('password="a\\"b\\\\c"');
  });

  it('the file extension says the format', () => {
    expect(dumpExtension('mariadb')).toBe('.sql.gz');
    expect(dumpExtension('postgresql')).toBe('.dump');
  });
});

describe('runSqlDump', () => {
  it('writes the MySQL dump gzipped with mode 0600 and removes the option file', async () => {
    const dir = scratch();
    const calls: Call[] = [];
    const out = join(dir, 'relatorios_bi-20261013-120000Z.sql.gz');
    const result = await runSqlDump(MYSQL, out, { scratchDir: dir, spawn: fakeSpawn({ stdout: 'CREATE TABLE t (id int);\n' }, calls) });
    expect(gunzipSync(readFileSync(out)).toString()).toBe('CREATE TABLE t (id int);\n');
    expect(result.bytes).toBe(statSync(out).size);
    if (process.platform !== 'win32') expect(statSync(out).mode & 0o777).toBe(0o600);
    expect(calls[0]!.defaults).toContain(`password="${CANARY}"`);
    expect(calls[0]!.args.join(' ')).not.toContain(CANARY);
    expect(readdirSync(dir).filter((name) => name.endsWith('.cnf'))).toEqual([]);
  });

  it('writes the Postgres dump as it comes (the custom format is compressed already)', async () => {
    const dir = scratch();
    const out = join(dir, 'relatorios_bi.dump');
    await runSqlDump(POSTGRES, out, { scratchDir: dir, spawn: fakeSpawn({ stdout: 'PGDMP...' }, []) });
    expect(readFileSync(out, 'utf8')).toBe('PGDMP...');
  });

  it('a server that does not answer is server_unreachable, and no file is left', async () => {
    const dir = scratch();
    const out = join(dir, 'x.sql.gz');
    const run = runSqlDump(MYSQL, out, {
      scratchDir: dir,
      spawn: fakeSpawn({ stderr: "mysqldump: Got error: 2002: Can't connect to local server through socket", code: 2 }, []),
    });
    await expect(run).rejects.toMatchObject({ dumpCause: 'server_unreachable' });
    expect(readdirSync(dir)).toEqual([]);
  });

  it('a tool that is not installed is client_missing', async () => {
    const dir = scratch();
    const error = Object.assign(new Error('spawn pg_dump ENOENT'), { code: 'ENOENT', syscall: 'spawn pg_dump' });
    await expect(runSqlDump(POSTGRES, join(dir, 'x.dump'), { scratchDir: dir, spawn: fakeSpawn({ error }, []) })).rejects.toMatchObject({ dumpCause: 'client_missing' });
  });

  it('never overwrites a dump that is already there', async () => {
    const dir = scratch();
    const out = join(dir, 'x.sql.gz');
    writeFileSync(out, 'old');
    await expect(runSqlDump(MYSQL, out, { scratchDir: dir, spawn: fakeSpawn({ stdout: 'new' }, []) })).rejects.toBeInstanceOf(DumpError);
  });

  it('the message says the cause and what to do', async () => {
    const dir = scratch();
    const run = runSqlDump(MYSQL, join(dir, 'x.sql.gz'), { scratchDir: dir, spawn: fakeSpawn({ stderr: 'mysqldump: Error: Got errno 28 (No space left on device)', code: 3 }, []) });
    await expect(run).rejects.toThrow(/disk_full.*free space on the disk/);
  });
});

describe('classifyDumpFailure', () => {
  it.each([
    ['', { code: 'ENOSPC' }, 'disk_full'],
    ['pg_dump: error: connection to server at "127.0.0.1", port 5432 failed: Connection refused', undefined, 'server_unreachable'],
    ['pg_dump: error: aborting because of server version mismatch', undefined, 'client_version'],
    ['mysqldump: unknown variable column-statistics=0', undefined, 'client_version'],
    ['Error response from daemon: Container abc is not running', undefined, 'server_unreachable'],
    ['mysqldump: Got error: 1044: Access denied', undefined, 'failed'],
  ])('%s → %s', (stderr, err, cause) => {
    expect(classifyDumpFailure(stderr, err)).toBe(cause);
  });
});
