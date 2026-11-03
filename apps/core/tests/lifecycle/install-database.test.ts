// banco-do-app (CAP-bda-migrate, CAP-bda-provision) — LifecycleInstall with a
// Prisma schema in the build and a database planned by the wizard. Every port
// is faked except the app-database service, which runs for real over a fake
// MySQL server, so the tests see what the pipeline did to the server.

import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppDatabaseService } from '../../src/app-database/app-database-service.js';
import { PlayServerProvisioner, planNames } from '../../src/app-database/server-provisioner.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { LifecycleInstall, type InstallDeps, type InstallProgressEvent } from '../../src/lifecycle/install.js';
import type { Downloader, EnvWriter, ScriptRunInput, ScriptRunner } from '../../src/lifecycle/ports.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import { FakeManagedServers } from '../app-database/fake-managed-servers.js';
import { FakeMysqlServer } from '../app-database/fake-mysql-server.js';

const PASSWORD = 'InstallCanary_pw_0123456789abcdefghijklmn';
const PLAY_DATABASE_URL = 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online';
const NAMES = planNames('db-probe');
const APP_URL = `mysql://${NAMES.username}:${PASSWORD}@127.0.0.1:3306/${NAMES.database}`;

const MIGRATED = 'Applying migration `20260911000001_init`\n\nAll migrations have been successfully applied.\n';
const BROKEN = [
  'Error: P3018',
  'A migration failed to apply.',
  'Migration name: 20260911000003_broken',
  `Database error: You have an error in your SQL syntax (${APP_URL})`,
].join('\n');

class FakePrisma {
  private nextAppId = 1n;
  private nextDbId = 1n;
  apps = new Map<bigint, { id: bigint; slug: string; status: string }>();
  databases = new Map<bigint, { id: bigint; appId: bigint; databaseName: string }>();

  app = {
    create: vi.fn(async ({ data }: { data: { slug: string } }) => {
      const id = this.nextAppId++;
      this.apps.set(id, { id, slug: data.slug, status: 'installing' });
      return { id };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: { status?: string } }) => {
      const row = this.apps.get(where.id)!;
      Object.assign(row, data);
      return row;
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.apps.delete(where.id);
      // ON DELETE CASCADE of app_databases.
      for (const [id, row] of this.databases) if (row.appId === where.id) this.databases.delete(id);
    }),
  };

  appRuntime = {
    create: vi.fn(async ({ data }: { data: unknown }) => data),
    update: vi.fn(async ({ data }: { data: unknown }) => data),
  };

  appDatabase = {
    create: vi.fn(async ({ data }: { data: { appId: bigint; databaseName: string; kind?: string } }) => {
      if ([...this.databases.values()].some((row) => row.appId === data.appId)) {
        throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      }
      const row = { id: this.nextDbId++, appId: data.appId, databaseName: data.databaseName };
      this.databases.set(row.id, row);
      return { id: row.id };
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.databases.delete(where.id);
    }),
    deleteMany: vi.fn(async ({ where }: { where: { appId: bigint } }) => {
      for (const [id, row] of this.databases) if (row.appId === where.appId) this.databases.delete(id);
      return { count: 0 };
    }),
  };

  $transaction = vi.fn(async (ops: unknown[]) => Promise.all(ops));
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

function pm2Client(): Pm2ClientLike {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    startEcosystem: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    describe: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    dump: vi.fn().mockResolvedValue(undefined),
  };
}

/** A build with `prisma/schema.prisma`; the migrate answers with `migrate`. */
function scriptsWithSchema(server: FakeMysqlServer, migrate: () => { exitCode: number; stdout?: string; stderr?: string }) {
  const calls: Array<ScriptRunInput & { databasesAtCall: string[] }> = [];
  const scripts: ScriptRunner = {
    run: vi.fn(async (input: ScriptRunInput) => {
      calls.push({ ...input, databasesAtCall: [...server.databases] });
      const isMigrate = input.command === 'npx' && input.args.join(' ') === 'prisma migrate deploy';
      const outcome = isMigrate ? migrate() : { exitCode: 0 };
      return { exitCode: outcome.exitCode, stdout: outcome.stdout ?? '', stderr: outcome.stderr ?? '', durationMs: 1 };
    }),
    hasPackageJson: vi.fn().mockResolvedValue(false),
    hasNpmScript: vi.fn().mockResolvedValue(false),
    hasPrismaSchema: vi.fn().mockResolvedValue(true),
  };
  return { scripts, calls };
}

