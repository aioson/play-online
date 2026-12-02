import { describe, expect, it, vi } from 'vitest';

import { AppDatabaseService } from '../../src/app-database/app-database-service.js';
import { detectDatabaseRequirement } from '../../src/app-database/database-requirement.js';
import { PlayServerProvisioner, planNames } from '../../src/app-database/server-provisioner.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { FakeManagedServers } from './fake-managed-servers.js';
import { FakeMysqlServer } from './fake-mysql-server.js';
import { FakePostgresServer } from './fake-postgres-server.js';

// banco-do-app (CAP-bda-provision, CAP-bda-wizard-step) — the plan the wizard
// offers (BR-bda-03, BR-bda-04), the reservation that keeps one database per
// app under concurrency (RULE-bda-02, SEC-SBD-04), the rollback that leaves
// nothing behind (RULE-bda-06) and an audit trail without the password
// (AC-bda-03, AC-bda-15).

const PASSWORD = 'ServiceCanary_pw_0123456789abcdefghijklmnop';

interface Row {
  id: bigint;
  appId: bigint;
  kind: string;
  engine: string;
  databaseName: string;
  username: string;
  host: string;
  port: number;
}

class FakePrisma {
  rows = new Map<bigint, Row>();
  private nextId = 1n;

  appDatabase = {
    create: vi.fn(async ({ data }: { data: Omit<Row, 'id'> }) => {
      // Yield like a real round trip, so two callers really race.
      await new Promise((resolve) => setTimeout(resolve, 1));
      if ([...this.rows.values()].some((row) => row.appId === data.appId)) {
        throw Object.assign(new Error('Unique constraint failed on the fields: (`app_id`)'), { code: 'P2002' });
      }
      const row = { id: this.nextId++, ...data };
      this.rows.set(row.id, row);
      return { id: row.id };
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.rows.delete(where.id);
    }),
    deleteMany: vi.fn(async ({ where }: { where: { appId: bigint } }) => {
      for (const [id, row] of this.rows) if (row.appId === where.appId) this.rows.delete(id);
      return { count: 1 };
    }),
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

function makeService(
  server: FakeMysqlServer | FakePostgresServer = new FakeMysqlServer(),
  playDatabaseUrl = 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online',
  servers?: FakeManagedServers,
) {
  const prisma = new FakePrisma();
  const adapter = new CapturingAudit();
  const audit = new AuditLogger({ adapter });
  const provisioner = new PlayServerProvisioner({ sql: server, playDatabaseUrl, generatePassword: () => PASSWORD });
  const service = new AppDatabaseService({
    prisma: prisma as unknown as ConstructorParameters<typeof AppDatabaseService>[0]['prisma'],
    provisioner,
    audit,
    ...(servers ? { servers } : {}),
  });
  return { service, prisma, server, adapter, audit };
}

const APP = { appId: 7n, slug: 'db-probe', actorUserId: 'usr_owner' };

describe('decidePlan — BR-bda-03 / BR-bda-04 / RULE-bda-08', () => {
  it('AC-bda-02: a build that needs no database gets no plan', async () => {
    const { service } = makeService();
    expect(await service.decidePlan({ needed: false, engine: 'unknown', source: 'none' })).toEqual({
      needed: false,
      engine: 'unknown',
      plan: null,
      serverEngine: null,
      databaseEngine: null,
    });
  });

  it('AC-bda-01: a MySQL app on a MariaDB Play that may create databases: the Play server, no choice', async () => {
    const { service } = makeService();
    expect(await service.decidePlan({ needed: true, engine: 'mysql', source: 'prisma_schema' })).toEqual({
      needed: true,
      engine: 'mysql',
      plan: 'play_server',
      serverEngine: 'mariadb',
      databaseEngine: 'mariadb',
    });
    // BR-bda-03: an app that does not name its engine is served the same way.
    expect(await service.decidePlan({ needed: true, engine: 'unknown', source: 'env_example' })).toMatchObject({
      plan: 'play_server',
    });
  });

  it('BR-bgr-03: without servers the Play can install (the image), a PostgreSQL app gets the external connection, with the reason', async () => {
    const { service } = makeService();
    expect(await service.decidePlan({ needed: true, engine: 'postgresql', source: 'prisma_schema' })).toMatchObject({
      plan: 'external',
      reason: 'image',
      serverKey: 'postgresql',
      serverEngine: 'mariadb',
      databaseEngine: 'postgresql',
    });
  });

  it('AC-bda-05: a Play without the privilege to create databases offers only the external connection', async () => {
    const server = new FakeMysqlServer();
    server.ownGrants = ['GRANT ALL PRIVILEGES ON `play`.* TO `play`@`%`'];
    const { service } = makeService(server, 'mysql://play:pw@play-image-db:3306/play');
    expect(await service.decidePlan({ needed: true, engine: 'mysql', source: 'prisma_schema' })).toMatchObject({
      plan: 'external',
      reason: 'no_privilege',
    });
  });

  it('AC-bgr-29 (BR-bgr-21): a PostgreSQL Play serves a PostgreSQL app on its own server — or says to run install.sh again', async () => {
    const pg = new FakePostgresServer();
    const { service } = makeService(pg, 'postgresql://aioson:pw@127.0.0.1:5432/aioson_play_online', new FakeManagedServers(PASSWORD));
    expect(await service.decidePlan({ needed: true, engine: 'postgresql', source: 'prisma_schema' }, 'queue-probe')).toEqual({
      needed: true,
      engine: 'postgresql',
      plan: 'play_server',
      serverEngine: 'postgresql',
      databaseEngine: 'postgresql',
      databaseName: 'aioson_app_queue_probe',
    });
    pg.self = { rolsuper: false, rolcreatedb: false, rolcreaterole: false };
    expect(await service.decidePlan({ needed: true, engine: 'postgresql', source: 'prisma_schema' })).toMatchObject({ plan: 'external', reason: 'legacy_postgres_role' });
  });

  // AC-IW-10 as the PRD preserves it: a build with `DATABASE_URL` in its
  // `.env.example` gets a database — the Play's own server as the single path,
  // and the external connection only as the way out when the Play cannot serve
  // the app (owner decision 5). Never both on offer.
  it('AC-IW-10: DATABASE_URL in the .env.example — the Play server when it can serve, the external connection only when it cannot', async () => {
    const requirement = detectDatabaseRequirement({ envExample: 'DATABASE_URL=mysql://usuario:senha@localhost:3306/app\n' });
    expect(requirement).toEqual({ needed: true, engine: 'mysql', source: 'env_example' });

    const serving = makeService();
    expect(await serving.service.decidePlan(requirement)).toMatchObject({ plan: 'play_server' });

    const limited = new FakeMysqlServer();
    limited.ownGrants = ['GRANT ALL PRIVILEGES ON `play`.* TO `play`@`%`'];
    const withoutPrivilege = makeService(limited, 'mysql://play:pw@play-image-db:3306/play');
    const decision = await withoutPrivilege.service.decidePlan(requirement);
    expect(decision).toMatchObject({ plan: 'external', reason: 'no_privilege' });
  });
});

describe('provisionForInstall — AC-bda-03 / AC-bda-15', () => {
  it('AC-bda-03: reserves the row, creates database and user, and hands back the app URL', async () => {
    const { service, prisma, server, adapter, audit } = makeService();

    const provisioned = await service.provisionForInstall(APP);
    await audit.flush();

    const names = planNames('db-probe');
    expect(provisioned.databaseName).toBe(names.database);
    expect(provisioned.databaseUrl).toBe(`mysql://${names.username}:${PASSWORD}@127.0.0.1:3306/${names.database}`);
    expect(server.databases.has(names.database)).toBe(true);
    expect([...prisma.rows.values()]).toEqual([
      expect.objectContaining({ appId: 7n, kind: 'play_server', engine: 'mariadb', databaseName: names.database, username: names.username }),
    ]);
    expect(adapter.events).toEqual([
      expect.objectContaining({
        action: 'app_database_create',
        result: 'success',
        appSlug: 'db-probe',
        metadata: expect.objectContaining({ database: names.database, engine: 'mariadb', kind: 'play_server' }),
      }),
    ]);
  });

  it('AC-bda-15: the password is in the URL for the .env, and in no row, audit event or other field', async () => {
    const { service, prisma, adapter, audit } = makeService();

    const provisioned = await service.provisionForInstall(APP);
    await audit.flush();

    expect(provisioned.secrets).toContain(PASSWORD);
    const persisted = JSON.stringify([...prisma.rows.values()], (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(persisted).not.toContain(PASSWORD);
    const trail = JSON.stringify(adapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(trail).not.toContain(PASSWORD);
    expect(provisioned.databaseName).not.toContain(PASSWORD);
  });

  it('RULE-bda-02 / SEC-SBD-04: two concurrent requests for the same app create one database', async () => {
    const { service, server, prisma } = makeService();

    const results = await Promise.allSettled([service.provisionForInstall(APP), service.provisionForInstall(APP)]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(prisma.rows.size).toBe(1);
    const created = server.statements.filter((s) => s.startsWith('CREATE DATABASE'));
    expect(created).toHaveLength(1);
  });

  it('BR-bda-11: a name conflict frees the reservation, audits the conflict and creates nothing', async () => {
    const server = new FakeMysqlServer();
    server.databases.add('aioson_app_db_probe');
    const { service, prisma, adapter, audit } = makeService(server);

    await expect(service.provisionForInstall(APP)).rejects.toMatchObject({ conflictingName: 'aioson_app_db_probe' });
    await audit.flush();

    expect(prisma.rows.size).toBe(0);
    expect(server.statements.some((s) => s.startsWith('CREATE') || s.startsWith('DROP'))).toBe(false);
    expect(adapter.events).toEqual([
      expect.objectContaining({ action: 'app_database_create', result: 'fail', metadata: expect.objectContaining({ conflict: 'aioson_app_db_probe' }) }),
    ]);
  });

  it('a Play that lost the privilege refuses before reserving anything', async () => {
    const server = new FakeMysqlServer();
    server.ownGrants = ['GRANT USAGE ON *.* TO `aioson`@`localhost`'];
    const { service, prisma } = makeService(server);

    await expect(service.provisionForInstall(APP)).rejects.toThrow(/no_privilege/);
    expect(prisma.appDatabase.create).not.toHaveBeenCalled();
  });

  it('RULE-bda-06: remove() drops the database and the user, forgets the row and audits the removal', async () => {
    const { service, prisma, server, adapter, audit } = makeService();
    const provisioned = await service.provisionForInstall(APP);

    await provisioned.remove();
    await audit.flush();

    const names = planNames('db-probe');
    expect(server.databases.has(names.database)).toBe(false);
    expect(server.usersOf(names.username)).toEqual([]);
    expect(prisma.rows.size).toBe(0);
    expect(adapter.events.at(-1)).toMatchObject({
      action: 'app_database_remove',
      result: 'success',
      metadata: expect.objectContaining({ database: names.database, trigger: 'install_rollback' }),
    });
    // The Play's own database is still there.
    expect(server.databases.has('aioson_play_online')).toBe(true);
  });
});

describe('the server of the app engine — AC-bgr-26 to AC-bgr-29', () => {
  const PG_APP = { needed: true, engine: 'postgresql', source: 'prisma_schema' } as const;
  const MYSQL_APP = { needed: true, engine: 'mysql', source: 'prisma_schema' } as const;

  it('AC-bgr-26 (BR-bgr-02): a PostgreSQL app on a MariaDB VPS without PostgreSQL offers to install it, naming the database', async () => {
    const { service } = makeService(new FakeMysqlServer(), undefined, new FakeManagedServers(PASSWORD));
    expect(await service.decidePlan(PG_APP, 'queue-probe')).toEqual({
      needed: true,
      engine: 'postgresql',
      plan: 'install_server',
      serverKey: 'postgresql',
      serverEngine: 'mariadb',
      databaseEngine: 'postgresql',
      databaseName: 'aioson_app_queue_probe',
    });
  });

  it('AC-bgr-26 (BR-bgr-01): once the Play installed PostgreSQL, a new database there, no choice', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const { service } = makeService(new FakeMysqlServer(), undefined, servers);
    expect(await service.decidePlan(PG_APP, 'queue-probe')).toMatchObject({ plan: 'managed_server', serverKey: 'postgresql', databaseEngine: 'postgresql' });
  });

  it('AC-bgr-21, AC-bgr-28 (QA-BGR-F2): the install of the server already running rides along, so the step and the card follow it after a reload', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    const job = { id: '28', serverKey: 'postgresql', operation: 'install', state: 'running', step: 'package', steps: [], error: null, createdAt: new Date(0).toISOString(), finishedAt: null } as const;
    servers.running.set('postgresql', job);
    const { service } = makeService(new FakeMysqlServer(), undefined, servers);
    expect(await service.decidePlan(PG_APP, 'queue-probe')).toMatchObject({ plan: 'install_server', serverKey: 'postgresql', installJob: job });

    // An install that ended between the two reads is the installed server, never a missing one.
    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const managed = await service.decidePlan(PG_APP, 'queue-probe');
    expect(managed).toMatchObject({ plan: 'managed_server' });
    expect(managed).not.toHaveProperty('installJob');
  });

  it('AC-bgr-27 (BR-bgr-03): a VPS from before the helper says to run install.sh again; the image says it installs no servers', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    servers.form = 'legacy_vps';
    expect(await makeService(new FakeMysqlServer(), undefined, servers).service.decidePlan(PG_APP)).toMatchObject({ plan: 'external', reason: 'helper_missing' });
    servers.form = 'image';
    expect(await makeService(new FakeMysqlServer(), undefined, servers).service.decidePlan(PG_APP)).toMatchObject({ plan: 'external', reason: 'image' });
  });

  it('AC-bgr-29 (BR-bgr-06, BR-bgr-07): a MySQL app stays on a MariaDB Play; on a PostgreSQL Play it is offered the MySQL the distribution brings', async () => {
    expect(await makeService(new FakeMysqlServer(), undefined, new FakeManagedServers(PASSWORD)).service.decidePlan(MYSQL_APP)).toMatchObject({ plan: 'play_server', databaseEngine: 'mariadb' });
    const servers = new FakeManagedServers(PASSWORD);
    servers.mysqlEngine = 'mariadb';
    const { service } = makeService(new FakePostgresServer(), 'postgresql://aioson:pw@127.0.0.1:5432/aioson_play_online', servers);
    expect(await service.decidePlan(MYSQL_APP)).toMatchObject({ plan: 'install_server', serverKey: 'mysql', databaseEngine: 'mariadb' });
  });

  it('AC-bgr-26: the install creates the role and database on the server the Play installed, kind installed_server, and the rollback drops only those (RULE-bgr-20)', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const { service, prisma } = makeService(new FakeMysqlServer(), undefined, servers);
    const names = planNames('queue-probe', 'postgresql');

    expect(await service.detectInstallConflict('queue-probe', { plan: 'managed_server', serverKey: 'postgresql' })).toBeNull();
    const created = await service.provisionForInstall({ appId: 9n, slug: 'queue-probe', actorUserId: 'usr_owner', plan: 'managed_server', serverKey: 'postgresql' });

    expect(created).toMatchObject({ databaseName: names.database, engine: 'postgresql' });
    expect(created.databaseUrl).toBe(`postgresql://${names.username}:${PASSWORD}@127.0.0.1:5432/${names.database}`);
    expect([...prisma.rows.values()]).toEqual([
      expect.objectContaining({ appId: 9n, kind: 'installed_server', engine: 'postgresql', databaseName: names.database, host: '127.0.0.1', port: 5432 }),
    ]);
    expect(servers.postgres.databases.get(names.database)).toMatchObject({ owner: names.username, publicRevoked: true });
    await created.remove();
    expect(servers.postgres.databases.has(names.database)).toBe(false);
    expect(servers.postgres.roles.has(names.username)).toBe(false);
    expect(prisma.rows.size).toBe(0);
    expect(servers.up.has('postgresql')).toBe(true);
  });
});

it('AC-vad-14 routes a managed app dump to the serialized container copy and never to the platform provisioner', async () => {
  const create = vi.fn().mockResolvedValue({ id: '7', file: 'shop.dump' });
  const dumpDatabase = vi.fn();
  const deps = { provisioner: { playTarget: () => null }, containerCopies: { create }, dumps: { dumpDatabase }, prisma: {
    app: { findUnique: async () => ({ id: 1n, slug: 'shop', installDir: '/shop', ports: [], repositoryDatabase: null }) },
    appDatabase: { findUnique: async () => ({ kind: 'container' }) },
  } } as unknown as ConstructorParameters<typeof AppDatabaseService>[0];
  const service = new AppDatabaseService(deps);
  await expect(service.dumpForApp({ slug: 'shop', actorUserId: 'user' })).resolves.toMatchObject({ file: 'shop.dump' });
  expect(create).toHaveBeenCalledWith('shop', 'user', 'download');
  expect(dumpDatabase).not.toHaveBeenCalled();
});
