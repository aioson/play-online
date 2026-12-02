import type { ContainerCopies } from './container-copies.js';
import { ContainerDatabase } from './container-database.js';
import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import { removeManagedDatabase } from '../database-services/provisioner.js';
import type { JobView } from '../db-servers/server-jobs.js';
import { decryptDatabaseSecret } from '../database-services/secret-crypto.js';
import type { DockerCommandRunner } from '../docker/index.js';
import type { DumpRecord, DumpService } from '../dumps/dump-service.js';
import { DumpError, type DumpCause, type DumpSource } from '../dumps/sql-dump.js';
import type { EnvWriter, ScriptRunner } from '../lifecycle/ports.js';
import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import { rewriteEcosystemEnv } from '../pm2-wrapper/ecosystem-builder.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/wrapper.js';
import {
  ConnectionTestLimiter,
  parseExternalDatabaseUrl,
  testDatabaseConnection,
  type ConnectionProbe,
  type ConnectionTestFailure,
  type ConnectionTestResult,
} from './connection-tester.js';
import { detectDatabaseRequirement, type DatabaseRequirement } from './database-requirement.js';
import { readAppliedMigrations, type AppliedMigrationsReader } from './applied-migrations.js';
import { isolatedMigrationFolders, pendingMigrations, runAppMigrations } from './migration-runner.js';
import {
  NameConflictError,
  planNames,
  type AppDatabaseNames,
  type AppDatabaseProvisioner,
  type PlayDatabaseTarget,
  type PlayServerEngine,
  type PlayServerProvisioner,
} from './server-provisioner.js';
import { databaseNameOf, repositoryDatabaseOf, unrecordedConnection } from './unrecorded-database.js';

// banco-do-app (CAP-bda-provision, CAP-bda-wizard-step, CAP-bda-settings,
// RULE-bda-02, RULE-bda-04, RULE-bda-06, AC-bda-03, AC-bda-09 to AC-bda-11,
// AC-bda-15) — one place where the app's database is decided, reserved,
// created, recorded, migrated and audited: for the install and for the card on
// the app page.
//
// The row in `app_databases` is written before any SQL runs: `app_id` is
// UNIQUE, so a second request for the same app fails on the reservation and
// never creates a second database (RULE-bda-02). The row holds names, never
// the password — that goes to the app's `.env` and to the caller's list of
// values to keep out of every message.
//
// bancos-gerenciados (CAP-bgr-assistente-instala, BR-bgr-01 to BR-bgr-07,
// BR-bgr-21, RULE-bgr-16, RULE-bgr-20) — the database goes to the server of
// the app's engine: the Play's own when the engines match, a server the Play
// installed (`managed_server`, kind `installed_server` in `app_databases`), or
// a server the Play installs first (`install_server`) on a VPS with the helper.
// Where installing is not possible the reason comes with the external
// connection. One database per app, never a `_test` copy.

/**
 * Where the app's database comes from: the Play's own server, a server the
 * Play installed, a server the Play installs first, or the external connection.
 */
export type DatabasePlan = 'play_server' | 'managed_server' | 'install_server' | 'external';

/** The servers the Play installs for app databases (CAP-bgr-servidores). */
export type ManagedServerKey = 'postgresql' | 'mysql';

/**
 * Why the external connection, shown on the step (BR-bda-04, BR-bgr-03,
 * BR-bgr-05, BR-bgr-21): no privilege on the Play's server, a PostgreSQL role
 * from before this version, the image or the hosted instance, a VPS without
 * the helper, the owner's own choice, or a server install that failed.
 */
export type ExternalReason = 'no_privilege' | 'legacy_postgres_role' | 'image' | 'helper_missing' | 'chosen' | 'install_failed';

export interface DatabasePlanDecision {
  needed: boolean;
  /** The app's engine, as the build says it. */
  engine: DatabaseRequirement['engine'];
  plan: DatabasePlan | null;
  reason?: ExternalReason;
  /** The engine of the Play's own database server. */
  serverEngine: PlayServerEngine | null;
  /** The engine of the database the app will get, kept on the wizard session — what the step names. */
  databaseEngine: string | null;
  /** The server the plan uses or installs; on `external`, the one that is missing. */
  serverKey?: ManagedServerKey;
  /** The database the app will get, when the plan creates one and the slug is known — what the Review names. */
  databaseName?: string;
  /** `install_server`: the install of that server already running, which the step follows again after a reload (AC-bgr-21). */
  installJob?: JobView;
}

/** The server an install or "Criar banco" creates the database on. */
export interface AppDatabaseTargetPlan {
  plan: 'play_server' | 'managed_server';
  serverKey?: ManagedServerKey;
}

export interface ProvisionedAppDatabase {
  databaseName: string;
  engine: string;
  databaseUrl: string;
  /** Values that must never reach a log, an audit row or a response. */
  secrets: string[];
  /** Drops the database and its user and forgets the row — the rollback. */
  remove(): Promise<void>;
}

/** Where the app's database lives, as the card on the app page names it (IF-bda-04). */
export type AppDatabaseKind = 'play_server' | 'installed_server' | 'container' | 'external' | 'none';

export interface AppDatabaseStatus {
  kind: AppDatabaseKind;
  name?: string;
  engine?: string;
  version?: string | null;
  /** The host only — never a URL, never a password. */
  hostLabel?: string;
  /** The container record, for the removal of a database created before this feature. */
  containerId?: string;
  /**
   * `repository`: the Repository channel created it on the Play's server
   * through the Play's own credential — there is no user of its own, so the
   * uninstall drops the database only.
   */
  channel?: 'repository';
  /**
   * bancos-gerenciados (RULE-bgr-02, AC-bgr-06): the database's key in the
   * workbench — only for a database the Play knows. A `DATABASE_URL` the
   * Play never registered has none, and the card offers to register it.
   */
  workbenchKey?: string;
  /** "Criar banco": the app has no database and the Play can create one (RULE-bda-02). */
  canCreate: boolean;
  /** The external connection: the app has no database and the Play cannot serve it (RULE-bda-08). */
  canConnectExternal: boolean;
  /** Whether the Play can hold the app's database, and the engine of the database it would create (for the text). */
  playServer: { available: boolean; reason?: ExternalReason | 'file_database'; engine?: string };
  /** bancos-gerenciados (AC-bgr-28): where "Criar banco" creates it — `install_server` installs the server first. */
  plan?: DatabasePlan;
  serverKey?: ManagedServerKey;
  /** `install_server`: the install of that server already running — the card follows it after a reload (AC-bgr-28). */
  serverJob?: JobView;
  /** The build brings a Prisma schema and its migrations folder (BR-bda-08). */
  hasMigrations: boolean;
  /**
   * bancos-gerenciados (AC-bgr-19): how many migrations already ran and which of
   * the build's are pending — absent when the database did not answer.
   */
  appliedCount?: number;
  pendingMigrations?: string[];
}

