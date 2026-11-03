import { describe, expect, it, vi } from 'vitest';

import {
  ConnectionTestLimiter,
  defaultProbe,
  isLinkLocal,
  parseExternalDatabaseUrl,
  testDatabaseConnection,
  type ConnectionProbe,
  type TestDatabaseConnectionOptions,
} from '../../src/app-database/connection-tester.js';
import { parseDatabaseTarget } from '../../src/app-database/server-provisioner.js';

// banco-do-app (CAP-bda-external, AC-bda-05, AC-bda-06, SEC-SBD-01,
// SEC-SBD-06) — "Testar conexão": a server-side format check, every failure as
// its own category (host unreachable, user or password refused, database
// missing, engine different from the app's), no connection to the Play's own
// database or to a link-local address, 10 tests a minute per session, and an
// answer that never carries the URL or its password.

const PASSWORD = 'ExternalCanary_pw_0123456789';
const MYSQL_URL = `mysql://owner:${PASSWORD}@db.exemplo.com:3306/loja`;
const POSTGRES_URL = `postgresql://owner:${PASSWORD}@db.exemplo.com:5432/loja`;
const PLAY = parseDatabaseTarget('mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online');

function probe(overrides: Partial<ConnectionProbe> = {}): ConnectionProbe {
  return {
    mysql: vi.fn(async () => ({ version: '10.11.6-MariaDB-0+deb12u1' })),
    postgresql: vi.fn(async () => ({ version: 'PostgreSQL 16.2 (Debian 16.2-1.pgdg120+2) on x86_64-pc-linux-gnu' })),
    ...overrides,
  };
}

function options(overrides: Partial<TestDatabaseConnectionOptions> = {}): TestDatabaseConnectionOptions {
  return {
    appEngine: 'mysql',
    playTarget: PLAY,
    rateKey: 'wizard:sess-1',
    limiter: new ConnectionTestLimiter(),
    probe: probe(),
    resolveHost: async () => ['203.0.113.10'],
    ...overrides,
  };
}

function rejectWith(code: string, message = 'driver error'): () => Promise<never> {
  return async () => {
    throw Object.assign(new Error(`${message} ${MYSQL_URL}`), { code, errorCode: code });
  };
}

