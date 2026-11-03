// banco-do-app (CAP-bda-settings, AC-bda-09, AC-bda-10, AC-bda-11, AC-bda-17,
// AC-bda-08 for "Aplicar migrations") — the card "Banco do app" through the
// real router (`appDatabases.*` by `createCaller`): the real service over a
// fake MySQL server, a real `.env` on disk, a fake migrate and a fake PM2.

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppDatabaseService } from '../../src/app-database/app-database-service.js';
import { PlayServerProvisioner, planNames } from '../../src/app-database/server-provisioner.js';
import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { FsEnvWriter } from '../../src/lifecycle/runners/env-writer.js';
import type { ScriptRunInput, ScriptRunner } from '../../src/lifecycle/ports.js';
import { FakeManagedServers } from '../app-database/fake-managed-servers.js';
import { FakeMysqlServer } from '../app-database/fake-mysql-server.js';

const PASSWORD = 'CardCanary_pw_0123456789abcdefghijklmnopq';
const NAMES = planNames('db-probe');
const APPLIED = 'Applying migration `20260911000001_init`\nApplying migration `20260911000002_note_done`\n';
const NONE = 'No pending migrations to apply.\n';
const BROKEN = 'Error: P3018\nMigration name: 20260911000003_broken\nDatabase error: syntax error';

interface AppRow {
  id: bigint;
  slug: string;
  installDir: string;
  status: string;
}

class FakePrisma {
  apps = new Map<string, AppRow>();
  rows = new Map<bigint, { id: bigint; appId: bigint; kind: string; engine: string; databaseName: string; username: string; host: string; port: number }>();
  containers: Array<{ id: bigint; appId: bigint; engine: string; databaseName: string; internalHostname: string; createdAt: Date }> = [];
  private nextId = 1n;

