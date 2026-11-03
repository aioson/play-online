import { describe, expect, it, vi } from 'vitest';

import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import { DumpError } from '../../src/dumps/sql-dump.js';
import { DatabaseAdmin, ServerAdminError } from '../../src/server-admin/database-admin.js';
import type { AppIndex } from '../../src/server-admin/server-directory.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';
import { FakeAdminServer } from './fake-admin-server.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, RULE-bgr-08, RULE-bgr-19,
// RULE-bgr-24, AC-bgr-15, AC-bgr-38) — the "Bancos" tab against a server that
// keeps its state.

class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

const APPS: AppIndex = { databases: new Map([['aioson_app_crm', 'crm']]), users: new Map([['aioson_crm_1a2b3c4d', 'crm']]) };

function setup(opts: { dumpFails?: boolean } = {}) {
  const fake = new FakeAdminServer();
  const audit = new CapturingAudit();
  const standalone: Array<{ serverKey: string; name: string; createdBy: string }> = [{ serverKey: 'play', name: 'legado', createdBy: 'usr_owner' }];
  const order: string[] = [];
  const dumpDatabase = vi.fn(async (input: { source: { database: string }; reason: string }) => {
    order.push(`dump ${input.source.database}`);
    if (opts.dumpFails) throw new DumpError('disk_full', 'No space left on device');
    return { id: '1', file: `${input.source.database}-20261013-120000Z.sql.gz`, path: '/x', bytes: 10 };
  });
  const prisma = {
    standaloneDatabase: {
      findMany: async () => standalone.map((row) => ({ name: row.name })),
      create: async ({ data }: { data: { serverKey: string; name: string; createdBy: string } }) => {
        standalone.push(data);
        return data;
      },
      deleteMany: async ({ where }: { where: { name: string } }) => {
        const before = standalone.length;
        standalone.splice(0, standalone.length, ...standalone.filter((row) => row.name !== where.name));
        return { count: before - standalone.length };
      },
    },
  };
  const admin = new DatabaseAdmin({
    prisma: prisma as never,
    audit: new AuditLogger({ adapter: audit }),
    dumps: { dumpDatabase: dumpDatabase as never },
    system: systemObjectsFor({ playDatabaseUrl: 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online' }),
  });
  fake.onExecute = (sql) => order.push(sql);
  return { fake, admin, audit, standalone, dumpDatabase, order, server: fake.server() };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('the list (AC-bgr-15)', () => {
  it('names, apps, sizes and tables — never the system databases', async () => {
    const { admin, server } = setup();
    expect(await admin.list(server, APPS)).toEqual([
      { name: 'aioson_app_crm', appSlug: 'crm', sizeBytes: 131_072, tables: 5, createdHere: false },
      { name: 'legado', appSlug: null, sizeBytes: 4096, tables: 2, createdHere: true },
    ]);
  });
});

describe('"Criar banco" (AC-bgr-15, RULE-bgr-24)', () => {
  it('creates the database utf8mb4, records it as standalone and audits who and which', async () => {
    const { admin, fake, standalone, audit, server } = setup();
    expect(await admin.create(server, APPS, { name: 'relatorios_bi', actorUserId: 'usr_owner' })).toEqual({ name: 'relatorios_bi', appSlug: null, sizeBytes: 0, tables: 0, createdHere: true });
    expect(fake.databases.has('relatorios_bi')).toBe(true);
    expect(fake.statements).toContain('CREATE DATABASE `relatorios_bi` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    expect(standalone.map((row) => row.name)).toContain('relatorios_bi');
    await flush();
    expect(audit.events).toEqual([expect.objectContaining({ action: 'db_database_create', result: 'success', actorUserId: 'usr_owner', metadata: { server: 'play', database: 'relatorios_bi' } })]);
  });

  it('refuses an invalid or reserved name before reaching the server', async () => {
    const { admin, fake, server } = setup();
    for (const [name, problem] of [['Relatorios', 'pattern'], ['aioson_bi', 'reserved'], ['app_bi', 'reserved'], ['mysql', 'reserved'], ['', 'required'], ['a'.repeat(65), 'too_long']] as const) {
      await expect(admin.create(server, APPS, { name, actorUserId: 'usr_owner' })).rejects.toMatchObject({ reason: 'name_invalid', detail: { problem } });
    }
    expect(fake.statements.filter((sql) => sql.startsWith('CREATE'))).toEqual([]);
  });

  it('refuses a name already on the server', async () => {
    const { admin, server } = setup();
    await expect(admin.create(server, APPS, { name: 'legado', actorUserId: 'usr_owner' })).rejects.toMatchObject({ reason: 'name_taken' });
  });
});

describe('"Apagar" (AC-bgr-15, RULE-bgr-08, RULE-bgr-19)', () => {
  it("an app's database is refused with the way out, and nothing is dumped or dropped", async () => {
    const { admin, fake, dumpDatabase, server } = setup();
    const refusal = admin.drop(server, APPS, { name: 'aioson_app_crm', typedName: 'aioson_app_crm', actorUserId: 'usr_owner' });
    await expect(refusal).rejects.toBeInstanceOf(ServerAdminError);
    await expect(refusal).rejects.toMatchObject({ reason: 'app_database', detail: { appSlug: 'crm' } });
    expect(dumpDatabase).not.toHaveBeenCalled();
    expect(fake.databases.has('aioson_app_crm')).toBe(true);
  });

  it('a name typed wrong drops nothing', async () => {
    const { admin, fake, dumpDatabase, server } = setup();
    await expect(admin.drop(server, APPS, { name: 'legado', typedName: 'legad', actorUserId: 'usr_owner' })).rejects.toMatchObject({ reason: 'typed_name' });
    expect(dumpDatabase).not.toHaveBeenCalled();
    expect(fake.databases.has('legado')).toBe(true);
  });

  it('dumps first with the admin credential, then drops, forgets the record and names the file', async () => {
    const { admin, fake, standalone, dumpDatabase, order, audit, server } = setup();
    expect(await admin.drop(server, APPS, { name: 'legado', typedName: 'legado', actorUserId: 'usr_owner' })).toEqual({ dumpFile: 'legado-20261013-120000Z.sql.gz' });
    expect(order).toEqual(['dump legado', 'DROP DATABASE `legado`']);
    expect(dumpDatabase).toHaveBeenCalledWith(expect.objectContaining({ serverKey: 'play', reason: 'drop_database', source: expect.objectContaining({ database: 'legado', via: 'tcp' }) }));
    expect(fake.databases.has('legado')).toBe(false);
    expect(standalone).toEqual([]);
    await flush();
    expect(audit.events.at(-1)).toMatchObject({ action: 'db_database_drop', result: 'success', metadata: { server: 'play', database: 'legado', dumpFile: 'legado-20261013-120000Z.sql.gz' } });
    expect(JSON.stringify(audit.events)).not.toContain('admin-pw');
  });

  it('BR-bgr-15: when the dump fails, the database stays and the refusal says why', async () => {
    const { admin, fake, audit, server } = setup({ dumpFails: true });
    await expect(admin.drop(server, APPS, { name: 'legado', typedName: 'legado', actorUserId: 'usr_owner' })).rejects.toMatchObject({ reason: 'dump_failed', detail: { dumpCause: 'disk_full' } });
    expect(fake.databases.has('legado')).toBe(true);
    expect(fake.statements.some((sql) => sql.startsWith('DROP'))).toBe(false);
    await flush();
    expect(audit.events.at(-1)).toMatchObject({ action: 'db_database_drop', result: 'fail', errorMessage: 'dump failed: disk_full' });
  });

  it('a system database is not found at all', async () => {
    const { admin, server } = setup();
    await expect(admin.drop(server, APPS, { name: 'aioson_play_online', typedName: 'aioson_play_online', actorUserId: 'usr_owner' })).rejects.toMatchObject({ reason: 'not_found' });
  });
});