const SERVERS: http.Server[] = [];
afterEach(async () => {
  await Promise.all(SERVERS.splice(0).map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
});

function healthyPort(): Promise<number> {
  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => res.end('ok'));
    server.listen({ host: '127.0.0.1', port: 0 }, () => {
      SERVERS.push(server);
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });
}

async function setup(
  opts: { migrate?: () => { exitCode: number; stdout?: string; stderr?: string }; server?: FakeMysqlServer; downloader?: Downloader; servers?: FakeManagedServers } = {},
) {
  const server = opts.server ?? new FakeMysqlServer();
  const prisma = new FakePrisma();
  const auditAdapter = new CapturingAudit();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const appDatabases = new AppDatabaseService({
    prisma: prisma as unknown as InstallDeps['prisma'],
    provisioner: new PlayServerProvisioner({ sql: server, playDatabaseUrl: PLAY_DATABASE_URL, generatePassword: () => PASSWORD }),
    audit,
    ...(opts.servers ? { servers: opts.servers } : {}),
  });
  const { scripts, calls } = scriptsWithSchema(server, opts.migrate ?? (() => ({ exitCode: 0, stdout: MIGRATED })));
  const envWriter: EnvWriter = { write: vi.fn().mockResolvedValue(undefined) };
  const port = await healthyPort();
  const allocate = vi.fn().mockResolvedValue({ port, appPortId: 1n });
  const downloader: Downloader =
    opts.downloader ?? { download: vi.fn().mockResolvedValue({ tarballPath: '/tmp/x.tgz', sha256: 'abc', bytes: 1 }) };
  const deps: InstallDeps = {
    prisma: prisma as unknown as InstallDeps['prisma'],
    portAllocator: { allocate },
    pm2: new Pm2AppWrapper({ client: pm2Client() }),
    audit,
    downloader,
    extractor: { extract: vi.fn().mockResolvedValue(undefined) },
    scripts,
    envWriter,
    appDatabases,
  };
  const progress: InstallProgressEvent[] = [];
  const installRoot = mkdtempSync(join(tmpdir(), 'install-db-'));
  const input = {
    manifest: { slug: 'db-probe', version: '0.1.0' },
    source: 'db-probe@0.1.0',
    actorUserId: 'usr_owner',
    env: { NODE_ENV: 'production' },
    installRoot,
    readyTimeoutMs: 2_000,
    database: { plan: 'play_server' as const, engine: 'mariadb' },
    onProgress: (event: InstallProgressEvent) => {
      progress.push(event);
    },
  };
  return { server, prisma, audit, auditAdapter, deps, scripts, calls, envWriter, allocate, downloader, progress, input, install: new LifecycleInstall(deps) };
}

describe('LifecycleInstall — the app database on the Play server (AC-bda-03)', () => {
  it('AC-bda-03: creates the database before the migrations, migrates with the app URL and writes it to the .env', async () => {
    const { install, input, server, calls, envWriter, prisma, progress } = await setup();

    const result = await install.install(input);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const migrate = calls.find((c) => c.command === 'npx')!;
    // The database existed when Prisma ran — provision_database comes first.
    expect(migrate.databasesAtCall).toContain(NAMES.database);
    expect(migrate.env?.DATABASE_URL).toBe(APP_URL);
    expect(envWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({ values: expect.objectContaining({ DATABASE_URL: APP_URL, NODE_ENV: 'production' }) }),
    );
    expect(server.usersOf(NAMES.username)).toHaveLength(2);
    expect(prisma.apps.get(result.appId)?.status).toBe('running');
    // RULE-bda-02: one row, one database.
    expect(prisma.databases.size).toBe(1);
    // The owner's log names both steps (Fluxo 1, step 4).
    expect(progress.map((p) => `${p.step}:${p.status}`)).toEqual([
      'provision_database:progress',
      'provision_database:done',
      'prisma_migrate:progress',
      'prisma_migrate:done',
    ]);
    expect(progress[1]!.message).toContain(NAMES.database);
    expect(progress[1]!.message).toContain('MariaDB');
    expect(progress[3]!.message).toMatch(/1 migration/);
  });

  it("AC-bda-03 / BR-bda-11: a name already taken stops the install before the app row, the port or a file exists", async () => {
    const server = new FakeMysqlServer();
    server.databases.add(NAMES.database);
    const { install, input, prisma, allocate, downloader, auditAdapter, audit } = await setup({ server });

    const result = await install.install(input);
    await audit.flush();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('provision_database');
    expect(result.errorMessage).toContain(NAMES.database);
    expect(result.rolledBack).toEqual([]);
    expect(prisma.app.create).not.toHaveBeenCalled();
    expect(allocate).not.toHaveBeenCalled();
    expect(downloader.download).not.toHaveBeenCalled();
    // Nothing reused, nothing dropped.
    expect(server.databases.has(NAMES.database)).toBe(true);
    expect(server.statements.some((s) => /^(CREATE|DROP|GRANT)/.test(s))).toBe(false);
    expect(auditAdapter.events.find((e) => e.action === 'install')).toMatchObject({ result: 'fail' });
  });
});

