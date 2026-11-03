import type { PrismaClient } from '@prisma/client';

import type { PlayDatabaseTarget, PlayServerEngine } from '../app-database/server-provisioner.js';
import { repositoryDatabaseOf } from '../app-database/unrecorded-database.js';
import type { ServerAdminClient } from '../db-servers/admin-client.js';
import { isSystemDatabase, type SystemObjects } from './system-objects.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, RULE-bgr-02, RULE-bgr-18, F7, F11,
// AC-bgr-01, AC-bgr-47) — the databases the Play knows, grouped by where they
// live. Only these open in the workbench:
//
// - an app's database the Play created on its own server (`app_databases`,
//   kind `play_server`), and the `app_<slug>` the Repository channel created;
// - a database in a container created before the database servers existed
//   (`database_services`) — listed, openable, never created anew;
// - an external connection the Play registered for an app through its
//   connection test (`app_databases`, kind `external`).
//
// A `DATABASE_URL` the Play never registered does not appear: the app card
// offers to register it. The system's databases never appear (RULE-bgr-01).
//
// Keys: `app:<slug>` for an app's recorded or Repository database (an app has
// at most one, RULE-bgr-16), `container:<id>` for a container database.

export type DatabaseOrigin = 'play_server' | 'managed_server' | 'container' | 'external';
export type WorkbenchEngine = 'mysql' | 'mariadb' | 'postgresql';

/** How the resolver reaches the database. Never leaves the core. */
export type CatalogRef =
  | {
      kind: 'app_record';
      appId: bigint;
      slug: string;
      installDir: string;
      record: { kind: 'play_server' | 'installed_server' | 'external'; databaseName: string; username: string; host: string; port: number };
    }
  | { kind: 'repository'; appId: bigint; slug: string; databaseName: string }
  | { kind: 'container'; databaseServiceId: bigint; appId: bigint | null };

export interface CatalogDatabase {
  key: string;
  name: string;
  origin: DatabaseOrigin;
  engine: WorkbenchEngine;
  appSlug: string | null;
  appId: bigint | null;
  /** The host of an external connection — never a URL. */
  host?: string;
  ref: CatalogRef;
}

export interface CatalogOrigin {
  kind: DatabaseOrigin;
  engine?: WorkbenchEngine;
  version?: string;
  host?: string;
  port?: number;
  databases: CatalogDatabase[];
}

export interface WorkbenchCatalog {
  origins: CatalogOrigin[];
  /** The system databases hidden on this install, for the tree's footer. */
  hiddenSystem: string[];
}

export interface DatabaseCatalogDeps {
  prisma: Pick<PrismaClient, 'app' | 'appDatabase' | 'databaseService'>;
  playTarget: () => PlayDatabaseTarget | null;
  playEngine: () => Promise<PlayServerEngine>;
  /** The Play's own server, to read its version. */
  playAdmin: () => ServerAdminClient;
  system: SystemObjects;
}

const ENGINES = new Set<WorkbenchEngine>(['mysql', 'mariadb', 'postgresql']);

export class DatabaseCatalog {
  constructor(private readonly deps: DatabaseCatalogDeps) {}

  async list(): Promise<WorkbenchCatalog> {
    const playEngine = await this.deps.playEngine();
    const target = this.deps.playTarget();
    const [version, records, repositoryApps, containers] = await Promise.all([
      this.playVersion(playEngine).catch(() => undefined),
      this.deps.prisma.appDatabase.findMany({
        select: { appId: true, kind: true, engine: true, databaseName: true, username: true, host: true, port: true, app: { select: { slug: true, installDir: true } } },
        orderBy: { databaseName: 'asc' },
      }),
      this.repositoryApps(),
      this.deps.prisma.databaseService.findMany({
        select: { id: true, engine: true, databaseName: true, appId: true, app: { select: { slug: true } } },
        orderBy: { databaseName: 'asc' },
      }),
    ]);

    const recorded = new Set(records.map((row) => row.appId));
    const play: CatalogDatabase[] = [];
    const external: CatalogDatabase[] = [];
    // bancos-gerenciados (CAP-bgr-assistente-instala): the databases on a
    // server the Play installed, one origin per engine (port).
    const managed = new Map<string, { engine: WorkbenchEngine; port: number; databases: CatalogDatabase[] }>();
    for (const row of records) {
      const entry = recordEntry(row, playEngine);
      if (!entry || isSystemDatabase(this.deps.system, entry.name)) continue;
      if (entry.origin === 'managed_server') {
        const group = managed.get(`${entry.engine}:${row.port}`) ?? { engine: entry.engine, port: row.port, databases: [] };
        group.databases.push(entry);
        managed.set(`${entry.engine}:${row.port}`, group);
        continue;
      }
      (entry.origin === 'external' ? external : play).push(entry);
    }
    for (const app of repositoryApps) {
      if (recorded.has(app.id)) continue;
      const name = repositoryDatabaseOf(app, target?.database ?? null);
      if (!name || isSystemDatabase(this.deps.system, name)) continue;
      play.push(repositoryEntry(app, name, playEngine));
    }
    const legacy = containers
      .map((row) => containerEntry(row))
      .filter((entry) => !isSystemDatabase(this.deps.system, entry.name));

    const origins: CatalogOrigin[] = [];
    origins.push({
      kind: 'play_server',
      engine: playEngine,
      ...(version ? { version } : {}),
      ...(target ? { host: target.host, port: target.port } : {}),
      databases: play.sort(byName),
    });
    for (const group of managed.values()) {
      origins.push({ kind: 'managed_server', engine: group.engine, host: '127.0.0.1', port: group.port, databases: group.databases.sort(byName) });
    }
    if (legacy.length > 0) origins.push({ kind: 'container', databases: legacy });
    if (external.length > 0) origins.push({ kind: 'external', databases: external.sort(byName) });
    return { origins, hiddenSystem: this.deps.system.hidden };
  }

