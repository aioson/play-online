import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LifecycleUninstall, type UninstallDeps } from '../../src/lifecycle/uninstall.js';
import { AppDatabaseService } from '../../src/app-database/app-database-service.js';
import { AppRedisDumpFailedError } from '../../src/app-redis/app-redis-service.js';
import { DumpError } from '../../src/dumps/sql-dump.js';
import { PlayServerProvisioner, planNames } from '../../src/app-database/server-provisioner.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import { FakeMysqlServer } from '../app-database/fake-mysql-server.js';

interface AppRow {
  id: bigint;
  slug: string;
  installDir: string;
  status: string;
  installSource?: 'marketplace' | 'github';
  manifestSnapshot?: unknown;
}

class FakePrisma {
  rows = new Map<string, AppRow>();
  app = {
    findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => {
      const row = this.rows.get(where.slug);
      if (!row) return null;
      return {
        id: row.id,
        slug: row.slug,
        installDir: row.installDir,
        status: row.status,
        installSource: row.installSource ?? 'marketplace',
        manifestSnapshot: row.manifestSnapshot ?? { slug: row.slug, version: '0.1.0' },
        ports: [],
      };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<{ status: string }> }) => {
      for (const row of this.rows.values()) {
        if (row.id === where.id) {
          Object.assign(row, data);
          return row;
        }
      }
      throw new Error('not found');
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      for (const [slug, row] of this.rows) {
        if (row.id === where.id) {
          this.rows.delete(slug);
          return row;
        }
      }
      throw new Error('not found');
    }),
  };
}

class CapturingAuditAdapter implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(e: AuditEvent) {
    this.events.push(e);
  }
  async deleteOlderThan() {
    return 0;
  }
}

function makePm2Client(extra: Partial<Pm2ClientLike> = {}): Pm2ClientLike {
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
    ...extra,
  };
}

function makeDeps(overrides: { pm2Client?: Pm2ClientLike; prisma?: FakePrisma; auditAdapter?: CapturingAuditAdapter } = {}) {
  const prisma = overrides.prisma ?? new FakePrisma();
  const auditAdapter = overrides.auditAdapter ?? new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const pm2 = new Pm2AppWrapper({ client: overrides.pm2Client ?? makePm2Client() });
  const deps: UninstallDeps = {
    prisma: prisma as unknown as UninstallDeps['prisma'],
    pm2,
    audit,
  };
  return { deps, prisma, audit, auditAdapter, pm2Client: (pm2 as unknown as { client: Pm2ClientLike }) };
}

describe('LifecycleUninstall', () => {
  let installDir: string;

  beforeEach(() => {
    installDir = mkdtempSync(join(tmpdir(), 'uninst-'));
    // populate the dir with something so rm has work to do
    mkdirSync(join(installDir, 'node_modules'), { recursive: true });
    writeFileSync(join(installDir, 'package.json'), '{}');
  });

  it('happy path: stops pm2, wipes install_dir, deletes row, audits success', async () => {
    const { deps, prisma, auditAdapter } = makeDeps();
    prisma.rows.set('demo', { id: 1n, slug: 'demo', installDir, status: 'running' });

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ranSteps).toEqual([
      'mark_uninstalling',
      'pm2_stop',
      'pm2_remove',
      'rm_install_dir',
      'apps_row_deleted',
    ]);
    expect(result.partialFailures).toEqual([]);
    expect(prisma.rows.has('demo')).toBe(false);
    expect(existsSync(installDir)).toBe(false);

    await deps.audit.flush();
    expect(auditAdapter.events).toHaveLength(1);
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'uninstall',
      result: 'success',
      appSlug: 'demo',
      appId: null,
    });
  });

  it('returns app_not_found when slug is unknown — does not touch pm2 or fs', async () => {
    const pm2Stop = vi.fn().mockResolvedValue(undefined);
    const pm2Client = makePm2Client({ stop: pm2Stop });
    const { deps, auditAdapter } = makeDeps({ pm2Client });

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'ghost',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('app_not_found');
    expect(pm2Stop).not.toHaveBeenCalled();

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'uninstall',
      result: 'fail',
      errorMessage: 'app not found',
    });
  });

  it('continues uninstall when pm2 stop fails — records partial failure', async () => {
    const pm2Client = makePm2Client({
      stop: vi.fn().mockRejectedValue(new Error('process not found')),
    });
    const { deps, prisma, auditAdapter } = makeDeps({ pm2Client });
    prisma.rows.set('demo', { id: 1n, slug: 'demo', installDir, status: 'running' });

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.partialFailures).toHaveLength(1);
    expect(result.partialFailures[0]!.step).toBe('pm2_stop');
    expect(prisma.rows.has('demo')).toBe(false);

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      result: 'partial',
      metadata: expect.objectContaining({
        partial_failures: expect.arrayContaining([
          expect.objectContaining({ step: 'pm2_stop' }),
        ]),
      }),
    });
  });

  it('returns db_delete_failed when prisma delete throws — audit row reflects it', async () => {
    const { deps, prisma, auditAdapter } = makeDeps();
    prisma.rows.set('demo', { id: 1n, slug: 'demo', installDir, status: 'running' });
    prisma.app.delete = vi.fn().mockRejectedValue(new Error('FK violation'));

    const result = await new LifecycleUninstall(deps).uninstall({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('db_delete_failed');
    expect(result.errorMessage).toBe('FK violation');

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ result: 'fail' });
  });
});

