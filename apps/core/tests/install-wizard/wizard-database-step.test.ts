// banco-do-app (CAP-bda-wizard-step, AC-bda-01, AC-bda-02, AC-bda-17) — the
// real router (`installWizard.prepare` / `advance` / `get` by `createCaller`)
// over an in-memory session store, the real app-database service and a fake
// MySQL server. What is proven: a build that needs a database gets the
// "Banco de dados" step between Envs and Auth, the owner's DATABASE_URL never
// reaches the stored form, a build that needs none keeps today's steps, and
// nothing answers without the internal secret.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppDatabaseService } from '../../src/app-database/app-database-service.js';
import { PlayServerProvisioner } from '../../src/app-database/server-provisioner.js';
import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AuditLogger } from '../../src/audit/logger.js';
import { FakeManagedServers } from '../app-database/fake-managed-servers.js';
import { AppRedisService } from '../../src/app-redis/app-redis-service.js';
import { FakeRedisServers } from '../app-redis/fake-redis-servers.js';
import { FakeMysqlServer } from '../app-database/fake-mysql-server.js';
import { MemorySessionStore, sessionAtEnvs } from '../helpers/wizard-session-kit.js';

const OWNER = 'usr_owner';
const MYSQL_SCHEMA = 'datasource db {\n  provider = "mysql"\n  url      = env("DATABASE_URL")\n}\n';

let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'wizard-db-'));
  vi.stubEnv('INTERNAL_API_SECRET', 'segredo-interno-do-core-0123456789abcdef');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(tempDir, { recursive: true, force: true });
});

function makeServices(servers?: FakeManagedServers, redisServers?: FakeRedisServers) {
  const sessions = new MemorySessionStore();
  const server = new FakeMysqlServer();
  const audit = new AuditLogger({ adapter: { write: async () => undefined, deleteOlderThan: async () => 0 } });
  const appDatabases = new AppDatabaseService({
    prisma: {} as ConstructorParameters<typeof AppDatabaseService>[0]['prisma'],
    provisioner: new PlayServerProvisioner({
      sql: server,
      playDatabaseUrl: 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online',
    }),
    audit,
    ...(servers ? { servers } : {}),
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
    dbServers: { actions: { install: vi.fn((key: 'postgresql' | 'mysql', actor: string) => servers!.install(key, actor)) } },
    ...(redisServers ? { appRedis: new AppRedisService({ prisma: {} as never, audit, servers: redisServers }) } : {}),
  } as unknown as AppServices;
  return { services, sessions, server };
}

function caller(services: AppServices, authenticated = true) {
  const ctx: Context = { services, auth: { authenticated }, actor: { kind: 'panel', userId: OWNER } };
  return appRouter.createCaller(ctx);
}

describe('installWizard — the database step (AC-bda-01)', () => {
  it('AC-bda-01: prepare tells the step there is no choice: a new database on the Play server (MariaDB)', async () => {
    const { services, sessions, server } = makeServices();
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'db-probe', {
      '.env.example': 'DATABASE_URL=\nAPP_KEY=changeme\n',
      'prisma/schema.prisma': MYSQL_SCHEMA,
    });

    const prepared = await caller(services).installWizard.prepare({ sessionId, ownerBearer: 'owner-bearer' });

    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.database).toEqual({
      needed: true,
      engine: 'mysql',
      plan: 'play_server',
      serverEngine: 'mariadb',
      databaseEngine: 'mariadb',
      databaseName: expect.stringMatching(/^aioson_app_/),
    });
    // The form still lists what the .env.example declares; the panel hides DATABASE_URL.
    expect(prepared.envFields.map((f) => f.key)).toEqual(['DATABASE_URL', 'APP_KEY']);
    // AC-bda-03: prepare decided, it did not create.
    expect(server.statements.some((s) => /^(CREATE|GRANT|DROP)/.test(s))).toBe(false);
  });

  it('AC-bda-01: envs → database → auth, and the owner DATABASE_URL never reaches the stored form', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'db-probe', {
      '.env.example': 'DATABASE_URL=\nAPP_KEY=changeme\n',
      'prisma/schema.prisma': MYSQL_SCHEMA,
    });
    const api = caller(services).installWizard;
    await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });

    const toDatabase = await api.advance({
      sessionId,
      action: 'advance',
      data: { env: { APP_KEY: 'k-1', DATABASE_URL: 'mysql://someone:pw@elsewhere/x' } },
    });
    expect(toDatabase.step).toBe('database');
    expect(sessions.storedEnv(sessionId)).toEqual({ APP_KEY: 'k-1' });

    const toAuth = await api.advance({ sessionId, action: 'advance' });
    expect(toAuth.step).toBe('auth');

    // The auth step re-sends the whole form, and a patch — neither brings DATABASE_URL back.
    await api.advance({
      sessionId,
      action: 'advance',
      data: { env: { APP_KEY: 'k-1', VITE_AIOSON_AUTH_BINDING_ID: 'b-1', DATABASE_URL: 'mysql://x' } },
    });
    expect(sessions.storedEnv(sessionId)).toEqual({ APP_KEY: 'k-1', VITE_AIOSON_AUTH_BINDING_ID: 'b-1' });
  });

  it('AC-bda-01: an embedded-auth app leaves Envs with skip_auth and still stops at the database step first', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'db-probe', { 'prisma/schema.prisma': MYSQL_SCHEMA });
    const api = caller(services).installWizard;
    await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });

    expect((await api.advance({ sessionId, action: 'skip_auth', data: { envPatch: { DATABASE_URL: 'x', A: 'b' } } })).step).toBe('database');
    expect(sessions.storedEnv(sessionId)).toEqual({ A: 'b' });
    expect((await api.advance({ sessionId, action: 'skip_auth' })).step).toBe('review');
  });

  it('AC-bda-01: get hands the Revisão the plan and the engine', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'db-probe', { 'prisma/schema.prisma': MYSQL_SCHEMA });
    const api = caller(services).installWizard;
    await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });

    const session = await api.get({ sessionId });
    expect(session).toMatchObject({ databasePlan: 'play_server', databaseEngine: 'mariadb', databaseHost: null });
  });
});

