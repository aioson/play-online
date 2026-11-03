import type { PrismaClient } from '@prisma/client';

import type { ManagedServerKey, ManagedServers } from '../app-database/app-database-service.js';
import type { RedisServerKey, RedisServers } from '../app-redis/app-redis-service.js';
import { AdminProvisioner, type PlayServerEngine, type PlayServerProvisioner } from '../app-database/server-provisioner.js';
import type { AuditLogger } from '../audit/logger.js';
import type { DumpService } from '../dumps/dump-service.js';
import { isSystemDatabase, systemObjectsFor } from '../sql-workbench/system-objects.js';
import { SocketDbHelper, type DbHelper, type HelperServer } from './helper-client.js';
import { installForm, type InstallForm } from './install-form.js';
import { serverAccess, type ServerAccess, type SqlUsage } from './server-access.js';
import { ServerActions } from './server-actions.js';
import { ServerJobs, type JobView } from './server-jobs.js';
import { SERVER_PORTS, ServerRegistry } from './server-registry.js';
import { readDistro, ServerStatusReader, type PanelEngine } from './server-status.js';
import { helperInstanceRunning, systemctlIsActive, type HelperRunReader, type UnitReader } from './systemd.js';

// bancos-gerenciados (CAP-bgr-servidores) — the database servers of
// Serviços, wired: the root helper, the registry, the jobs, the rows and the
// actions; at boot, the panel's own server is registered with the version it
// reports, and the jobs a restart cut off are recovered (RULE-bgr-23).

export interface DbServersServices {
  helper: DbHelper;
  registry: ServerRegistry;
  jobs: ServerJobs;
  status: ServerStatusReader;
  actions: ServerActions;
  access: ServerAccess;
  installForm: () => InstallForm;
  boot(): Promise<void>;
}

export interface BuildDbServersOptions {
  prisma: PrismaClient;
  audit: AuditLogger;
  dumps: DumpService;
  playServer: PlayServerProvisioner;
  playDatabaseUrl: string | undefined;
  /** Test seams. */
  helper?: DbHelper;
  access?: ServerAccess;
  unitState?: UnitReader;
  helperRunning?: HelperRunReader;
  env?: Record<string, string | undefined>;
}

/** The apps whose database lives on a server the Play installed (Phase 5 creates them). */
export async function linkedApps(prisma: Pick<PrismaClient, 'appDatabase'>, key: HelperServer): Promise<string[]> {
  if (key === 'redis-cache' || key === 'redis-queue') return [];
  const rows = await prisma.appDatabase.findMany({ where: { kind: 'installed_server', port: SERVER_PORTS[key] }, select: { app: { select: { slug: true } } } });
  return rows.map((row) => row.app.slug).sort();
}

export function buildDbServers(opts: BuildDbServersOptions): DbServersServices {
  const helper = opts.helper ?? new SocketDbHelper();
  const registry = new ServerRegistry({ prisma: opts.prisma });
  const access = opts.access ?? serverAccess();
  const env = opts.env ?? process.env;
  const form = () => installForm({ env, helperAvailable: helper.available() });
  const panelEngine = async (): Promise<PanelEngine> => (await opts.playServer.checkPlayServerCapability()).engine;
  const links = (key: HelperServer) => linkedApps(opts.prisma, key);
  let actions: ServerActions | null = null;
  const jobs = new ServerJobs({
    prisma: opts.prisma,
    helper,
    finish: (key, operation, lines) => actions!.finish(key, operation, lines),
    onEnd: (job, actor) => actions!.auditJob(job, actor),
    helperRunning: opts.helperRunning ?? helperInstanceRunning,
  });
  actions = new ServerActions({ registry, jobs, helper, access, dumps: opts.dumps, audit: opts.audit, installForm: form, panelEngine, linkedApps: links, distro: readDistro });
  const status = new ServerStatusReader({
    registry,
    jobs,
    access,
    unitState: opts.unitState ?? systemctlIsActive,
    installForm: form,
    panelEngine,
    panelUsage: () => panelUsage(opts.prisma, opts.playDatabaseUrl, panelEngine),
    linkedApps: links,
  });
  return {
    helper,
    registry,
    jobs,
    status,
    actions,
    access,
    installForm: form,
    async boot() {
      const engine = await panelEngine();
      const target = opts.playServer.playTarget();
      const version = await panelVersion(opts.prisma, engine).catch(() => null);
      await registry.registerPanel({ engine, version, port: target?.port ?? (engine === 'postgresql' ? 5432 : 3306), unit: engine === 'postgresql' ? 'postgresql' : engine === 'mysql' ? 'mysql' : 'mariadb' });
      await jobs.recover();
    },
  };
}

async function panelVersion(prisma: PrismaClient, engine: PanelEngine): Promise<string | null> {
  const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(engine === 'postgresql' ? 'SHOW server_version' : 'SELECT VERSION() AS version');
  const raw = String(Object.values(rows[0] ?? {})[0] ?? '');
  return /^[\d.]+/.exec(raw)?.[0] ?? (raw || null);
}