// gateway-ia-central Phase 2 (RULE-gic-09, AC-gic-16) — the platform AI
// credential lives only in the app's `.env`, and `rm_install_dir` deletes it.
// It has to be revoked before that, by the credential itself; a gateway that
// does not answer becomes a queued revocation and a partial failure, never an
// uninstall that hangs or aborts.
describe('LifecycleUninstall — platform AI credential (AC-gic-16)', () => {
  const CREDENTIAL = 'pac1.credencial-do-app.assinada';
  let installDir: string;

  beforeEach(() => {
    installDir = mkdtempSync(join(tmpdir(), 'uninst-ai-'));
    writeFileSync(
      join(installDir, '.env'),
      `PORT=4100\nPLAY_AI_GATEWAY_URL=http://hosting-api:5191\nPLAY_AI_CREDENTIAL=${CREDENTIAL}\n`,
    );
  });

  function withRevoker(outcome: 'revoked' | 'queued') {
    const calls: Array<Record<string, unknown>> = [];
    const aiRevoker = {
      revokeOrEnqueue: vi.fn(async (input: Record<string, unknown>) => {
        // What matters is the order: the `.env` still exists when this runs.
        calls.push({ ...input, envStillThere: existsSync(join(installDir, '.env')) });
        return outcome === 'revoked' ? { outcome: 'revoked' as const } : { outcome: 'queued' as const, error: 'network' };
      }),
    };
    const built = makeDeps();
    built.deps.aiRevoker = aiRevoker;
    built.prisma.rows.set('atendimento-pwa', { id: 7n, slug: 'atendimento-pwa', installDir, status: 'running' });
    return { ...built, aiRevoker, calls };
  }

  it('AC-gic-16: revokes with the credential from the .env, before wiping the directory', async () => {
    const { deps, calls } = withRevoker('revoked');

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(calls).toEqual([
      {
        appSlug: 'atendimento-pwa',
        gatewayUrl: 'http://hosting-api:5191',
        credential: CREDENTIAL,
        reason: 'uninstall',
        actorUserId: 'dono',
        envStillThere: true,
      },
    ]);
    expect(result.ranSteps.indexOf('ai_credential_revoked')).toBeLessThan(result.ranSteps.indexOf('rm_install_dir'));
    expect(result.partialFailures).toEqual([]);
  });

  it('AC-gic-16: gateway down — the uninstall completes, audited as partial, and the revocation is queued', async () => {
    const { deps, prisma, auditAdapter } = withRevoker('queued');

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(prisma.rows.has('atendimento-pwa')).toBe(false);
    expect(existsSync(installDir)).toBe(false);
    expect(result.partialFailures).toEqual([{ step: 'ai_credential_revoked', error: 'queued for retry: network' }]);

    await deps.audit.flush();
    expect(auditAdapter.events.at(-1)).toMatchObject({ action: 'uninstall', result: 'partial' });
    expect(JSON.stringify(auditAdapter.events)).not.toContain(CREDENTIAL);
  });

  it('an app that never received platform AI has no revocation step', async () => {
    writeFileSync(join(installDir, '.env'), 'PORT=4100\n');
    const { deps, aiRevoker } = withRevoker('revoked');

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(aiRevoker.revokeOrEnqueue).not.toHaveBeenCalled();
    expect(result.ok && result.ranSteps).not.toContain('ai_credential_revoked');
  });
});

