import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';

import type { AppProcessEngine, EngineAppState } from '../lifecycle/ports.js';
import { isSecretKey, readEnvFile } from '../lifecycle/runners/env-reader.js';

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

export interface ApiDataItem {
  kind: 'postgresql' | 'mysql' | 'redis' | 'sqlite' | 'folder';
  name: string;
  app_id: string | null;
}

export interface AppDataRecord {
  sqlite: string | null;
  folders: string[];
}

export interface AppsViewDeps {
  prisma: PrismaClient;
  engine: AppProcessEngine;
  installRoot: string;
  stateDir: string;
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
  appDatabase: { select: { engine: true, databaseName: true } },
  appRedis: { select: { id: true } },
} as const;

export class AppsView {
  constructor(private readonly deps: AppsViewDeps) {}

  async list(): Promise<ApiApp[]> {
    const apps = await this.deps.prisma.app.findMany({ select: APP_SELECT, orderBy: { installedAt: 'asc' } });
    return Promise.all(apps.map((app) => this.toApi(app)));
  }

  async get(id: string): Promise<ApiApp> {
    return this.toApi(await this.find(id));
  }

  async action(id: string, action: 'start' | 'stop' | 'restart', clearCrash?: (slug: string) => Promise<void>): Promise<ApiAppState> {
    const app = await this.find(id);
    if (action === 'stop') {
      await this.deps.engine.stop(app.slug);
      await this.deps.prisma.app.update({ where: { id: app.id }, data: { status: 'stopped' } });
    } else {
      await clearCrash?.(app.slug);
      if (action === 'start') await this.deps.engine.resume(app.slug);
      else await this.deps.engine.restart(app.slug);
      await this.deps.prisma.app.update({ where: { id: app.id }, data: { status: 'running', lastStartedAt: new Date() } });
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
    const items: ApiDataItem[] = [];
    for (const app of apps) {
      if (app.appDatabase) items.push({ kind: dbKind(app.appDatabase.engine), name: app.appDatabase.databaseName, app_id: app.slug });
      if (app.appRedis) items.push({ kind: 'redis', name: app.slug, app_id: app.slug });
      const data = await readAppData(this.deps.stateDir, app.slug);
      if (data.sqlite) items.push({ kind: 'sqlite', name: data.sqlite, app_id: app.slug });
      for (const folder of data.folders) items.push({ kind: 'folder', name: folder, app_id: app.slug });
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
      state = live === 'missing' ? (app.status === 'error' ? 'crashed' : 'stopped') : toApiState(live);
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
    return { sqlite: typeof parsed.sqlite === 'string' ? parsed.sqlite : null, folders: Array.isArray(parsed.folders) ? parsed.folders.filter((f) => typeof f === 'string') : [] };
  } catch {
    return { sqlite: null, folders: [] };
  }
}