export type AppDatabaseChangeResult =
  | { ok: true; applied: number; restarted: boolean }
  /** AC-bgr-28: "Criar banco" asked the helper for the missing server first; create again once it is up. */
  | { ok: false; reason: 'server_installing'; job: JobView; message: string }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'already_exists'
        | 'play_server_unavailable'
        | 'play_server_available'
        | 'name_conflict'
        | 'create_failed'
        | 'no_database'
        | 'no_migrations'
        | 'targets_play_database'
        | 'migration_failed'
        | ConnectionTestFailure;
      failedMigration?: string;
      /** Never carries a password or a connection URL (RULE-bda-04). */
      message: string;
    };

/** What the uninstall did with the app's database (RULE-bda-07, AC-bda-12); `dumpFiles` names the dumps written first (RULE-bgr-08). */
export type UninstallDatabaseOutcome =
  | { kind: 'play_server' | 'installed_server' | 'container'; name: string; removed: true; dumpFiles: string[] }
  | { kind: 'external'; name: string; removed: false }
  | { kind: 'none'; removed: false };

export interface AppDatabaseServiceDeps {
  runtime?: import('../app-runtime/client.js').AppRuntimeClient;
  prisma: PrismaClient;
  provisioner: PlayServerProvisioner;
  audit: AuditLogger;
  /** The app page's side effects: the app's `.env`, its process and its migrate. */
  envWriter?: EnvWriter;
  pm2?: Pick<Pm2AppWrapper, 'applyEnv'>;
  scripts?: ScriptRunner;
  installRoot?: string;
  /** Removes the container of a database created before this feature, on uninstall. */
  dockerRunner?: DockerCommandRunner;
  containerCopies?: ContainerCopies;
  /**
   * bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08): the dump before any removal and
   * for "Baixar dump". Without it (tests of other concerns) nothing is dumped.
   */
  dumps?: Pick<DumpService, 'dumpDatabase'>;
  /** The core's own `DATABASE_URL`: the administrator credential the dump of a database on the Play's server uses. */
  playDatabaseUrl?: string;
  /** Test seam for the container credential. */
  decryptSecret?: typeof decryptDatabaseSecret;
  /** Test seam for `_prisma_migrations` of the app's database (AC-bgr-19). */
  readAppliedMigrations?: AppliedMigrationsReader;
  /** Test seams for "Testar conexão"; production dials the real drivers and DNS. */
  connectionProbe?: ConnectionProbe;
  resolveHost?: (host: string) => Promise<string[]>;
  /**
   * bancos-gerenciados (CAP-bgr-assistente-instala): the servers the Play
   * installs. Absent, nothing but the Play's own server is offered, as on the
   * image.
   */
  servers?: ManagedServers;
}

/** What the app database needs from the servers the Play installs (`db-servers/db-servers.ts`). */
export interface ManagedServers {
  /** `vps` installs servers; `image` and `legacy_vps` do not (RULE-bgr-11). */
  installForm(): 'vps' | 'image' | 'legacy_vps';
  /** The server the Play installed for that key, when it is installed. */
  installed(key: ManagedServerKey): Promise<{ engine: PlayServerEngine; port: number } | null>;
  /** The engine installing that key brings: MariaDB for MySQL on Debian 12 (BR-bgr-07). */
  installEngine(key: ManagedServerKey): PlayServerEngine;
  /** Creates and drops the app's database there, with the server's administrator credential. */
  provisioner(key: ManagedServerKey): Promise<AppDatabaseProvisioner>;
  /** The dump source of a database there, with the administrator credential (RULE-bgr-08). */
  dumpSource(key: ManagedServerKey, database: string): Promise<DumpSource>;
  /** Asks the helper to install it, or answers the install that runs (BR-bgr-25). */
  install(key: ManagedServerKey, actorUserId: string): Promise<JobView>;
  /** The install of that server running now, if any. */
  runningInstall?(key: ManagedServerKey): Promise<JobView | null>;
}

/** The server a database lives on, with what creates and drops it. */
interface AppDatabaseTarget {
  kind: 'play_server' | 'installed_server';
  engine: PlayServerEngine;
  host: string;
  port: number;
  serverKey?: ManagedServerKey;
  provisioner: AppDatabaseProvisioner;
}

/** The server key of an engine: MySQL and MariaDB are the `mysql` server. */
export function serverKeyOf(engine: string): ManagedServerKey {
  return engine === 'postgresql' ? 'postgresql' : 'mysql';
}

interface InstalledApp {
  id: bigint;
  slug: string;
  installDir: string;
  status: string;
  port: number | undefined;
  /** The database the Repository channel created for the app, by that install's own record. */
  repositoryDatabase: string | null;
}

export class AppDatabaseService {
  /** One budget per session or app, shared by every request (SEC-SBD-06). */
  private readonly connectionTests = new ConnectionTestLimiter();

  constructor(private readonly deps: AppDatabaseServiceDeps) {}

  /** The Play's own database — the one target no app command may reach (RULE-bda-01). */
  playTarget(): PlayDatabaseTarget | null {
    return this.deps.provisioner.playTarget();
  }

  /**
   * "Testar conexão" of an external database (CAP-bda-external, RULE-bda-05):
   * never the Play's own database, never link-local, 10 a minute per key.
   */
  testExternalConnection(url: unknown, input: { appEngine: string | null; rateKey: string }): Promise<ConnectionTestResult> {
    return testDatabaseConnection(url, {
      appEngine: input.appEngine,
      playTarget: this.playTarget(),
      rateKey: input.rateKey,
      limiter: this.connectionTests,
      ...(this.deps.connectionProbe ? { probe: this.deps.connectionProbe } : {}),
      ...(this.deps.resolveHost ? { resolveHost: this.deps.resolveHost } : {}),
    });
  }

