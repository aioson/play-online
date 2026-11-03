import { randomBytes } from 'node:crypto';
import { totalmem } from 'node:os';

import type { AuditLogger } from '../audit/logger.js';
import type { DumpService } from '../dumps/dump-service.js';
import { DumpError, type DumpCause } from '../dumps/sql-dump.js';
import { helperOp, type DbHelper, type HelperServer, type HelperStatusLine } from './helper-client.js';
import type { InstallForm } from './install-form.js';
import { readVersion, type ServerAccess } from './server-access.js';
import type { FinishResult, JobOperation, JobView, ServerJobs } from './server-jobs.js';
import type { RegisteredEngine, ServerRegistry } from './server-registry.js';
import type { PanelEngine } from './server-status.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-10, RULE-bgr-11,
// RULE-bgr-12, AC-bgr-21, AC-bgr-22, AC-bgr-42) — what Serviços does to a
// database server:
//
// - install, restart, remove and purge go to the root helper as jobs;
// - "Desinstalar" is refused while an app is bound to the server, and never
//   offered for the panel's own; it keeps the data unless the owner chose to
//   delete it, typed the server's name, and the dump of everything in it was
//   written first;
// - the administrator's password and the Redis cap go through the server's
//   own administrator connection, never the helper; the cap stays in the
//   server's configuration (CONFIG REWRITE).

export type ServerActionReason =
  | 'install_form'
  | 'not_applicable'
  | 'panel_server'
  | 'apps_linked'
  | 'not_installed'
  | 'typed_name'
  | 'maxmemory_range'
  | 'not_redis'
  | 'dump_failed'
  | 'helper_unavailable';

export class ServerActionError extends Error {
  constructor(
    readonly reason: ServerActionReason,
    message: string,
    readonly detail: { apps?: string[]; minMb?: number; maxMb?: number; installForm?: InstallForm; dumpCause?: DumpCause } = {},
  ) {
    super(message);
    this.name = 'ServerActionError';
  }
}

const MB = 1024 * 1024;
const OPERATION_AUDIT = { install: 'db_server_install', restart: 'db_server_restart', remove: 'db_server_uninstall', purge: 'db_server_uninstall' } as const;

export interface ServerActionsDeps {
  registry: ServerRegistry;
  jobs: Pick<ServerJobs, 'start'>;
  helper: Pick<DbHelper, 'admin' | 'trigger' | 'log'>;
  access: ServerAccess;
  dumps: Pick<DumpService, 'dumpDatabase' | 'dumpRedis'>;
  audit: AuditLogger;
  installForm: () => InstallForm;
  panelEngine: () => Promise<PanelEngine>;
  linkedApps: (key: HelperServer) => Promise<string[]>;
  distro: () => string;
  totalMemoryBytes?: () => number;
  generatePassword?: () => string;
}

export class ServerActions {
  constructor(private readonly deps: ServerActionsDeps) {}

  async install(key: HelperServer, actorUserId: string): Promise<JobView> {
    this.requireVps();
    const panel = await this.deps.panelEngine();
    if (key === 'mysql' && panel !== 'postgresql') throw new ServerActionError('not_applicable', "the panel's MariaDB is this Play's MySQL; a second server would take its port");
    if (key === 'postgresql' && panel === 'postgresql') throw new ServerActionError('panel_server', 'PostgreSQL is the panel server');
    return this.deps.jobs.start(key, 'install', actorUserId);
  }

  async restart(key: HelperServer, actorUserId: string): Promise<JobView> {
    this.requireVps();
    await this.requireInstalled(key);
    return this.deps.jobs.start(key, 'restart', actorUserId);
  }

  /** RULE-bgr-10: refused with bound apps; keeps the data unless the owner deletes it, with the name and the dump. */
  async uninstall(key: HelperServer, input: { purgeData: boolean; typedName?: string }, actorUserId: string): Promise<JobView> {
    this.requireVps();
    const record = await this.requireInstalled(key);
    const apps = await this.deps.linkedApps(key);
    if (apps.length > 0) throw new ServerActionError('apps_linked', `apps use this server: ${apps.join(', ')}`, { apps });
    if (!input.purgeData) return this.deps.jobs.start(key, 'remove', actorUserId);
    if (input.typedName?.trim() !== key) throw new ServerActionError('typed_name', 'the typed name does not match the server');
    try {
      await this.dumpEverything(key, record.engine, actorUserId);
    } catch (err) {
      const dumpCause = err instanceof DumpError ? err.dumpCause : 'failed';
      throw new ServerActionError('dump_failed', err instanceof Error ? err.message : String(err), { dumpCause });
    }
    return this.deps.jobs.start(key, 'purge', actorUserId);
  }

