import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mysql from 'mysql2/promise';
import pg from 'pg';

import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import type { ServerAdminClient } from '../../src/db-servers/admin-client.js';
import { DatabaseAdmin } from '../../src/server-admin/database-admin.js';
import type { AdminServer, AppIndex } from '../../src/server-admin/server-directory.js';
import { UserAdmin } from '../../src/server-admin/user-admin.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-15, AC-bgr-16,
// RULE-bgr-19, RULE-bgr-25) — the server view against real MariaDB and
// PostgreSQL: a database created and dropped; a read user that only reads its
// own database, with the hosts of RULE-bgr-25; access changed to full; a new
// password that logs in; the user dropped; an app's database refused.
//
// Skipped unless E2E_DB=1 (same URLs as `sql-workbench-engines.test.ts`). The
// dump is a stub here; `dumps-engines.test.ts` dumps and restores for real.

const ENABLED = process.env['E2E_DB'] === '1';
const MYSQL_ADMIN_URL = process.env['DATABASE_URL'] ?? '';
const POSTGRES_ADMIN_URL = process.env['E2E_POSTGRES_URL'] ?? '';
const SUFFIX = Date.now().toString(36);
const DATABASE = `bgr_sv_${SUFFIX}`;
const OTHER = `bgr_sv_${SUFFIX}_x`;
const APP_DATABASE = `bgr_sv_${SUFFIX}_app`;
const READER = `bgr_rd_${SUFFIX}`;
const REMOTE = `bgr_rm_${SUFFIX}`;
const APPS: AppIndex = { databases: new Map([[APP_DATABASE, 'crm']]), users: new Map() };

class Quiet implements AuditAdapter {
  async write(_event: AuditEvent): Promise<void> {}
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function admins(server: AdminServer) {
  const audit = new AuditLogger({ adapter: new Quiet() });
  const system = systemObjectsFor({ playDatabaseUrl: null });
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
    dumps: { dumpDatabase: async (input) => ({ id: '1', file: `${input.source.database}.sql.gz`, path: '/x', bytes: 1 }) },
    system,
  });
  return { databases, users: new UserAdmin({ audit, system, databases }), server };
}

function mysqlServer(hosts: string[]): AdminServer {
  return {
    key: 'play',
    engine: 'mariadb',
    version: null,
    userHosts: hosts,
    admin: async () => {
      const connection = await mysql.createConnection(MYSQL_ADMIN_URL);
      const client: ServerAdminClient = {
        engine: 'mariadb',
        query: async <T extends Record<string, unknown>>(sql: string, params: unknown[] = []) => ((await connection.query(sql, params)) as unknown as [T[]])[0],
        execute: async (sql: string, params: unknown[] = []) => void (await connection.query(sql, params)),
        close: async () => connection.end(),
      };
      return client;
    },
    dumpSource: (database) => ({ via: 'tcp', engine: 'mariadb', host: new URL(MYSQL_ADMIN_URL).hostname, port: Number(new URL(MYSQL_ADMIN_URL).port), user: 'root', password: '', database }),
  };
}

function postgresServer(): AdminServer {
  return {
    key: 'play',
    engine: 'postgresql',
    version: null,
    userHosts: ['127.0.0.1'],
    admin: async (database?: string) => {
      const url = new URL(POSTGRES_ADMIN_URL);
      if (database) url.pathname = `/${database}`;
      const client = new pg.Client({ connectionString: url.toString() });
      client.on('error', () => undefined);
      await client.connect();
      const admin: ServerAdminClient = {
        engine: 'postgresql',
        query: async <T extends Record<string, unknown>>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as T[],
        execute: async (sql: string, params: unknown[] = []) => void (await client.query(sql, params)),
        close: async () => client.end().catch(() => undefined),
      };
      return admin;
    },
    dumpSource: (database) => ({ via: 'tcp', engine: 'postgresql', host: '127.0.0.1', port: 5432, user: 'postgres', password: '', database }),
  };
}

function userUrl(base: string, user: string, password: string, database: string): string {
  const url = new URL(base);
  url.username = user;
  url.password = password;
  url.pathname = `/${database}`;
  return url.toString();
}

