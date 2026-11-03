import type { ServerRowKey, ServerRowView } from './server-status.js';

// bancos-gerenciados (CAP-bgr-sinais, BR-bgr-16, AC-bgr-25) — what makes
// Serviços open with "Pede atenção":
//
// - a server the Play installed is down: the apps bound to it are without
//   their database ("Reiniciar", "Ver log");
// - a Redis at 90 % of its cap or more ("Ver as chaves da fila" for the queue,
//   "Detalhes do servidor");
// - the disk of a server's data folder at 85 % or more.
//
// No signal, no block.

export type SignalKind = 'server_down' | 'redis_near_cap' | 'disk_full';
export type SignalAction = 'restart' | 'logs' | 'queue_keys' | 'detail';

export interface ServerSignal {
  kind: SignalKind;
  target: ServerRowKey;
  apps?: string[];
  percent?: number;
  actions: SignalAction[];
}

export const REDIS_NEAR_CAP_PERCENT = 90;
export const DISK_FULL_PERCENT = 85;

export function serverSignals(rows: readonly ServerRowView[]): ServerSignal[] {
  const signals: ServerSignal[] = [];
  for (const row of rows) {
    if (row.state === 'stopped') signals.push({ kind: 'server_down', target: row.key, apps: row.apps, actions: ['restart', 'logs'] });
    const used = row.usage?.memoryUsedBytes;
    const max = row.usage?.maxmemoryBytes;
    if (row.state === 'running' && used !== undefined && max) {
      const percent = Math.round((used / max) * 100);
      if (percent >= REDIS_NEAR_CAP_PERCENT) {
        signals.push({ kind: 'redis_near_cap', target: row.key, percent, actions: row.key === 'redis-queue' ? ['queue_keys', 'detail'] : ['detail'] });
      }
    }
    const disk = row.usage?.diskPercent;
    if (disk !== undefined && disk >= DISK_FULL_PERCENT) signals.push({ kind: 'disk_full', target: row.key, percent: disk, actions: ['detail'] });
  }
  return signals;
}