describe('installWizard — a build without a database (AC-bda-02)', () => {
  it('AC-bda-02: no database step, and the DATABASE_URL an owner types is kept as today', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'flow-deck', {
      '.env.example': 'DATABASE_URL=file:./data.db\nAPP_KEY=changeme\n',
    });
    const api = caller(services).installWizard;

    const prepared = await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });
    expect(prepared.ok && prepared.database).toMatchObject({ needed: false, plan: null });

    const next = await api.advance({ sessionId, action: 'advance', data: { env: { APP_KEY: 'k', DATABASE_URL: 'file:./data.db' } } });
    expect(next.step).toBe('auth');
    expect(sessions.storedEnv(sessionId)).toEqual({ APP_KEY: 'k', DATABASE_URL: 'file:./data.db' });
    expect(sessions.rows.get(sessionId)!.databasePlan).toBeNull();
  });
});

describe('installWizard — authorization (AC-bda-17)', () => {
  it('AC-bda-17: without the internal secret, prepare and advance do not run', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'db-probe', { 'prisma/schema.prisma': MYSQL_SCHEMA });
    const api = caller(services, false).installWizard;

    await expect(api.prepare({ sessionId, ownerBearer: 'owner-bearer' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(api.advance({ sessionId, action: 'advance' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(sessions.rows.get(sessionId)!.step).toBe('envs');
    expect(sessions.rows.get(sessionId)!.databasePlan).toBeNull();
  });
});

describe('installWizard — the server of the app engine (AC-bgr-26, AC-bgr-27)', () => {
  const POSTGRES_SCHEMA = 'datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}\n';
  const FILES = { '.env.example': 'DATABASE_URL=\nAPP_KEY=changeme\n', 'prisma/schema.prisma': POSTGRES_SCHEMA };

  async function atDatabase(servers: FakeManagedServers) {
    const { services, sessions } = makeServices(servers);
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'queue-probe', FILES);
    const api = caller(services).installWizard;
    const prepared = await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });
    await api.advance({ sessionId, action: 'advance', data: { env: { APP_KEY: 'k-1' } } });
    return { api, sessions, sessionId, prepared };
  }

  it('AC-bgr-26: "Instalar PostgreSQL e continuar" — Continuar refused until the server is up, then the plan is the installed server', async () => {
    const servers = new FakeManagedServers('Pw_0123456789abcdefghijklmnopqrstuvwxyz');
    const { api, sessions, sessionId, prepared } = await atDatabase(servers);

    expect(prepared.ok && prepared.database).toEqual({
      needed: true,
      engine: 'postgresql',
      plan: 'install_server',
      serverEngine: 'mariadb',
      databaseEngine: 'postgresql',
      serverKey: 'postgresql',
      databaseName: 'aioson_app_queue_probe',
    });
    await expect(api.advance({ sessionId, action: 'advance' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', message: 'database_server_not_ready' });

    expect(await api.installServer({ sessionId })).toMatchObject({ serverKey: 'postgresql', operation: 'install' });
    expect(servers.installs).toEqual([{ key: 'postgresql', actorUserId: OWNER }]);

    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const next = await api.advance({ sessionId, action: 'advance' });
    expect(next.step).not.toBe('database');
    expect(sessions.rows.get(sessionId)).toMatchObject({ databasePlan: 'managed_server', databaseEngine: 'postgresql' });
  });

  it('AC-bgr-27: "Usar uma conexão externa" and back to the Play, only while the server is missing (RULE-bda-08)', async () => {
    const servers = new FakeManagedServers('Pw_0123456789abcdefghijklmnopqrstuvwxyz');
    const { api, sessions, sessionId } = await atDatabase(servers);

    expect(await api.chooseDatabase({ sessionId, choice: 'external' })).toEqual({ plan: 'external', databaseEngine: 'postgresql' });
    expect(sessions.rows.get(sessionId)).toMatchObject({ databasePlan: 'external' });
    expect(await api.chooseDatabase({ sessionId, choice: 'server' })).toMatchObject({ plan: 'install_server', serverKey: 'postgresql' });

    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    await expect(api.chooseDatabase({ sessionId, choice: 'external' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('AC-bgr-21 (QA-BGR-F2): a reload on the step prepares again and hands it the install already running; back from external, the same', async () => {
    const servers = new FakeManagedServers('Pw_0123456789abcdefghijklmnopqrstuvwxyz');
    const { api, sessionId } = await atDatabase(servers);
    const job = await api.installServer({ sessionId });
    servers.running.set('postgresql', { ...job, state: 'running', step: 'package' });

    const reloaded = await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });
    expect(reloaded.ok && reloaded.database).toMatchObject({ plan: 'install_server', installJob: { id: job.id, serverKey: 'postgresql', state: 'running' } });
    await api.chooseDatabase({ sessionId, choice: 'external' });
    expect(await api.chooseDatabase({ sessionId, choice: 'server' })).toMatchObject({ plan: 'install_server', installJob: { id: job.id, state: 'running' } });
  });

  it('installServer refuses a session that plans no server install', async () => {
    const servers = new FakeManagedServers('Pw_0123456789abcdefghijklmnopqrstuvwxyz');
    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const { api, sessionId } = await atDatabase(servers);
    await expect(api.installServer({ sessionId })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(servers.installs).toEqual([]);
  });
});

describe('installWizard — the app Redis (AC-bgr-30, AC-bgr-45)', () => {
  const REDIS_FILES = { '.env.example': 'REDIS_URL=\nPROJECT_QUEUE_REDIS_URL=\nAPP_KEY=changeme\n' };

  async function atDatabase(redis: FakeRedisServers) {
    const { services, sessions } = makeServices(undefined, redis);
    const sessionId = await sessionAtEnvs(sessions, tempDir, 'queue-probe', REDIS_FILES);
    const api = caller(services).installWizard;
    const prepared = await api.prepare({ sessionId, ownerBearer: 'owner-bearer' });
    const toDatabase = await api.advance({
      sessionId,
      action: 'advance',
      data: { env: { APP_KEY: 'k-1', REDIS_URL: 'redis://someone:pw@elsewhere:6379', PROJECT_REDIS_KEY_PREFIX: 'x:' } },
    });
    return { api, sessions, sessionId, prepared, toDatabase };
  }

  it('AC-bgr-30: prepare plans the Redis of the app (user, prefix), the step opens for it, and the form never carries the Redis variables', async () => {
    const redis = new FakeRedisServers();
    const { prepared, toDatabase, sessions, sessionId } = await atDatabase(redis);
    expect(prepared.ok && prepared.redis).toEqual({ needed: true, plan: 'managed', username: 'queue-probe', prefix: 'queue-probe:', queueUsage: 4 });
    expect(toDatabase.step).toBe('database');
    expect(sessions.rows.get(sessionId)).toMatchObject({ redisPlan: 'managed' });
    expect(sessions.storedEnv(sessionId)).toEqual({ APP_KEY: 'k-1' });
  });

  it('AC-bgr-30: a missing Redis server is installed from the step, and Continuar is refused until both are up', async () => {
    const redis = new FakeRedisServers();
    redis.up.delete('redis-queue');
    const { api, sessions, sessionId, prepared } = await atDatabase(redis);
    expect(prepared.ok && prepared.redis).toMatchObject({ plan: 'install', missing: ['redis-queue'] });

    await expect(api.advance({ sessionId, action: 'advance' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', message: 'redis_server_not_ready' });
    expect(await api.installServer({ sessionId, serverKey: 'redis-queue' })).toMatchObject({ serverKey: 'redis-queue', operation: 'install' });
    expect(redis.installs).toEqual([{ key: 'redis-queue', actorUserId: OWNER }]);

    redis.up.add('redis-queue');
    expect((await api.advance({ sessionId, action: 'advance' })).step).not.toBe('database');
    expect(sessions.rows.get(sessionId)).toMatchObject({ redisPlan: 'managed' });
  });

  it('AC-bgr-45: on the image the step needs an external Redis URL of the right shape, stored like the database URL', async () => {
    const redis = new FakeRedisServers();
    redis.form = 'image';
    const { api, sessions, sessionId, prepared } = await atDatabase(redis);
    expect(prepared.ok && prepared.redis).toMatchObject({ plan: 'external', reason: 'image', prefix: 'queue-probe:' });

    await expect(api.advance({ sessionId, action: 'advance', data: { redisUrl: 'redis://sem-senha@redis.exemplo.com' } })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect((await api.advance({ sessionId, action: 'advance', data: { redisUrl: 'redis://app:s3cret@redis.exemplo.com:6380' } })).step).not.toBe('database');
    expect(sessions.storedEnv(sessionId)).toEqual({ APP_KEY: 'k-1', REDIS_URL: 'redis://app:s3cret@redis.exemplo.com:6380' });
    expect(sessions.rows.get(sessionId)).toMatchObject({ redisPlan: 'external' });
  });
});