describe('LifecycleInstall — a failed migration leaves nothing behind (AC-bda-07)', () => {
  it('AC-bda-07: the rollback drops the database, the user and the rows, and the log carries no password', async () => {
    const { install, input, server, prisma, auditAdapter, audit } = await setup({
      migrate: () => ({ exitCode: 1, stderr: BROKEN }),
    });

    const result = await install.install(input);
    await audit.flush();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('prisma_migrate');
    expect(result.errorMessage).toContain('20260911000003_broken');
    expect(result.errorMessage).not.toContain(PASSWORD);
    expect(result.rolledBack).toEqual(['drop_app_database', 'rm_install_dir', 'delete_tarball', 'delete_app_row']);
    expect(server.databases.has(NAMES.database)).toBe(false);
    expect(server.usersOf(NAMES.username)).toEqual([]);
    expect(prisma.apps.size).toBe(0);
    expect(prisma.databases.size).toBe(0);
    // AC-bda-15: no audit row carries the password either.
    const trail = JSON.stringify(auditAdapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(trail).not.toContain(PASSWORD);
    expect(auditAdapter.events.map((e) => `${e.action}:${e.result}`)).toEqual(
      expect.arrayContaining(['app_database_create:success', 'app_database_remove:success', 'install:partial']),
    );
    // The app row is gone by the time the install writes its own row: pointing
    // at it would violate the audit log's foreign key and the row would be lost
    // (seen on the bench). The slug snapshot carries the identity.
    expect(auditAdapter.events.find((e) => e.action === 'install')).toMatchObject({ appId: null, appSlug: 'db-probe', result: 'partial' });
  });

  it('AC-bda-07: starting the same install again after the failure succeeds, with a fresh database', async () => {
    let attempt = 0;
    const { install, input, server, prisma } = await setup({
      migrate: () => (++attempt === 1 ? { exitCode: 1, stderr: BROKEN } : { exitCode: 0, stdout: MIGRATED }),
    });

    const failed = await install.install(input);
    const retried = await install.install(input);

    expect(failed.ok).toBe(false);
    expect(retried.ok).toBe(true);
    expect(server.databases.has(NAMES.database)).toBe(true);
    expect(prisma.databases.size).toBe(1);
  });

  it("AC-bda-07: the wizard's verified build is the source and survives the rollback, so Tentar de novo has what to install", async () => {
    const installRoot = mkdtempSync(join(tmpdir(), 'install-db-src-'));
    mkdirSync(join(installRoot, 'tarballs'), { recursive: true });
    const verified = join(installRoot, 'tarballs', 'db-probe-0.1.0.tgz');
    writeFileSync(verified, 'verified build');
    const { install, input } = await setup({
      migrate: () => ({ exitCode: 1, stderr: BROKEN }),
      downloader: { download: vi.fn(async () => ({ tarballPath: verified, sha256: 'abc', bytes: 1 })) },
    });

    const result = await install.install({ ...input, installRoot, source: verified });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rolledBack).not.toContain('delete_tarball');
    expect(existsSync(verified)).toBe(true);
  });
});

