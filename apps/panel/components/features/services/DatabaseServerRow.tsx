'use client';

import { useTranslations } from 'next-intl';
import { Download, RotateCw } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import type { ServerRowViewModel } from '../../../lib/db-server-actions.js';
import { Button } from '../../ui/button.js';
import { DEFAULT_PORTS, formatSize, jobRunning, memoryPercent, runningEngineName, serverName } from './server-labels.js';
import { ServerInstallProgress } from './ServerInstallProgress.js';

// bancos-gerenciados (CAP-bgr-servidores, AC-bgr-20, AC-bgr-21, AC-bgr-23) —
// one server in Serviços: name and where it listens, state, the version the
// server reports, its usage (databases and data, or the Redis memory against
// its cap on a 4 px meter), and the action its state allows. An install in
// progress shows its steps under the row.

type Translate = (key: string, values?: Record<string, string | number>) => string;

type Badge = { text: string; tone: 'vivo' | 'perigo' | 'aviso' | 'neutro' | 'produto' };

const BADGE_TONE: Record<Badge['tone'], string> = {
  vivo: 'border-success/40 text-success',
  perigo: 'border-danger/45 text-danger',
  aviso: 'border-warning/45 text-warning',
  neutro: 'border-border-strong text-secondary',
  produto: 'border-product/45 text-product motion-safe:animate-pulse',
};

export function rowBadge(row: ServerRowViewModel, t: Translate): Badge {
  const percent = memoryPercent(row);
  if (row.state === 'installing') return { text: t('state.installing'), tone: 'produto' };
  if (row.state === 'stopped') return { text: t('state.stopped'), tone: 'perigo' };
  if ((row.state === 'running' || row.state === 'panel') && percent !== null && percent >= 90) return { text: t('state.nearCap'), tone: 'aviso' };
  if (row.state === 'running' || row.state === 'panel') return { text: t('state.running'), tone: 'vivo' };
  if (row.state === 'removed') return { text: t('state.removed'), tone: 'neutro' };
  if (row.state === 'not_applicable') return { text: t('state.notApplicable'), tone: 'neutro' };
  return { text: t('state.notInstalled'), tone: 'neutro' };
}

export function rowDetail(row: ServerRowViewModel, t: Translate): string {
  // the panel's own server listens where its engine does: 5432 on a PostgreSQL panel
  const port = row.key === 'panel' && row.engine === 'postgresql' ? 5432 : DEFAULT_PORTS[row.key];
  const listen = `127.0.0.1:${port}`;
  if (row.key === 'panel') return t('detail.panel', { listen });
  if (row.state === 'not_applicable') return t('detail.notApplicable');
  if (row.state === 'not_installed' || row.state === 'removed') return t(`detail.package.${row.key === 'mysql' && row.packageEngine === 'mariadb' ? 'mariadb' : row.key}`);
  if (row.key === 'redis-cache') return t('detail.redisCache', { listen });
  if (row.key === 'redis-queue') return t('detail.redisQueue', { listen });
  return listen;
}

export function rowUsage(row: ServerRowViewModel, t: Translate): string | null {
  if (row.state === 'not_applicable') return t(`usage.${row.reason === 'is_panel' ? 'isPanel' : 'mysqlBesidePanel'}`);
  if (row.state === 'not_installed' && row.key === 'postgresql') return t('usage.postgresqlMissing');
  if (row.state === 'removed') return t('usage.dataKept');
  if (row.state === 'stopped' && row.apps.length > 0) return t('usage.appsWithout', { count: row.apps.length });
  if (row.usage?.databases !== undefined) return t('usage.databases', { count: row.usage.databases, size: formatSize(row.usage.dataBytes ?? 0) });
  return null;
}

export function DatabaseServerRow({ row, busy, onInstall, onRestart, onDetail, onRetry }: { row: ServerRowViewModel; busy: boolean; onInstall: () => void; onRestart: () => void; onDetail: () => void; onRetry: () => void }) {
  const t = useTranslations('services.servers');
  const badge = rowBadge(row, t);
  const percent = memoryPercent(row);
  const usage = rowUsage(row, t);
  return (
    <>
      <div
        role="row"
        className={cn(
          'grid grid-cols-[minmax(0,2fr)_8rem_6rem_minmax(0,2fr)_auto] items-center gap-3 border-b border-border px-4 py-3 text-sm max-[899px]:grid-cols-[minmax(0,1fr)] max-[899px]:gap-1.5',
          row.state === 'stopped' && 'bg-danger/[0.05]',
        )}
        data-server-row={row.key}
        data-server-state={row.state}
      >
        <span role="cell" className="flex min-w-0 flex-col">
          <b className="truncate">{serverName(row, t)}</b>
          <span className="truncate font-mono text-xs text-muted" title={rowDetail(row, t)}>
            {rowDetail(row, t)}
          </span>
        </span>
        <span role="cell">
          <span className={cn('inline-flex rounded-sm border px-2 py-0.5 text-xs', BADGE_TONE[badge.tone])} data-server-badge={badge.tone}>
            {badge.text}
          </span>
        </span>
        <span role="cell" className="font-mono text-xs text-secondary">
          {row.version ?? '—'}
        </span>
        <span role="cell" className="flex min-w-0 flex-col gap-1 text-xs text-secondary">
          {percent !== null ? (
            <>
              <span className="font-mono">{t('usage.memory', { used: Math.round((row.usage?.memoryUsedBytes ?? 0) / 1048576), max: Math.round((row.usage?.maxmemoryBytes ?? 0) / 1048576) })}</span>
              <span
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label={t('usage.memoryLabel')}
                className="relative block h-1 w-full max-w-[12rem] overflow-hidden rounded-full bg-card-hover"
              >
                <i className={cn('absolute inset-y-0 left-0 block', percent >= 85 ? 'bg-warning' : 'bg-product')} style={{ width: `${percent}%` }} />
              </span>
            </>
          ) : usage ? (
            <span>{usage}</span>
          ) : null}
        </span>
        <span role="cell" className="flex flex-wrap justify-end gap-2">
          {row.actions.includes('install') && !jobRunning(row.job) && (
            <Button size="sm" onClick={onInstall} disabled={busy} className="gap-1.5 max-[899px]:min-h-11" data-server-action="install">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t('actions.install')}
            </Button>
          )}
          {row.state === 'stopped' && row.actions.includes('restart') && (
            <Button size="sm" onClick={onRestart} disabled={busy} className="gap-1.5 max-[899px]:min-h-11" data-server-action="restart">
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('actions.restart')}
            </Button>
          )}
          {row.actions.includes('detail') && (
            <Button size="sm" variant="ghost" onClick={onDetail} className="max-[899px]:min-h-11" data-server-action="detail" aria-label={t('actions.detailNamed', { name: serverName(row, t) })}>
              {t('actions.detail')}
            </Button>
          )}
        </span>
      </div>
      {row.job && <ServerInstallProgress job={row.job} engine={runningEngineName(row)} version={row.version} busy={busy} onRetry={onRetry} />}
    </>
  );
}