/** The panel server's app databases and the bytes they hold — never the system's (RULE-bgr-01). */
async function panelUsage(prisma: PrismaClient, playDatabaseUrl: string | undefined, engine: () => Promise<PanelEngine>): Promise<SqlUsage | null> {
  const system = systemObjectsFor({ playDatabaseUrl: playDatabaseUrl ?? null });
  const rows =
    (await engine()) === 'postgresql'
      ? await prisma.$queryRawUnsafe<Array<{ name: unknown; bytes: unknown }>>("SELECT datname AS name, pg_database_size(datname) AS bytes FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres'")
      : await prisma.$queryRawUnsafe<Array<{ name: unknown; bytes: unknown }>>(
          "SELECT s.SCHEMA_NAME AS name, COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH), 0) AS bytes FROM information_schema.SCHEMATA s LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = s.SCHEMA_NAME WHERE s.SCHEMA_NAME NOT IN ('information_schema') GROUP BY s.SCHEMA_NAME",
        );
  const apps = rows.filter((row) => !isSystemDatabase(system, String(row.name)));
  return { databases: apps.length, dataBytes: apps.reduce((sum, row) => sum + Number(row.bytes ?? 0), 0) };
}

/**
 * bancos-gerenciados (CAP-bgr-assistente-instala) — the servers the Play
 * installs, as the app database sees them: installed or not, what installing
 * brings (MariaDB for MySQL on Debian 12, BR-bgr-07), the app database
 * created and dropped with the administrator credential, its dump, and the
 * install itself (the same job as Serviços).
 */
export function managedServersOf(servers: Pick<DbServersServices, 'registry' | 'access' | 'actions' | 'installForm' | 'jobs'>, distro: () => string = readDistro): ManagedServers {
  const admin = async (key: ManagedServerKey) => {
    const record = await servers.registry.get(key);
    const credential = record?.state === 'installed' ? await servers.registry.adminCredential(key) : null;
    if (!record || !credential) throw new Error(`the ${key} server the Play installed has no administrator credential`);
    return { record, credential, engine: sqlEngineOf(record.engine) };
  };
  return {
    installForm: () => servers.installForm(),
    async installed(key) {
      const record = await servers.registry.get(key);
      return record?.state === 'installed' ? { engine: sqlEngineOf(record.engine), port: record.port } : null;
    },
    installEngine: (key) => (key === 'postgresql' ? 'postgresql' : distro() === 'debian' ? 'mariadb' : 'mysql'),
    async provisioner(key) {
      const { record, credential, engine } = await admin(key);
      return new AdminProvisioner(() => servers.access.sql(record, credential), { engine, host: '127.0.0.1', port: credential.port });
    },
    async dumpSource(key, database) {
      const { credential, engine } = await admin(key);
      return { via: 'tcp', engine, host: '127.0.0.1', port: credential.port, user: credential.user, password: credential.password, database };
    },
    install: (key, actorUserId) => servers.actions.install(key, actorUserId),
    runningInstall: (key) => runningInstallOf(servers.jobs, key),
  };
}

function sqlEngineOf(engine: string): PlayServerEngine {
  return engine === 'postgresql' ? 'postgresql' : engine === 'mariadb' ? 'mariadb' : 'mysql';
}

/**
 * bancos-gerenciados (CAP-bgr-redis-app) — the two Redis servers the Play
 * installs, as the app Redis sees them: installed or not, the administrator
 * connection and credential, and the install itself.
 */
export function redisServersOf(servers: Pick<DbServersServices, 'registry' | 'access' | 'actions' | 'installForm' | 'jobs'>): RedisServers {
  const credential = async (key: RedisServerKey) => {
    const record = await servers.registry.get(key);
    const admin = record?.state === 'installed' ? await servers.registry.adminCredential(key) : null;
    if (!admin) throw new Error(`the ${key} server the Play installed has no administrator credential`);
    return admin;
  };
  return {
    installForm: () => servers.installForm(),
    async installed(key) {
      const record = await servers.registry.get(key);
      return record?.state === 'installed' ? { port: record.port } : null;
    },
    async admin(key) {
      return servers.access.redis(await credential(key));
    },
    async adminCredential(key) {
      const admin = await credential(key);
      return { port: admin.port, user: admin.user, password: admin.password };
    },
    install: (key, actorUserId) => servers.actions.install(key, actorUserId),
    runningInstall: (key) => runningInstallOf(servers.jobs, key),
  };
}

/** QA-BGR-F2: the install of a server running now — what the wizard step and the app card follow again after a reload. */
async function runningInstallOf(jobs: Pick<ServerJobs, 'active'>, key: HelperServer): Promise<JobView | null> {
  const job = await jobs.active(key);
  return job?.operation === 'install' ? job : null;
}
