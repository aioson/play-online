import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import { DOWNLOAD_WINDOW_MS, DUMP_RETENTION_MS, DumpService } from '../../src/dumps/dump-service.js';
import type { DumpProcess, DumpSource, SpawnLike } from '../../src/dumps/sql-dump.js';

// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17, AC-bgr-18) — the
// dumps folder, the file name, the record, the audit line and the 7 days.

const SOURCE: DumpSource = { via: 'tcp', engine: 'mariadb', host: '127.0.0.1', port: 3306, user: 'aioson', password: 'pw', database: 'relatorios_bi' };

interface Row {
  id: bigint;
  serverKey: string;
  targetKind: string;
  target: string;
  appSlug: string | null;
  reason: string;
  fileName: string;
  sizeBytes: bigint;
  createdBy: string;
  createdAt: Date;
  removedAt: Date | null;
}

function fakePrisma(now: () => Date) {
  const rows: Row[] = [];
  return {
    rows,
    databaseDump: {
      async create({ data }: { data: Omit<Row, 'id' | 'createdAt' | 'removedAt'> }) {
        const row = { ...data, id: BigInt(rows.length + 1), createdAt: now(), removedAt: null };
        rows.push(row);
        return { id: row.id };
      },
      async findUnique({ where }: { where: { id: bigint } }) {
        return rows.find((row) => row.id === where.id) ?? null;
      },
      async findMany({ where }: { where: { removedAt: null; createdAt: { lt: Date } } }) {
        return rows.filter((row) => row.removedAt === null && row.createdAt < where.createdAt.lt);
      },
      async update({ where, data }: { where: { id: bigint }; data: { removedAt: Date } }) {
        const row = rows.find((item) => item.id === where.id)!;
        row.removedAt = data.removedAt;
        return row;
      },
    },
  };
}

function spawnWith(behaviour: { stdout?: string; stderr?: string; code?: number }): SpawnLike {
  return () => {
    const child = new EventEmitter() as EventEmitter & DumpProcess;
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    Object.assign(child, { stdout, stderr });
    setImmediate(() => {
      if (behaviour.stderr) stderr.write(behaviour.stderr);
      stdout.end(behaviour.stdout ?? '');
      stderr.end();
      setImmediate(() => child.emit('close', behaviour.code ?? 0));
    });
    return child;
  };
}

