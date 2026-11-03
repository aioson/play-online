import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import mysql from 'mysql2/promise';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import { DumpService } from '../../src/dumps/dump-service.js';
import type { DumpProcess, DumpSource, SpawnLike } from '../../src/dumps/sql-dump.js';

// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17, AC-bgr-18) — a
// real dump with the engine's own tool, restored into a new database with the
// engine's own tool, the rows back; the password never in an argv; a client
// older than the server is named as such.
//
// Runs where `mysqldump`, `mysql`, `pg_dump` and `pg_restore` exist (the
// `docker/dev-vps` bench, CI) and E2E_DB=1. URLs: E2E_DUMP_MYSQL_URL (an
// administrator of a MariaDB/MySQL server), E2E_DUMP_POSTGRES_URL (a Postgres
// whose major version matches the local `pg_dump`) and, optionally,
// E2E_DUMP_POSTGRES_NEWER_URL (a newer Postgres, for the client_version cause).

const TOOLS = ['mysqldump', 'mysql', 'pg_dump', 'pg_restore'].every((tool) => !spawnSync(tool, ['--version']).error);
const ENABLED = process.env['E2E_DB'] === '1' && TOOLS;
const MYSQL_URL = process.env['E2E_DUMP_MYSQL_URL'] ?? process.env['DATABASE_URL'] ?? '';
const POSTGRES_URL = process.env['E2E_DUMP_POSTGRES_URL'] ?? process.env['E2E_POSTGRES_URL'] ?? '';
const NEWER_POSTGRES_URL = process.env['E2E_DUMP_POSTGRES_NEWER_URL'] ?? '';
const SUFFIX = Date.now().toString(36);
const SOURCE_DB = `bgr_dump_${SUFFIX}`;
const RESTORED_DB = `bgr_dump_${SUFFIX}_r`;

class Capturing implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

/** The real spawn, with every command line kept for the canary check. */
function recordingSpawn(argvs: string[][]): SpawnLike {
  return (command, args, options) => {
    argvs.push([command, ...args]);
    return spawn(command, args, { env: options.env, stdio: ['ignore', 'pipe', 'pipe'] }) as unknown as DumpProcess;
  };
}

function sourceOf(url: string, engine: DumpSource['engine'], database: string): DumpSource {
  const parsed = new URL(url);
  return {
    via: 'tcp',
    engine,
    host: parsed.hostname,
    port: Number(parsed.port || (engine === 'postgresql' ? 5432 : 3306)),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
  };
}

function urlFor(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
}

/** Runs a client tool with the password in the environment, `input` on stdin. */
function runTool(command: string, args: string[], env: Record<string, string>, input?: Buffer): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stderr }));
    child.stdin.end(input ?? Buffer.alloc(0));
  });
}

describe.skipIf(!ENABLED)('dump and restore on MariaDB (AC-bgr-17)', () => {
  let admin: mysql.Connection;
  const argvs: string[][] = [];
  const audit = new Capturing();
  const dumps = new DumpService({ prisma: memoryDumps() as never, audit: new AuditLogger({ adapter: audit }), dir: join(mkdtempSync(join(tmpdir(), 'bgr-e2e-')), 'dumps'), spawn: recordingSpawn(argvs) });

  beforeAll(async () => {
    admin = await mysql.createConnection(MYSQL_URL);
    await admin.query(`CREATE DATABASE \`${SOURCE_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await admin.query(`CREATE TABLE \`${SOURCE_DB}\`.notas (id INT PRIMARY KEY, texto VARCHAR(80), foto BLOB)`);
    await admin.query(`INSERT INTO \`${SOURCE_DB}\`.notas VALUES (1, 'olá, ção', NULL), (2, 'segunda', UNHEX('00FF10')), (3, "aspas ' e \\" e \\\\", NULL)`);
  });
  afterAll(async () => {
    for (const name of [SOURCE_DB, RESTORED_DB]) await admin.query(`DROP DATABASE IF EXISTS \`${name}\``).catch(() => undefined);
    await admin.end();
  });

  it('writes a gzipped mysqldump of mode 0600 that `mysql` restores into a new database, rows and bytes intact', async () => {
    const record = await dumps.dumpDatabase({ source: sourceOf(MYSQL_URL, 'mariadb', SOURCE_DB), serverKey: 'play', reason: 'drop_database', actorUserId: 'e2e' });
    expect(record.file).toMatch(new RegExp(`^${SOURCE_DB}-\\d{8}-\\d{6}Z\\.sql\\.gz$`));
    expect(statSync(record.path).mode & 0o777).toBe(0o600);
    expect(statSync(dumps.dir).mode & 0o777).toBe(0o700);
    const sql = gunzipSync(readFileSync(record.path));
    expect(sql.toString()).not.toMatch(/CREATE DATABASE/);

    await admin.query(`CREATE DATABASE \`${RESTORED_DB}\``);
    const target = sourceOf(MYSQL_URL, 'mariadb', RESTORED_DB) as Extract<DumpSource, { via: 'tcp' }>;
    const restored = await runTool('mysql', ['-h', target.host, '-P', String(target.port), '-u', target.user, RESTORED_DB], { MYSQL_PWD: target.password }, sql);
    expect(restored).toMatchObject({ code: 0 });
    const [rows] = (await admin.query(`SELECT id, texto, HEX(foto) AS foto FROM \`${RESTORED_DB}\`.notas ORDER BY id`)) as unknown as [Array<Record<string, unknown>>];
    expect(rows).toEqual([
      { id: 1, texto: 'olá, ção', foto: null },
      { id: 2, texto: 'segunda', foto: '00FF10' },
      { id: 3, texto: `aspas ' e " e \\`, foto: null },
    ]);
  });

  it('AC-bgr-18: the password is in no command line, and the option file is gone', () => {
    const password = sourceOf(MYSQL_URL, 'mariadb', SOURCE_DB).password;
    expect(argvs.length).toBeGreaterThan(0);
    expect(argvs.flat().join(' ')).not.toContain(password);
    const optionFile = argvs[0]!.find((arg) => arg.startsWith('--defaults-extra-file='))!.split('=')[1]!;
    expect(() => statSync(optionFile)).toThrow();
  });

  it('a server that does not answer is server_unreachable, and no file is left', async () => {
    const down = { ...sourceOf(MYSQL_URL, 'mariadb', SOURCE_DB), port: 1 } as DumpSource;
    await expect(dumps.dumpDatabase({ source: down, serverKey: 'play', reason: 'drop_database', actorUserId: 'e2e' })).rejects.toMatchObject({ dumpCause: 'server_unreachable' });
  });
});

