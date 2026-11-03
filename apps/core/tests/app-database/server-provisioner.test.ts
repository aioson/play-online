import { describe, expect, it } from 'vitest';

import {
  NameConflictError,
  PlayServerProvisioner,
  canAdministerPostgres,
  canAdministerServer,
  parseDatabaseTarget,
  planNames,
  userHostsFor,
} from '../../src/app-database/server-provisioner.js';
import { FakeMysqlServer } from './fake-mysql-server.js';
import { FakePostgresServer } from './fake-postgres-server.js';

// banco-do-app (CAP-bda-provision) — the app's own database and user on the
// Play's database server: names that fit MySQL for any slug (AC-bda-03), a
// conflict stops everything before anything exists (BR-bda-11), the user may
// only touch its own database (RULE-bda-03, AC-bda-04), and the capability
// comes from what the Play's own connection may do (BR-bda-03, BR-bda-04).

const PASSWORD = 'CanaryPassword_0123456789abcdefghijklmnopqrstu';

function provisioner(server: FakeMysqlServer, playDatabaseUrl = 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online') {
  return new PlayServerProvisioner({ sql: server, playDatabaseUrl, generatePassword: () => PASSWORD });
}

describe('planNames — AC-bda-03 names for any slug', () => {
  it('keeps the slug readable and hashes the user so two apps never share one', () => {
    const names = planNames('db-probe');
    expect(names.database).toBe('aioson_app_db_probe');
    expect(names.username).toMatch(/^aioson_db_probe_[0-9a-f]{8}$/);
    expect(planNames('db-probe')).toEqual(names);
    expect(planNames('db-probe-two').username).not.toBe(names.username);
  });

  it('AC-bda-03: a 64-character slug fits MySQL (database <= 64, user <= 32)', () => {
    const slug = `a${'b'.repeat(62)}c`;
    expect(slug).toHaveLength(64);
    const names = planNames(slug);
    expect(names.database.length).toBeLessThanOrEqual(64);
    expect(names.database).toMatch(/^aioson_app_ab+_[0-9a-f]{8}$/);
    expect(names.username.length).toBeLessThanOrEqual(32);
    // Two long slugs that share the first 55 characters still get two databases.
    expect(planNames(`${slug.slice(0, 63)}d`).database).not.toBe(names.database);
  });

  it('SEC-SBD-01: refuses characters outside the identifier whitelist before any SQL', () => {
    expect(() => planNames("x'; DROP DATABASE aioson_play_online; --")).toThrow(/unsafe database identifier/);
    expect(() => planNames('Upper')).toThrow(/unsafe/);
  });
});

describe('hosts and targets — AC-bda-13', () => {
  it('a Play on loopback creates the user for localhost and 127.0.0.1; a database in another container gets %', () => {
    expect(userHostsFor('127.0.0.1')).toEqual(['localhost', '127.0.0.1']);
    expect(userHostsFor('localhost')).toEqual(['localhost', '127.0.0.1']);
    expect(userHostsFor('play-image-db')).toEqual(['%']);
  });

  it('parses the Play own URL into the target the apps may never reach', () => {
    expect(parseDatabaseTarget('mysql://aioson:pw@127.0.0.1:3306/aioson_play_online')).toEqual({
      provider: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      database: 'aioson_play_online',
    });
    expect(parseDatabaseTarget('postgresql://u:p@db/play?schema=public')).toMatchObject({ provider: 'postgresql', port: 5432, database: 'play' });
    expect(parseDatabaseTarget('file:./x.db')).toBeNull();
    expect(parseDatabaseTarget(undefined)).toBeNull();
  });
});