  /**
   * The plan the wizard offers for a build (BR-bda-03, BR-bgr-01 to BR-bgr-07,
   * BR-bgr-21): the server of the app's engine — the Play's own when the
   * engines match, a server the Play installed, or one it can install on a VPS
   * with the helper — and the external connection, with the reason, when none
   * of them can hold it. Never a choice when the Play can serve the app
   * (RULE-bda-08). An app that does not name its engine gets the Play's own.
   */
  async decidePlan(requirement: DatabaseRequirement, slug?: string): Promise<DatabasePlanDecision> {
    if (!requirement.needed) {
      return { needed: false, engine: requirement.engine, plan: null, serverEngine: null, databaseEngine: null };
    }
    const capability = await this.deps.provisioner.checkPlayServerCapability();
    const panelFamily: ManagedServerKey = serverKeyOf(capability.engine);
    const wanted: ManagedServerKey = requirement.engine === 'unknown' ? panelFamily : serverKeyOf(requirement.engine);
    const base = { needed: true, engine: requirement.engine, serverEngine: capability.engine } as const;
    const named = (engine: PlayServerEngine) => (slug ? { databaseName: planNames(slug, engine).database } : {});

    if (wanted === panelFamily) {
      if (capability.available) return { ...base, plan: 'play_server', databaseEngine: capability.engine, ...named(capability.engine) };
      return { ...base, plan: 'external', reason: capability.reason ?? 'no_privilege', databaseEngine: wanted };
    }
    const servers = this.deps.servers;
    // QA-BGR-F2: the running install is read before `installed`, so one that
    // ends in between reads as installed, never as missing with no progress.
    const running = (await servers?.runningInstall?.(wanted)) ?? null;
    const installed = servers ? await servers.installed(wanted) : null;
    if (installed) return { ...base, plan: 'managed_server', serverKey: wanted, databaseEngine: installed.engine, ...named(installed.engine) };
    const form = servers?.installForm() ?? 'image';
    if (!servers || form !== 'vps') {
      return { ...base, plan: 'external', reason: form === 'legacy_vps' ? 'helper_missing' : 'image', serverKey: wanted, databaseEngine: wanted };
    }
    const engine = servers.installEngine(wanted);
    return { ...base, plan: 'install_server', serverKey: wanted, databaseEngine: engine, ...named(engine), ...(running ? { installJob: running } : {}) };
  }

  /** The name the Play would give this app, when it already exists on the server (BR-bda-11). */
  async detectInstallConflict(slug: string, plan: AppDatabaseTargetPlan = { plan: 'play_server' }): Promise<string | null> {
    const target = await this.target(plan);
    return target.provisioner.detectConflict(planNames(slug, target.engine));
  }

  /**
   * Creates the app's database and user during an install — on the Play's
   * server or on the server of the app's engine the Play installed — after
   * the app row exists and before its migrations run.
   */
  async provisionForInstall(input: { appId: bigint; slug: string; actorUserId: string } & Partial<AppDatabaseTargetPlan>): Promise<ProvisionedAppDatabase> {
    const target = await this.target({ plan: input.plan ?? 'play_server', ...(input.serverKey ? { serverKey: input.serverKey } : {}) });
    return this.provision({ appId: input.appId, slug: input.slug, actorUserId: input.actorUserId, trigger: 'install' }, target);
  }

  /**
   * The database of a Repository install (SF-canal-repositorio-07): the plan of
   * "Criar banco", with a user that may only touch this database. `null` when
   * the Play cannot hold it here; the app page offers the owner the rest. A name
   * already taken is an error, never a database reused in silence.
   */
  async provisionForRepository(input: { appId: bigint; slug: string; installDir: string; actorUserId: string }): Promise<{ databaseUrl: string } | null> {
    const files = await readInstalledFiles(input.installDir, this.deps.envWriter, this.deps.runtime);
    const requirement = detectDatabaseRequirement({ prismaSchema: files.schema, envExample: files.envExample });
    const decision = await this.decidePlan(requirement.needed ? requirement : { ...requirement, needed: true });
    if (decision.plan !== 'play_server' && decision.plan !== 'managed_server') return null;
    const target = await this.target({ plan: decision.plan, ...(decision.serverKey ? { serverKey: decision.serverKey } : {}) });
    const provisioned = await this.provision({ appId: input.appId, slug: input.slug, actorUserId: input.actorUserId, trigger: 'repository_install' }, target);
    return { databaseUrl: provisioned.databaseUrl };
  }

  /**
   * A Repository install from before SF-canal-repositorio-07: `app_<slug>` with the
   * Play's own user and password in the app's `.env`. The app gets a user that may
   * only touch that database, and the data stays. MySQL and MariaDB only: on
   * PostgreSQL the tables belong to the Play's role, and moving them needs a
   * connection to that database, which this one is not.
   */
  async adoptRepositoryDatabase(input: { slug: string; actorUserId: string }): Promise<{ adopted: boolean }> {
    const app = await this.findApp(input.slug);
    const play = this.playTarget();
    if (!app?.repositoryDatabase || !play || play.provider === 'postgresql') return { adopted: false };

    // Only the very credential that channel wrote. The same name on another server,
    // or a user the owner set, is the owner's connection: never overwritten.
    const envPath = join(app.installDir, '.env');
    const env = (await readEnvFile(envPath, this.deps.envWriter).catch(() => null))?.values ?? {};
    const url = env['DATABASE_URL'] ?? '';
    if (databaseNameOf(url) !== app.repositoryDatabase || !this.deps.provisioner.usesPlayCredential(url)) return { adopted: false };

    const capability = await this.deps.provisioner.checkPlayServerCapability();
    if (!capability.available) return { adopted: false };

    const names = { database: app.repositoryDatabase, username: planNames(app.slug, capability.engine).username };
    // This .env still holds the Play's password, so an earlier boot died halfway: a
    // user or a row may be left over from it, and neither is in use.
    await this.deps.prisma.appDatabase.deleteMany({ where: { appId: app.id } });
    await this.deps.provisioner.dropUser(names.username);
    const created = await this.deps.provisioner.createUserForDatabase(names);
    let row: { id: bigint } | null = null;
    try {
      row = await this.deps.prisma.appDatabase.create({
        data: {
          appId: app.id,
          kind: 'play_server',
          engine: created.engine,
          databaseName: names.database,
          username: names.username,
          host: created.host,
          port: created.port,
        },
        select: { id: true },
      });
      await this.requireEnvWriter().write({ path: envPath, values: { ...env, DATABASE_URL: created.databaseUrl } });
    } catch (err) {
      // The app keeps working as it was, and the next boot tries again. The user
      // goes, the database stays: it holds the app's data.
      if (row) await this.deps.prisma.appDatabase.delete({ where: { id: row.id } }).catch(() => undefined);
      await this.deps.provisioner.dropUser(names.username).catch(() => undefined);
      throw err;
    }
    this.deps.audit.log({
      appId: app.id,
      appSlug: app.slug,
      action: 'app_database_create',
      actorUserId: input.actorUserId,
      result: 'success',
      metadata: { database: names.database, engine: created.engine, kind: 'play_server', trigger: 'repository_adoption' },
    });
    return { adopted: true };
  }

  /**
   * `_` is a wildcard in a database-level grant, so every user created before the
   * name was escaped also reached the databases its name matches: the user of
   * `foo-bar` reached `aioson_app_fooxbar`. Runs at boot, and finds nothing the next time.
   */
  async narrowDatabaseGrants(): Promise<number> {
    const rows = await this.deps.prisma.appDatabase.findMany({
      where: { kind: { in: ['play_server', 'installed_server'] } },
      select: { kind: true, engine: true, databaseName: true, username: true },
    });
    let narrowed = 0;
    for (const row of rows) {
      if (row.engine === 'postgresql') continue;
      try {
        const provisioner = row.kind === 'installed_server' ? await this.requireServers().provisioner(serverKeyOf(row.engine)) : this.deps.provisioner;
        if (await provisioner.narrowGrant({ database: row.databaseName, username: row.username })) narrowed += 1;
      } catch {
        // A server that is down now: the next boot tries again.
      }
    }
    return narrowed;
  }