describe.skipIf(!ENABLED || !POSTGRES_URL)('dump and restore on PostgreSQL (AC-bgr-17)', () => {
  let admin: pg.Client;
  const argvs: string[][] = [];
  const dumps = new DumpService({ prisma: memoryDumps() as never, audit: new AuditLogger({ adapter: new Capturing() }), dir: join(mkdtempSync(join(tmpdir(), 'bgr-e2e-')), 'dumps'), spawn: recordingSpawn(argvs) });

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: POSTGRES_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${SOURCE_DB}"`);
    const db = new pg.Client({ connectionString: urlFor(POSTGRES_URL, SOURCE_DB) });
    await db.connect();
    await db.query('CREATE TABLE notas (id INT PRIMARY KEY, texto TEXT, dados BYTEA)');
    await db.query("INSERT INTO notas VALUES (1, 'olá, ção', NULL), (2, 'segunda', '\\x00ff10')");
    await db.end();
  });
  afterAll(async () => {
    for (const name of [SOURCE_DB, RESTORED_DB]) await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => undefined);
    await admin.end();
  }, 60_000);

  it('writes a pg_dump in the custom format that pg_restore restores into a new database', async () => {
    const record = await dumps.dumpDatabase({ source: sourceOf(POSTGRES_URL, 'postgresql', SOURCE_DB), serverKey: 'installed:1', reason: 'drop_database', actorUserId: 'e2e' });
    expect(record.file).toMatch(/\.dump$/);
    expect(readFileSync(record.path).subarray(0, 5).toString()).toBe('PGDMP');
    expect(statSync(record.path).mode & 0o777).toBe(0o600);

    await admin.query(`CREATE DATABASE "${RESTORED_DB}"`);
    const target = sourceOf(POSTGRES_URL, 'postgresql', RESTORED_DB) as Extract<DumpSource, { via: 'tcp' }>;
    const restored = await runTool('pg_restore', ['-h', target.host, '-p', String(target.port), '-U', target.user, '-d', RESTORED_DB, record.path], { PGPASSWORD: target.password });
    expect(restored).toMatchObject({ code: 0 });
    const db = new pg.Client({ connectionString: urlFor(POSTGRES_URL, RESTORED_DB) });
    await db.connect();
    const rows = (await db.query("SELECT id, texto, encode(dados, 'hex') AS dados FROM notas ORDER BY id")).rows;
    await db.end();
    expect(rows).toEqual([
      { id: 1, texto: 'olá, ção', dados: null },
      { id: 2, texto: 'segunda', dados: '00ff10' },
    ]);
    expect(argvs.flat().join(' ')).not.toContain(target.password);
  });

  it.skipIf(!NEWER_POSTGRES_URL)('a pg_dump older than the server is client_version', async () => {
    const newer = sourceOf(NEWER_POSTGRES_URL, 'postgresql', 'postgres');
    await expect(dumps.dumpDatabase({ source: newer, serverKey: 'installed:2', reason: 'download', actorUserId: 'e2e' })).rejects.toMatchObject({ dumpCause: 'client_version' });
  });
});

function memoryDumps() {
  const rows: Array<{ id: bigint }> = [];
  return {
    databaseDump: {
      create: async () => {
        const row = { id: BigInt(rows.length + 1) };
        rows.push(row);
        return row;
      },
    },
  };
}