describe('LifecycleInstall — no app migration reaches the Play database (AC-bda-08)', () => {
  it('AC-bda-08: with no database planned, the migrate gets no DATABASE_URL at all from the pipeline', async () => {
    const { install, input, calls } = await setup();

    const result = await install.install({ ...input, database: undefined });

    expect(result.ok).toBe(true);
    const migrate = calls.find((c) => c.command === 'npx')!;
    expect(migrate.env?.DATABASE_URL).toBeUndefined();
  });

  it("BR-bda-13 at install: a DATABASE_URL aimed at the Play's own database is refused and rolled back", async () => {
    const { install, input, calls, prisma } = await setup();

    const result = await install.install({
      ...input,
      database: undefined,
      env: { DATABASE_URL: 'mysql://aioson:play-pw@localhost:3306/aioson_play_online' },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('prisma_migrate');
    expect(result.errorMessage).toMatch(/Play's own database/);
    expect(result.errorMessage).not.toContain('play-pw');
    expect(calls.some((c) => c.command === 'npx')).toBe(false);
    expect(prisma.apps.size).toBe(0);
  });

  it('a planned database with no DATABASE_URL never reaches Prisma', async () => {
    const { install, input, calls } = await setup();

    const result = await install.install({ ...input, database: { plan: 'external', engine: 'mysql' } });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('provision_database');
    expect(result.errorMessage).toMatch(/needs a database/);
    expect(calls.some((c) => c.command === 'npx')).toBe(false);
  });
});

describe('LifecycleInstall — the tested external connection (CAP-bda-external, Fluxo 2)', () => {
  const EXTERNAL_PASSWORD = 'ExternalInstall_pw_0123456789';
  const EXTERNAL_URL = `mysql://owner:${EXTERNAL_PASSWORD}@db.exemplo.com:3306/loja`;

  it('Fluxo 2: records the connection, creates nothing on the Play server and migrates the external database', async () => {
    const { install, input, server, calls, prisma, envWriter, progress } = await setup();

    const result = await install.install({
      ...input,
      env: { NODE_ENV: 'production', DATABASE_URL: EXTERNAL_URL },
      database: { plan: 'external', engine: 'mariadb' },
    });

    expect(result.ok).toBe(true);
    expect(server.statements.some((s) => /^(CREATE|GRANT|DROP)/.test(s))).toBe(false);
    expect(calls.find((c) => c.command === 'npx')?.env?.DATABASE_URL).toBe(EXTERNAL_URL);
    expect(envWriter.write).toHaveBeenCalledWith(expect.objectContaining({ values: expect.objectContaining({ DATABASE_URL: EXTERNAL_URL }) }));
    expect([...prisma.databases.values()]).toEqual([expect.objectContaining({ databaseName: 'loja' })]);
    expect(progress.find((p) => p.step === 'provision_database')?.message).toBe('Usando o banco externo loja em db.exemplo.com');
    expect(JSON.stringify(progress)).not.toContain(EXTERNAL_PASSWORD);
  });

  it('RULE-bda-07: a failed install never drops the external database, and its password stays out of the error', async () => {
    const { install, input, server } = await setup({
      migrate: () => ({ exitCode: 1, stderr: `Error: P1001 Can't reach database server (${EXTERNAL_URL})` }),
    });

    const result = await install.install({
      ...input,
      env: { DATABASE_URL: EXTERNAL_URL },
      database: { plan: 'external', engine: 'mysql' },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rolledBack).not.toContain('drop_app_database');
    expect(result.errorMessage).not.toContain(EXTERNAL_PASSWORD);
    expect(server.statements.some((s) => s.startsWith('DROP'))).toBe(false);
  });
});

describe('LifecycleInstall — the database on a server the Play installed (AC-bgr-26, RULE-bgr-20)', () => {
  const PG = planNames('db-probe', 'postgresql');
  const PG_URL = `postgresql://${PG.username}:${PASSWORD}@127.0.0.1:5432/${PG.database}`;
  const onPostgres = { plan: 'managed_server' as const, engine: 'postgresql', serverKey: 'postgresql' as const };

  it('AC-bgr-26: creates the role and database on the PostgreSQL the Play installed, migrates with its URL and names the engine in the log', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const { install, input, calls, prisma, progress, envWriter } = await setup({ servers });

    const result = await install.install({ ...input, database: onPostgres });

    expect(result.ok).toBe(true);
    expect(calls.find((c) => c.command === 'npx')!.env?.DATABASE_URL).toBe(PG_URL);
    expect(envWriter.write).toHaveBeenCalledWith(expect.objectContaining({ values: expect.objectContaining({ DATABASE_URL: PG_URL }) }));
    expect(prisma.databases.size).toBe(1);
    expect(prisma.appDatabase.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ kind: 'installed_server', engine: 'postgresql', host: '127.0.0.1', port: 5432 }) }));
    expect(servers.postgres.databases.get(PG.database)).toMatchObject({ owner: PG.username, publicRevoked: true });
    expect(progress[0]!.message).toBe('Criando o banco do app no PostgreSQL deste Play…');
    expect(progress[1]!.message).toContain('PostgreSQL');
  });

  it('RULE-bgr-20: a failed migration drops the app role and database only — the server the Play installed stays', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const { install, input, prisma } = await setup({ servers, migrate: () => ({ exitCode: 1, stderr: BROKEN }) });

    const result = await install.install({ ...input, database: onPostgres });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rolledBack).toContain('drop_app_database');
    expect(servers.postgres.databases.has(PG.database)).toBe(false);
    expect(servers.postgres.roles.has(PG.username)).toBe(false);
    expect(prisma.databases.size).toBe(0);
    expect(servers.up.has('postgresql')).toBe(true);
  });
});

