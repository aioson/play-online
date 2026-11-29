import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { AppDatabaseService } from '../../src/app-database/app-database-service.js';
import { NameConflictError, PlayServerProvisioner, planNames } from '../../src/app-database/server-provisioner.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { FakeMysqlServer } from './fake-mysql-server.js';
import { FakePostgresServer } from './fake-postgres-server.js';

// SF-canal-repositorio-07 — the Repository channel gave every app the Play's own
// database user and password, and with them the app read the owner's GitHub token
// and sessions. A new install gets a user that may only touch its own database; an
// install from before gets one for the database it already has, with its data.

const PASSWORD = 'RepositoryCanary_pw_0123456789abcdefghijklm';
const PLAY_URL = 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online';
const LEGACY_DATABASE = 'app_db_probe';
const LEGACY_URL = `mysql://aioson:play-pw@127.0.0.1:3306/${LEGACY_DATABASE}`;

class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function makeService(options: { server?: FakeMysqlServer | FakePostgresServer; playUrl?: string; record?: unknown; failEnvWrite?: boolean } = {}) {
  const installDir = mkdtempSync(join(tmpdir(), 'repository-database-'));
  const server = options.server ?? new FakeMysqlServer();
  const rows: Array<Record<string, unknown>> = [];
  const prisma = {
    app: {
      findUnique: vi.fn(async () => ({
        id: 7n,
        slug: 'db-probe',
        installDir,
        status: 'running',
        installSource: 'github',
        manifestSnapshot: 'record' in options ? options.record : { slug: 'db-probe', git: true, database: LEGACY_DATABASE },
        ports: [{ port: 3302 }],
      })),
    },
    appDatabase: {
      findUnique: vi.fn(async () => (rows.length > 0 ? { id: 1n } : null)),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        rows.push(data);
        return { id: 1n };
      }),
      delete: vi.fn(async () => {
        rows.length = 0;
      }),
      deleteMany: vi.fn(async () => {
        rows.length = 0;
        return { count: 0 };
      }),
    },
  };
  const adapter = new CapturingAudit();
  const audit = new AuditLogger({ adapter });
  const envWriter = {
    write: vi.fn(async ({ path, values }: { path: string; values: Record<string, string> }) => {
      if (options.failEnvWrite) throw new Error('disk full');
      writeFileSync(path, Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n'));
    }),
  };
  const service = new AppDatabaseService({
    prisma: prisma as unknown as ConstructorParameters<typeof AppDatabaseService>[0]['prisma'],
    provisioner: new PlayServerProvisioner({ sql: server, playDatabaseUrl: options.playUrl ?? PLAY_URL, generatePassword: () => PASSWORD }),
    audit,
    envWriter: envWriter as unknown as ConstructorParameters<typeof AppDatabaseService>[0]['envWriter'],
  });
  return { service, server, rows, prisma, adapter, audit, installDir, envWriter };
}

describe('a new Repository install', () => {
  const input = (installDir: string) => ({ appId: 7n, slug: 'db-probe', installDir, actorUserId: 'usr_owner' });

  it('gets a database and a user of its own, never the credential of the Play', async () => {
    const h = makeService();

    const result = await h.service.provisionForRepository(input(h.installDir));

    const names = planNames('db-probe');
    expect(result?.databaseUrl).toBe(`mysql://${names.username}:${PASSWORD}@127.0.0.1:3306/${names.database}`);
    expect(result?.databaseUrl).not.toContain('play-pw');
    expect(h.server.databases.has(names.database)).toBe(true);
    const server = h.server as FakeMysqlServer;
    expect(server.grants.every((grant) => grant.database === names.database)).toBe(true);
    expect(server.grants.some((grant) => grant.database === 'aioson_play_online')).toBe(false);
    expect(h.rows[0]).toMatchObject({ appId: 7n, kind: 'play_server', databaseName: names.database, username: names.username });
  });

  it('gets none when the Play cannot create it, and the app page offers the rest', async () => {
    const server = new FakeMysqlServer();
    server.ownGrants = ['GRANT ALL PRIVILEGES ON `play`.* TO `play`@`%`'];
    const h = makeService({ server });

    expect(await h.service.provisionForRepository(input(h.installDir))).toBeNull();

    expect(h.rows).toEqual([]);
  });

  it('gets none when the app wants an engine the Play does not have, instead of a URL that cannot work', async () => {
    const h = makeService();
    mkdirSync(join(h.installDir, 'prisma'));
    writeFileSync(join(h.installDir, 'prisma', 'schema.prisma'), 'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n');

    expect(await h.service.provisionForRepository(input(h.installDir))).toBeNull();

    expect(h.rows).toEqual([]);
  });

  it('never reuses a database that already has the name', async () => {
    const server = new FakeMysqlServer();
    server.databases.add(planNames('db-probe').database);
    const h = makeService({ server });

    await expect(h.service.provisionForRepository(input(h.installDir))).rejects.toBeInstanceOf(NameConflictError);

    expect(h.rows).toEqual([]);
  });
});

