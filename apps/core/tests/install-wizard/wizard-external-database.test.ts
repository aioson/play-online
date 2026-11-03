// banco-do-app (CAP-bda-external, AC-bda-05, AC-bda-06, RULE-bda-05,
// RULE-bda-08) — the external plan through the real router: `prepare` names
// the reason, `testDatabaseConnection` answers with a category, leaving the
// database step needs a connection that passes the test on the server, the URL
// is kept only in the encrypted form, and the Revisão gets the host alone.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppDatabaseService } from '../../src/app-database/app-database-service.js';
import type { ConnectionProbe } from '../../src/app-database/connection-tester.js';
import { PlayServerProvisioner } from '../../src/app-database/server-provisioner.js';
import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AuditLogger } from '../../src/audit/logger.js';
import { FakeMysqlServer } from '../app-database/fake-mysql-server.js';
import { MemorySessionStore, sessionAtEnvs } from '../helpers/wizard-session-kit.js';

const OWNER = 'usr_owner';
const PASSWORD = 'ExternalWizard_pw_0123456789';
const EXTERNAL_URL = `mysql://owner:${PASSWORD}@db.exemplo.com:3306/loja`;
const MYSQL_SCHEMA = 'datasource db {\n  provider = "mysql"\n  url      = env("DATABASE_URL")\n}\n';
const POSTGRES_SCHEMA = 'datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}\n';

let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'wizard-ext-'));
  vi.stubEnv('INTERNAL_API_SECRET', 'segredo-interno-do-core-0123456789abcdef');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(tempDir, { recursive: true, force: true });
});

/** A Play whose own connection may not create databases — the play-image without PLAY_DB_ADMIN_URL. */
function makeServices(probe: Partial<ConnectionProbe> = {}) {
  const sessions = new MemorySessionStore();
  const server = new FakeMysqlServer();
  server.ownGrants = ['GRANT USAGE ON *.* TO `play`@`%`', 'GRANT ALL PRIVILEGES ON `play`.* TO `play`@`%`'];
  const connectionProbe: ConnectionProbe = {
    mysql: vi.fn(async () => ({ version: '10.11.6-MariaDB' })),
    postgresql: vi.fn(async () => ({ version: 'PostgreSQL 16.2 on x86_64' })),
    ...probe,
  };
  const appDatabases = new AppDatabaseService({
    prisma: {} as ConstructorParameters<typeof AppDatabaseService>[0]['prisma'],
    provisioner: new PlayServerProvisioner({ sql: server, playDatabaseUrl: 'mysql://play:play-pw@play-image-db:3306/play' }),
    audit: new AuditLogger({ adapter: { write: async () => undefined, deleteOlderThan: async () => 0 } }),
    connectionProbe,
    resolveHost: async (host) => (host === 'metadata.internal' ? ['169.254.169.254'] : ['203.0.113.10']),
  });
  const services = {
    prisma: { app: { update: vi.fn(async () => ({})) } },
    audit: { log: vi.fn(), logAwait: vi.fn(), flush: vi.fn() },
    wizardSessionStore: sessions,
    wizardLogEmitter: { emit: vi.fn(async () => undefined), readFrom: vi.fn(async () => []) },
    install: { install: vi.fn() },
    installRoot: tempDir,
    aiRevoker: { revokeOrEnqueue: vi.fn() },
    appDatabases,
  } as unknown as AppServices;
  return { services, sessions, server, connectionProbe };
}

function caller(services: AppServices, authenticated = true) {
  const ctx: Context = { services, auth: { authenticated }, actor: { kind: 'panel', userId: OWNER } };
  return appRouter.createCaller(ctx).installWizard;
}

async function atDatabaseStep(services: AppServices, sessions: MemorySessionStore, schema = MYSQL_SCHEMA) {
  const sessionId = await sessionAtEnvs(sessions, tempDir, 'db-probe', { '.env.example': 'APP_KEY=x\n', 'prisma/schema.prisma': schema });
  const api = caller(services);
  const prepared = await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });
  await api.advance({ sessionId, action: 'advance', data: { env: { APP_KEY: 'k' } } });
  return { sessionId, api, prepared };
}

describe('the external plan — AC-bda-05', () => {
  it('AC-bda-05: a Play that may not create databases says so and plans only the external connection', async () => {
    const { services, sessions, server } = makeServices();
    const { sessionId, prepared } = await atDatabaseStep(services, sessions);

    expect(prepared.ok && prepared.database).toEqual({
      needed: true,
      engine: 'mysql',
      plan: 'external',
      reason: 'no_privilege',
      serverEngine: 'mariadb',
      databaseEngine: 'mysql',
    });
    expect(sessions.rows.get(sessionId)).toMatchObject({ step: 'database', databasePlan: 'external', databaseEngine: 'mysql' });
    expect(server.statements.some((s) => /^(CREATE|GRANT|DROP)/.test(s))).toBe(false);
  });

  it('AC-bgr-27 (BR-bgr-03): a PostgreSQL app on the release image, which installs no servers, gets the image reason', async () => {
    const { services, sessions } = makeServices();
    const { prepared } = await atDatabaseStep(services, sessions, POSTGRES_SCHEMA);
    expect(prepared.ok && prepared.database).toMatchObject({ plan: 'external', reason: 'image', engine: 'postgresql', serverKey: 'postgresql' });
  });
});