  app = {
    findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => {
      const app = this.apps.get(where.slug);
      return app ? { ...app, ports: [{ port: 3310 }] } : null;
    }),
  };

  appDatabase = {
    create: vi.fn(async ({ data }: { data: Omit<ReturnType<FakePrisma['rows']['get']> & object, 'id'> }) => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      if ([...this.rows.values()].some((row) => row.appId === data.appId)) {
        throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      }
      const row = { id: this.nextId++, ...data };
      this.rows.set(row.id, row);
      return { id: row.id };
    }),
    findUnique: vi.fn(async ({ where }: { where: { appId: bigint } }) => [...this.rows.values()].find((row) => row.appId === where.appId) ?? null),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.rows.delete(where.id);
    }),
    deleteMany: vi.fn(async ({ where }: { where: { appId: bigint } }) => {
      for (const [id, row] of this.rows) if (row.appId === where.appId) this.rows.delete(id);
      return { count: 1 };
    }),
  };

  databaseService = {
    findFirst: vi.fn(async ({ where }: { where: { appId: bigint } }) => this.containers.find((c) => c.appId === where.appId) ?? null),
    findMany: vi.fn(async ({ where }: { where: { appId: bigint } }) => this.containers.filter((c) => c.appId === where.appId)),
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

/** An installed build on disk: schema, migrations folder, `.env.example` and `.env`. */
function installedApp(root: string, slug: string, opts: { schema?: string | null; env?: Record<string, string> } = {}) {
  const installDir = join(root, 'apps', slug);
  mkdirSync(join(installDir, 'prisma', 'migrations', '20260911000001_init'), { recursive: true });
  const schema = opts.schema === undefined ? 'datasource db {\n  provider = "mysql"\n  url = env("DATABASE_URL")\n}\n' : opts.schema;
  if (schema !== null) writeFileSync(join(installDir, 'prisma', 'schema.prisma'), schema);
  writeFileSync(join(installDir, '.env.example'), 'DATABASE_URL=\nDB_PROBE_TITLE=Notas\n');
  const env = opts.env ?? { DB_PROBE_TITLE: 'Minhas notas', PORT: '3310' };
  writeFileSync(join(installDir, '.env'), Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  return installDir;
}

function setup(
  opts: {
    migrate?: () => { exitCode: number; stdout?: string; stderr?: string };
    server?: FakeMysqlServer;
    extra?: Partial<ConstructorParameters<typeof AppDatabaseService>[0]>;
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'app-db-router-'));
  const prisma = new FakePrisma();
  const server = opts.server ?? new FakeMysqlServer();
  const auditAdapter = new CapturingAudit();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const migrateCalls: ScriptRunInput[] = [];
  const scripts: ScriptRunner = {
    run: vi.fn(async (input: ScriptRunInput) => {
      migrateCalls.push(input);
      const outcome = (opts.migrate ?? (() => ({ exitCode: 0, stdout: APPLIED })))();
      return { exitCode: outcome.exitCode, stdout: outcome.stdout ?? '', stderr: outcome.stderr ?? '', durationMs: 1 };
    }),
    hasPackageJson: vi.fn().mockResolvedValue(true),
    hasNpmScript: vi.fn().mockResolvedValue(false),
    hasPrismaSchema: vi.fn().mockResolvedValue(true),
  };
  const pm2 = { applyEnv: vi.fn(async () => ({ ok: true, ready: true })) };
  const appDatabases = new AppDatabaseService({
    prisma: prisma as unknown as ConstructorParameters<typeof AppDatabaseService>[0]['prisma'],
    provisioner: new PlayServerProvisioner({
      sql: server,
      playDatabaseUrl: 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online',
      generatePassword: () => PASSWORD,
    }),
    audit,
    envWriter: new FsEnvWriter(),
    pm2,
    scripts,
    installRoot: root,
    connectionProbe: {
      mysql: vi.fn(async () => ({ version: '10.11.6-MariaDB' })),
      postgresql: vi.fn(async () => ({ version: 'PostgreSQL 16.2' })),
    },
    resolveHost: async () => ['203.0.113.10'],
    ...opts.extra,
  });
  const services = { appDatabases, audit } as unknown as AppServices;
  const api = (authenticated = true) => {
    const ctx: Context = { services, auth: { authenticated }, actor: { kind: 'panel', userId: 'usr_owner' } };
    return appRouter.createCaller(ctx).appDatabases;
  };
  const addApp = (slug: string, installOpts?: Parameters<typeof installedApp>[2], status = 'running') => {
    const app = { id: BigInt(prisma.apps.size + 1), slug, installDir: installedApp(root, slug, installOpts), status };
    prisma.apps.set(slug, app);
    return app;
  };
  return { root, prisma, server, auditAdapter, audit, scripts, migrateCalls, pm2, api, addApp };
}

function envOf(installDir: string): string {
  return readFileSync(join(installDir, '.env'), 'utf8');
}

describe('appDatabases.status — the four origins (AC-bda-09)', () => {
  it('AC-bda-09: an app without a database offers "Criar banco" on the Play server', async () => {
    const { api, addApp } = setup();
    addApp('db-probe');
    expect(await api().status({ slug: 'db-probe' })).toEqual({
      kind: 'none',
      canCreate: true,
      canConnectExternal: false,
      playServer: { available: true, engine: 'mariadb' },
      plan: 'play_server',
      hasMigrations: true,
    });
  });

  it('AC-bda-09: a database the Play created shows name, engine and host — no password, no create', async () => {
    const { api, addApp } = setup();
    addApp('db-probe');
    await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });

    const status = await api().status({ slug: 'db-probe' });
    expect(status).toMatchObject({ kind: 'play_server', name: NAMES.database, engine: 'mariadb', hostLabel: '127.0.0.1', canCreate: false });
    expect(JSON.stringify(status)).not.toContain(PASSWORD);
  });

  it('AC-bda-09: a container database created before this feature is listed and removable', async () => {
    const { api, addApp, prisma } = setup();
    const app = addApp('flow-deck', { schema: null });
    prisma.containers.push({ id: 30n, appId: app.id, engine: 'postgres', databaseName: 'app_flow_deck', internalHostname: 'aioson-db-flow-deck-db', createdAt: new Date() });

    expect(await api().status({ slug: 'flow-deck' })).toMatchObject({
      kind: 'container',
      name: 'app_flow_deck',
      engine: 'postgresql',
      hostLabel: 'aioson-db-flow-deck-db',
      containerId: '30',
      canCreate: false,
    });
  });

  it('AC-bda-09: a DATABASE_URL the Play did not create is "a connection in <host>", without the password', async () => {
    const { api, addApp } = setup();
    addApp('legacy', { env: { DATABASE_URL: `mysql://owner:${PASSWORD}@db.exemplo.com:3306/loja` } });

    const status = await api().status({ slug: 'legacy' });
    expect(status).toMatchObject({ kind: 'external', name: 'loja', engine: 'mysql', hostLabel: 'db.exemplo.com', canCreate: false });
    expect(JSON.stringify(status)).not.toContain(PASSWORD);
  });

  it('AC-bda-09 (QA-BDA-01): the app_<slug> the Repository channel created is on the Play server, by name, with no password and no "Criar banco"', async () => {
    const { api, addApp } = setup();
    const app = addApp('repo-app', { env: { DATABASE_URL: `mysql://aioson:${PASSWORD}@127.0.0.1:3306/app_repo_app`, PORT: '3310' } });
    Object.assign(app, { installSource: 'github', manifestSnapshot: { slug: 'repo-app', git: true, database: 'app_repo_app' } });

    const status = await api().status({ slug: 'repo-app' });
    expect(status).toMatchObject({
      kind: 'play_server',
      name: 'app_repo_app',
      engine: 'mariadb',
      hostLabel: '127.0.0.1',
      channel: 'repository',
      canCreate: false,
      canConnectExternal: false,
    });
    expect(JSON.stringify(status)).not.toContain(PASSWORD);
    expect(await api().create({ slug: 'repo-app', actorUserId: 'usr_owner' })).toMatchObject({ ok: false, reason: 'already_exists' });
  });

  it('a SQLite app has nothing for a database server to hold', async () => {
    const { api, addApp } = setup();
    addApp('notes-lite', { schema: 'datasource db {\n  provider = "sqlite"\n  url = env("DATABASE_URL")\n}\n' });
    expect(await api().status({ slug: 'notes-lite' })).toMatchObject({
      kind: 'none',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false, reason: 'file_database' },
    });
  });

  it('RULE-bda-08: a Play that cannot create databases offers the external connection instead', async () => {
    const server = new FakeMysqlServer();
    server.ownGrants = ['GRANT USAGE ON *.* TO `play`@`%`'];
    const { api, addApp } = setup({ server });
    addApp('db-probe');
    expect(await api().status({ slug: 'db-probe' })).toMatchObject({
      kind: 'none',
      canCreate: false,
      canConnectExternal: true,
      playServer: { available: false, reason: 'no_privilege' },
    });
  });

  it('an unknown app is NOT_FOUND', async () => {
    const { api } = setup();
    await expect(api().status({ slug: 'ghost-app' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('appDatabases.create — "Criar banco" (AC-bda-10)', () => {
  it('AC-bda-10: creates on the Play server, migrates, merges DATABASE_URL keeping the other keys, restarts', async () => {
    const { api, addApp, server, migrateCalls, pm2, auditAdapter, audit } = setup();
    const app = addApp('db-probe');

    const result = await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });
    await audit.flush();

    expect(result).toEqual({ ok: true, applied: 2, restarted: true });
    expect(server.databases.has(NAMES.database)).toBe(true);
    expect(migrateCalls[0]!.env?.DATABASE_URL).toContain(`@127.0.0.1:3306/${NAMES.database}`);
    const env = envOf(app.installDir);
    expect(env).toContain('DB_PROBE_TITLE="Minhas notas"');
    expect(env).toContain('PORT=3310');
    expect(env).toContain(`DATABASE_URL=mysql://${NAMES.username}:${PASSWORD}@127.0.0.1:3306/${NAMES.database}`);
    expect(pm2.applyEnv).toHaveBeenCalledWith(expect.objectContaining({ slug: 'db-probe', port: 3310, env: expect.objectContaining({ DATABASE_URL: expect.any(String), DB_PROBE_TITLE: 'Minhas notas' }) }));
    // AC-bda-15: create and migrate are in the trail, with the database and without the password.
    expect(auditAdapter.events.map((e) => `${e.action}:${e.result}`)).toEqual(['app_database_create:success', 'app_database_migrate:success']);
    expect(JSON.stringify(auditAdapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain(PASSWORD);
  });

  it('AC-bda-10 (RULE-bda-02): a second "Criar banco", during or after the first, creates no second database', async () => {
    const { api, addApp, server } = setup();
    addApp('db-probe');

    const [first, second] = await Promise.all([
      api().create({ slug: 'db-probe', actorUserId: 'usr_owner' }),
      api().create({ slug: 'db-probe', actorUserId: 'usr_owner' }),
    ]);
    const after = await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });

    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect([first, second].find((r) => !r.ok)).toMatchObject({ ok: false, reason: 'already_exists' });
    expect(after).toMatchObject({ ok: false, reason: 'already_exists' });
    expect(server.statements.filter((s) => s.startsWith('CREATE DATABASE'))).toHaveLength(1);
  });

  it('AC-bda-10 (RULE-bda-06): a failed migration removes the database and the user; .env and process as they were', async () => {
    const { api, addApp, server, pm2 } = setup({ migrate: () => ({ exitCode: 1, stderr: BROKEN }) });
    const app = addApp('db-probe');
    const before = envOf(app.installDir);

    const result = await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });

    expect(result).toMatchObject({ ok: false, reason: 'migration_failed', failedMigration: '20260911000003_broken' });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
    expect(server.databases.has(NAMES.database)).toBe(false);
    expect(server.usersOf(NAMES.username)).toEqual([]);
    expect(envOf(app.installDir)).toBe(before);
    expect(pm2.applyEnv).not.toHaveBeenCalled();
    expect(await api().status({ slug: 'db-probe' })).toMatchObject({ kind: 'none', canCreate: true });
  });

  it('BR-bda-11: a name already on the server is a conflict, and nothing is created', async () => {
    const server = new FakeMysqlServer();
    server.databases.add(NAMES.database);
    const { api, addApp } = setup({ server });
    addApp('db-probe');

    const result = await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });
    expect(result).toMatchObject({ ok: false, reason: 'name_conflict' });
    expect(result.ok === false && result.message).toContain(NAMES.database);
  });

  it('a stopped app is not started: its ecosystem gets the new env for the next start', async () => {
    const { api, addApp, pm2 } = setup();
    addApp('db-probe', undefined, 'stopped');
    expect(await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' })).toEqual({ ok: true, applied: 2, restarted: false });
    expect(pm2.applyEnv).not.toHaveBeenCalled();
  });
});