  /**
   * Records the external connection an install received (kind `external`): the
   * app page shows it, and the uninstall knows never to drop it (RULE-bda-07).
   * Nothing is created on any server.
   */
  async recordExternalForInstall(input: { appId: bigint; databaseUrl: string; engine: string | null }): Promise<{ host: string; databaseName: string }> {
    const parsed = parseExternalDatabaseUrl(input.databaseUrl);
    if (!parsed) throw new Error('the external DATABASE_URL of this install is not a database URL');
    const engine = input.engine === 'mariadb' || input.engine === 'mysql' || input.engine === 'postgresql' ? input.engine : parsed.scheme;
    await this.deps.prisma.appDatabase.create({
      data: {
        appId: input.appId,
        kind: 'external',
        engine,
        databaseName: parsed.database,
        username: parsed.username,
        host: parsed.host,
        port: parsed.port,
      },
      select: { id: true },
    });
    return { host: parsed.host, databaseName: parsed.database };
  }

  // ─── The card on the app page (CAP-bda-settings) ──────────────────────────

  /**
   * What the app page shows about the app's database (IF-bda-04): the row the
   * Play wrote, else a container created before this feature, else the
   * database the Repository channel created, else a `DATABASE_URL` in the
   * app's `.env` that the Play never created. The uninstall confirmation reads
   * the same answer, and `removeForUninstall` follows the same order.
   */
  async status(slug: string): Promise<AppDatabaseStatus | null> {
    const app = await this.findApp(slug);
    if (!app) return null;
    const files = await readInstalledFiles(app.installDir, this.deps.envWriter, this.deps.runtime);
    const requirement = detectDatabaseRequirement({ prismaSchema: files.schema, envExample: files.envExample });
    const hasMigrations = files.schema !== null && await migrationsPresent(app.installDir, this.deps.runtime);
    const found = await this.currentDatabase(app, files.env);
    if (found) {
      const migrations = hasMigrations ? await this.migrationState(app, files.env, found) : null;
      return { ...found, canCreate: false, canConnectExternal: false, playServer: { available: false }, hasMigrations, ...(migrations ?? {}) };
    }

    const envUrl = files.env['DATABASE_URL'] ?? '';
    if (isFileDatabase(requirement, envUrl)) {
      return { kind: 'none', canCreate: false, canConnectExternal: false, playServer: { available: false, reason: 'file_database' }, hasMigrations };
    }
    const decision = await this.decidePlan(requirement.needed ? requirement : { ...requirement, needed: true });
    const external = decision.plan === 'external';
    return {
      kind: 'none',
      canCreate: !external,
      canConnectExternal: external,
      playServer: {
        available: !external,
        ...(decision.reason ? { reason: decision.reason } : {}),
        ...(decision.databaseEngine ? { engine: decision.databaseEngine } : {}),
      },
      ...(decision.plan ? { plan: decision.plan } : {}),
      ...(decision.serverKey ? { serverKey: decision.serverKey } : {}),
      ...(decision.installJob ? { serverJob: decision.installJob } : {}),
      hasMigrations,
    };
  }

  /**
   * "Criar banco" (AC-bda-10): the database on the Play's server, the
   * migrations applied, `DATABASE_URL` merged into the `.env` without touching
   * the other keys, and the app restarted. The migrate runs before the `.env`
   * and the process change, so a failure only has the database and the user to
   * remove — the app is exactly as it was (RULE-bda-06).
   */
  async create(input: { slug: string; actorUserId: string }): Promise<AppDatabaseChangeResult> {
    const app = await this.findApp(input.slug);
    if (!app) return { ok: false, reason: 'not_found', message: `app '${input.slug}' not found` };
    const status = await this.status(input.slug);
    if (status && status.kind !== 'none') {
      return { ok: false, reason: 'already_exists', message: 'this app already has a database' };
    }
    if (!status?.canCreate || !status.plan || status.plan === 'external') {
      return { ok: false, reason: 'play_server_unavailable', message: `the Play cannot create this app's database (${status?.playServer.reason ?? 'no_privilege'})` };
    }
    // AC-bgr-28: the server of the app's engine is missing — the helper
    // installs it first; the card follows the job and creates again.
    if (status.plan === 'install_server' && status.serverKey && this.deps.servers) {
      try {
        const job = await this.deps.servers.install(status.serverKey, input.actorUserId);
        return { ok: false, reason: 'server_installing', job, message: `installing the ${status.serverKey} server before the database` };
      } catch (err) {
        return { ok: false, reason: 'create_failed', message: err instanceof Error ? err.message : String(err) };
      }
    }

    let provisioned: ProvisionedAppDatabase;
    try {
      const target = await this.target({ plan: status.plan === 'managed_server' ? 'managed_server' : 'play_server', ...(status.serverKey ? { serverKey: status.serverKey } : {}) });
      provisioned = await this.provision({ appId: app.id, slug: app.slug, actorUserId: input.actorUserId, trigger: 'app_page' }, target);
    } catch (err) {
      if (isUniqueViolation(err)) return { ok: false, reason: 'already_exists', message: 'this app already has a database' };
      if (err instanceof NameConflictError) return { ok: false, reason: 'name_conflict', message: err.message };
      return { ok: false, reason: 'create_failed', message: err instanceof Error ? err.message : String(err) };
    }

    const envPath = join(app.installDir, '.env');
    const nextEnv = { ...((await readEnvFile(envPath, this.deps.envWriter))?.values ?? {}), DATABASE_URL: provisioned.databaseUrl };
    const migrated = await this.migrate(app, nextEnv, input.actorUserId, provisioned.databaseName);
    if (!migrated.ok) {
      await provisioned.remove().catch(() => undefined);
      return migrated;
    }
    try {
      await this.requireEnvWriter().write({ path: envPath, values: nextEnv });
    } catch (err) {
      await provisioned.remove().catch(() => undefined);
      return { ok: false, reason: 'create_failed', message: `could not write the app's .env: ${err instanceof Error ? err.message : String(err)}` };
    }
    return { ok: true, applied: migrated.applied, restarted: await this.restartWithEnv(app, nextEnv) };
  }

  /**
   * "Aplicar migrations" (AC-bda-11, BR-bda-13): the pending migrations of the
   * app's build against the database its `.env` names — never the Play's —
   * and a restart only when something was applied.
   */
  async applyMigrations(input: { slug: string; actorUserId: string }): Promise<AppDatabaseChangeResult> {
    const app = await this.findApp(input.slug);
    if (!app) return { ok: false, reason: 'not_found', message: `app '${input.slug}' not found` };
    const env = (await readEnvFile(join(app.installDir, '.env'), this.deps.envWriter))?.values ?? {};
    const databaseUrl = env['DATABASE_URL'];
    if (!databaseUrl) return { ok: false, reason: 'no_database', message: 'this app has no DATABASE_URL' };
    if (!existsSync(join(app.installDir, 'prisma', 'schema.prisma'))) {
      return { ok: false, reason: 'no_migrations', message: 'this build brings no Prisma schema' };
    }
    const migrated = await this.migrate(app, env, input.actorUserId, databaseNameOf(databaseUrl));
    if (!migrated.ok) return migrated;
    return { ok: true, applied: migrated.applied, restarted: migrated.applied > 0 ? await this.restartWithEnv(app, env) : false };
  }

