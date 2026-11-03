import { describe, expect, it } from 'vitest';

import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import type { AppIndex } from '../../src/server-admin/server-directory.js';
import { UserAdmin } from '../../src/server-admin/user-admin.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';
import { FakeAdminServer } from './fake-admin-server.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, RULE-bgr-19, RULE-bgr-24,
// RULE-bgr-25, AC-bgr-16, AC-bgr-38) — the "Usuários" tab against a server that
// keeps its users and grants.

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
const PASSWORDS = ['Gerada1-aaaaaaaaaaaaaaaaaaaaaaaaaa', 'Gerada2-bbbbbbbbbbbbbbbbbbbbbbbbbb'];

function setup() {
  const fake = new FakeAdminServer();
  const audit = new CapturingAudit();
  const passwords = [...PASSWORDS];
  const users = new UserAdmin({
    audit: new AuditLogger({ adapter: audit }),
    system: systemObjectsFor({ playDatabaseUrl: 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online' }),
    databases: { exists: async (_server, name) => fake.databases.has(name) },
    generatePassword: () => passwords.shift()!,
  });
  return { fake, users, audit, server: fake.server() };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('the list (AC-bgr-16)', () => {
  it("one row per user, with its hosts, access and database — never the system's nor the workbench's users", async () => {
    const { users, server } = setup();
    expect(await users.list(server, APPS)).toEqual([
      { name: 'aioson_crm_1a2b3c4d', hosts: ['127.0.0.1', 'localhost'], access: 'full', database: 'aioson_app_crm', appSlug: 'crm' },
      { name: 'bi_antigo', hosts: ['localhost'], access: 'read', database: 'legado', appSlug: null },
    ]);
  });
});

describe('"Criar usuário" (AC-bgr-16, RULE-bgr-25)', () => {
  it('a read user for localhost and 127.0.0.1, on the chosen database only, the password handed back once', async () => {
    const { users, fake, audit, server } = setup();
    const created = await users.create(server, APPS, { name: 'bi_leitura', database: 'aioson_app_crm', access: 'read', actorUserId: 'usr_owner' });
    expect(created).toEqual({
      user: { name: 'bi_leitura', hosts: ['localhost', '127.0.0.1'], access: 'read', database: 'aioson_app_crm', appSlug: null },
      password: PASSWORDS[0],
    });
    expect(fake.users.get('bi_leitura@localhost')).toBe(PASSWORDS[0]);
    expect(fake.users.get('bi_leitura@127.0.0.1')).toBe(PASSWORDS[0]);
    expect([...fake.users.keys()].filter((key) => key.startsWith('bi_leitura@'))).toEqual(['bi_leitura@localhost', 'bi_leitura@127.0.0.1']);
    expect(fake.grants.filter((grant) => grant.user === 'bi_leitura')).toEqual([
      { user: 'bi_leitura', host: 'localhost', db: 'aioson_app_crm', access: 'read' },
      { user: 'bi_leitura', host: '127.0.0.1', db: 'aioson_app_crm', access: 'read' },
    ]);
    await flush();
    expect(audit.events).toEqual([
      expect.objectContaining({ action: 'db_user_create', result: 'success', metadata: { server: 'play', user: 'bi_leitura', database: 'aioson_app_crm', access: 'read', hosts: ['localhost', '127.0.0.1'] } }),
    ]);
    expect(JSON.stringify(audit.events)).not.toContain(PASSWORDS[0]);
  });

  it('refuses a name that is invalid, reserved or taken, and a database that is not there', async () => {
    const { users, server, fake } = setup();
    await expect(users.create(server, APPS, { name: 'bi', database: 'legado', access: 'read', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'name_invalid', detail: { problem: 'too_short' } });
    await expect(users.create(server, APPS, { name: 'root', database: 'legado', access: 'read', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'name_invalid', detail: { problem: 'reserved' } });
    await expect(users.create(server, APPS, { name: 'bi_antigo', database: 'legado', access: 'read', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'name_taken' });
    await expect(users.create(server, APPS, { name: 'bi_novo', database: 'nao_existe', access: 'read', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'not_found' });
    await expect(users.create(server, APPS, { name: 'bi_novo', database: 'aioson_play_online', access: 'read', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'not_found' });
    expect(fake.statements.filter((sql) => sql.startsWith('CREATE USER'))).toEqual([]);
  });

  it('a failure halfway removes the hosts it created', async () => {
    const { users, fake, server } = setup();
    fake.failOn = /^GRANT .* TO 'bi_leitura'@'127\.0\.0\.1'/;
    await expect(users.create(server, APPS, { name: 'bi_leitura', database: 'legado', access: 'full', actorUserId: 'u' })).rejects.toThrow();
    expect([...fake.users.keys()].filter((key) => key.startsWith('bi_leitura@'))).toEqual([]);
  });
});

describe('"Trocar senha", "Alterar acesso", "Apagar" (AC-bgr-16, RULE-bgr-19)', () => {
  it('a new password for every host of a standalone user, shown once', async () => {
    const { users, fake, server } = setup();
    expect(await users.changePassword(server, APPS, { name: 'bi_antigo', actorUserId: 'u' })).toEqual({ password: PASSWORDS[0] });
    expect(fake.users.get('bi_antigo@localhost')).toBe(PASSWORDS[0]);
  });

  it('changes the access of that user only, moving it to another database', async () => {
    const { users, fake, audit, server } = setup();
    fake.databases.set('relatorios_bi', { size: 0, tables: 0 });
    expect(await users.changeAccess(server, APPS, { name: 'bi_antigo', database: 'relatorios_bi', access: 'full', actorUserId: 'u' })).toMatchObject({ access: 'full', database: 'relatorios_bi' });
    expect(fake.grants.filter((grant) => grant.user === 'bi_antigo')).toEqual([{ user: 'bi_antigo', host: 'localhost', db: 'relatorios_bi', access: 'full' }]);
    expect(fake.grants.filter((grant) => grant.user === 'aioson_crm_1a2b3c4d')).toHaveLength(2);
    await flush();
    expect(audit.events.at(-1)).toMatchObject({ action: 'db_user_change', metadata: { user: 'bi_antigo', database: 'relatorios_bi', access: 'full', change: 'access' } });
  });

  it("an app's user never becomes read-only nor leaves its database", async () => {
    const { users, fake, server } = setup();
    await expect(users.changeAccess(server, APPS, { name: 'aioson_crm_1a2b3c4d', database: 'aioson_app_crm', access: 'read', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'app_user_access', detail: { appSlug: 'crm' } });
    await expect(users.changeAccess(server, APPS, { name: 'aioson_crm_1a2b3c4d', database: 'legado', access: 'full', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'app_user_access' });
    expect(fake.grants.filter((grant) => grant.user === 'aioson_crm_1a2b3c4d').every((grant) => grant.access === 'full' && grant.db === 'aioson_app_crm')).toBe(true);
  });

  it("an app's user is never dropped nor gets a new password here", async () => {
    const { users, fake, server } = setup();
    await expect(users.drop(server, APPS, { name: 'aioson_crm_1a2b3c4d', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'app_user', detail: { appSlug: 'crm' } });
    await expect(users.changePassword(server, APPS, { name: 'aioson_crm_1a2b3c4d', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'app_user' });
    expect(fake.users.has('aioson_crm_1a2b3c4d@localhost')).toBe(true);
  });

  it('drops a standalone user on every host; a system user is not found', async () => {
    const { users, fake, audit, server } = setup();
    await users.drop(server, APPS, { name: 'bi_antigo', actorUserId: 'u' });
    expect([...fake.users.keys()].some((key) => key.startsWith('bi_antigo@'))).toBe(false);
    await expect(users.drop(server, APPS, { name: 'root', actorUserId: 'u' })).rejects.toMatchObject({ reason: 'not_found' });
    await expect(users.drop(server, APPS, { name: "x' OR '1", actorUserId: 'u' })).rejects.toMatchObject({ reason: 'not_found' });
    await flush();
    expect(audit.events.find((event) => event.action === 'db_user_drop')).toMatchObject({ result: 'success', metadata: { user: 'bi_antigo', database: 'legado' } });
  });
});
