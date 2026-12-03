import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { z } from 'zod';
import type { playDataItemSchema } from '@aioson-play-online/shared';
import type { ContainerDatabase } from '../app-database/container-database.js';
import type { PrismaClient } from '@prisma/client';

import { isSystemDatabase, systemObjectsFor } from '../sql-workbench/system-objects.js';
import type { AppProcessEngine, EngineAppState } from '../lifecycle/ports.js';
import type { AppWorkerControl } from '../lifecycle/restart.js';
import { isSecretKey, readEnvFile } from '../lifecycle/runners/env-reader.js';
import { APP_LABEL, appResourceNames } from '../docker/app-engine.js';
import { APP_WORK_DIR, appDataMounts, dataPath, type AppDataRecord, type AppDataVolumes } from '../docker/data-volumes.js';
import type { OperationStore } from '../operations/operation-store.js';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api, AC-pdvb-22, AC-pdvb-23,
// RULE-pdvb-21) — the apps of the VPS as the Play desktop reads them through
// the tunnel. The state comes from the engine at the moment of the read, never
// from the record: a container killed from outside shows `crashed` or
// `stopped` with nobody acting. The three channels are listed; only the "Do
// Play" ones carry a project key and label.

export type ApiAppState = 'running' | 'stopped' | 'starting' | 'crashed';

export interface ApiApp {
  id: string;
  name: string;
  state: ApiAppState;
  address: { host: string; tls: boolean } | null;
  project_key: string | null;
  project_label: string | null;
  databases: Array<{ kind: string; name: string }>;
  /** Extra to §4: which channel the app came from. */
  origin: 'play' | 'marketplace' | 'github';
}

export type ApiDataItem = z.infer<typeof playDataItemSchema>;

export interface AppsViewDeps {
  databases?: Pick<ContainerDatabase, 'metadata'>;
  playDatabaseUrl?: string;
  workers?: AppWorkerControl;
  prisma: PrismaClient;
  engine: AppProcessEngine;
  installRoot: string;
  stateDir: string;
  volumes?: Pick<AppDataVolumes, 'list'>;
  operations?: Pick<OperationStore, 'runAppAction'>;
}

export class AppNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`no app ${id} on this VPS`);
    this.name = 'AppNotFoundError';
  }
}

const APP_SELECT = {
  id: true,
  slug: true,
  status: true,
  installSource: true,
  projectKey: true,
  projectLabel: true,
  manifestSnapshot: true,
  domains: { where: { removedAt: null }, select: { hostname: true, certStatus: true }, orderBy: { boundAt: 'asc' as const }, take: 1 },
  appDatabase: { select: { kind: true, username: true, engine: true, databaseName: true } },
  appRedis: { select: { id: true } },
} as const;

export class AppsView {
  private readonly system;

  constructor(private readonly deps: AppsViewDeps) {
    this.system = systemObjectsFor({ playDatabaseUrl: deps.playDatabaseUrl ?? null });
  }

  async list(): Promise<ApiApp[]> {
    const apps = await this.deps.prisma.app.findMany({ select: APP_SELECT, orderBy: { installedAt: 'asc' } });
    return Promise.all(apps.map((app) => this.toApi(app)));
  }

  async get(id: string): Promise<ApiApp> {
    return this.toApi(await this.find(id));
  }

  async action(id: string, action: 'start' | 'stop' | 'restart', clearCrash?: (slug: string) => Promise<void>): Promise<ApiAppState> {
    const work = () => this.applyAction(id, action, clearCrash);
    return this.deps.operations ? this.deps.operations.runAppAction(id, work) : work();
  }

  private async applyAction(id: string, action: 'start' | 'stop' | 'restart', clearCrash?: (slug: string) => Promise<void>): Promise<ApiAppState> {
    const app = await this.find(id);
    if (action === 'stop') {
      await this.deps.workers?.stopWorkers(app.slug);
      await this.deps.engine.stop(app.slug);
      await this.deps.prisma.app.update({ where: { id: app.id }, data: { status: 'stopped' } });
      return 'stopped';
    } else {
      await clearCrash?.(app.slug);
      if (action === 'start') await this.deps.engine.resume(app.slug);
      else await this.deps.engine.restart(app.slug);
      await this.deps.prisma.app.update({ where: { id: app.id }, data: { status: 'running', lastStartedAt: new Date() } });
      await this.deps.workers?.startWorkers(app.slug);
    }
    return toApiState(await this.deps.engine.state(app.slug));
  }

  /** The last lines of the app's log, with every secret of its `.env` taken out (RULE-pdvb-03). */
  async log(id: string, lines: number): Promise<string[]> {
    const app = await this.find(id);
    const raw = await this.deps.engine.logs(app.slug, lines);
    const secrets = await this.secretsOf(app.slug);
    return raw.map((line) => secrets.reduce((out, secret) => out.split(secret).join('***'), line));
  }