describe('testDatabaseConnection — success (AC-bda-06)', () => {
  it('AC-bda-06: a MariaDB server answers with its engine, host and version, never the URL', async () => {
    const result = await testDatabaseConnection(MYSQL_URL, options());
    expect(result).toEqual({ ok: true, engine: 'mariadb', host: 'db.exemplo.com', version: '10.11' });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it('AC-bda-06: "Conectado: PostgreSQL 16 em db.exemplo.com" — engine, major version and host', async () => {
    const result = await testDatabaseConnection(POSTGRES_URL, options({ appEngine: 'postgresql' }));
    expect(result).toEqual({ ok: true, engine: 'postgresql', host: 'db.exemplo.com', version: '16' });
  });

  it('an app that does not name its engine accepts either', async () => {
    expect(await testDatabaseConnection(POSTGRES_URL, options({ appEngine: 'unknown' }))).toMatchObject({ ok: true });
    expect(await testDatabaseConnection(MYSQL_URL, options({ appEngine: null }))).toMatchObject({ ok: true });
  });
});

describe('testDatabaseConnection — each cause is its own category (AC-bda-06)', () => {
  it.each([
    ['host unreachable', 'P1001', 'unreachable'],
    ['user or password refused', 'P1000', 'auth_failed'],
    ['database missing', 'P1003', 'database_missing'],
    ['a deadline that passed', 'ETIMEDOUT', 'unreachable'],
  ])('MySQL: %s', async (_label, code, reason) => {
    const result = await testDatabaseConnection(MYSQL_URL, options({ probe: probe({ mysql: rejectWith(code) }) }));
    expect(result).toEqual({ ok: false, reason });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it.each([
    ['user or password refused', '28P01', 'auth_failed'],
    ['database missing', '3D000', 'database_missing'],
    ['connection refused', 'ECONNREFUSED', 'unreachable'],
  ])('PostgreSQL: %s', async (_label, code, reason) => {
    const result = await testDatabaseConnection(
      POSTGRES_URL,
      options({ appEngine: 'postgresql', probe: probe({ postgresql: rejectWith(code) }) }),
    );
    expect(result).toEqual({ ok: false, reason });
  });

  it('MySQL errors that only say it in words still land in the right category', async () => {
    const denied = probe({ mysql: async () => { throw new Error("Access denied for user 'owner'@'10.0.0.2'"); } });
    const unknown = probe({ mysql: async () => { throw new Error("Unknown database 'loja'"); } });
    expect(await testDatabaseConnection(MYSQL_URL, options({ probe: denied }))).toEqual({ ok: false, reason: 'auth_failed' });
    expect(await testDatabaseConnection(MYSQL_URL, options({ probe: unknown }))).toEqual({ ok: false, reason: 'database_missing' });
  });

  // The shape the core's Prisma client gave on the bench (MariaDB 11): an
  // initialization error with no code, only the sentence. A user limited to its
  // own database gets "denied access" for any other name — MySQL will not say
  // whether that database exists — which is the missing database, not a wrong
  // password.
  it.each([
    ['a database the user cannot open', 'Invalid `prisma.$queryRawUnsafe()` invocation:\n\n\nUser `extuser` was denied access on the database `nao_existe`', 'database_missing'],
    ['MySQL error 1044', "Access denied for user 'extuser'@'%' to database 'nao_existe'", 'database_missing'],
    ['a database that does not exist', 'Invalid `prisma.$queryRawUnsafe()` invocation:\n\n\nDatabase `nao_existe` does not exist on the database server at `db.exemplo.com:3306`.', 'database_missing'],
    ['a wrong password', 'Invalid `prisma.$queryRawUnsafe()` invocation:\n\n\nAuthentication failed against database server at `db.exemplo.com`, the provided database credentials for `extuser` are not valid.', 'auth_failed'],
  ])('AC-bda-06: Prisma initialization errors with no code — %s', async (_label, message, reason) => {
    const failing = probe({ mysql: async () => { throw Object.assign(new Error(message), { name: 'PrismaClientInitializationError' }); } });
    expect(await testDatabaseConnection(MYSQL_URL, options({ probe: failing }))).toEqual({ ok: false, reason });
  });

  it('AC-bda-06: P1010 and PostgreSQL 42501 refuse the database, not the password', async () => {
    expect(await testDatabaseConnection(MYSQL_URL, options({ probe: probe({ mysql: rejectWith('P1010') }) }))).toEqual({ ok: false, reason: 'database_missing' });
    expect(
      await testDatabaseConnection(POSTGRES_URL, options({ appEngine: 'postgresql', probe: probe({ postgresql: rejectWith('42501') }) })),
    ).toEqual({ ok: false, reason: 'database_missing' });
  });

  it('AC-bda-06: an engine different from the app is refused before connecting', async () => {
    const p = probe();
    expect(await testDatabaseConnection(POSTGRES_URL, options({ appEngine: 'mysql', probe: p }))).toEqual({
      ok: false,
      reason: 'engine_mismatch',
    });
    expect(p.postgresql).not.toHaveBeenCalled();
  });

  it('a host that does not resolve is unreachable, with nothing dialed', async () => {
    const p = probe();
    const result = await testDatabaseConnection(MYSQL_URL, options({ probe: p, resolveHost: async () => { throw new Error('ENOTFOUND'); } }));
    expect(result).toEqual({ ok: false, reason: 'unreachable' });
    expect(p.mysql).not.toHaveBeenCalled();
  });
});

describe('the format check on the server (SEC-SBD-01, AC-bda-06)', () => {
  it.each([
    ['not a string', 42],
    ['empty', '   '],
    ['over 2 048 characters', `mysql://u:p@h:3306/${'d'.repeat(2048)}`],
    ['another scheme', 'http://u:p@db.exemplo.com/loja'],
    ['a file', 'file:./dev.db'],
    ['no database', 'mysql://u:p@db.exemplo.com:3306/'],
    ['no user', 'mysql://db.exemplo.com:3306/loja'],
    ['not a URL', 'mysql//broken'],
  ])('%s → invalid_format, nothing dialed', async (_label, url) => {
    const p = probe();
    expect(await testDatabaseConnection(url, options({ probe: p }))).toEqual({ ok: false, reason: 'invalid_format' });
    expect(p.mysql).not.toHaveBeenCalled();
  });

  it('accepts the four database schemes and splits the URL', () => {
    expect(parseExternalDatabaseUrl('mariadb://u:p@h/loja')).toMatchObject({ scheme: 'mysql', port: 3306, database: 'loja', username: 'u' });
    expect(parseExternalDatabaseUrl('postgres://u:p@h:6543/loja')).toMatchObject({ scheme: 'postgresql', port: 6543 });
  });
});

describe('SSRF — SEC-SBD-06', () => {
  it("the Play's own database is refused, whatever loopback alias names it", async () => {
    const p = probe();
    const result = await testDatabaseConnection('mysql://someone:pw@localhost:3306/aioson_play_online', options({ probe: p }));
    expect(result).toEqual({ ok: false, reason: 'forbidden_target' });
    expect(p.mysql).not.toHaveBeenCalled();
  });

  it('another database on the same server as the Play is allowed', async () => {
    const result = await testDatabaseConnection('mysql://owner:pw@127.0.0.1:3306/extdb', options({ resolveHost: async () => ['127.0.0.1'] }));
    expect(result).toMatchObject({ ok: true });
  });

  it('a link-local address — literal or behind a name — is refused before dialing', async () => {
    const p = probe();
    expect(await testDatabaseConnection('mysql://u:p@169.254.169.254:3306/x', options({ probe: p, resolveHost: async () => ['169.254.169.254'] }))).toEqual({
      ok: false,
      reason: 'forbidden_target',
    });
    expect(await testDatabaseConnection('mysql://u:p@metadata.internal:3306/x', options({ probe: p, resolveHost: async () => ['10.0.0.9', '169.254.169.254'] }))).toEqual({
      ok: false,
      reason: 'forbidden_target',
    });
    expect(p.mysql).not.toHaveBeenCalled();
  });

  it('recognises link-local in IPv4, IPv6 and IPv4-mapped IPv6', () => {
    expect(isLinkLocal('169.254.10.1')).toBe(true);
    expect(isLinkLocal('fe80::1')).toBe(true);
    expect(isLinkLocal('[fe80::abcd]')).toBe(true);
    expect(isLinkLocal('::ffff:169.254.169.254')).toBe(true);
    expect(isLinkLocal('10.0.0.1')).toBe(false);
    expect(isLinkLocal('127.0.0.1')).toBe(false);
    expect(isLinkLocal('fd00::1')).toBe(false);
  });

  it('10 tests a minute per session; the 11th is rate_limited and dials nothing', async () => {
    const limiter = new ConnectionTestLimiter();
    const p = probe();
    for (let i = 0; i < 10; i += 1) {
      expect(await testDatabaseConnection(MYSQL_URL, options({ limiter, probe: p }))).toMatchObject({ ok: true });
    }
    expect(await testDatabaseConnection(MYSQL_URL, options({ limiter, probe: p }))).toEqual({ ok: false, reason: 'rate_limited' });
    expect(p.mysql).toHaveBeenCalledTimes(10);
    // Another session has its own budget.
    expect(await testDatabaseConnection(MYSQL_URL, options({ limiter, probe: p, rateKey: 'wizard:sess-2' }))).toMatchObject({ ok: true });
  });

  it('the window slides: after a minute the session may test again', () => {
    let now = 1_000_000;
    const limiter = new ConnectionTestLimiter(2, 60_000, () => now);
    expect(limiter.take('k')).toBe(true);
    expect(limiter.take('k')).toBe(true);
    expect(limiter.take('k')).toBe(false);
    now += 60_001;
    expect(limiter.take('k')).toBe(true);
  });
});

describe('the real drivers — in this process, within the deadline', () => {
  // Port 1 on loopback is closed: both drivers fail fast, and the category is
  // what the owner reads. No child process is involved — the URL never lands
  // on a command line.
  it('PostgreSQL through pg: a closed port is unreachable', async () => {
    const started = Date.now();
    const result = await testDatabaseConnection(
      'postgresql://owner:pw@127.0.0.1:1/loja',
      options({ appEngine: 'postgresql', probe: defaultProbe, resolveHost: async () => ['127.0.0.1'], timeoutMs: 3_000 }),
    );
    expect(result).toEqual({ ok: false, reason: 'unreachable' });
    expect(Date.now() - started).toBeLessThan(4_000);
  });

  it('MySQL through the Prisma client: a closed port is unreachable', async () => {
    const started = Date.now();
    const result = await testDatabaseConnection(
      'mysql://owner:pw@127.0.0.1:1/loja',
      options({ probe: defaultProbe, resolveHost: async () => ['127.0.0.1'], timeoutMs: 3_000 }),
    );
    expect(result).toEqual({ ok: false, reason: 'unreachable' });
    expect(Date.now() - started).toBeLessThan(4_000);
  });
});