// banco-do-app (CAP-bda-uninstall, RULE-bda-07, AC-bda-12) — the uninstall
// removes the database the Play created for the app: the database and the user
// on the Play's server, or the container, the volume and the record of a
// database created before this feature. An external connection is never
// touched. The real AppDatabaseService and PlayServerProvisioner run against a
// fake MySQL server, so what is asserted is the state of the server.
describe('LifecycleUninstall — the app database (AC-bda-12)', () => {
  const PASSWORD = 'UninstallCanary_pw_0123456789abcdefghijkl';
  const names = planNames('db-probe');
  let installDir: string;

  interface AppDatabaseRow {
    id: bigint;
    appId: bigint;
    kind: string;
    engine: string;
    databaseName: string;
    username: string;
    host: string;
    port: number;
  }

  interface ContainerRow {
    id: bigint;
    serviceId: bigint;
    databaseName: string;
    containerRef: string | null;
    volumeName: string;
    appId: bigint | null;
    engine?: string;
    internalHostname?: string;
    username?: string;
    credentials?: Array<{ kind: string }>;
  }

  /** The uninstall's Prisma plus the two places an app's database is recorded. */
  class DatabasePrisma extends FakePrisma {
    databaseRows = new Map<bigint, AppDatabaseRow>();
    containers: ContainerRow[] = [];
    deletedServices: bigint[] = [];
    private nextId = 1n;

    appDatabase = {
      findUnique: vi.fn(async ({ where }: { where: { appId: bigint } }) =>
        [...this.databaseRows.values()].find((row) => row.appId === where.appId) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Omit<AppDatabaseRow, 'id'> }) => {
        if ([...this.databaseRows.values()].some((row) => row.appId === data.appId)) {
          throw Object.assign(new Error('Unique constraint failed on the fields: (`app_id`)'), { code: 'P2002' });
        }
        const row = { id: this.nextId++, ...data };
        this.databaseRows.set(row.id, row);
        return { id: row.id };
      }),
      delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
        this.databaseRows.delete(where.id);
      }),
      deleteMany: vi.fn(async ({ where }: { where: { appId: bigint } }) => {
        for (const [id, row] of this.databaseRows) if (row.appId === where.appId) this.databaseRows.delete(id);
        return { count: 1 };
      }),
    };

    databaseService = {
      findMany: vi.fn(async ({ where }: { where: { appId: bigint } }) => this.containers.filter((c) => c.appId === where.appId)),
      // What the card and the uninstall confirmation read (`status`).
      findFirst: vi.fn(async ({ where }: { where: { appId: bigint } }) => this.containers.find((c) => c.appId === where.appId) ?? null),
    };

    service = {
      delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
        this.deletedServices.push(where.id);
        this.containers = this.containers.filter((c) => c.serviceId !== where.id);
      }),
      update: vi.fn(),
    };
  }

  function makeDatabaseDeps(extra: Partial<ConstructorParameters<typeof AppDatabaseService>[0]> = {}) {
    const prisma = new DatabasePrisma();
    const server = new FakeMysqlServer();
    const docker = { run: vi.fn(async () => ({ stdout: '', stderr: '' })) };
    const built = makeDeps({ prisma });
    const appDatabases = new AppDatabaseService({
      prisma: prisma as unknown as ConstructorParameters<typeof AppDatabaseService>[0]['prisma'],
      provisioner: new PlayServerProvisioner({
        sql: server,
        playDatabaseUrl: 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online',
        generatePassword: () => PASSWORD,
      }),
      audit: built.audit,
      dockerRunner: docker,
      ...extra,
    });
    built.deps.appDatabases = appDatabases;
    prisma.rows.set('db-probe', { id: 7n, slug: 'db-probe', installDir, status: 'running' });
    return { ...built, prisma, server, docker, appDatabases };
  }

  beforeEach(() => {
    installDir = mkdtempSync(join(tmpdir(), 'uninst-db-'));
    writeFileSync(join(installDir, '.env'), 'PORT=4100\n');
  });

  it('AC-bda-12: the database and the user the Play created are dropped, after the process stopped and before the files go', async () => {
    const { deps, prisma, server, auditAdapter, appDatabases } = makeDatabaseDeps();
    await appDatabases.provisionForInstall({ appId: 7n, slug: 'db-probe', actorUserId: 'dono' });
    expect(server.databases.has(names.database)).toBe(true);

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ranSteps).toEqual(['mark_uninstalling', 'pm2_stop', 'app_database_removed', 'pm2_remove', 'rm_install_dir', 'apps_row_deleted']);
    expect(server.databases.has(names.database)).toBe(false);
    expect(server.usersOf(names.username)).toEqual([]);
    expect(server.grants).toEqual([]);
    expect(prisma.databaseRows.size).toBe(0);
    // The Play's own database is still there (RULE-bda-01).
    expect(server.databases.has('aioson_play_online')).toBe(true);

    await deps.audit.flush();
    expect(auditAdapter.events).toContainEqual(
      expect.objectContaining({
        action: 'app_database_remove',
        result: 'success',
        metadata: expect.objectContaining({ database: names.database, kind: 'play_server', trigger: 'uninstall' }),
      }),
    );
    expect(auditAdapter.events.at(-1)).toMatchObject({
      action: 'uninstall',
      result: 'success',
      metadata: expect.objectContaining({ app_database: 'play_server', app_database_name: names.database }),
    });
    expect(JSON.stringify(auditAdapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain(PASSWORD);
  });

  it('AC-bda-12: reinstalling the same app afterwards creates its database again', async () => {
    const { deps, prisma, server, appDatabases } = makeDatabaseDeps();
    await appDatabases.provisionForInstall({ appId: 7n, slug: 'db-probe', actorUserId: 'dono' });
    await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    // The new install is a new app row; the name the Play gives is the same.
    const again = await appDatabases.provisionForInstall({ appId: 8n, slug: 'db-probe', actorUserId: 'dono' });

    expect(again.databaseName).toBe(names.database);
    expect(server.databases.has(names.database)).toBe(true);
    expect(server.usersOf(names.username)).not.toEqual([]);
    expect([...prisma.databaseRows.values()]).toEqual([expect.objectContaining({ appId: 8n, kind: 'play_server' })]);
  });

  it('AC-bda-12: a container database created before this feature goes with its volume and its record', async () => {
    const { deps, prisma, server, docker, auditAdapter } = makeDatabaseDeps();
    prisma.containers.push({ id: 30n, serviceId: 23n, databaseName: 'app_db_probe', containerRef: 'aioson-db-db-probe-db', volumeName: 'aioson-db-db-probe-db-data', appId: 7n });

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result.ok && result.ranSteps).toContain('app_database_removed');
    expect(docker.run).toHaveBeenCalledWith(['rm', '-f', 'aioson-db-db-probe-db'], { timeoutMs: 60_000 });
    expect(docker.run).toHaveBeenCalledWith(['volume', 'rm', 'aioson-db-db-probe-db-data'], { timeoutMs: 60_000 });
    expect(prisma.deletedServices).toEqual([23n]);
    expect(prisma.containers).toEqual([]);
    expect(server.statements.some((s) => s.startsWith('DROP'))).toBe(false);

    await deps.audit.flush();
    expect(auditAdapter.events).toContainEqual(
      expect.objectContaining({ action: 'app_database_remove', result: 'success', metadata: expect.objectContaining({ kind: 'container', database: 'app_db_probe' }) }),
    );
  });

  it('RULE-bda-07: an external connection is never touched', async () => {
    const { deps, prisma, server, docker, auditAdapter, appDatabases } = makeDatabaseDeps();
    await appDatabases.recordExternalForInstall({ appId: 7n, databaseUrl: 'mysql://loja:segredo-externo@db.exemplo.com:3306/loja', engine: 'mysql' });

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ranSteps).not.toContain('app_database_removed');
    expect(server.statements.some((s) => s.startsWith('DROP'))).toBe(false);
    expect(docker.run).not.toHaveBeenCalled();
    expect(prisma.rows.has('db-probe')).toBe(false);

    await deps.audit.flush();
    expect(auditAdapter.events.some((e) => e.action === 'app_database_remove')).toBe(false);
    expect(auditAdapter.events.at(-1)).toMatchObject({ action: 'uninstall', metadata: expect.objectContaining({ app_database: 'external', app_database_name: 'loja' }) });
    expect(JSON.stringify(auditAdapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain('segredo-externo');
  });

  it('an app without a database uninstalls as before', async () => {
    const { deps, server, docker } = makeDatabaseDeps();

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result.ok && result.ranSteps).toEqual(['mark_uninstalling', 'pm2_stop', 'pm2_remove', 'rm_install_dir', 'apps_row_deleted']);
    expect(server.statements.some((s) => s.startsWith('DROP'))).toBe(false);
    expect(docker.run).not.toHaveBeenCalled();
  });

  it('AC-bda-12: a database that cannot be dropped stops the uninstall with the app stopped and everything else in place; the retry finishes', async () => {
    const { deps, prisma, server, auditAdapter, appDatabases, pm2Client } = makeDatabaseDeps();
    await appDatabases.provisionForInstall({ appId: 7n, slug: 'db-probe', actorUserId: 'dono' });
    server.failOn = /^DROP DATABASE/;

    const failed = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(failed).toMatchObject({ ok: false, reason: 'database_remove_failed' });
    expect(prisma.rows.get('db-probe')?.status).toBe('stopped');
    expect(existsSync(installDir)).toBe(true);
    expect(prisma.databaseRows.size).toBe(1);
    expect(server.databases.has(names.database)).toBe(true);
    expect(pm2Client.client.delete).not.toHaveBeenCalled();
    await deps.audit.flush();
    expect(auditAdapter.events.at(-1)).toMatchObject({ action: 'uninstall', result: 'fail', metadata: expect.objectContaining({ failed_step: 'app_database_removed' }) });

    server.failOn = null;
    const retried = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(retried.ok).toBe(true);
    expect(server.databases.has(names.database)).toBe(false);
    expect(server.usersOf(names.username)).toEqual([]);
    expect(prisma.rows.has('db-probe')).toBe(false);
  });

  // QA-BDA-01 — the Repository channel (`installFromGitHub`, panel) creates
  // `app_<slug>` on the Play's server with the Play's own credential and
  // records it only in the manifest snapshot. The core names it and drops it;
  // a `DATABASE_URL` without that record is never dropped.
  const PLAY_CREDENTIAL_URL = 'mysql://aioson:play-pw@127.0.0.1:3306';

  function pointEnvAt(database: string) {
    writeFileSync(join(installDir, '.env'), `PORT=4100\nDATABASE_URL=${PLAY_CREDENTIAL_URL}/${database}\n`);
  }

  /** What `installFromGitHub` leaves behind for an app with a database. */
  function repositoryInstall(prisma: DatabasePrisma, server: FakeMysqlServer) {
    server.databases.add('app_db_probe');
    pointEnvAt('app_db_probe');
    Object.assign(prisma.rows.get('db-probe')!, {
      installSource: 'github',
      manifestSnapshot: { slug: 'db-probe', git: true, database: 'app_db_probe' },
    });
  }

  it('AC-bda-12 (QA-BDA-01): the database the Repository channel created is named and dropped by the core — never the Play user it was created with', async () => {
    const { deps, prisma, server, auditAdapter, appDatabases } = makeDatabaseDeps();
    repositoryInstall(prisma, server);

    expect(await appDatabases.status('db-probe')).toMatchObject({
      kind: 'play_server',
      name: 'app_db_probe',
      engine: 'mariadb',
      hostLabel: '127.0.0.1',
      channel: 'repository',
      canCreate: false,
    });

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result.ok && result.ranSteps).toContain('app_database_removed');
    expect(server.databases.has('app_db_probe')).toBe(false);
    expect(server.statements.filter((s) => s.startsWith('DROP'))).toEqual(['DROP DATABASE IF EXISTS `app_db_probe`']);
    expect(server.users.has('aioson@localhost')).toBe(true);
    expect(server.databases.has('aioson_play_online')).toBe(true);

    await deps.audit.flush();
    expect(auditAdapter.events).toContainEqual(
      expect.objectContaining({
        action: 'app_database_remove',
        result: 'success',
        appSlug: 'db-probe',
        metadata: { database: 'app_db_probe', kind: 'play_server', channel: 'repository', trigger: 'uninstall' },
      }),
    );
    expect(auditAdapter.events.at(-1)).toMatchObject({
      action: 'uninstall',
      result: 'success',
      metadata: expect.objectContaining({ app_database: 'play_server', app_database_name: 'app_db_probe' }),
    });
    expect(JSON.stringify(auditAdapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain('play-pw');
  });

  it('RULE-bda-07 (QA-BDA-01): a DATABASE_URL at app_<slug> on the Play server without that record is a connection the Play did not create — shown as external, never dropped', async () => {
    const { deps, server, auditAdapter, appDatabases } = makeDatabaseDeps();
    server.databases.add('app_db_probe');
    pointEnvAt('app_db_probe');

    expect(await appDatabases.status('db-probe')).toMatchObject({ kind: 'external', name: 'app_db_probe', hostLabel: '127.0.0.1' });

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result.ok).toBe(true);
    expect(result.ok && result.ranSteps).not.toContain('app_database_removed');
    expect(server.databases.has('app_db_probe')).toBe(true);
    expect(server.statements.some((s) => s.startsWith('DROP'))).toBe(false);
    await deps.audit.flush();
    expect(auditAdapter.events.some((e) => e.action === 'app_database_remove')).toBe(false);
    expect(auditAdapter.events.at(-1)).toMatchObject({
      action: 'uninstall',
      metadata: expect.objectContaining({ app_database: 'external', app_database_name: 'app_db_probe' }),
    });
  });

  it.each([
    ['a Catalog install whose manifest says so', { installSource: 'marketplace', manifestSnapshot: { slug: 'db-probe', database: 'app_db_probe' } }],
    ['a record naming another database', { installSource: 'github', manifestSnapshot: { slug: 'db-probe', git: true, database: 'aioson_play_online' } }],
    ['a Repository install that created none', { installSource: 'github', manifestSnapshot: { slug: 'db-probe', git: true, database: null } }],
  ])('only the Repository record of the name that channel gives the slug makes a database droppable — not %s', async (_label, record) => {
    const { deps, prisma, server } = makeDatabaseDeps();
    server.databases.add('app_db_probe');
    pointEnvAt('app_db_probe');
    Object.assign(prisma.rows.get('db-probe')!, record);

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result.ok).toBe(true);
    expect(server.statements.some((s) => s.startsWith('DROP'))).toBe(false);
    expect(server.databases.has('app_db_probe')).toBe(true);
    expect(server.databases.has('aioson_play_online')).toBe(true);
  });

  // The confirmation line comes from `status`; the removal from
  // `removeForUninstall`. For every origin they must agree (QA-BDA-01).
  it.each(['play_server', 'external_row', 'container', 'repository', 'unrecorded', 'none'] as const)(
    'AC-bda-12: the uninstall does what the confirmation said — %s',
    async (origin) => {
      const { deps, prisma, server, auditAdapter, appDatabases } = makeDatabaseDeps();
      if (origin === 'play_server') await appDatabases.provisionForInstall({ appId: 7n, slug: 'db-probe', actorUserId: 'dono' });
      if (origin === 'external_row') {
        await appDatabases.recordExternalForInstall({ appId: 7n, databaseUrl: 'mysql://loja:segredo@db.exemplo.com:3306/loja', engine: 'mysql' });
      }
      if (origin === 'container') {
        prisma.containers.push({
          id: 30n,
          serviceId: 23n,
          databaseName: 'app_db_probe',
          containerRef: 'aioson-db-db-probe-db',
          volumeName: 'aioson-db-db-probe-db-data',
          appId: 7n,
          engine: 'mysql',
          internalHostname: 'aioson-db-db-probe-db',
        });
      }
      if (origin === 'repository') repositoryInstall(prisma, server);
      if (origin === 'unrecorded') pointEnvAt('app_db_probe');

      const shown = await appDatabases.status('db-probe');
      const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });
      await deps.audit.flush();

      expect(result.ok).toBe(true);
      expect(auditAdapter.events.at(-1)?.metadata).toMatchObject({ app_database: shown?.kind });
      const removed = auditAdapter.events.some((e) => e.action === 'app_database_remove' && e.result === 'success');
      expect(removed).toBe(shown?.kind === 'play_server' || shown?.kind === 'container');
    },
  );

  // bancos-gerenciados (RULE-bgr-08, AC-bgr-17, BR-bgr-27): the dump comes
  // before any removal, from the origin the confirmation named; a dump that
  // fails stops the uninstall with the app stopped and nothing removed.
  function dumpSpy(order: string[], fail?: DumpError) {
    return vi.fn(async (input: { source: { database: string; via: string; password: string }; reason: string }) => {
      order.push(`dump ${input.source.via} ${input.source.database}`);
      if (fail) throw fail;
      return { id: '1', file: `${input.source.database}-20261013-120000Z.sql.gz`, path: '/x', bytes: 10 };
    });
  }

  it.each(['play_server', 'container', 'repository'] as const)('RULE-bgr-08: %s — dumped first, removed after, and the result names the file', async (origin) => {
    const order: string[] = [];
    const dumpDatabase = dumpSpy(order);
    const { deps, prisma, server, docker, appDatabases } = makeDatabaseDeps({
      dumps: { dumpDatabase: dumpDatabase as never },
      playDatabaseUrl: 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online',
      decryptSecret: () => 'container-pw',
    });
    if (origin === 'play_server') await appDatabases.provisionForInstall({ appId: 7n, slug: 'db-probe', actorUserId: 'dono' });
    if (origin === 'container') {
      prisma.containers.push({
        id: 30n,
        serviceId: 23n,
        databaseName: 'app_db_probe',
        containerRef: 'aioson-db-db-probe-db',
        volumeName: 'aioson-db-db-probe-db-data',
        appId: 7n,
        engine: 'mysql',
        internalHostname: 'aioson-db-db-probe-db',
        username: 'app',
        credentials: [{ kind: 'primary' }],
      });
    }
    if (origin === 'repository') repositoryInstall(prisma, server);
    const database = origin === 'play_server' ? names.database : 'app_db_probe';
    server.onStatement = (sql: string) => order.push(sql);
    docker.run.mockImplementation(async (args: string[]) => (order.push(`docker ${args[0]}`), { stdout: '', stderr: '' }));

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result).toMatchObject({ ok: true, dumpFiles: [`${database}-20261013-120000Z.sql.gz`] });
    expect(order[0]).toBe(`dump ${origin === 'container' ? 'docker' : 'tcp'} ${database}`);
    expect(order.findIndex((entry) => /^DROP|^docker /.test(entry))).toBeGreaterThan(0);
    const source = dumpDatabase.mock.calls[0]![0].source;
    expect(source.password).toBe(origin === 'container' ? 'container-pw' : 'play-pw');
    expect(dumpDatabase.mock.calls[0]![0].reason).toBe('uninstall_app');
  });

  it('BR-bgr-27: a dump that fails stops the uninstall before anything is removed, and says why', async () => {
    const order: string[] = [];
    const { deps, prisma, server, appDatabases } = makeDatabaseDeps({
      dumps: { dumpDatabase: dumpSpy(order, new DumpError('disk_full', 'No space left on device')) as never },
      playDatabaseUrl: 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online',
    });
    await appDatabases.provisionForInstall({ appId: 7n, slug: 'db-probe', actorUserId: 'dono' });

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'db-probe', actorUserId: 'dono' });

    expect(result).toMatchObject({ ok: false, reason: 'database_dump_failed', dumpCause: 'disk_full' });
    expect(!result.ok && result.errorMessage).toMatch(/disk_full.*nothing was removed/);
    expect(server.databases.has(names.database)).toBe(true);
    expect(prisma.databaseRows.size).toBe(1);
    expect(prisma.rows.get('db-probe')).toMatchObject({ status: 'stopped' });
  });
});