describe('LifecycleInstall — the app Redis (bancos-gerenciados, AC-bgr-30, AC-bgr-45)', () => {
  const VARIABLES = {
    PROJECT_CACHE_REDIS_URL: 'redis://db-probe:redis-canary-pw@127.0.0.1:6379',
    PROJECT_QUEUE_REDIS_URL: 'redis://db-probe:redis-canary-pw@127.0.0.1:6380',
    REDIS_URL: 'redis://db-probe:redis-canary-pw@127.0.0.1:6379',
    PROJECT_REDIS_KEY_PREFIX: 'db-probe:',
  };

  function redisInstaller() {
    const remove = vi.fn(async () => undefined);
    return {
      remove,
      installer: {
        provisionForInstall: vi.fn(async () => ({ variables: VARIABLES, secrets: ['redis-canary-pw', VARIABLES.PROJECT_CACHE_REDIS_URL, VARIABLES.PROJECT_QUEUE_REDIS_URL], remove })),
        recordExternalForInstall: vi.fn(async (input: { url: string }) => ({
          variables: { PROJECT_CACHE_REDIS_URL: input.url, PROJECT_QUEUE_REDIS_URL: input.url, REDIS_URL: input.url, PROJECT_REDIS_KEY_PREFIX: 'db-probe:' },
          host: 'redis.exemplo.com',
        })),
      },
    };
  }

  it('AC-bgr-30: the app user on both servers, the four variables in the .env, and the log names the prefix', async () => {
    const { install, input, deps, envWriter, progress } = await setup();
    const redis = redisInstaller();
    deps.appRedis = redis.installer;

    const result = await install.install({ ...input, redis: { plan: 'managed' } });

    expect(result.ok).toBe(true);
    expect(redis.installer.provisionForInstall).toHaveBeenCalledWith(expect.objectContaining({ slug: 'db-probe', actorUserId: 'usr_owner' }));
    expect(envWriter.write).toHaveBeenCalledWith(expect.objectContaining({ values: expect.objectContaining(VARIABLES) }));
    expect(progress.map((p) => `${p.step}:${p.status}`)).toContain('provision_redis:done');
    expect(progress.find((p) => p.step === 'provision_redis' && p.status === 'done')!.message).toContain('db-probe:*');
    expect(JSON.stringify(progress)).not.toContain('redis-canary-pw');
  });

  it('RULE-bgr-20: a failed install removes the Redis user it created', async () => {
    const { install, input, deps } = await setup({ migrate: () => ({ exitCode: 1, stderr: BROKEN }) });
    const redis = redisInstaller();
    deps.appRedis = redis.installer;

    const result = await install.install({ ...input, redis: { plan: 'managed' } });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rolledBack).toContain('drop_app_redis');
    expect(redis.remove).toHaveBeenCalledTimes(1);
    expect(result.errorMessage).not.toContain('redis-canary-pw');
  });

  it('AC-bgr-45: the external URL the wizard validated becomes the four variables with the app prefix', async () => {
    const { install, input, deps, envWriter } = await setup();
    const redis = redisInstaller();
    deps.appRedis = redis.installer;
    const url = 'redis://loja:segredo-redis@redis.exemplo.com:6380';

    const result = await install.install({ ...input, env: { ...input.env, REDIS_URL: url }, redis: { plan: 'external' } });

    expect(result.ok).toBe(true);
    expect(redis.installer.recordExternalForInstall).toHaveBeenCalledWith(expect.objectContaining({ url }));
    expect(envWriter.write).toHaveBeenCalledWith(
      expect.objectContaining({ values: expect.objectContaining({ PROJECT_QUEUE_REDIS_URL: url, PROJECT_REDIS_KEY_PREFIX: 'db-probe:' }) }),
    );
  });
});