  /**
   * "Testar conexão" on the card: only while the card offers the external
   * connection (RULE-bda-08), against the app's own engine, 10 a minute per app.
   */
  async testConnectionForApp(input: { slug: string; url: string }): Promise<ConnectionTestResult | 'not_found' | 'not_offered'> {
    const app = await this.findApp(input.slug);
    if (!app) return 'not_found';
    const status = await this.status(input.slug);
    if (!status?.canConnectExternal) return 'not_offered';
    const files = await readInstalledFiles(app.installDir, this.deps.envWriter, this.deps.runtime);
    const requirement = detectDatabaseRequirement({ prismaSchema: files.schema, envExample: files.envExample });
    return this.testExternalConnection(input.url, { appEngine: requirement.engine, rateKey: `app:${app.slug}` });
  }

  /**
   * The external connection from the card (CAP-bda-external), offered only
   * when the Play cannot serve the app (RULE-bda-08): tested on the server,
   * recorded, migrated, written to the `.env`, and the app restarted.
   */
  async connectExternal(input: { slug: string; actorUserId: string; url: string }): Promise<AppDatabaseChangeResult> {
    const app = await this.findApp(input.slug);
    if (!app) return { ok: false, reason: 'not_found', message: `app '${input.slug}' not found` };
    const status = await this.status(input.slug);
    if (status && status.kind !== 'none') {
      return { ok: false, reason: 'already_exists', message: 'this app already has a database' };
    }
    if (!status?.canConnectExternal) {
      return { ok: false, reason: 'play_server_available', message: "the Play's own server serves this app; create its database instead" };
    }
    const files = await readInstalledFiles(app.installDir, this.deps.envWriter, this.deps.runtime);
    const requirement = detectDatabaseRequirement({ prismaSchema: files.schema, envExample: files.envExample });
    const tested = await this.testExternalConnection(input.url, { appEngine: requirement.engine, rateKey: `app:${app.slug}` });
    if (!tested.ok) return { ok: false, reason: tested.reason, message: `database connection test failed: ${tested.reason}` };

    const url = input.url.trim();
    let recorded: { databaseName: string };
    try {
      recorded = await this.recordExternalForInstall({ appId: app.id, databaseUrl: url, engine: tested.engine });
    } catch (err) {
      if (isUniqueViolation(err)) return { ok: false, reason: 'already_exists', message: 'this app already has a database' };
      throw err;
    }
    const envPath = join(app.installDir, '.env');
    const nextEnv = { ...files.env, DATABASE_URL: url };
    const migrated = await this.migrate(app, nextEnv, input.actorUserId, recorded.databaseName);
    if (!migrated.ok) {
      await this.deps.prisma.appDatabase.deleteMany({ where: { appId: app.id } }).catch(() => undefined);
      return migrated;
    }
    await this.requireEnvWriter().write({ path: envPath, values: nextEnv });
    return { ok: true, applied: migrated.applied, restarted: await this.restartWithEnv(app, nextEnv) };
  }

  /**
   * bancos-gerenciados (RULE-bgr-02, AC-bgr-19): "Registrar para abrir na
   * bancada" — a `DATABASE_URL` in the app's `.env` that the Play never
   * recorded becomes the app's external connection, after the same connection
   * test as the card (it refuses the Play's own database and internal
   * targets). The `.env` and the app's process stay as they are.
   */
  async registerUnrecorded(input: { slug: string; actorUserId: string }): Promise<AppDatabaseChangeResult> {
    const app = await this.findApp(input.slug);
    if (!app) return { ok: false, reason: 'not_found', message: `app '${input.slug}' not found` };
    const files = await readInstalledFiles(app.installDir, this.deps.envWriter, this.deps.runtime);
    const found = await this.currentDatabase(app, files.env);
    const url = files.env['DATABASE_URL'];
    if (!found || !url) return { ok: false, reason: 'no_database', message: 'this app has no DATABASE_URL' };
    if (found.kind !== 'external' || found.workbenchKey) return { ok: false, reason: 'already_exists', message: 'the Play already records this database' };
    const requirement = detectDatabaseRequirement({ prismaSchema: files.schema, envExample: files.envExample });
    const tested = await this.testExternalConnection(url, { appEngine: requirement.engine, rateKey: `app:${app.slug}` });
    if (!tested.ok) return { ok: false, reason: tested.reason, message: `database connection test failed: ${tested.reason}` };
    try {
      const recorded = await this.recordExternalForInstall({ appId: app.id, databaseUrl: url, engine: tested.engine });
      this.deps.audit.log({
        appId: app.id,
        appSlug: app.slug,
        action: 'app_database_create',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: { database: recorded.databaseName, kind: 'external', host: recorded.host, trigger: 'register_unrecorded' },
      });
    } catch (err) {
      if (isUniqueViolation(err)) return { ok: false, reason: 'already_exists', message: 'this app already has a database' };
      throw err;
    }
    return { ok: true, applied: 0, restarted: false };
  }

  // ─── The uninstall (CAP-bda-uninstall) ────────────────────────────────────

  /**
   * The uninstall's part (RULE-bda-07, AC-bda-12): the database and the user
   * the Play created on its server — or the container, the volume and the
   * record of a database created before this feature, or the database the
   * Repository channel created — are removed; an external connection is never
   * touched, and its row goes with the app's. The order is the one `status`
   * follows, so the uninstall does what the confirmation said: a database it
   * presented as external is never dropped. A removal that fails throws with
   * the record still in place, so the uninstall can stop before the database
   * is orphaned.
   */
  async removeForUninstall(input: { appId: bigint; slug: string; actorUserId: string }): Promise<UninstallDatabaseOutcome> {
    const row = await this.deps.prisma.appDatabase.findUnique({ where: { appId: input.appId } });
    if (row?.kind === 'external') return { kind: 'external', name: row.databaseName, removed: false };
    const app = await this.findApp(input.slug);
    // RULE-bgr-08, BR-bgr-27: every database the uninstall removes is dumped
    // first; one dump that fails stops the uninstall before anything is removed.
    const dumpFiles = await this.dumpBeforeRemoval(input, app);
    if (row) {
      const kind = row.kind === 'installed_server' ? 'installed_server' : 'play_server';
      const provisioner = kind === 'installed_server' ? await this.requireServers().provisioner(serverKeyOf(row.engine)) : this.deps.provisioner;
      await this.removeProvisioned(input, { database: row.databaseName, username: row.username }, 'uninstall', provisioner, kind);
      return { kind, name: row.databaseName, removed: true, dumpFiles };
    }

    const containers = await this.deps.prisma.databaseService.findMany({
      where: { appId: input.appId },
      select: { id: true, serviceId: true, databaseName: true, containerRef: true, volumeName: true, appId: true },
    });
    if (containers.length > 0) {
      for (const container of containers) await this.removeContainer(input, container);
      return { kind: 'container', name: containers.map((container) => container.databaseName).join(', '), removed: true, dumpFiles };
    }

    if (app?.repositoryDatabase) {
      await this.removeRepositoryDatabase(input, app.repositoryDatabase);
      return { kind: 'play_server', name: app.repositoryDatabase, removed: true, dumpFiles };
    }
    const env = app ? ((await readEnvFile(join(app.installDir, '.env'), this.deps.envWriter).catch(() => null))?.values ?? {}) : {};
    const connection = unrecordedConnection(env);
    return connection ? { kind: 'external', name: connection.name, removed: false } : { kind: 'none', removed: false };
  }