// play-vivo (CAP-pv-manifest-declarations, AC-pv-26, RULE-pv-06): the
// uninstall deletes the app's declared schedules and keeps their runs in the
// history with the app unlinked. Both come from the database relations — the
// fake mirrors `background_schedules.app_id ON DELETE CASCADE` and
// `background_runs.app_id ON DELETE SET NULL`, and the last test pins those
// relations in both Prisma schemas.
describe('LifecycleUninstall — background declarations (AC-pv-26)', () => {
  interface ScheduleRow { id: bigint; appId: bigint | null; origin: string; name: string }
  interface RunRow { id: bigint; appId: bigint | null; scheduleId: bigint | null; name: string }

  class BackgroundFakePrisma extends FakePrisma {
    schedules: ScheduleRow[] = [];
    runs: RunRow[] = [];
    backgroundSchedule = {
      count: vi.fn(async ({ where }: { where: { appId: bigint; origin: string } }) =>
        this.schedules.filter((s) => s.appId === where.appId && s.origin === where.origin).length,
      ),
    };
    constructor() {
      super();
      const deleteApp = this.app.delete;
      this.app.delete = vi.fn(async (args: { where: { id: bigint } }) => {
        const row = await deleteApp(args);
        const gone = new Set(this.schedules.filter((s) => s.appId === args.where.id).map((s) => s.id));
        this.schedules = this.schedules.filter((s) => s.appId !== args.where.id);
        for (const run of this.runs) {
          if (run.appId === args.where.id) run.appId = null;
          if (run.scheduleId !== null && gone.has(run.scheduleId)) run.scheduleId = null;
        }
        return row;
      });
    }
  }

  let installDir: string;
  beforeEach(() => {
    installDir = mkdtempSync(join(tmpdir(), 'uninst-bg-'));
  });

  it('AC-pv-26: the schedules go with the app, its runs stay unlinked, and the audit counts what went', async () => {
    const prisma = new BackgroundFakePrisma();
    const { deps, auditAdapter } = makeDeps({ prisma });
    prisma.rows.set('bg-probe', { id: 7n, slug: 'bg-probe', installDir, status: 'running' });
    prisma.rows.set('other', { id: 8n, slug: 'other', installDir: `${installDir}-other`, status: 'running' });
    prisma.schedules = [
      { id: 1n, appId: 7n, origin: 'app', name: 'tick' },
      { id: 2n, appId: 7n, origin: 'app', name: 'falha' },
      { id: 3n, appId: 8n, origin: 'app', name: 'tick' },
      { id: 4n, appId: null, origin: 'system', name: 'audit-retention' },
    ];
    prisma.runs = [
      { id: 10n, appId: 7n, scheduleId: 1n, name: 'tick' },
      { id: 11n, appId: 7n, scheduleId: 2n, name: 'falha' },
      { id: 12n, appId: 8n, scheduleId: 3n, name: 'tick' },
    ];

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'bg-probe', actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    expect(prisma.schedules.map((s) => s.id)).toEqual([3n, 4n]);
    expect(prisma.runs).toEqual([
      { id: 10n, appId: null, scheduleId: null, name: 'tick' },
      { id: 11n, appId: null, scheduleId: null, name: 'falha' },
      { id: 12n, appId: 8n, scheduleId: 3n, name: 'tick' },
    ]);
    expect(auditAdapter.events.at(-1)).toMatchObject({
      action: 'uninstall',
      result: 'success',
      appId: null,
      appSlug: 'bg-probe',
      metadata: expect.objectContaining({ background_schedules_removed: 2 }),
    });
  });

  it('an app without declarations uninstalls as before — the count is zero, never a failure', async () => {
    const prisma = new BackgroundFakePrisma();
    const { deps, auditAdapter } = makeDeps({ prisma });
    prisma.rows.set('notes', { id: 9n, slug: 'notes', installDir, status: 'running' });

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'notes', actorUserId: 'usr_1' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.partialFailures).toEqual([]);
    expect(auditAdapter.events.at(-1)?.metadata).toMatchObject({ background_schedules_removed: 0 });
  });

  it.each(['schema.prisma', 'schema.postgresql.prisma'])(
    'AC-pv-26: %s cascades the schedules and unlinks the runs when the app row goes',
    (file) => {
      const schema = readFileSync(join(__dirname, '../../prisma', file), 'utf8');
      const model = (name: string) => schema.slice(schema.indexOf(`model ${name} {`)).split('\n}')[0]!;
      expect(model('BackgroundSchedule')).toMatch(/app\s+App\?\s+@relation\(fields: \[appId\], references: \[id\], onDelete: Cascade\)/);
      expect(model('BackgroundRun')).toMatch(/app\s+App\?\s+@relation\(fields: \[appId\], references: \[id\], onDelete: SetNull\)/);
    },
  );
});