describe('a Repository install from before the correction', () => {
  function legacy(options: Parameters<typeof makeService>[0] = {}) {
    const server = (options.server as FakeMysqlServer | undefined) ?? new FakeMysqlServer();
    if (server instanceof FakeMysqlServer) server.databases.add(LEGACY_DATABASE);
    const h = makeService({ ...options, server });
    writeFileSync(join(h.installDir, '.env'), `PORT=3302\nDATABASE_URL=${LEGACY_URL}\nOWN_KEY=kept\n`);
    return h;
  }
  const adopt = (h: ReturnType<typeof makeService>) => h.service.adoptRepositoryDatabase({ slug: 'db-probe', actorUserId: 'system' });

  it('gets a user for the database it has: nothing is created or dropped, and the data stays', async () => {
    const h = legacy();

    expect(await adopt(h)).toEqual({ adopted: true });

    const server = h.server as FakeMysqlServer;
    const username = planNames('db-probe').username;
    expect(server.grants.length).toBeGreaterThan(0);
    expect(server.grants.every((grant) => grant.database === LEGACY_DATABASE && grant.user.startsWith(`${username}@`))).toBe(true);
    expect(server.statements.some((sql) => /CREATE DATABASE|DROP DATABASE/.test(sql))).toBe(false);
    expect(server.databases.has(LEGACY_DATABASE)).toBe(true);
    expect(h.rows[0]).toMatchObject({ appId: 7n, kind: 'play_server', databaseName: LEGACY_DATABASE, username });
  });

  it("the app's .env loses the Play's password and keeps everything else", async () => {
    const h = legacy();

    await adopt(h);

    const env = readFileSync(join(h.installDir, '.env'), 'utf8');
    expect(env).not.toContain('play-pw');
    expect(env).toContain(`DATABASE_URL=mysql://${planNames('db-probe').username}:${PASSWORD}@127.0.0.1:3306/${LEGACY_DATABASE}`);
    expect(env).toContain('OWN_KEY=kept');
    expect(env).toContain('PORT=3302');
  });

  it('leaves no password in the audit', async () => {
    const h = legacy();

    await adopt(h);
    await h.audit.flush();

    expect(h.adapter.events).toEqual([expect.objectContaining({ action: 'app_database_create', metadata: expect.objectContaining({ trigger: 'repository_adoption' }) })]);
    const trail = JSON.stringify(h.adapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(trail).not.toContain(PASSWORD);
    expect(trail).not.toContain('play-pw');
  });

  it('happens once', async () => {
    const h = legacy();
    await adopt(h);
    const statements = (h.server as FakeMysqlServer).statements.length;

    expect(await adopt(h)).toEqual({ adopted: false });

    expect((h.server as FakeMysqlServer).statements.length).toBe(statements);
  });

  it.each([
    ['the install recorded no database', { record: { slug: 'db-probe', git: true } }],
    ['the Play cannot create users', { server: Object.assign(new FakeMysqlServer(), { ownGrants: ['GRANT ALL PRIVILEGES ON `play`.* TO `play`@`%`'] }) }],
  ])('does nothing when %s', async (_label, options) => {
    const h = legacy(options);

    expect(await adopt(h)).toEqual({ adopted: false });

    expect(h.rows).toEqual([]);
    expect(readFileSync(join(h.installDir, '.env'), 'utf8')).toContain('play-pw');
  });

  it('does nothing when the owner already pointed the app at another database', async () => {
    const h = legacy();
    writeFileSync(join(h.installDir, '.env'), 'DATABASE_URL=mysql://someone:else@db.example.com:3306/elsewhere\n');

    expect(await adopt(h)).toEqual({ adopted: false });

    expect(readFileSync(join(h.installDir, '.env'), 'utf8')).toContain('db.example.com');
  });

  it('the same database name on another server is the owner\'s, and is never overwritten', async () => {
    const h = legacy();
    const external = `mysql://aioson:other@db.example.com:3306/${LEGACY_DATABASE}`;
    writeFileSync(join(h.installDir, '.env'), `DATABASE_URL=${external}\n`);

    expect(await adopt(h)).toEqual({ adopted: false });

    expect(readFileSync(join(h.installDir, '.env'), 'utf8')).toContain(external);
  });

  it('the same name on this server under another user is the owner\'s too', async () => {
    const h = legacy();
    const own = `mysql://someone:else@127.0.0.1:3306/${LEGACY_DATABASE}`;
    writeFileSync(join(h.installDir, '.env'), `DATABASE_URL=${own}\n`);

    expect(await adopt(h)).toEqual({ adopted: false });

    expect(readFileSync(join(h.installDir, '.env'), 'utf8')).toContain(own);
  });

  it('finishes after a boot that died halfway: a leftover user or row does not stop it', async () => {
    const h = legacy();
    const server = h.server as FakeMysqlServer;
    const username = planNames('db-probe').username;
    server.users.add(`${username}@localhost`);
    h.rows.push({ appId: 7n, databaseName: LEGACY_DATABASE, username });

    expect(await adopt(h)).toEqual({ adopted: true });

    expect(readFileSync(join(h.installDir, '.env'), 'utf8')).not.toContain('play-pw');
    expect(h.rows).toHaveLength(1);
  });

  it('does nothing on PostgreSQL, where the tables belong to the role of the Play', async () => {
    const h = legacy({ server: new FakePostgresServer(), playUrl: 'postgresql://aioson:pw@127.0.0.1:5432/aioson_play_online' });

    expect(await adopt(h)).toEqual({ adopted: false });

    expect(h.rows).toEqual([]);
  });

  it('a user that fails midway leaves the app exactly as it was', async () => {
    const server = new FakeMysqlServer();
    server.failOn = /^GRANT ALL/;
    const h = legacy({ server });

    await expect(adopt(h)).rejects.toThrow(/could not create the app's database user/);

    expect([...server.users].some((user) => user.startsWith(planNames('db-probe').username))).toBe(false);
    expect(h.rows).toEqual([]);
    expect(readFileSync(join(h.installDir, '.env'), 'utf8')).toContain('play-pw');
  });

  it('an .env that cannot be written takes back the user and the row, and never the database', async () => {
    const h = legacy({ failEnvWrite: true });

    await expect(adopt(h)).rejects.toThrow('disk full');

    const server = h.server as FakeMysqlServer;
    expect([...server.users].some((user) => user.startsWith(planNames('db-probe').username))).toBe(false);
    expect(h.rows).toEqual([]);
    expect(server.databases.has(LEGACY_DATABASE)).toBe(true);
  });
});

// The wildcard: on a real MariaDB, the user of `qa_foo_bar` read `qa_fooxbar` until the
// name was escaped (bench/qa-review-claims.sh). The fake records how the grant spelled it.
describe('a database-level grant, where _ is a wildcard', () => {
  const names = planNames('foo-bar');
  const escaped = names.database.replace(/_/g, '\\_');

  function provisioner(server: FakeMysqlServer) {
    return new PlayServerProvisioner({ sql: server, playDatabaseUrl: PLAY_URL, generatePassword: () => PASSWORD });
  }

  it('a new database spells the name literally', async () => {
    const server = new FakeMysqlServer();

    await provisioner(server).createDatabaseAndUser(names);

    expect(server.grantNames.length).toBeGreaterThan(0);
    for (const grant of server.grantNames) expect(grant.name).toBe(escaped);
  });

  it('so does a user for a database that already exists', async () => {
    const server = new FakeMysqlServer();

    await provisioner(server).createUserForDatabase(names);

    for (const grant of server.grantNames) expect(grant.name).toBe(escaped);
  });

  it('a grant from before is replaced, with the new one in place first', async () => {
    const server = new FakeMysqlServer();
    server.users.add(`${names.username}@localhost`);
    server.grantNames.push({ user: names.username, name: names.database, host: 'localhost' });
    const order: string[] = [];
    server.onStatement = (sql) => order.push(sql.split(' ')[0]!);

    expect(await provisioner(server).narrowGrant(names)).toBe(true);

    expect(order).toEqual(['GRANT', 'REVOKE']);
    expect(server.grantNames).toEqual([{ user: names.username, name: escaped, host: 'localhost' }]);
  });

  it('finds nothing to do the next time', async () => {
    const server = new FakeMysqlServer();
    server.grantNames.push({ user: names.username, name: escaped, host: 'localhost' });

    expect(await provisioner(server).narrowGrant(names)).toBe(false);

    expect(server.statements.some((sql) => /^(GRANT|REVOKE)/.test(sql))).toBe(false);
  });

  it('leaves PostgreSQL alone', async () => {
    const postgres = new PlayServerProvisioner({ sql: new FakePostgresServer(), playDatabaseUrl: 'postgresql://aioson:pw@127.0.0.1:5432/play' });

    expect(await postgres.narrowGrant(planNames('foo-bar', 'postgresql'))).toBe(false);
  });
});