  /** One database by its key, or `null` when the Play does not know it (RULE-bgr-02). */
  async find(key: string): Promise<CatalogDatabase | null> {
    const app = /^app:([a-z0-9][a-z0-9-]{0,63})$/.exec(key);
    if (app) return this.findForApp(app[1]!);
    const container = /^container:(\d{1,19})$/.exec(key);
    if (container) {
      const row = await this.deps.prisma.databaseService.findUnique({
        where: { id: BigInt(container[1]!) },
        select: { id: true, engine: true, databaseName: true, appId: true, app: { select: { slug: true } } },
      });
      if (!row) return null;
      const entry = containerEntry(row);
      return isSystemDatabase(this.deps.system, entry.name) ? null : entry;
    }
    return null;
  }

  private async findForApp(slug: string): Promise<CatalogDatabase | null> {
    const app = await this.deps.prisma.app.findUnique({
      where: { slug },
      select: { id: true, slug: true, installDir: true, installSource: true, manifestSnapshot: true },
    });
    if (!app) return null;
    const playEngine = await this.deps.playEngine();
    const row = await this.deps.prisma.appDatabase.findUnique({
      where: { appId: app.id },
      select: { appId: true, kind: true, engine: true, databaseName: true, username: true, host: true, port: true },
    });
    if (row) {
      const entry = recordEntry({ ...row, app: { slug: app.slug, installDir: app.installDir } }, playEngine);
      return entry && !isSystemDatabase(this.deps.system, entry.name) ? entry : null;
    }
    const name = repositoryDatabaseOf(app, this.deps.playTarget()?.database ?? null);
    if (!name || isSystemDatabase(this.deps.system, name)) return null;
    return repositoryEntry(app, name, playEngine);
  }

  private async repositoryApps() {
    return this.deps.prisma.app.findMany({
      where: { installSource: 'github' },
      select: { id: true, slug: true, installDir: true, installSource: true, manifestSnapshot: true },
    });
  }

  private async playVersion(engine: PlayServerEngine): Promise<string | undefined> {
    const admin = this.deps.playAdmin();
    const rows =
      engine === 'postgresql'
        ? await admin.query<{ version: string }>('SHOW server_version')
        : await admin.query<{ version: string }>('SELECT VERSION() AS version');
    const raw = String(rows[0]?.version ?? Object.values(rows[0] ?? {})[0] ?? '');
    return /\d+\.\d+(\.\d+)?/.exec(raw)?.[0];
  }
}

function recordEntry(
  row: {
    appId: bigint;
    kind: string;
    engine: string;
    databaseName: string;
    username: string;
    host: string;
    port: number;
    app: { slug: string; installDir: string };
  },
  playEngine: PlayServerEngine,
): CatalogDatabase | null {
  if (row.kind !== 'play_server' && row.kind !== 'installed_server' && row.kind !== 'external') return null;
  const engine = toEngine(row.engine) ?? (row.kind === 'play_server' ? playEngine : null);
  if (!engine) return null;
  return {
    key: `app:${row.app.slug}`,
    name: row.databaseName,
    origin: row.kind === 'external' ? 'external' : row.kind === 'installed_server' ? 'managed_server' : 'play_server',
    engine,
    appSlug: row.app.slug,
    appId: row.appId,
    ...(row.kind === 'external' ? { host: row.host } : {}),
    ref: {
      kind: 'app_record',
      appId: row.appId,
      slug: row.app.slug,
      installDir: row.app.installDir,
      record: { kind: row.kind, databaseName: row.databaseName, username: row.username, host: row.host, port: row.port },
    },
  };
}

function repositoryEntry(app: { id: bigint; slug: string }, name: string, engine: PlayServerEngine): CatalogDatabase {
  return {
    key: `app:${app.slug}`,
    name,
    origin: 'play_server',
    engine,
    appSlug: app.slug,
    appId: app.id,
    ref: { kind: 'repository', appId: app.id, slug: app.slug, databaseName: name },
  };
}

function containerEntry(row: { id: bigint; engine: string; databaseName: string; appId: bigint | null; app: { slug: string } | null }): CatalogDatabase {
  return {
    key: `container:${row.id.toString()}`,
    name: row.databaseName,
    origin: 'container',
    engine: toEngine(row.engine) ?? 'mysql',
    appSlug: row.app?.slug ?? null,
    appId: row.appId,
    ref: { kind: 'container', databaseServiceId: row.id, appId: row.appId },
  };
}

function toEngine(engine: string): WorkbenchEngine | null {
  const value = engine === 'postgres' ? 'postgresql' : engine;
  return ENGINES.has(value as WorkbenchEngine) ? (value as WorkbenchEngine) : null;
}

function byName(a: CatalogDatabase, b: CatalogDatabase): number {
  return a.name.localeCompare(b.name);
}