describe('LifecycleUninstall — the app Redis (bancos-gerenciados, AC-bgr-31)', () => {
  it('AC-bgr-31: the Redis prefix is dumped and removed after the database, and the uninstall names the dumps', async () => {
    const installDir = mkdtempSync(join(tmpdir(), 'uninst-redis-'));
    const { deps, prisma, audit, auditAdapter } = makeDeps();
    prisma.rows.set('queue-probe', { id: 5n, slug: 'queue-probe', installDir, status: 'running' });
    const removeForUninstall = vi.fn(async () => ({ kind: 'managed' as const, prefix: 'queue-probe:', dumpFiles: ['queue-probe-cache-x.jsonl', 'queue-probe-queue-x.jsonl'] }));
    deps.appRedis = { removeForUninstall };

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'queue-probe', actorUserId: 'dono' });

    expect(removeForUninstall).toHaveBeenCalledWith({ appId: 5n, slug: 'queue-probe', actorUserId: 'dono' });
    expect(result.ok && result.ranSteps).toContain('app_redis_removed');
    expect(result.ok && result.dumpFiles).toEqual(['queue-probe-cache-x.jsonl', 'queue-probe-queue-x.jsonl']);
    await audit.flush();
    expect(auditAdapter.events.at(-1)).toMatchObject({
      action: 'uninstall',
      metadata: expect.objectContaining({ app_redis: 'managed', app_redis_prefix: 'queue-probe:', redis_dump_files: ['queue-probe-cache-x.jsonl', 'queue-probe-queue-x.jsonl'] }),
    });
  });

  it('RULE-bgr-08: a Redis dump that fails stops the uninstall with the app stopped and its row in place', async () => {
    const installDir = mkdtempSync(join(tmpdir(), 'uninst-redis-'));
    const { deps, prisma } = makeDeps();
    prisma.rows.set('queue-probe', { id: 5n, slug: 'queue-probe', installDir, status: 'running' });
    deps.appRedis = { removeForUninstall: vi.fn(async () => Promise.reject(new AppRedisDumpFailedError('server_unreachable', 'queue-probe:', 'connect ECONNREFUSED'))) };

    const result = await new LifecycleUninstall(deps).uninstall({ slug: 'queue-probe', actorUserId: 'dono' });

    expect(result).toMatchObject({ ok: false, reason: 'redis_dump_failed', dumpCause: 'server_unreachable' });
    expect(prisma.rows.get('queue-probe')).toMatchObject({ status: 'stopped' });
    expect(existsSync(installDir)).toBe(true);
  });
});