  /**
   * bancos-gerenciados (CAP-bgr-dump, AC-bgr-18): "Baixar dump" — the dump of
   * the app's database from the origin `status` names. `null` when the Play
   * keeps no database for the app (external or none). Throws `DumpError`.
   */
  async dumpForApp(input: { slug: string; actorUserId: string }): Promise<DumpRecord | null | 'not_found'> {
    const app = await this.findApp(input.slug);
    if (!app) return 'not_found';
    const row = await this.deps.prisma.appDatabase.findUnique({ where: { appId: app.id } });
    if (row?.kind === 'container') return this.requireContainerCopies().create(app.slug, input.actorUserId, 'download');
    const [target] = await this.dumpTargets(app);
    if (!target) return null;
    return this.requireDumps().dumpDatabase({ ...target, appId: app.id, appSlug: app.slug, reason: 'download', actorUserId: input.actorUserId });
  }

  // ─── internals ────────────────────────────────────────────────────────────

  /** AC-bgr-19: the build's migrations against `_prisma_migrations`, with the app's own credential. */
  private async migrationState(
    app: InstalledApp,
    env: Record<string, string>,
    found: Pick<AppDatabaseStatus, 'kind' | 'containerId'>,
  ): Promise<{ appliedCount: number; pendingMigrations: string[] } | null> {
    let url = env['DATABASE_URL'];
    if (found.kind === 'container' && found.containerId) url = await this.containerLoopbackUrl(BigInt(found.containerId), url);
    if (!url) return null;
    const applied = await (this.deps.readAppliedMigrations ?? readAppliedMigrations)(url);
    if (applied === null) return null;
    return { appliedCount: applied.length, pendingMigrations: pendingMigrations(await isolatedMigrationFolders(app.installDir, this.deps.runtime), applied) };
  }

  /** A container database is reached from the core on the loopback port it publishes, not its internal name. */
  private async containerLoopbackUrl(id: bigint, url: string | undefined): Promise<string | undefined> {
    if (!url) return undefined;
    const row = await this.deps.prisma.databaseService.findUnique({ where: { id }, select: { publicPort: true } });
    if (!row?.publicPort) return undefined;
    try {
      const parsed = new URL(url);
      parsed.hostname = '127.0.0.1';
      parsed.port = String(row.publicPort);
      return parsed.toString();
    } catch {
      return undefined;
    }
  }

  /** The dumps the uninstall writes before removing; a failure throws `DatabaseDumpFailedError`. */
  private async dumpBeforeRemoval(input: { appId: bigint; slug: string; actorUserId: string }, app: InstalledApp | null): Promise<string[]> {
    if (!this.deps.dumps || !app) return [];
    const files: string[] = [];
    for (const target of await this.dumpTargets(app)) {
      try {
        const record = await this.deps.dumps.dumpDatabase({ ...target, appId: input.appId, appSlug: input.slug, reason: 'uninstall_app', actorUserId: input.actorUserId });
        files.push(record.file);
      } catch (err) {
        throw new DatabaseDumpFailedError(err instanceof DumpError ? err.dumpCause : 'failed', target.source.database, err instanceof Error ? err.message : String(err));
      }
    }
    return files;
  }

  private requireContainerCopies() {
    if (!this.deps.containerCopies) throw new Error('Container database copying is unavailable');
    return this.deps.containerCopies;
  }

  /** Each database of the app the Play keeps, with the credential its dump uses — in the order `status` follows. */
  private async dumpTargets(app: InstalledApp): Promise<Array<{ source: DumpSource; serverKey: string; origin: string }>> {
    const row = await this.deps.prisma.appDatabase.findUnique({ where: { appId: app.id } });
    if (row?.kind === 'external') return [];
    if (row?.kind === 'container') {
      const copies = this.requireContainerCopies();
      return [await copies.target(await copies.ref(app.slug))];
    }
    if (row?.kind === 'installed_server') {
      const key = serverKeyOf(row.engine);
      return [{ source: await this.requireServers().dumpSource(key, row.databaseName), serverKey: key, origin: 'installed_server' }];
    }
    if (row) return [{ source: this.playDumpSource(row.databaseName), serverKey: 'play', origin: 'play_server' }];
    const containers = await this.deps.prisma.databaseService.findMany({
      where: { appId: app.id },
      select: { id: true, engine: true, containerRef: true, databaseName: true, username: true, credentials: true },
    });
    if (containers.length > 0) {
      return containers.map((container) => {
        const credential = container.credentials.find((item) => item.kind === 'primary') ?? container.credentials[0];
        if (!container.containerRef || !credential) throw new DatabaseDumpFailedError('failed', container.databaseName, 'the container has no reference or no credential to dump with');
        const decrypt = this.deps.decryptSecret ?? decryptDatabaseSecret;
        return {
          source: {
            via: 'docker' as const,
            engine: container.engine === 'postgres' ? ('postgresql' as const) : container.engine,
            containerRef: container.containerRef,
            user: container.username,
            password: decrypt(credential),
            database: container.databaseName,
          },
          serverKey: `container:${container.id.toString()}`,
          origin: 'container',
        };
      });
    }
    if (app.repositoryDatabase) return [{ source: this.playDumpSource(app.repositoryDatabase), serverKey: 'play', origin: 'play_server' }];
    return [];
  }

  /** The Play's own server, with its administrator credential (the core's `DATABASE_URL`). */
  private playDumpSource(database: string): DumpSource {
    const url = this.deps.playDatabaseUrl;
    const target = this.playTarget();
    if (!url || !target) throw new DatabaseDumpFailedError('failed', database, "the Play's own DATABASE_URL is not known to the core");
    const parsed = new URL(url);
    return {
      via: 'tcp',
      engine: target.provider === 'postgresql' ? 'postgresql' : 'mariadb',
      host: target.host,
      port: target.port,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database,
    };
  }

