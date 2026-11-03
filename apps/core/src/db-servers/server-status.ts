import { readFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { dirname } from 'node:path';

import { HELPER_SERVERS, type HelperServer } from './helper-client.js';
import type { InstallForm } from './install-form.js';
import { readSqlUsage, type ServerAccess, type SqlUsage } from './server-access.js';
import type { JobView, ServerJobs } from './server-jobs.js';
import type { ServerRecord, ServerRegistry } from './server-registry.js';
import type { UnitReader } from './systemd.js';

// bancos-gerenciados (CAP-bgr-servidores, AC-bgr-20, AC-bgr-23) — the rows of
// Serviços: the panel's own server (engine, version, app databases and data,
// no stop nor uninstall), PostgreSQL, MySQL, Redis cache and Redis queue —
// each with its state read from systemd without privilege, the version the
// server reports, its usage, the apps bound to it, the job running on it, and
// the actions the install form allows (RULE-bgr-11).

export type ServerRowKey = 'panel' | HelperServer;
export type RowState = 'panel' | 'not_installed' | 'installing' | 'running' | 'stopped' | 'removed' | 'not_applicable';
export type ServerActionKey = 'install' | 'restart' | 'uninstall' | 'logs' | 'detail' | 'change_password' | 'set_maxmemory';
export type RowReason = 'panel_server' | 'panel_mariadb' | 'is_panel' | 'image' | 'legacy_vps' | 'data_kept';
export type PanelEngine = 'mariadb' | 'mysql' | 'postgresql';

export interface ServerUsage {
  databases?: number;
  dataBytes?: number;
  memoryUsedBytes?: number;
  maxmemoryBytes?: number;
  diskPercent?: number;
}

export interface ServerRowView {
  key: ServerRowKey;
  engine: 'mariadb' | 'mysql' | 'postgresql' | 'redis';
  /** For the MySQL row: the engine this distribution installs under that name (BR-bgr-07). */
  packageEngine: 'mysql' | 'mariadb' | null;
  state: RowState;
  version: string | null;
  usage: ServerUsage | null;
  reason: RowReason | null;
  apps: string[];
  job: JobView | null;
  actions: ServerActionKey[];
}

export interface ServerStatusDeps {
  registry: Pick<ServerRegistry, 'list' | 'get' | 'adminCredential'>;
  jobs: Pick<ServerJobs, 'active' | 'latest'>;
  access: ServerAccess;
  unitState: UnitReader;
  installForm: () => InstallForm;
  panelEngine: () => Promise<PanelEngine>;
  panelUsage: () => Promise<SqlUsage | null>;
  linkedApps: (key: HelperServer) => Promise<string[]>;
  distro?: () => string;
  diskPercent?: (dir: string) => Promise<number | null>;
}

/** The distribution's id from /etc/os-release (`ubuntu`, `debian`, …). */
export function readDistro(): string {
  try {
    return /^ID="?([^"\n]+)"?/m.exec(readFileSync('/etc/os-release', 'utf8'))?.[1] ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

/** How full the disk of a folder is, from its nearest readable ancestor. */
export async function diskPercentOf(dir: string): Promise<number | null> {
  for (let path = dir; ; path = dirname(path)) {
    try {
      const stats = await statfs(path);
      return stats.blocks > 0 ? Math.round(((stats.blocks - stats.bfree) / stats.blocks) * 100) : null;
    } catch {
      if (dirname(path) === path) return null;
    }
  }
}

const ENGINE: Record<HelperServer, ServerRowView['engine']> = { postgresql: 'postgresql', mysql: 'mysql', 'redis-cache': 'redis', 'redis-queue': 'redis' };

export class ServerStatusReader {
  constructor(private readonly deps: ServerStatusDeps) {}

  async list(): Promise<ServerRowView[]> {
    const panelEngine = await this.deps.panelEngine();
    const records = new Map((await this.deps.registry.list()).map((record) => [record.key, record]));
    const rows = await Promise.all(HELPER_SERVERS.map((key) => this.helperRow(key, records.get(key) ?? null, panelEngine)));
    return [await this.panelRow(records.get('panel') ?? null, panelEngine), ...rows];
  }

  async row(key: ServerRowKey): Promise<ServerRowView | null> {
    return (await this.list()).find((row) => row.key === key) ?? null;
  }

  private async panelRow(record: ServerRecord | null, engine: PanelEngine): Promise<ServerRowView> {
    const usage = await this.deps.panelUsage().catch(() => null);
    const unit = record?.unit ?? (engine === 'postgresql' ? 'postgresql' : 'mariadb');
    const disk = record?.dataDir ? await this.disk(record.dataDir) : null;
    return {
      key: 'panel',
      engine,
      packageEngine: null,
      state: 'panel',
      version: record?.version ?? null,
      usage: usage ? { ...usage, ...(disk !== null ? { diskPercent: disk } : {}) } : null,
      reason: 'panel_server',
      apps: [],
      job: null,
      actions: (await this.deps.unitState(unit)) === 'unknown' ? ['detail'] : ['detail', 'logs'],
    };
  }

  private async helperRow(key: HelperServer, record: ServerRecord | null, panelEngine: PanelEngine): Promise<ServerRowView> {
    const base: ServerRowView = {
      key,
      engine: ENGINE[key],
      packageEngine: key === 'mysql' ? ((this.deps.distro ?? readDistro)() === 'debian' ? 'mariadb' : 'mysql') : null,
      state: 'not_installed',
      version: null,
      usage: null,
      reason: null,
      apps: [],
      job: null,
      actions: [],
    };
    if (key === 'mysql' && panelEngine !== 'postgresql') return { ...base, state: 'not_applicable', reason: 'panel_mariadb' };
    if (key === 'postgresql' && panelEngine === 'postgresql') return { ...base, state: 'not_applicable', reason: 'is_panel' };

    const [active, latest, apps] = await Promise.all([this.deps.jobs.active(key), this.deps.jobs.latest(key), this.deps.linkedApps(key)]);
    const job = active ?? (latest && (latest.state === 'failed' || latest.state === 'interrupted') ? latest : null);
    const form = this.deps.installForm();
    if (active?.operation === 'install') return { ...base, state: 'installing', job, apps };
    if (!record || record.state === 'removed') {
      const offer: ServerActionKey[] = form === 'vps' ? ['install'] : [];
      return { ...base, state: record ? 'removed' : 'not_installed', reason: form !== 'vps' ? form : record ? 'data_kept' : null, job, actions: offer, apps };
    }
    const unitState = record.unit ? await this.deps.unitState(record.unit) : 'unknown';
    const running = unitState === 'active' || unitState === 'activating';
    const usage = running ? await this.usage(record) : null;
    const disk = record.dataDir ? await this.disk(record.dataDir) : null;
    const actions: ServerActionKey[] = ['detail', 'restart', 'uninstall', 'logs', 'change_password', ...(record.engine === 'redis' ? (['set_maxmemory'] as const) : [])];
    return {
      ...base,
      state: running ? 'running' : 'stopped',
      version: record.version,
      usage: usage || disk !== null ? { ...(usage ?? {}), ...(disk !== null ? { diskPercent: disk } : {}) } : null,
      apps,
      job,
      actions: form === 'vps' ? actions : actions.filter((action) => action === 'detail'),
    };
  }

  private async usage(record: ServerRecord): Promise<ServerUsage | null> {
    const credential = await this.deps.registry.adminCredential(record.key).catch(() => null);
    if (!credential) return null;
    try {
      if (record.engine === 'redis') {
        const redis = await this.deps.access.redis(credential);
        try {
          const memory = await redis.memory();
          return { memoryUsedBytes: memory.usedBytes, maxmemoryBytes: memory.maxBytes };
        } finally {
          await redis.close();
        }
      }
      return await readSqlUsage(this.deps.access, record, credential);
    } catch {
      return null;
    }
  }

  private disk(dir: string): Promise<number | null> {
    return (this.deps.diskPercent ?? diskPercentOf)(dir);
  }
}