describe.skipIf(!ENABLED)('server view on MariaDB (AC-bgr-15, AC-bgr-16)', () => {
  const local = admins(mysqlServer(['localhost', '127.0.0.1']));
  // The engine runs in a container: the test reaches it through the bridge, so
  // the login proof uses a user created for '%' (RULE-bgr-25 for a server off loopback).
  const remote = admins(mysqlServer(['%']));
  let root: mysql.Connection;

  beforeAll(async () => {
    root = await mysql.createConnection(MYSQL_ADMIN_URL);
    await root.query(`CREATE DATABASE \`${APP_DATABASE}\``);
  });
  afterAll(async () => {
    for (const name of [DATABASE, OTHER, APP_DATABASE]) await root.query(`DROP DATABASE IF EXISTS \`${name}\``).catch(() => undefined);
    for (const user of [READER, REMOTE]) {
      for (const host of ['localhost', '127.0.0.1', '%']) await root.query(`DROP USER IF EXISTS '${user}'@'${host}'`).catch(() => undefined);
    }
    await root.end();
  }, 60_000);

  it('creates the databases, lists them with their tables, and refuses an app database', async () => {
    await local.databases.create(local.server, APPS, { name: DATABASE, actorUserId: 'e2e' });
    await local.databases.create(local.server, APPS, { name: OTHER, actorUserId: 'e2e' });
    await root.query(`CREATE TABLE \`${DATABASE}\`.notas (id INT PRIMARY KEY, texto VARCHAR(40))`);
    await root.query(`INSERT INTO \`${DATABASE}\`.notas VALUES (1, 'um'), (2, 'dois')`);
    const listed = await local.databases.list(local.server, APPS);
    expect(listed.find((row) => row.name === DATABASE)).toMatchObject({ tables: 1, appSlug: null, createdHere: true });
    expect(listed.find((row) => row.name === APP_DATABASE)).toMatchObject({ appSlug: 'crm' });
    expect(listed.some((row) => row.name === 'mysql' || row.name === 'information_schema')).toBe(false);
    await expect(local.databases.drop(local.server, APPS, { name: APP_DATABASE, typedName: APP_DATABASE, actorUserId: 'e2e' })).rejects.toMatchObject({ reason: 'app_database' });
  });

  it('RULE-bgr-25: a read user exists for localhost and 127.0.0.1 only, granted on its database only', async () => {
    await local.users.create(local.server, APPS, { name: READER, database: DATABASE, access: 'read', actorUserId: 'e2e' });
    const [hosts] = (await root.query('SELECT Host AS host FROM mysql.user WHERE User = ? ORDER BY Host', [READER])) as unknown as [Array<{ host: string }>];
    expect(hosts.map((row) => row.host)).toEqual(['127.0.0.1', 'localhost']);
    const [grants] = (await root.query(`SHOW GRANTS FOR '${READER}'@'127.0.0.1'`)) as unknown as [Array<Record<string, string>>];
    const lines = grants.map((row) => Object.values(row)[0]!);
    expect(lines.some((line) => line.includes(`GRANT SELECT, SHOW VIEW ON \`${DATABASE}\`.*`))).toBe(true);
    expect(lines.filter((line) => line.includes(' ON `'))).toHaveLength(1);
    expect((await local.users.list(local.server, APPS)).find((row) => row.name === READER)).toMatchObject({ access: 'read', database: DATABASE });
  });

  it('a read user reads its database, writes nothing, and cannot open another; full access writes', async () => {
    const created = await remote.users.create(remote.server, APPS, { name: REMOTE, database: DATABASE, access: 'read', actorUserId: 'e2e' });
    const reader = await mysql.createConnection(userUrl(MYSQL_ADMIN_URL, REMOTE, created.password, DATABASE));
    expect(((await reader.query('SELECT COUNT(*) AS n FROM notas')) as unknown as [Array<{ n: number }>])[0][0]!.n).toBe(2);
    await expect(reader.query("INSERT INTO notas VALUES (3, 'tres')")).rejects.toThrow(/denied/i);
    await expect(reader.query(`SELECT 1 FROM \`${OTHER}\`.dual`)).rejects.toThrow(/denied/i);
    await reader.end();

    await remote.users.changeAccess(remote.server, APPS, { name: REMOTE, database: DATABASE, access: 'full', actorUserId: 'e2e' });
    const { password } = await remote.users.changePassword(remote.server, APPS, { name: REMOTE, actorUserId: 'e2e' });
    await expect(mysql.createConnection(userUrl(MYSQL_ADMIN_URL, REMOTE, created.password, DATABASE))).rejects.toThrow(/denied/i);
    const writer = await mysql.createConnection(userUrl(MYSQL_ADMIN_URL, REMOTE, password, DATABASE));
    await writer.query("INSERT INTO notas VALUES (3, 'tres')");
    await writer.end();
  });

  it('drops the users and the database', async () => {
    await remote.users.drop(remote.server, APPS, { name: REMOTE, actorUserId: 'e2e' });
    await local.users.drop(local.server, APPS, { name: READER, actorUserId: 'e2e' });
    const [left] = (await root.query('SELECT COUNT(*) AS n FROM mysql.user WHERE User IN (?, ?)', [READER, REMOTE])) as unknown as [Array<{ n: number }>];
    expect(Number(left[0]!.n)).toBe(0);
    expect(await local.databases.drop(local.server, APPS, { name: DATABASE, typedName: DATABASE, actorUserId: 'e2e' })).toEqual({ dumpFile: `${DATABASE}.sql.gz` });
    expect(await local.databases.exists(local.server, DATABASE)).toBe(false);
  });
});