  private requireDumps(): Pick<DumpService, 'dumpDatabase'> {
    if (!this.deps.dumps) throw new Error('the app-database service has no dump service');
    return this.deps.dumps;
  }

  /** The server a plan creates the database on, with what creates and drops it there. */
  private async target(plan: AppDatabaseTargetPlan): Promise<AppDatabaseTarget> {
    if (plan.plan === 'managed_server') {
      const key = plan.serverKey;
      const servers = this.requireServers();
      const installed = key ? await servers.installed(key) : null;
      if (!key || !installed) throw new Error(`the ${key ?? 'database'} server the install planned is not installed`);
      return { kind: 'installed_server', engine: installed.engine, host: '127.0.0.1', port: installed.port, serverKey: key, provisioner: await servers.provisioner(key) };
    }
    const capability = await this.deps.provisioner.checkPlayServerCapability();
    const play = this.deps.provisioner.playTarget();
    if (!capability.available || !play) {
      throw new Error(`the Play cannot create databases on its own server (${capability.reason ?? 'no_privilege'})`);
    }
    return { kind: 'play_server', engine: capability.engine, host: play.host, port: play.port, provisioner: this.deps.provisioner };
  }

  private async provision(input: { appId: bigint; slug: string; actorUserId: string; trigger: string }, target: AppDatabaseTarget): Promise<ProvisionedAppDatabase> {
    const names = planNames(input.slug, target.engine);
    // The reservation. A concurrent second request fails here, on UNIQUE, with
    // nothing created on the server.
    const row = await this.deps.prisma.appDatabase.create({
      data: {
        appId: input.appId,
        kind: target.kind,
        engine: target.engine,
        databaseName: names.database,
        username: names.username,
        host: target.host,
        port: target.port,
      },
      select: { id: true },
    });

    let created: Awaited<ReturnType<AppDatabaseProvisioner['createDatabaseAndUser']>>;
    try {
      created = await target.provisioner.createDatabaseAndUser(names);
    } catch (err) {
      await this.deps.prisma.appDatabase.delete({ where: { id: row.id } }).catch(() => undefined);
      this.deps.audit.log({
        appId: input.appId,
        appSlug: input.slug,
        action: 'app_database_create',
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage: err instanceof Error ? err.message : String(err),
        metadata: {
          database: names.database,
          kind: target.kind,
          trigger: input.trigger,
          ...(target.serverKey ? { server: target.serverKey } : {}),
          ...(err instanceof NameConflictError ? { conflict: err.conflictingName } : {}),
        },
      });
      throw err;
    }

    this.deps.audit.log({
      appId: input.appId,
      appSlug: input.slug,
      action: 'app_database_create',
      actorUserId: input.actorUserId,
      result: 'success',
      metadata: {
        database: names.database,
        engine: created.engine,
        kind: target.kind,
        host: created.host,
        trigger: input.trigger,
        ...(target.serverKey ? { server: target.serverKey } : {}),
      },
    });

    return {
      databaseName: names.database,
      engine: created.engine,
      databaseUrl: created.databaseUrl,
      secrets: [created.password, created.databaseUrl],
      remove: () => this.removeProvisioned(input, names, `${input.trigger}_rollback`, target.provisioner, target.kind),
    };
  }

  /** The app's migrate, audited; a build without a Prisma schema has none to run. */
  private async migrate(
    app: InstalledApp,
    env: Record<string, string>,
    actorUserId: string,
    databaseName: string,
  ): Promise<{ ok: true; applied: number } | Extract<AppDatabaseChangeResult, { ok: false }>> {
    if (!existsSync(join(app.installDir, 'prisma', 'schema.prisma'))) return { ok: true, applied: 0 };
    const result = await runAppMigrations({ scripts: this.requireScripts(), installDir: app.installDir, env, playTarget: this.playTarget() });
    this.deps.audit.log({
      appId: app.id,
      appSlug: app.slug,
      action: 'app_database_migrate',
      actorUserId,
      result: result.ok ? 'success' : 'fail',
      ...(result.ok ? {} : { errorMessage: result.message }),
      metadata: {
        database: databaseName,
        ...(result.ok ? { applied: result.applied } : { reason: result.reason, failedMigration: result.failedMigration ?? null }),
      },
    });
    if (result.ok) return { ok: true, applied: result.applied };
    return {
      ok: false,
      reason: result.reason,
      message: result.message,
      ...(result.failedMigration ? { failedMigration: result.failedMigration } : {}),
    };
  }

  /**
   * The new env reaches the process: a running app goes through `applyEnv`
   * (rewrite the ecosystem, stop, start); a stopped one gets the ecosystem
   * rewritten, so its next start already sees the database.
   */
  private async restartWithEnv(app: InstalledApp, env: Record<string, string>): Promise<boolean> {
    const installRoot = this.deps.installRoot;
    if (!installRoot) return false;
    if (app.status !== 'running' || !this.deps.pm2) {
      rewriteEcosystemEnv(installRoot, app.slug, env);
      return false;
    }
    const result = await this.deps.pm2.applyEnv({
      slug: app.slug,
      rootDir: installRoot,
      env,
      ...(app.port !== undefined ? { port: app.port } : {}),
    });
    return result.ok;
  }

  private async currentDatabase(
    app: InstalledApp,
    env: Record<string, string>,
  ): Promise<Pick<AppDatabaseStatus, 'kind' | 'name' | 'engine' | 'hostLabel' | 'containerId' | 'channel' | 'workbenchKey' | 'version'> | null> {
    const row = await this.deps.prisma.appDatabase.findUnique({ where: { appId: app.id } });
    if (row?.kind === 'container') {
      const version = this.deps.dockerRunner && (row.engine === 'postgresql' || row.engine === 'mysql')
        ? (await new ContainerDatabase(this.deps.dockerRunner).metadata({ ...row, engine: row.engine, slug: app.slug })).version : null;
      return { kind: 'container', name: row.databaseName, engine: row.engine, version, workbenchKey: `app:${app.slug}` };
    }
    if (row) {
      return {
        kind: row.kind === 'external' ? 'external' : row.kind === 'installed_server' ? 'installed_server' : 'play_server',
        name: row.databaseName,
        engine: row.engine,
        hostLabel: row.host,
        workbenchKey: `app:${app.slug}`,
      };
    }
    const container = await this.deps.prisma.databaseService.findFirst({ where: { appId: app.id }, orderBy: { createdAt: 'desc' } });
    if (container) {
      return {
        kind: 'container',
        name: container.databaseName,
        engine: container.engine === 'postgres' ? 'postgresql' : container.engine,
        hostLabel: container.internalHostname,
        containerId: container.id.toString(),
        workbenchKey: `container:${container.id.toString()}`,
      };
    }
    if (app.repositoryDatabase) {
      const { engine } = await this.deps.provisioner.checkPlayServerCapability();
      return {
        kind: 'play_server',
        name: app.repositoryDatabase,
        engine,
        hostLabel: this.playTarget()?.host ?? '',
        channel: 'repository',
        workbenchKey: `app:${app.slug}`,
      };
    }
    const connection = unrecordedConnection(env);
    return connection ? { kind: 'external', name: connection.name, engine: connection.engine, hostLabel: connection.host } : null;
  }