describe('testDatabaseConnection — IF-bda-03 (AC-bda-06)', () => {
  it('AC-bda-06: a passing test answers engine and host, never the URL', async () => {
    const { services, sessions } = makeServices();
    const { sessionId, api } = await atDatabaseStep(services, sessions);

    const result = await api.testDatabaseConnection({ sessionId, url: EXTERNAL_URL });

    expect(result).toEqual({ ok: true, engine: 'mariadb', host: 'db.exemplo.com', version: '10.11' });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it('AC-bda-06: each failure is a category — refused credentials, wrong engine, link-local, the Play database', async () => {
    const refused = makeServices({ mysql: async () => { throw Object.assign(new Error('P1000'), { errorCode: 'P1000' }); } });
    const r = await atDatabaseStep(refused.services, refused.sessions);
    expect(await r.api.testDatabaseConnection({ sessionId: r.sessionId, url: EXTERNAL_URL })).toEqual({ ok: false, reason: 'auth_failed' });
    expect(await r.api.testDatabaseConnection({ sessionId: r.sessionId, url: 'postgresql://o:p@db.exemplo.com/loja' })).toEqual({ ok: false, reason: 'engine_mismatch' });
    expect(await r.api.testDatabaseConnection({ sessionId: r.sessionId, url: 'mysql://o:p@metadata.internal:3306/x' })).toEqual({ ok: false, reason: 'forbidden_target' });
    expect(await r.api.testDatabaseConnection({ sessionId: r.sessionId, url: 'mysql://play:pw@play-image-db:3306/play' })).toEqual({ ok: false, reason: 'forbidden_target' });
    expect(await r.api.testDatabaseConnection({ sessionId: r.sessionId, url: 'not a url' })).toEqual({ ok: false, reason: 'invalid_format' });
    expect(await r.api.testDatabaseConnection({ sessionId: r.sessionId, url: `mysql://o:p@h/${'d'.repeat(2100)}` })).toEqual({ ok: false, reason: 'invalid_format' });
  });

  it('SEC-SBD-06: 10 tests a minute per session', async () => {
    const { services, sessions, connectionProbe } = makeServices();
    const { sessionId, api } = await atDatabaseStep(services, sessions);
    for (let i = 0; i < 10; i += 1) await api.testDatabaseConnection({ sessionId, url: EXTERNAL_URL });
    expect(await api.testDatabaseConnection({ sessionId, url: EXTERNAL_URL })).toEqual({ ok: false, reason: 'rate_limited' });
    expect(connectionProbe.mysql).toHaveBeenCalledTimes(10);
  });

  it('RULE-bda-08: a session the Play serves has nothing to test', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'flow-deck', { '.env.example': 'APP_KEY=x\n' });
    await expect(caller(services).testDatabaseConnection({ sessionId, url: EXTERNAL_URL })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('AC-bda-17: without the internal secret the test does not run', async () => {
    const { services, sessions, connectionProbe } = makeServices();
    const { sessionId } = await atDatabaseStep(services, sessions);
    await expect(caller(services, false).testDatabaseConnection({ sessionId, url: EXTERNAL_URL })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(connectionProbe.mysql).not.toHaveBeenCalled();
  });
});

describe('leaving the database step — RULE-bda-05 on the server', () => {
  it('RULE-bda-05: without a connection, "Continuar" is refused', async () => {
    const { services, sessions } = makeServices();
    const { sessionId, api } = await atDatabaseStep(services, sessions);

    await expect(api.advance({ sessionId, action: 'advance' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(sessions.rows.get(sessionId)!.step).toBe('database');
  });

  it('RULE-bda-05: a connection that fails the test is refused with its category, and nothing is stored', async () => {
    const { services, sessions } = makeServices({ mysql: async () => { throw Object.assign(new Error('x'), { errorCode: 'P1003' }); } });
    const { sessionId, api } = await atDatabaseStep(services, sessions);

    const error = await api.advance({ sessionId, action: 'advance', data: { databaseUrl: EXTERNAL_URL } }).catch((err: unknown) => err as Error);

    expect(error.message).toContain('database_missing');
    expect(error.message).not.toContain(PASSWORD);
    expect(sessions.rows.get(sessionId)!.step).toBe('database');
    expect(sessions.storedEnv(sessionId)).not.toHaveProperty('DATABASE_URL');
  });

  it('AC-bda-06: a passing connection is stored encrypted only, survives the auth step and gives the Revisão its host', async () => {
    const { services, sessions } = makeServices();
    const { sessionId, api } = await atDatabaseStep(services, sessions);

    const next = await api.advance({ sessionId, action: 'advance', data: { databaseUrl: EXTERNAL_URL } });
    expect(next.step).toBe('auth');
    const row = sessions.rows.get(sessionId)!;
    // Plain nowhere on the row; decrypted, it is the owner's connection.
    expect(JSON.stringify(row, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain(PASSWORD);
    expect(sessions.storedEnv(sessionId)).toEqual({ APP_KEY: 'k', DATABASE_URL: EXTERNAL_URL });
    expect(row.databaseEngine).toBe('mariadb');

    // The auth step re-sends the whole form without DATABASE_URL — the tested one stays.
    await api.advance({ sessionId, action: 'advance', data: { env: { APP_KEY: 'k', VITE_AIOSON_AUTH_BINDING_ID: 'b-1' } } });
    expect(sessions.storedEnv(sessionId)).toEqual({ APP_KEY: 'k', VITE_AIOSON_AUTH_BINDING_ID: 'b-1', DATABASE_URL: EXTERNAL_URL });

    const session = await api.get({ sessionId });
    expect(session.databaseHost).toBe('db.exemplo.com');
    expect(JSON.stringify({ ...session, formDataEncrypted: null })).not.toContain(PASSWORD);
  });
});