describe('appDatabases.applyMigrations — "Aplicar migrations" (AC-bda-11, AC-bda-08)', () => {
  it('AC-bda-11: applies the pending migrations against the app database and restarts', async () => {
    const { api, addApp, migrateCalls, pm2 } = setup();
    addApp('db-probe', { env: { DATABASE_URL: `mysql://app:${PASSWORD}@127.0.0.1:3306/aioson_app_db_probe` } });

    const result = await api().applyMigrations({ slug: 'db-probe', actorUserId: 'usr_owner' });

    expect(result).toEqual({ ok: true, applied: 2, restarted: true });
    expect(migrateCalls[0]!.env?.DATABASE_URL).toContain('/aioson_app_db_probe');
    expect(pm2.applyEnv).toHaveBeenCalledOnce();
  });

  it('AC-bda-11: "Nenhuma migration pendente" — zero applied, and no restart', async () => {
    const { api, addApp, pm2 } = setup({ migrate: () => ({ exitCode: 0, stdout: NONE }) });
    addApp('db-probe', { env: { DATABASE_URL: 'mysql://app:pw@127.0.0.1:3306/aioson_app_db_probe' } });

    expect(await api().applyMigrations({ slug: 'db-probe', actorUserId: 'usr_owner' })).toEqual({ ok: true, applied: 0, restarted: false });
    expect(pm2.applyEnv).not.toHaveBeenCalled();
  });

  it('AC-bda-11: a failed migration is named, without the password, and the app is not restarted', async () => {
    const { api, addApp, pm2 } = setup({ migrate: () => ({ exitCode: 1, stderr: `${BROKEN} (mysql://app:${PASSWORD}@127.0.0.1:3306/x)` }) });
    addApp('db-probe', { env: { DATABASE_URL: `mysql://app:${PASSWORD}@127.0.0.1:3306/aioson_app_db_probe` } });

    const result = await api().applyMigrations({ slug: 'db-probe', actorUserId: 'usr_owner' });

    expect(result).toMatchObject({ ok: false, reason: 'migration_failed', failedMigration: '20260911000003_broken' });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
    expect(pm2.applyEnv).not.toHaveBeenCalled();
  });

  it("AC-bda-08 (BR-bda-13): an app whose DATABASE_URL points at the Play's database is refused with the reason", async () => {
    const { api, addApp, migrateCalls } = setup();
    addApp('bad-app', { env: { DATABASE_URL: 'mysql://aioson:play-pw@localhost:3306/aioson_play_online' } });

    const result = await api().applyMigrations({ slug: 'bad-app', actorUserId: 'usr_owner' });

    expect(result).toMatchObject({ ok: false, reason: 'targets_play_database' });
    expect(migrateCalls).toHaveLength(0);
  });

  it('AC-bda-11: works with a container database created before this feature', async () => {
    const { api, addApp, prisma, migrateCalls } = setup();
    const app = addApp('legacy-db', { env: { DATABASE_URL: 'postgresql://app:pw@aioson-db-legacy-db:5432/app_legacy' } });
    prisma.containers.push({ id: 31n, appId: app.id, engine: 'postgres', databaseName: 'app_legacy', internalHostname: 'aioson-db-legacy-db', createdAt: new Date() });

    expect(await api().applyMigrations({ slug: 'legacy-db', actorUserId: 'usr_owner' })).toMatchObject({ ok: true });
    expect(migrateCalls[0]!.env?.DATABASE_URL).toBe('postgresql://app:pw@aioson-db-legacy-db:5432/app_legacy');
  });

  it('no database, or no Prisma schema, is said in words', async () => {
    const { api, addApp } = setup();
    addApp('no-db');
    addApp('no-schema', { schema: null, env: { DATABASE_URL: 'mysql://a:b@h/d' } });
    expect(await api().applyMigrations({ slug: 'no-db', actorUserId: 'usr_owner' })).toMatchObject({ ok: false, reason: 'no_database' });
    expect(await api().applyMigrations({ slug: 'no-schema', actorUserId: 'usr_owner' })).toMatchObject({ ok: false, reason: 'no_migrations' });
  });
});