describe('capability — BR-bda-03 / BR-bda-04', () => {
  it('BR-bda-03: MariaDB with ALL PRIVILEGES ON *.* WITH GRANT OPTION serves the app', async () => {
    expect(await provisioner(new FakeMysqlServer()).checkPlayServerCapability()).toEqual({ available: true, engine: 'mariadb' });
  });

  it('BR-bda-04: a Play user limited to its own database cannot create databases', async () => {
    const server = new FakeMysqlServer();
    server.version = '8.0.36';
    server.ownGrants = ['GRANT USAGE ON *.* TO `play`@`%`', 'GRANT ALL PRIVILEGES ON `play`.* TO `play`@`%`'];
    expect(await provisioner(server).checkPlayServerCapability()).toEqual({ available: false, engine: 'mysql', reason: 'no_privilege' });
  });

  it('BR-bgr-21: a PostgreSQL Play serves apps once its role has CREATEDB and CREATEROLE', async () => {
    const server = new FakePostgresServer();
    const pg = new PlayServerProvisioner({ sql: server, playDatabaseUrl: PG_URL, generatePassword: () => PASSWORD });
    expect(await pg.checkPlayServerCapability()).toEqual({ available: true, engine: 'postgresql' });
    server.self = { rolsuper: false, rolcreatedb: false, rolcreaterole: false };
    expect(await pg.checkPlayServerCapability()).toEqual({ available: false, engine: 'postgresql', reason: 'legacy_postgres_role' });
    expect(canAdministerPostgres({ rolsuper: true })).toBe(true);
    expect(canAdministerPostgres({ rolcreatedb: true, rolcreaterole: false })).toBe(false);
  });

  it('reads MySQL 8, which spells ALL out as the static privileges', () => {
    expect(
      canAdministerServer([
        'GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, RELOAD, PROCESS, CREATE USER, EVENT ON *.* TO `root`@`localhost` WITH GRANT OPTION',
      ]),
    ).toBe(true);
    // Without the grant option the Play could create the user but not give it its database.
    expect(canAdministerServer(['GRANT ALL PRIVILEGES ON *.* TO `u`@`%`'])).toBe(false);
    // ALL on one database is not the server.
    expect(canAdministerServer(['GRANT ALL PRIVILEGES ON `play`.* TO `u`@`%` WITH GRANT OPTION'])).toBe(false);
  });
});

describe('createDatabaseAndUser — AC-bda-03 / AC-bda-04', () => {
  it('AC-bda-03: creates the database and a user for each loopback host, and builds the app URL from the Play host', async () => {
    const server = new FakeMysqlServer();
    const created = await provisioner(server).createDatabaseAndUser(planNames('db-probe'));

    expect(server.databases.has('aioson_app_db_probe')).toBe(true);
    expect([...server.users].filter((u) => u.startsWith(created.names.username))).toEqual([
      `${created.names.username}@localhost`,
      `${created.names.username}@127.0.0.1`,
    ]);
    expect(created).toMatchObject({ engine: 'mariadb', host: '127.0.0.1', port: 3306, password: PASSWORD });
    expect(created.databaseUrl).toBe(`mysql://${created.names.username}:${PASSWORD}@127.0.0.1:3306/aioson_app_db_probe`);
  });

  it('AC-bda-04 (RULE-bda-03): the user is granted on its own database and nothing else', async () => {
    const server = new FakeMysqlServer();
    const created = await provisioner(server).createDatabaseAndUser(planNames('db-probe'));

    const grantsOfApp = server.grants.filter((g) => g.user.startsWith(created.names.username));
    expect(grantsOfApp.map((g) => g.database)).toEqual(['aioson_app_db_probe', 'aioson_app_db_probe']);
    expect(server.statements.some((s) => /GRANT .* ON \*\.\*/.test(s))).toBe(false);
    expect(server.statements.some((s) => /aioson_play_online/.test(s) && /GRANT/.test(s))).toBe(false);
  });

  it('BR-bda-11: an existing database with the name stops before anything is created — nothing reused, nothing dropped', async () => {
    const server = new FakeMysqlServer();
    server.databases.add('aioson_app_db_probe');

    await expect(provisioner(server).createDatabaseAndUser(planNames('db-probe'))).rejects.toMatchObject({
      name: 'NameConflictError',
      conflictingName: 'aioson_app_db_probe',
    });
    expect(server.databases.has('aioson_app_db_probe')).toBe(true);
    expect(server.statements.filter((s) => /^(CREATE|DROP|GRANT)/.test(s))).toEqual([]);
  });

  it('BR-bda-11: an existing user with the name is a conflict too', async () => {
    const server = new FakeMysqlServer();
    const names = planNames('db-probe');
    server.users.add(`${names.username}@%`);

    const error = await provisioner(server).createDatabaseAndUser(names).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(NameConflictError);
    expect((error as NameConflictError).conflictingName).toBe(names.username);
    expect(server.databases.has(names.database)).toBe(false);
  });

  it('RULE-bda-06: a failure halfway removes what this call created and keeps the password out of the error', async () => {
    const server = new FakeMysqlServer();
    server.failOn = /^GRANT/;

    const error = await provisioner(server).createDatabaseAndUser(planNames('db-probe')).catch((err: unknown) => err as Error);

    expect(error.message).toMatch(/could not create the app database/);
    expect(error.message).not.toContain(PASSWORD);
    expect(server.databases.has('aioson_app_db_probe')).toBe(false);
    expect([...server.users].some((u) => u.startsWith('aioson_db_probe_'))).toBe(false);
  });

  it('AC-bda-15: a server error that echoes the statement never carries the password out', async () => {
    const server = new FakeMysqlServer();
    // The fake echoes the failed statement, as some drivers do — this one has
    // `IDENTIFIED BY '<password>'` in it.
    server.failOn = /^CREATE USER/;

    const error = await provisioner(server).createDatabaseAndUser(planNames('db-probe')).catch((err: unknown) => err as Error);

    expect(error.message).toContain('IDENTIFIED BY');
    expect(error.message).not.toContain(PASSWORD);
    expect(server.databases.has('aioson_app_db_probe')).toBe(false);
  });

  it('a database in a sibling container gets a user for % and the URL keeps that host', async () => {
    const server = new FakeMysqlServer();
    const created = await provisioner(server, 'mysql://play:pw@play-image-db:3306/play').createDatabaseAndUser(planNames('db-probe'));
    expect([...server.users]).toContain(`${created.names.username}@%`);
    expect(created.databaseUrl).toContain('@play-image-db:3306/aioson_app_db_probe');
  });
});