class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function setup(behaviour: { stdout?: string; stderr?: string; code?: number } = { stdout: 'CREATE TABLE t (id int);' }) {
  let clock = new Date('2026-10-13T12:00:00.000Z');
  const now = () => clock;
  const dir = join(mkdtempSync(join(tmpdir(), 'bgr-dumps-')), 'dumps');
  const prisma = fakePrisma(now);
  const audit = new CapturingAudit();
  const dumps = new DumpService({ prisma: prisma as never, audit: new AuditLogger({ adapter: audit }), dir, now, spawn: spawnWith(behaviour) });
  return { dumps, dir, prisma, audit, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('DumpService', () => {
  it('creates the folder 0700 and the file 0600, named after the target and the hour', async () => {
    const { dumps, dir } = setup();
    const record = await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'drop_database', actorUserId: 'usr_owner' });
    expect(record.file).toBe('relatorios_bi-20261013-120000Z.sql.gz');
    expect(record.path).toBe(join(dir, record.file));
    expect(record.bytes).toBeGreaterThan(0);
    if (process.platform !== 'win32') {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      expect(statSync(record.path).mode & 0o777).toBe(0o600);
    }
  });

  it('two dumps in the same second get different names', async () => {
    const { dumps } = setup();
    const first = await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'drop_database', actorUserId: 'usr_owner' });
    const second = await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'drop_database', actorUserId: 'usr_owner' });
    expect(second.file).toBe('relatorios_bi-20261013-120000Z-2.sql.gz');
    expect(first.file).not.toBe(second.file);
  });

  it('records the dump and audits db_dump_create with the server, reason and file — no credential', async () => {
    const { dumps, prisma, audit } = setup();
    await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', appSlug: 'crm', reason: 'uninstall_app', actorUserId: 'usr_owner' });
    await flush();
    expect(prisma.rows[0]).toMatchObject({ serverKey: 'play', targetKind: 'database', target: 'relatorios_bi', appSlug: 'crm', reason: 'uninstall_app', createdBy: 'usr_owner' });
    expect(audit.events).toEqual([
      expect.objectContaining({
        action: 'db_dump_create',
        result: 'success',
        appSlug: 'crm',
        metadata: { database: 'relatorios_bi', server: 'play', reason: 'uninstall_app', file: 'relatorios_bi-20261013-120000Z.sql.gz', bytes: expect.any(Number) },
      }),
    ]);
    expect(JSON.stringify(audit.events)).not.toContain('"pw"');
  });

  it('AC-bgr-18: a download is audited as db_export of a dump', async () => {
    const { dumps, audit } = setup();
    await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', origin: 'play_server', appSlug: 'crm', reason: 'download', actorUserId: 'usr_owner' });
    await flush();
    expect(audit.events[0]).toMatchObject({ action: 'db_export', metadata: { database: 'relatorios_bi', origin: 'play_server', format: 'dump' } });
  });

  it('BR-bgr-15: a failed dump records nothing, leaves no file and audits the cause only', async () => {
    const { dumps, dir, prisma, audit } = setup({ stderr: "mysqldump: Got error: 2002: Can't connect to MySQL server on '127.0.0.1' (secret detail)", code: 2 });
    await expect(dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'drop_database', actorUserId: 'usr_owner' })).rejects.toMatchObject({ dumpCause: 'server_unreachable' });
    await flush();
    expect(prisma.rows).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
    expect(audit.events[0]).toMatchObject({ action: 'db_dump_create', result: 'fail', errorMessage: 'dump failed: server_unreachable', metadata: { cause: 'server_unreachable' } });
    expect(JSON.stringify(audit.events)).not.toContain('secret detail');
  });

  it('serves a download dump for 15 minutes, and never a removal dump', async () => {
    const { dumps, advance } = setup();
    const download = await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'download', actorUserId: 'usr_owner' });
    const removal = await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'drop_database', actorUserId: 'usr_owner' });
    expect(await dumps.downloadable(download.id)).toEqual({ path: download.path, file: download.file });
    expect(await dumps.downloadable(removal.id)).toBeNull();
    expect(await dumps.downloadable('not-a-number')).toBeNull();
    advance(DOWNLOAD_WINDOW_MS + 1);
    expect(await dumps.downloadable(download.id)).toBeNull();
  });

  it('the retention removes files older than 7 days and marks their rows', async () => {
    const { dumps, prisma, advance, dir } = setup();
    const old = await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'drop_database', actorUserId: 'usr_owner' });
    advance(DUMP_RETENTION_MS - 60_000);
    const recent = await dumps.dumpDatabase({ source: SOURCE, serverKey: 'play', reason: 'drop_database', actorUserId: 'usr_owner' });
    advance(120_000);
    expect(await dumps.prune()).toEqual({ removed: 1 });
    expect(existsSync(old.path)).toBe(false);
    expect(existsSync(recent.path)).toBe(true);
    expect(prisma.rows.map((row) => row.removedAt !== null)).toEqual([true, false]);
    writeFileSync(join(dir, 'unrelated.txt'), 'x');
    expect(await dumps.prune()).toEqual({ removed: 0 });
  });
});

it('AC-vad-28 a bare tunnel copy id must belong to the current app installation and be retained', async () => {
  const selected: unknown[] = [];
  let appId = 8n;
  const prisma = {
    databaseDump: { findFirst: async (args: unknown) => { selected.push(args); return { fileName: 'shop.dump', appSlug: 'shop', serverKey: 'app:8' }; } },
    app: { findUnique: async () => ({ id: appId }) },
  };
  const dumps = new DumpService({ prisma: prisma as never, audit: new AuditLogger({ adapter: new CapturingAudit() }), dir: '/dumps' });
  expect(await dumps.tunnelCopy('8')).toMatchObject({ file: 'shop.dump', slug: 'shop' });
  expect(selected).toContainEqual(expect.objectContaining({ where: { id: 8n, targetKind: 'database', removedAt: null, serverKey: { startsWith: 'app:' } } }));
  appId = 9n;
  expect(await dumps.tunnelCopy('8')).toBeNull();
  expect(await dumps.tunnelCopy('9223372036854775808')).toBeNull();
  expect(await dumps.tunnelCopy('invalid')).toBeNull();
  expect(selected).toHaveLength(2);
});