  /** AC-bgr-22: a new administrator password, through the server's own connection; the apps do not change. */
  async changeAdminPassword(key: HelperServer, actorUserId: string): Promise<void> {
    const record = await this.requireInstalled(key);
    const credential = await this.deps.registry.adminCredential(key);
    if (!credential) throw new ServerActionError('not_installed', 'this server has no administrator credential');
    const password = (this.deps.generatePassword ?? (() => randomBytes(24).toString('base64url')))();
    try {
      await this.setServerPassword(record.engine, credential, password);
      await this.deps.registry.setAdminPassword(key, password);
    } catch (err) {
      this.audit('db_server_password_change', actorUserId, 'fail', { server: key }, errorClass(err));
      throw err;
    }
    this.audit('db_server_password_change', actorUserId, 'success', { server: key });
  }

  /** AC-bgr-22: the Redis cap — a whole number of MB above what it already uses and below the VPS memory. */
  async setMaxmemory(key: HelperServer, maxmemoryMb: number, actorUserId: string): Promise<{ maxmemoryMb: number }> {
    const record = await this.requireInstalled(key);
    if (record.engine !== 'redis') throw new ServerActionError('not_redis', 'only Redis has a memory cap here');
    const credential = await this.deps.registry.adminCredential(key);
    if (!credential) throw new ServerActionError('not_installed', 'this server has no administrator credential');
    const redis = await this.deps.access.redis(credential);
    try {
      const { usedBytes } = await redis.memory();
      const minMb = Math.floor(usedBytes / MB) + 1;
      const maxMb = Math.floor((this.deps.totalMemoryBytes ?? totalmem)() / MB) - 1;
      if (!Number.isInteger(maxmemoryMb) || maxmemoryMb < minMb || maxmemoryMb > maxMb) {
        throw new ServerActionError('maxmemory_range', `the cap must be a whole number of MB from ${minMb} to ${maxMb}`, { minMb, maxMb });
      }
      await redis.setMaxmemoryMb(maxmemoryMb);
    } catch (err) {
      if (!(err instanceof ServerActionError)) this.audit('db_server_maxmemory_change', actorUserId, 'fail', { server: key, maxmemoryMb }, errorClass(err));
      throw err;
    } finally {
      await redis.close();
    }
    await this.deps.registry.setMaxmemory(key, maxmemoryMb);
    this.audit('db_server_maxmemory_change', actorUserId, 'success', { server: key, maxmemoryMb });
    return { maxmemoryMb };
  }

  /** "Ver log": the helper writes a snapshot of the server's journal (root reads it), the core reads the file. */
  async logs(key: HelperServer | 'panel'): Promise<string> {
    this.requireVps();
    const server = key === 'panel' ? ((await this.deps.panelEngine()) === 'postgresql' ? 'postgresql' : 'mariadb') : key;
    const answer = await this.deps.helper.trigger(helperOp(server, 'logs'));
    if (!answer.ok) throw new ServerActionError('helper_unavailable', answer.message);
    return this.deps.helper.log(server);
  }

  /** What a job does once the helper says `done` (ServerJobs' `finish`). */
  async finish(key: HelperServer, operation: JobOperation, _lines: HelperStatusLine[]): Promise<FinishResult> {
    if (operation === 'restart') return { ok: true };
    if (operation === 'remove') {
      await this.deps.registry.recordRemoved(key);
      return { ok: true };
    }
    if (operation === 'purge') {
      await this.deps.registry.forget(key);
      return { ok: true };
    }
    const admin = await this.deps.helper.admin(key);
    if (!admin) return { ok: false, errorClass: 'credential_missing', message: 'the helper wrote no administrator credential' };
    const engine: RegisteredEngine = key === 'postgresql' ? 'postgresql' : key === 'mysql' ? (this.deps.distro() === 'debian' ? 'mariadb' : 'mysql') : 'redis';
    const probe = { key, engine, packageName: null, state: 'installed' as const, version: null, port: admin.port, unit: admin.unit, dataDir: admin.dataDir, adminUser: admin.user, hasAdminCredential: true, maxmemoryMb: null, installedAt: null, removedAt: null };
    let version: string | null;
    let maxmemoryMb: number | null = null;
    try {
      version = await readVersion(this.deps.access, probe, admin);
      if (engine === 'redis') {
        const redis = await this.deps.access.redis(admin);
        try {
          maxmemoryMb = Math.round((await redis.memory()).maxBytes / MB) || null;
        } finally {
          await redis.close();
        }
      }
    } catch (err) {
      return { ok: false, errorClass: 'proof_failed', message: `the administrator login did not work: ${err instanceof Error ? err.message : String(err)}` };
    }
    const packageName = key === 'postgresql' ? 'postgresql' : key === 'mysql' ? (engine === 'mariadb' ? 'mariadb-server' : 'mysql-server') : 'redis-server';
    await this.deps.registry.recordInstalled({ key, engine, packageName, version, admin, maxmemoryMb });
    return { ok: true, detail: `${version ?? ''}`.trim() };
  }