describe('the external connection on the card (CAP-bda-external, RULE-bda-08)', () => {
  it('RULE-bda-08: the card takes an external connection only when the Play cannot serve the app', async () => {
    const { api, addApp } = setup();
    addApp('db-probe');
    await expect(api().testConnection({ slug: 'db-probe', url: 'mysql://o:p@db.exemplo.com/loja' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(await api().connectExternal({ slug: 'db-probe', actorUserId: 'usr_owner', url: 'mysql://o:p@db.exemplo.com/loja' })).toMatchObject({
      ok: false,
      reason: 'play_server_available',
    });
  });

  it('a Play without the privilege tests, records, migrates and writes the external connection', async () => {
    const server = new FakeMysqlServer();
    server.ownGrants = ['GRANT USAGE ON *.* TO `play`@`%`'];
    const { api, addApp, migrateCalls } = setup({ server });
    const app = addApp('db-probe');
    const url = `mysql://owner:${PASSWORD}@db.exemplo.com:3306/loja`;

    expect(await api().testConnection({ slug: 'db-probe', url })).toMatchObject({ ok: true, engine: 'mariadb', host: 'db.exemplo.com' });
    expect(await api().connectExternal({ slug: 'db-probe', actorUserId: 'usr_owner', url })).toEqual({ ok: true, applied: 2, restarted: true });
    expect(migrateCalls.at(-1)!.env?.DATABASE_URL).toBe(url);
    expect(envOf(app.installDir)).toContain('DATABASE_URL=');
    expect(await api().status({ slug: 'db-probe' })).toMatchObject({ kind: 'external', name: 'loja', hostLabel: 'db.exemplo.com' });
  });
});

describe('authorization (AC-bda-17, RULE-bda-09)', () => {
  it('AC-bda-17: without the internal secret nothing runs — status, create, apply, test, connect', async () => {
    const { api, addApp, server, migrateCalls } = setup();
    addApp('db-probe');
    const anonymous = api(false);

    await expect(anonymous.status({ slug: 'db-probe' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.create({ slug: 'db-probe', actorUserId: 'x' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.applyMigrations({ slug: 'db-probe', actorUserId: 'x' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.testConnection({ slug: 'db-probe', url: 'mysql://a:b@h/d' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.connectExternal({ slug: 'db-probe', actorUserId: 'x', url: 'mysql://a:b@h/d' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(server.statements).toEqual([]);
    expect(migrateCalls).toEqual([]);
  });
});

// bancos-gerenciados (CAP-bgr-card-app, CAP-bgr-dump, AC-bgr-18, AC-bgr-19,
// IF-bgr-07) — the card names the migrations already applied and the pending
// ones, and "Baixar dump" writes the dump of the app's database.
describe('appDatabases — migrations and dump (AC-bgr-18, AC-bgr-19)', () => {
  function withMigrations(installDir: string, names: string[]) {
    for (const name of names) {
      mkdirSync(join(installDir, 'prisma', 'migrations', name), { recursive: true });
      writeFileSync(join(installDir, 'prisma', 'migrations', name, 'migration.sql'), '-- sql');
    }
  }

  it('AC-bgr-19: counts the applied migrations and names the pending ones, read with the app own credential', async () => {
    const readAppliedMigrations = vi.fn(async () => ['20260911000001_init']);
    const { api, addApp } = setup({ extra: { readAppliedMigrations } });
    const app = addApp('db-probe');
    await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });
    withMigrations(app.installDir, ['20260911000001_init', '20260911000002_note_done']);

    expect(await api().status({ slug: 'db-probe' })).toMatchObject({ kind: 'play_server', appliedCount: 1, pendingMigrations: ['20260911000002_note_done'], workbenchKey: 'app:db-probe' });
    const [url] = readAppliedMigrations.mock.calls.at(-1)! as unknown as [string];
    expect(new URL(url).username).toBe(NAMES.username);
  });

  it('AC-bgr-19: a database that does not answer has no count, instead of an invented one', async () => {
    const { api, addApp } = setup({ extra: { readAppliedMigrations: async () => null } });
    addApp('db-probe');
    await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });
    const status = await api().status({ slug: 'db-probe' });
    expect(status).not.toHaveProperty('appliedCount');
    expect(status).not.toHaveProperty('pendingMigrations');
  });

  it('AC-bgr-18: "Baixar dump" dumps the app database for download with the Play credential', async () => {
    const dumpDatabase = vi.fn(async () => ({ id: '42', file: `${NAMES.database}-20261013-120000Z.sql.gz`, path: '/x', bytes: 10 }));
    const { api, addApp } = setup({ extra: { dumps: { dumpDatabase }, playDatabaseUrl: 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online' } });
    addApp('db-probe');
    await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });

    expect(await api().dump({ slug: 'db-probe', actorUserId: 'usr_owner' })).toEqual({ ok: true, dumpId: '42', file: `${NAMES.database}-20261013-120000Z.sql.gz` });
    expect(dumpDatabase).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'download',
        appSlug: 'db-probe',
        origin: 'play_server',
        serverKey: 'play',
        source: expect.objectContaining({ via: 'tcp', database: NAMES.database, user: 'aioson', password: 'play-pw' }),
      }),
    );
  });

  it('AC-bgr-18: a failed dump answers with its cause; an app without a database has none; an unknown app is NOT_FOUND', async () => {
    const { DumpError } = await import('../../src/dumps/sql-dump.js');
    const failing = vi.fn(async () => {
      throw new DumpError('server_unreachable', "Can't connect");
    });
    const { api, addApp } = setup({ extra: { dumps: { dumpDatabase: failing }, playDatabaseUrl: 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online' } });
    addApp('db-probe');
    addApp('sem-banco');
    await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });

    expect(await api().dump({ slug: 'db-probe', actorUserId: 'usr_owner' })).toMatchObject({ ok: false, reason: 'dump_failed', cause: 'server_unreachable' });
    expect(await api().dump({ slug: 'sem-banco', actorUserId: 'usr_owner' })).toMatchObject({ ok: false, reason: 'no_database' });
    await expect(api().dump({ slug: 'nao-existe', actorUserId: 'usr_owner' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

// bancos-gerenciados (RULE-bgr-02, AC-bgr-19): a DATABASE_URL the Play never
// recorded does not open in the workbench; "Registrar para abrir na bancada"
// records it after the connection test, and leaves the .env as it was.
describe('appDatabases.registerExternal (RULE-bgr-02)', () => {
  it('records an unrecorded connection after the test, and the workbench key appears', async () => {
    const { api, addApp, prisma } = setup();
    const app = addApp('legacy', { env: { DATABASE_URL: `mysql://owner:${PASSWORD}@db.exemplo.com:3306/loja` } });
    const before = envOf(app.installDir);
    expect(await api().status({ slug: 'legacy' })).not.toHaveProperty('workbenchKey');

    expect(await api().registerExternal({ slug: 'legacy', actorUserId: 'usr_owner' })).toEqual({ ok: true, applied: 0, restarted: false });
    expect([...prisma.rows.values()]).toEqual([expect.objectContaining({ kind: 'external', databaseName: 'loja', host: 'db.exemplo.com' })]);
    expect(await api().status({ slug: 'legacy' })).toMatchObject({ kind: 'external', workbenchKey: 'app:legacy' });
    expect(envOf(app.installDir)).toBe(before);
  });

  it("refuses the Play's own database as a target, and records nothing", async () => {
    const { api, addApp, prisma } = setup();
    addApp('sneaky', { env: { DATABASE_URL: `mysql://aioson:${PASSWORD}@127.0.0.1:3306/aioson_play_online` } });
    const result = await api().registerExternal({ slug: 'sneaky', actorUserId: 'usr_owner' });
    expect(result).toMatchObject({ ok: false });
    expect(prisma.rows.size).toBe(0);
  });

  it('a database the Play already records is not registered twice; an app without one has nothing to register', async () => {
    const { api, addApp } = setup();
    addApp('db-probe');
    expect(await api().registerExternal({ slug: 'db-probe', actorUserId: 'usr_owner' })).toMatchObject({ ok: false, reason: 'no_database' });
    await api().create({ slug: 'db-probe', actorUserId: 'usr_owner' });
    expect(await api().registerExternal({ slug: 'db-probe', actorUserId: 'usr_owner' })).toMatchObject({ ok: false, reason: 'already_exists' });
  });
});

describe('"Criar banco" on the server of the app engine — AC-bgr-28', () => {
  const POSTGRES_SCHEMA = 'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n';

  it('AC-bgr-28: with PostgreSQL missing, the card offers to create — and "Criar banco" asks the helper first, creating nothing yet', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    const { api, addApp, prisma } = setup({ extra: { servers } });
    addApp('queue-probe', { schema: POSTGRES_SCHEMA });

    expect(await api().status({ slug: 'queue-probe' })).toMatchObject({
      kind: 'none',
      canCreate: true,
      canConnectExternal: false,
      plan: 'install_server',
      serverKey: 'postgresql',
      playServer: { available: true, engine: 'postgresql' },
    });
    const answer = await api().create({ slug: 'queue-probe', actorUserId: 'usr_owner' });
    expect(answer).toMatchObject({ ok: false, reason: 'server_installing', job: { serverKey: 'postgresql', operation: 'install' } });
    expect(servers.installs).toEqual([{ key: 'postgresql', actorUserId: 'usr_owner' }]);
    expect(prisma.rows.size).toBe(0);

    // QA-BGR-F2: reloaded while that install runs, the card's status carries it.
    if (answer.ok || !('job' in answer)) throw new Error('expected the server install');
    servers.running.set('postgresql', { ...answer.job, state: 'running', step: 'package' });
    expect(await api().status({ slug: 'queue-probe' })).toMatchObject({ plan: 'install_server', serverJob: { serverKey: 'postgresql', operation: 'install', state: 'running' } });
  });

  it('AC-bgr-28: with PostgreSQL up, "Criar banco" creates the database there, migrates and writes DATABASE_URL', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    servers.up.set('postgresql', { engine: 'postgresql', port: 5432 });
    const { api, addApp, prisma, migrateCalls } = setup({ extra: { servers } });
    const app = addApp('queue-probe', { schema: POSTGRES_SCHEMA });

    expect(await api().create({ slug: 'queue-probe', actorUserId: 'usr_owner' })).toMatchObject({ ok: true });
    const names = planNames('queue-probe', 'postgresql');
    expect([...prisma.rows.values()]).toEqual([expect.objectContaining({ kind: 'installed_server', engine: 'postgresql', databaseName: names.database, port: 5432 })]);
    expect(servers.postgres.databases.has(names.database)).toBe(true);
    expect(migrateCalls).toHaveLength(1);
    expect(envOf(app.installDir)).toContain(`DATABASE_URL=postgresql://${names.username}:${PASSWORD}@127.0.0.1:5432/${names.database}`);
    expect(await api().status({ slug: 'queue-probe' })).toMatchObject({ kind: 'installed_server', name: names.database, engine: 'postgresql' });
  });

  it('AC-bgr-27: on the image, the card offers only the external connection, with the reason', async () => {
    const servers = new FakeManagedServers(PASSWORD);
    servers.form = 'image';
    const { api, addApp } = setup({ extra: { servers } });
    addApp('queue-probe', { schema: POSTGRES_SCHEMA });
    expect(await api().status({ slug: 'queue-probe' })).toMatchObject({ canCreate: false, canConnectExternal: true, plan: 'external', playServer: { available: false, reason: 'image' } });
  });
});
