import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import { DumpError } from '../../src/dumps/sql-dump.js';
import { DatabaseAdmin } from '../../src/server-admin/database-admin.js';
import type { AppIndex } from '../../src/server-admin/server-directory.js';
import { ServerView } from '../../src/server-admin/server-view.js';
import { UserAdmin } from '../../src/server-admin/user-admin.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';
import { FakeAdminServer } from '../server-admin/fake-admin-server.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, IF-bgr-06, AC-bgr-14 to
// AC-bgr-16, AC-bgr-38) — Dados › Visão do servidor through the real router:
// nothing is listed before the reauthentication of this session, the counts
// are, and every creation, removal and password change lands in the audit
// without a password.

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
const PASSWORD = 'Gerada-cccccccccccccccccccccccccccc';

function setup(opts: { dumpFails?: boolean } = {}) {
  const fake = new FakeAdminServer();
  const adapter = new CapturingAudit();
  const audit = new AuditLogger({ adapter });
  const system = systemObjectsFor({ playDatabaseUrl: 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online' });
  const grants = new Map<string, Date>();
  const dumpDatabase = vi.fn(async (input: { source: { database: string } }) => {
    if (opts.dumpFails) throw new DumpError('disk_full', 'No space left on device');
    return { id: '1', file: `${input.source.database}-20261013-120000Z.sql.gz`, path: '/x', bytes: 10 };
  });
  const standalone: string[] = [];
  const databases = new DatabaseAdmin({
    prisma: {
      standaloneDatabase: {
        findMany: async () => standalone.map((name) => ({ name })),
        create: async ({ data }: { data: { name: string } }) => (standalone.push(data.name), data),
        deleteMany: async () => ({ count: 1 }),
      },
    } as never,
    audit,
    dumps: { dumpDatabase: dumpDatabase as never },
    system,
  });
  const users = new UserAdmin({ audit, system, databases, generatePassword: () => PASSWORD });
  const serverView = new ServerView({
    directory: { list: async () => [fake.server()], find: async (key) => (key === 'play' ? fake.server() : null), appIndex: async () => APPS },
    databases,
    users,
    hidden: { databases: ['aioson_play_online', 'aioson_auth'], users: ['aioson', 'aioson_auth'] },
    grants: {
      grant: async (sessionKey, target) => {
        const until = new Date(Date.now() + 10 * 60_000);
        grants.set(`${sessionKey}|${target.kind}|${target.key}`, until);
        return { until };
      },
      active: async (sessionKey, target) => {
        const until = grants.get(`${sessionKey}|${target.kind}|${target.key}`);
        return until ? { until } : null;
      },
    },
    audit,
  });
  const services = { serverView, audit } as unknown as AppServices;
  const api = (userId = 'usr_owner|sess-1') => {
    const ctx: Context = { services, auth: { authenticated: true }, actor: { kind: 'panel', userId } };
    return appRouter.createCaller(ctx).serverView;
  };
  return { api, fake, adapter, audit, dumpDatabase };
}

describe('serverView before the reauthentication (AC-bgr-14)', () => {
  it('says how many databases and users the server has, without listing them', async () => {
    const { api } = setup();
    expect(await api().status()).toEqual({
      servers: [{ key: 'play', engine: 'mariadb', version: '10.6.23', counts: { databases: 2, users: 2 }, unlockedUntil: null }],
      hidden: { databases: ['aioson_play_online', 'aioson_auth'], users: ['aioson', 'aioson_auth'] },
    });
  });

  it('every list and change is FORBIDDEN', async () => {
    const { api, fake } = setup();
    await expect(api().databases.list({ serverKey: 'play' })).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'locked' });
    await expect(api().users.list({ serverKey: 'play' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(api().databases.create({ serverKey: 'play', name: 'relatorios_bi' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(api().users.drop({ serverKey: 'play', name: 'bi_antigo' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(fake.databases.has('relatorios_bi')).toBe(false);
  });

  it('an unknown server is NOT_FOUND', async () => {
    const { api } = setup();
    await expect(api().unlock({ serverKey: 'installed:9' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('serverView after the reauthentication (AC-bgr-14 to AC-bgr-16)', () => {
  async function unlocked(opts: { dumpFails?: boolean } = {}) {
    const harness = setup(opts);
    const granted = await harness.api().unlock({ serverKey: 'play' });
    return { ...harness, granted };
  }

  it('opens for 10 minutes, for this session only, and audits the unlock', async () => {
    const { api, granted, audit, adapter } = await unlocked();
    expect(Date.parse(granted.until) - Date.now()).toBeGreaterThan(9 * 60_000);
    expect((await api().databases.list({ serverKey: 'play' })).map((row) => row.name)).toEqual(['aioson_app_crm', 'legado']);
    expect((await api().status()).servers[0]!.unlockedUntil).toBe(granted.until);
    await expect(api('usr_owner|sess-2').databases.list({ serverKey: 'play' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await audit.flush();
    expect(adapter.events[0]).toMatchObject({ action: 'db_write_unlock', metadata: { server: 'play', scope: 'server_view' } });
  });

  it('names a reserved name CONFLICT and a malformed one BAD_REQUEST, with the problem', async () => {
    const { api } = await unlocked();
    await expect(api().databases.create({ serverKey: 'play', name: 'aioson_bi' })).rejects.toMatchObject({ code: 'CONFLICT', message: 'name_invalid:reserved' });
    await expect(api().databases.create({ serverKey: 'play', name: 'legado' })).rejects.toMatchObject({ code: 'CONFLICT', message: 'name_taken' });
    await expect(api().databases.create({ serverKey: 'play', name: 'Relatorios' })).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'name_invalid:pattern' });
  });

  it("refuses the app's database and user with the app named", async () => {
    const { api } = await unlocked();
    await expect(api().databases.drop({ serverKey: 'play', name: 'aioson_app_crm', typedName: 'aioson_app_crm' })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: 'app_database:crm',
    });
    await expect(api().users.drop({ serverKey: 'play', name: 'aioson_crm_1a2b3c4d' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', message: 'app_user:crm' });
    await expect(
      api().users.changeAccess({ serverKey: 'play', name: 'aioson_crm_1a2b3c4d', database: 'aioson_app_crm', access: 'read' }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', message: 'app_user_access:crm' });
  });

  it('creates and drops a database (the dump named), creates a user (the password once), and audits each without a password', async () => {
    const { api, fake, audit, adapter } = await unlocked();
    expect(await api().databases.create({ serverKey: 'play', name: 'relatorios_bi' })).toMatchObject({ name: 'relatorios_bi', createdHere: true });
    expect(await api().users.create({ serverKey: 'play', name: 'bi_leitura', database: 'relatorios_bi', access: 'read' })).toMatchObject({
      user: { name: 'bi_leitura', access: 'read', database: 'relatorios_bi' },
      password: PASSWORD,
    });
    expect(await api().users.changePassword({ serverKey: 'play', name: 'bi_leitura' })).toEqual({ password: PASSWORD });
    expect(await api().users.changeAccess({ serverKey: 'play', name: 'bi_leitura', database: 'relatorios_bi', access: 'full' })).toMatchObject({ access: 'full' });
    expect(await api().users.drop({ serverKey: 'play', name: 'bi_leitura' })).toEqual({ ok: true });
    expect(await api().databases.drop({ serverKey: 'play', name: 'relatorios_bi', typedName: 'relatorios_bi' })).toEqual({ ok: true, dumpFile: 'relatorios_bi-20261013-120000Z.sql.gz' });
    expect(fake.databases.has('relatorios_bi')).toBe(false);

    await audit.flush();
    expect(adapter.events.map((event) => [event.action, event.result])).toEqual([
      ['db_write_unlock', 'success'],
      ['db_database_create', 'success'],
      ['db_user_create', 'success'],
      ['db_user_change', 'success'],
      ['db_user_change', 'success'],
      ['db_user_drop', 'success'],
      ['db_database_drop', 'success'],
    ]);
    expect(JSON.stringify(adapter.events)).not.toContain(PASSWORD);
  });

  it('BR-bgr-15: a dump that fails is an answer with its cause, and the database stays', async () => {
    const { api, fake } = await unlocked({ dumpFails: true });
    expect(await api().databases.drop({ serverKey: 'play', name: 'legado', typedName: 'legado' })).toMatchObject({ ok: false, reason: 'dump_failed', cause: 'disk_full' });
    expect(fake.databases.has('legado')).toBe(true);
  });
});