describe('dropDatabaseAndUser', () => {
  it('drops the database and every host of the user, and is idempotent', async () => {
    const server = new FakeMysqlServer();
    const p = provisioner(server);
    const names = planNames('db-probe');
    await p.createDatabaseAndUser(names);

    await p.dropDatabaseAndUser(names);
    await p.dropDatabaseAndUser(names);

    expect(server.databases.has(names.database)).toBe(false);
    expect([...server.users].some((u) => u.startsWith(names.username))).toBe(false);
    // The Play's own database and user are untouched.
    expect(server.databases.has('aioson_play_online')).toBe(true);
    expect(server.users.has('aioson@localhost')).toBe(true);
  });
});

// The Repository channel creates `app_<slug>` through the Play's own
// connection: a database with no user of its own (QA-BDA-01).
describe('dropDatabase — AC-bda-12, the database the Repository channel created', () => {
  it('AC-bda-12: drops the database only — the Play user it was created with stays — and is idempotent', async () => {
    const server = new FakeMysqlServer();
    server.databases.add('app_db_probe');

    await provisioner(server).dropDatabase('app_db_probe');
    await provisioner(server).dropDatabase('app_db_probe');

    expect(server.databases.has('app_db_probe')).toBe(false);
    expect(server.statements.filter((s) => s.startsWith('DROP'))).toEqual([
      'DROP DATABASE IF EXISTS `app_db_probe`',
      'DROP DATABASE IF EXISTS `app_db_probe`',
    ]);
    expect(server.users.has('aioson@localhost')).toBe(true);
    expect(server.databases.has('aioson_play_online')).toBe(true);
  });

  it("never drops the Play's own database, nor a name outside the identifier whitelist", async () => {
    const server = new FakeMysqlServer();
    const p = provisioner(server);

    await expect(p.dropDatabase('aioson_play_online')).rejects.toThrow(/Play's own database/);
    await expect(p.dropDatabase('app_x`; DROP DATABASE aioson_play_online; --')).rejects.toThrow(/unsafe database identifier/);
    expect(server.statements).toEqual([]);
    expect(server.databases.has('aioson_play_online')).toBe(true);
  });

  it('on a PostgreSQL Play the name is quoted the PostgreSQL way', async () => {
    const statements: string[] = [];
    const sql = {
      $queryRawUnsafe: async () => [] as never,
      $executeRawUnsafe: async (query: string) => {
        statements.push(query);
        return 0;
      },
    };
    const p = new PlayServerProvisioner({ sql, playDatabaseUrl: 'postgresql://play:pw@127.0.0.1:5432/play_online' });

    await p.dropDatabase('app_db_probe');

    expect(statements).toEqual(['DROP DATABASE IF EXISTS "app_db_probe"']);
  });
});

const PG_URL = 'postgresql://aioson:play-pw@127.0.0.1:5432/aioson_play_online';

describe('PostgreSQL — AC-bgr-26 / AC-bgr-29', () => {
  function pgProvisioner(server: FakePostgresServer) {
    return new PlayServerProvisioner({ sql: server, playDatabaseUrl: PG_URL, generatePassword: () => PASSWORD });
  }

  it('AC-bgr-26: a role and a database it owns, PUBLIC revoked, CONNECT kept for the administrator, and a postgresql:// URL', async () => {
    const server = new FakePostgresServer();
    const names = planNames('queue-probe', 'postgresql');
    const created = await pgProvisioner(server).createDatabaseAndUser(names);

    expect(server.roles.get(names.username)).toEqual({ login: true, password: PASSWORD });
    expect(server.databases.get(names.database)).toEqual({ owner: names.username, publicRevoked: true, connect: new Set(['aioson']) });
    expect(created).toMatchObject({ engine: 'postgresql', host: '127.0.0.1', port: 5432 });
    expect(created.databaseUrl).toBe(`postgresql://${names.username}:${PASSWORD}@127.0.0.1:5432/${names.database}`);
    // the app's role gets nothing beyond its own database: no superuser, no CREATEDB, no CREATEROLE
    expect(server.statements.filter((st) => /^CREATE ROLE/.test(st))).toEqual([`CREATE ROLE "${names.username}" LOGIN PASSWORD '${PASSWORD}'`]);
    expect(server.statements.some((st) => /aioson_play_online/.test(st))).toBe(false);
  });

  it('PostgreSQL names stop at 63 characters', () => {
    const slug = 'a'.repeat(60);
    expect(planNames(slug, 'postgresql').database.length).toBeLessThanOrEqual(63);
    expect(planNames(slug, 'mysql').database.length).toBe(64);
    expect(planNames('queue-probe', 'postgresql')).toEqual(planNames('queue-probe'));
  });

  it('BR-bda-11: an existing role with the name stops before anything is created', async () => {
    const server = new FakePostgresServer();
    const names = planNames('queue-probe', 'postgresql');
    server.roles.set(names.username, { login: true });
    await expect(pgProvisioner(server).createDatabaseAndUser(names)).rejects.toBeInstanceOf(NameConflictError);
    expect(server.statements.some((st) => /^CREATE/.test(st))).toBe(false);
  });

  it('RULE-bgr-20: a failure halfway drops what this call created and keeps the password out of the error', async () => {
    const server = new FakePostgresServer();
    server.failOn = /^REVOKE/;
    const names = planNames('queue-probe', 'postgresql');
    const failure = await pgProvisioner(server).createDatabaseAndUser(names).catch((err: Error) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(PASSWORD);
    expect(server.databases.has(names.database)).toBe(false);
    expect(server.roles.has(names.username)).toBe(false);
  });

  it('drops the database (closing its connections) and the role, idempotently', async () => {
    const server = new FakePostgresServer();
    const names = planNames('queue-probe', 'postgresql');
    const pg = pgProvisioner(server);
    await pg.createDatabaseAndUser(names);
    await pg.dropDatabaseAndUser(names);
    await pg.dropDatabaseAndUser(names);
    expect(server.databases.size).toBe(0);
    expect(server.roles.has(names.username)).toBe(false);
    expect(server.statements).toContain(`DROP DATABASE IF EXISTS "${names.database}" WITH (FORCE)`);
  });
});