  private async findApp(slug: string): Promise<InstalledApp | null> {
    const app = await this.deps.prisma.app.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        installDir: true,
        status: true,
        installSource: true,
        manifestSnapshot: true,
        ports: { select: { port: true }, take: 1 },
      },
    });
    if (!app) return null;
    return {
      id: app.id,
      slug: app.slug,
      installDir: app.installDir,
      status: app.status,
      port: app.ports[0]?.port,
      repositoryDatabase: repositoryDatabaseOf(app, this.playTarget()?.database ?? null),
    };
  }

  private requireEnvWriter(): EnvWriter {
    if (!this.deps.envWriter) throw new Error('the app-database service has no env writer');
    return this.deps.envWriter;
  }

  private requireServers(): ManagedServers {
    if (!this.deps.servers) throw new Error('the app-database service does not know the servers the Play installs');
    return this.deps.servers;
  }

  private requireScripts(): ScriptRunner {
    if (!this.deps.scripts) throw new Error('the app-database service has no script runner');
    return this.deps.scripts;
  }

  private async removeProvisioned(
    app: { appId: bigint; slug: string; actorUserId: string },
    names: AppDatabaseNames,
    trigger: string,
    provisioner: AppDatabaseProvisioner,
    kind: 'play_server' | 'installed_server',
  ): Promise<void> {
    try {
      await provisioner.dropDatabaseAndUser(names);
      await this.deps.prisma.appDatabase.deleteMany({ where: { appId: app.appId } });
      this.deps.audit.log({
        appId: app.appId,
        appSlug: app.slug,
        action: 'app_database_remove',
        actorUserId: app.actorUserId,
        result: 'success',
        metadata: { database: names.database, kind, trigger },
      });
    } catch (err) {
      this.deps.audit.log({
        appId: app.appId,
        appSlug: app.slug,
        action: 'app_database_remove',
        actorUserId: app.actorUserId,
        result: 'fail',
        errorMessage: err instanceof Error ? err.message : String(err),
        metadata: { database: names.database, kind, trigger },
      });
      throw err;
    }
  }

  /**
   * The Repository channel's database, on uninstall: the database only — the
   * credential it was created with is the Play's own, and it stays.
   */
  private async removeRepositoryDatabase(app: { appId: bigint; slug: string; actorUserId: string }, name: string): Promise<void> {
    const metadata = { database: name, kind: 'play_server', channel: 'repository', trigger: 'uninstall' };
    try {
      await this.deps.provisioner.dropDatabase(name);
    } catch (err) {
      this.deps.audit.log({
        appId: app.appId,
        appSlug: app.slug,
        action: 'app_database_remove',
        actorUserId: app.actorUserId,
        result: 'fail',
        errorMessage: err instanceof Error ? err.message : String(err),
        metadata,
      });
      throw err;
    }
    this.deps.audit.log({
      appId: app.appId,
      appSlug: app.slug,
      action: 'app_database_remove',
      actorUserId: app.actorUserId,
      result: 'success',
      metadata,
    });
  }

  /** A container database of the app, removed with its volume and record — the same removal as the card's. */
  private async removeContainer(
    app: { appId: bigint; slug: string; actorUserId: string },
    container: { id: bigint; serviceId: bigint; databaseName: string; containerRef: string | null; volumeName: string; appId: bigint | null },
  ): Promise<void> {
    const metadata = { database: container.databaseName, kind: 'container', trigger: 'uninstall', databaseServiceId: container.id.toString() };
    try {
      if (!this.deps.dockerRunner) throw new Error('the app-database service has no docker runner');
      await removeManagedDatabase(this.deps.prisma, this.deps.dockerRunner, container, 'delete');
    } catch (err) {
      this.deps.audit.log({
        appId: app.appId,
        appSlug: app.slug,
        action: 'app_database_remove',
        actorUserId: app.actorUserId,
        result: 'fail',
        errorMessage: err instanceof Error ? err.message : String(err),
        metadata,
      });
      throw err;
    }
    this.deps.audit.log({
      appId: app.appId,
      appSlug: app.slug,
      action: 'app_database_remove',
      actorUserId: app.actorUserId,
      result: 'success',
      metadata: { ...metadata, containerRef: container.containerRef, volumeName: container.volumeName },
    });
  }
}

/**
 * BR-bgr-27: the dump before the uninstall's removal failed. Nothing was
 * removed; `dumpCause` says why (disk full, server unreachable, …).
 */
export class DatabaseDumpFailedError extends Error {
  constructor(
    readonly dumpCause: DumpCause,
    readonly database: string,
    detail: string,
  ) {
    super(`the dump of ${database} failed (${dumpCause}), so nothing was removed: ${detail}`);
    this.name = 'DatabaseDumpFailedError';
  }
}

/** The files of an installed build the card reads: schema, `.env.example` and the live `.env`. */
async function readInstalledFiles(installDir: string, envWriter?: EnvWriter, runtime?: import('../app-runtime/client.js').AppRuntimeClient): Promise<{ schema: string | null; envExample: string | null; env: Record<string, string> }> {
  const read = async (path: string) => {
    if (!runtime) return readFile(path, 'utf8').catch(() => null);
    const scope = await runtime.scope(path);
    return await runtime.file(scope.app, 'exists', scope.path) ? runtime.file<string>(scope.app, 'read', scope.path) : null;
  };
  const [schema, envExample, env] = await Promise.all([
    read(join(installDir, 'prisma', 'schema.prisma')),
    read(join(installDir, '.env.example')),
    readEnvFile(join(installDir, '.env'), envWriter).catch(() => null),
  ]);
  return { schema, envExample, env: env?.values ?? {} };
}

async function migrationsPresent(installDir: string, runtime?: import('../app-runtime/client.js').AppRuntimeClient): Promise<boolean> {
  if (runtime) {
    const { app } = await runtime.scope(installDir);
    return await runtime.file<boolean>(app, 'exists', 'prisma/migrations') && (await runtime.file<string[]>(app, 'list', 'prisma/migrations')).length > 0;
  }
  try {
    return readdirSync(join(installDir, 'prisma', 'migrations'), { withFileTypes: true }).some((entry) => entry.isDirectory());
  } catch {
    return false;
  }
}

/** A SQLite (or other file) database: nothing for a database server to hold. */
function isFileDatabase(requirement: DatabaseRequirement, envUrl: string): boolean {
  if (/^(file|sqlite):/i.test(envUrl.trim())) return true;
  return requirement.source === 'prisma_schema' && !requirement.needed;
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: unknown })?.code === 'P2002';
}