describe.skipIf(!ENABLED)('server view on PostgreSQL (AC-bgr-15, AC-bgr-16)', () => {
  const view = admins(postgresServer());
  let root: pg.Client;
  let firstPassword = '';

  beforeAll(async () => {
    root = new pg.Client({ connectionString: POSTGRES_ADMIN_URL });
    await root.connect();
    await root.query(`CREATE DATABASE "${APP_DATABASE}"`);
  });
  afterAll(async () => {
    for (const name of [DATABASE, OTHER, APP_DATABASE]) await root.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => undefined);
    await root.query(`DROP ROLE IF EXISTS "${READER}"`).catch(() => undefined);
    await root.end();
  }, 120_000);

  it('creates the databases with CONNECT revoked from PUBLIC, and refuses an app database', async () => {
    await view.databases.create(view.server, APPS, { name: DATABASE, actorUserId: 'e2e' });
    await view.databases.create(view.server, APPS, { name: OTHER, actorUserId: 'e2e' });
    const db = new pg.Client({ connectionString: userUrl(POSTGRES_ADMIN_URL, new URL(POSTGRES_ADMIN_URL).username, decodeURIComponent(new URL(POSTGRES_ADMIN_URL).password), DATABASE) });
    await db.connect();
    await db.query('CREATE TABLE notas (id INT PRIMARY KEY, texto VARCHAR(40))');
    await db.query("INSERT INTO notas VALUES (1, 'um'), (2, 'dois')");
    await db.end();
    const listed = await view.databases.list(view.server, APPS);
    expect(listed.find((row) => row.name === DATABASE)).toMatchObject({ tables: 1, appSlug: null });
    expect(listed.some((row) => ['postgres', 'template0', 'template1'].includes(row.name))).toBe(false);
    await expect(view.databases.drop(view.server, APPS, { name: APP_DATABASE, typedName: APP_DATABASE, actorUserId: 'e2e' })).rejects.toMatchObject({ reason: 'app_database' });
  });

  it('a read user reads its database, writes nothing, and cannot connect to another', async () => {
    const created = await view.users.create(view.server, APPS, { name: READER, database: DATABASE, access: 'read', actorUserId: 'e2e' });
    firstPassword = created.password;
    expect((await view.users.list(view.server, APPS)).find((row) => row.name === READER)).toMatchObject({ access: 'read', database: DATABASE });
    const reader = new pg.Client({ connectionString: userUrl(POSTGRES_ADMIN_URL, READER, created.password, DATABASE) });
    await reader.connect();
    expect((await reader.query('SELECT count(*)::int AS n FROM notas')).rows[0].n).toBe(2);
    await expect(reader.query("INSERT INTO notas VALUES (3, 'tres')")).rejects.toThrow(/permission denied/i);
    await reader.end();
    const other = new pg.Client({ connectionString: userUrl(POSTGRES_ADMIN_URL, READER, created.password, OTHER) });
    await expect(other.connect()).rejects.toThrow(/permission denied/i);
  });

  it('full access writes; a new password logs in and the old one does not', async () => {
    await view.users.changeAccess(view.server, APPS, { name: READER, database: DATABASE, access: 'full', actorUserId: 'e2e' });
    expect((await view.users.list(view.server, APPS)).find((row) => row.name === READER)).toMatchObject({ access: 'full' });
    const { password } = await view.users.changePassword(view.server, APPS, { name: READER, actorUserId: 'e2e' });
    const stale = new pg.Client({ connectionString: userUrl(POSTGRES_ADMIN_URL, READER, firstPassword, DATABASE) });
    await expect(stale.connect()).rejects.toThrow(/password authentication failed/i);
    const writer = new pg.Client({ connectionString: userUrl(POSTGRES_ADMIN_URL, READER, password, DATABASE) });
    await writer.connect();
    await writer.query("INSERT INTO notas VALUES (3, 'tres')");
    await writer.end();
  });

  it('drops the user and the database', async () => {
    await view.users.drop(view.server, APPS, { name: READER, actorUserId: 'e2e' });
    expect((await root.query('SELECT count(*)::int AS n FROM pg_roles WHERE rolname = $1', [READER])).rows[0].n).toBe(0);
    expect(await view.databases.drop(view.server, APPS, { name: DATABASE, typedName: DATABASE, actorUserId: 'e2e' })).toEqual({ dumpFile: `${DATABASE}.sql.gz` });
    expect(await view.databases.exists(view.server, DATABASE)).toBe(false);
  }, 60_000);
});
