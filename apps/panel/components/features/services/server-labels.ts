import type { JobViewModel, ServerRowViewModel } from '../../../lib/db-server-actions.js';

// bancos-gerenciados (CAP-bgr-servidores) — how Serviços names a server and
// sizes its usage, shared by the row, the drawer and the dialogs.

type Translate = (key: string, values?: Record<string, string | number>) => string;

const ENGINE: Record<ServerRowViewModel['engine'], string> = { mariadb: 'MariaDB', mysql: 'MySQL', postgresql: 'PostgreSQL', redis: 'Redis' };

export function engineName(engine: ServerRowViewModel['engine']): string {
  return ENGINE[engine];
}

/** The engine the server really runs: the MySQL row on Debian 12 runs MariaDB (BR-bgr-07). */
export function runningEngineName(row: Pick<ServerRowViewModel, 'engine' | 'packageEngine'>): string {
  return row.packageEngine === 'mariadb' ? ENGINE.mariadb : ENGINE[row.engine];
}

/** "MariaDB · servidor do Play", "Redis · fila", "MySQL (MariaDB desta distribuição)". */
export function serverName(row: Pick<ServerRowViewModel, 'key' | 'engine' | 'packageEngine'>, t: Translate): string {
  if (row.key === 'panel') return t('names.panel', { engine: engineName(row.engine) });
  if (row.key === 'redis-cache') return t('names.redisCache');
  if (row.key === 'redis-queue') return t('names.redisQueue');
  if (row.key === 'mysql' && row.packageEngine === 'mariadb') return t('names.mysqlAsMariadb');
  return engineName(row.engine);
}

export const DEFAULT_PORTS: Record<ServerRowViewModel['key'], number> = { panel: 3306, postgresql: 5432, mysql: 3306, 'redis-cache': 6379, 'redis-queue': 6380 };

export function formatSize(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1).replace('.', ',')} GB`;
}

/** The share of the Redis cap in use, 0–100; `null` without a cap. */
export function memoryPercent(row: Pick<ServerRowViewModel, 'usage'>): number | null {
  const used = row.usage?.memoryUsedBytes;
  const max = row.usage?.maxmemoryBytes;
  return used !== undefined && max ? Math.min(100, Math.round((used / max) * 100)) : null;
}

/** A job that still runs (the row follows it). */
export function jobRunning(job: JobViewModel | null): boolean {
  return Boolean(job && (job.state === 'requested' || job.state === 'apt_wait' || job.state === 'running'));
}