  /** The audit line of a job that ended (ServerJobs' `onEnd`). */
  auditJob(job: JobView, actorUserId: string): void {
    const action = OPERATION_AUDIT[job.operation];
    const metadata = { server: job.serverKey, operation: job.operation, ...(job.operation === 'purge' ? { purged: true } : job.operation === 'remove' ? { purged: false } : {}) };
    if (job.state === 'succeeded') this.audit(action, actorUserId, 'success', metadata);
    else this.audit(action, actorUserId, 'fail', { ...metadata, state: job.state }, job.error?.class ?? 'failed');
  }

  private async dumpEverything(key: HelperServer, engine: RegisteredEngine, actorUserId: string): Promise<void> {
    const credential = await this.deps.registry.adminCredential(key);
    if (!credential) throw new DumpError('failed', 'this server has no administrator credential to dump with');
    if (engine === 'redis') {
      await this.deps.dumps.dumpRedis({ source: { ...credential, match: '*' }, serverKey: key, target: key, targetKind: 'redis_server', reason: 'uninstall_server', actorUserId });
      return;
    }
    const record = await this.deps.registry.get(key);
    const sql = await this.deps.access.sql(record!, credential);
    let names: string[];
    try {
      const rows =
        engine === 'postgresql'
          ? await sql.query<{ name: unknown }>("SELECT datname AS name FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres'")
          : await sql.query<{ name: unknown }>("SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA WHERE SCHEMA_NAME NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys')");
      names = rows.map((row) => String(row.name));
    } finally {
      await sql.close();
    }
    for (const database of names) {
      await this.deps.dumps.dumpDatabase({
        source: { via: 'tcp', engine: engine === 'postgresql' ? 'postgresql' : engine === 'mariadb' ? 'mariadb' : 'mysql', host: '127.0.0.1', port: credential.port, user: credential.user, password: credential.password, database },
        serverKey: key,
        reason: 'uninstall_server',
        actorUserId,
      });
    }
  }

  private async setServerPassword(engine: RegisteredEngine, credential: { user: string; password: string; port: number }, password: string): Promise<void> {
    if (engine === 'redis') {
      const redis = await this.deps.access.redis(credential);
      try {
        await redis.setPassword(credential.user, password);
      } finally {
        await redis.close();
      }
      return;
    }
    const record = { key: 'x', engine, packageName: null, state: 'installed' as const, version: null, port: credential.port, unit: null, dataDir: null, adminUser: credential.user, hasAdminCredential: true, maxmemoryMb: null, installedAt: null, removedAt: null };
    const sql = await this.deps.access.sql(record, credential);
    try {
      if (engine === 'postgresql') await sql.execute(`ALTER ROLE "${credential.user}" PASSWORD '${password}'`);
      else for (const host of ['localhost', '127.0.0.1']) await sql.execute(`ALTER USER '${credential.user}'@'${host}' IDENTIFIED BY '${password}'`);
    } finally {
      await sql.close();
    }
  }

  private requireVps(): void {
    const form = this.deps.installForm();
    if (form !== 'vps') throw new ServerActionError('install_form', `database servers are installed only on a VPS set up by install.sh (this one: ${form})`, { installForm: form });
  }

  private async requireInstalled(key: HelperServer) {
    const record = await this.deps.registry.get(key);
    if (!record || record.state !== 'installed') throw new ServerActionError('not_installed', `${key} is not installed`);
    return record;
  }

  private audit(action: 'db_server_install' | 'db_server_restart' | 'db_server_uninstall' | 'db_server_password_change' | 'db_server_maxmemory_change', actorUserId: string, result: 'success' | 'fail', metadata: Record<string, unknown>, errorMessage?: string): void {
    this.deps.audit.log({ appSlug: '__server__', action, actorUserId, result, ...(errorMessage ? { errorMessage } : {}), metadata });
  }
}

function errorClass(err: unknown): string {
  const code = (err as { code?: unknown })?.code;
  return `server error${code !== undefined ? ` ${String(code)}` : ''}`;
}