  async data(): Promise<ApiDataItem[]> {
    const apps = await this.deps.prisma.app.findMany({ select: APP_SELECT, orderBy: { installedAt: 'asc' } });
    const volumes = await this.deps.volumes?.list();
    const items: ApiDataItem[] = [];
    for (const app of apps) {
      const names = appResourceNames(app.slug);
      const owns = (volume: string, legacy = false) => {
        if (!volumes) return true;
        const labels = volumes.get(volume);
        return labels?.[APP_LABEL] === app.slug || (legacy && labels && !labels[APP_LABEL]);
      };
      if (app.appDatabase && (app.installSource !== 'play' || owns(names.databaseVolume))) {
        const db = app.appDatabase;
        const kind = dbKind(db.engine);
        const item: ApiDataItem = { kind, name: db.databaseName, app_id: app.slug, key: 'app:' + app.slug, can_open: false };
        if (db.kind === 'container' && this.deps.databases && (db.engine === 'postgresql' || db.engine === 'mysql')) {
          const meta = await this.deps.databases.metadata({ ...db, engine: db.engine, slug: app.slug, appId: app.id });
          if (meta.state !== 'unreachable') item.state = meta.state;
          if (meta.version) item.engine_version = meta.version;
          item.size_bytes = meta.sizeBytes;
          item.can_open = meta.state === 'running' && !isSystemDatabase(this.system, db.databaseName);
        }
        items.push(item);
      }
      if (app.appRedis && (app.installSource !== 'play' || owns(names.redisVolume))) {
        items.push({ kind: 'redis', name: app.slug, app_id: app.slug });
      }
      const data = await readAppData(this.deps.stateDir, app.slug);
      const legacy = data.legacyFolders ?? data.folders;
      const folders = appDataMounts(app.slug, data).flatMap((mount) => {
        const folder = mount.target.slice(APP_WORK_DIR.length + 1);
        return owns(mount.name, legacy.includes(folder)) ? [folder] : [];
      });
      if (data.sqlite && folders.some((folder) => data.sqlite!.startsWith(`${folder}/`))) {
        items.push({ kind: 'sqlite', name: data.sqlite, app_id: app.slug });
      }
      for (const folder of folders) items.push({ kind: 'folder', name: folder, app_id: app.slug });
    }
    return items;
  }

  private async find(id: string) {
    const app = await this.deps.prisma.app.findUnique({ where: { slug: id }, select: APP_SELECT });
    if (!app) throw new AppNotFoundError(id);
    return app;
  }

  private async toApi(app: Awaited<ReturnType<AppsView['find']>>): Promise<ApiApp> {
    let state: ApiAppState;
    if (app.status === 'installing') state = 'starting';
    else {
      const live = await this.deps.engine.state(app.slug).catch((): EngineAppState => 'stopped');
      if (app.status === 'stopped' && live !== 'running' && live !== 'starting') state = 'stopped';
      else state = live === 'missing' ? (app.status === 'error' ? 'crashed' : 'stopped') : toApiState(live);
    }
    const domain = app.domains[0];
    const data = await readAppData(this.deps.stateDir, app.slug);
    const databases: ApiApp['databases'] = [];
    if (app.appDatabase) databases.push({ kind: dbKind(app.appDatabase.engine), name: app.appDatabase.databaseName });
    if (app.appRedis) databases.push({ kind: 'redis', name: app.slug });
    if (data.sqlite) databases.push({ kind: 'sqlite', name: data.sqlite });
    return {
      id: app.slug,
      name: nameOf(app.manifestSnapshot) ?? app.slug,
      state,
      address: domain ? { host: domain.hostname, tls: domain.certStatus === 'issued' } : null,
      project_key: app.installSource === 'play' ? app.projectKey : null,
      project_label: app.installSource === 'play' ? app.projectLabel : null,
      databases,
      origin: app.installSource,
    };
  }

  private async secretsOf(slug: string): Promise<string[]> {
    const env = await readEnvFile(join(this.deps.installRoot, 'apps', slug, '.env')).catch(() => null);
    if (!env) return [];
    return Object.entries(env.values)
      .filter(([key, value]) => value.length >= 6 && (isSecretKey(key) || /:\/\/[^/]*:[^@]+@/.test(value)))
      .map(([, value]) => value)
      .sort((a, b) => b.length - a.length);
  }
}

export function toApiState(state: EngineAppState): ApiAppState {
  return state === 'missing' ? 'stopped' : state;
}

function dbKind(engine: string): 'postgresql' | 'mysql' {
  return engine === 'mysql' || engine === 'mariadb' ? 'mysql' : 'postgresql';
}

/** The name of the app in its manifest snapshot. */
export function nameOf(snapshot: unknown): string | null {
  const name = (snapshot as { name?: unknown } | null)?.name;
  return typeof name === 'string' ? name : null;
}

export function appDataFile(stateDir: string, slug: string): string {
  return join(stateDir, 'apps', slug, 'data.json');
}

export async function readAppData(stateDir: string, slug: string): Promise<AppDataRecord> {
  try {
    const parsed = JSON.parse(await readFile(appDataFile(stateDir, slug), 'utf8')) as Partial<AppDataRecord>;
    const folders = (values: unknown) => Array.isArray(values)
      ? values.flatMap((value) => typeof value === 'string' ? dataPath(value) ?? [] : [])
      : [];
    return {
      sqlite: typeof parsed.sqlite === 'string' ? dataPath(parsed.sqlite) : null,
      folders: folders(parsed.folders),
      ...(parsed.legacyFolders ? { legacyFolders: folders(parsed.legacyFolders) } : {}),
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    return { sqlite: null, folders: [] };
  }
}
