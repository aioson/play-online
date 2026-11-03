'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { ServerRowViewModel, ServerSignalView } from '../../../lib/db-server-actions.js';
import { Button } from '../../ui/button.js';
import { serverName } from './server-labels.js';

// bancos-gerenciados (CAP-bgr-sinais, BR-bgr-16, AC-bgr-25) — "Pede atenção":
// a server down (with the apps left without their database, "Reiniciar" and
// "Ver log"), a Redis at 90 % of its cap ("Ver as chaves da fila", "Detalhes
// do servidor"), a data disk at 85 %. No signal, no block.

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function signalText(signal: ServerSignalView, row: Pick<ServerRowViewModel, 'key' | 'engine' | 'packageEngine'> | undefined, t: Translate): { title: string; text: string } {
  const name = row ? serverName(row, t) : signal.target;
  if (signal.kind === 'server_down') {
    return { title: t('attention.downTitle', { name }), text: signal.apps?.length ? t('attention.downApps', { count: signal.apps.length, apps: signal.apps.join(', ') }) : t('attention.downNoApps') };
  }
  if (signal.kind === 'redis_near_cap') {
    return { title: t('attention.nearCapTitle', { name, percent: signal.percent ?? 0 }), text: signal.target === 'redis-queue' ? t('attention.nearCapQueue') : t('attention.nearCapCache') };
  }
  return { title: t('attention.diskTitle', { name, percent: signal.percent ?? 0 }), text: t('attention.diskText') };
}

export function ServerAttention({
  signals,
  rows,
  onRestart,
  onLogs,
  onDetail,
}: {
  signals: ServerSignalView[];
  rows: ServerRowViewModel[];
  onRestart: (key: ServerSignalView['target']) => void;
  onLogs: (key: ServerSignalView['target']) => void;
  onDetail: (key: ServerSignalView['target']) => void;
}) {
  const t = useTranslations('services.servers');
  if (signals.length === 0) return null;
  const down = signals.some((signal) => signal.kind === 'server_down');
  return (
    <section
      className="rounded-md border border-warning/45 bg-card"
      aria-label={t('attention.label')}
      data-server-attention={signals.length}
      {...(down ? { role: 'alert', 'data-state': 'error' } : {})}
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-2.5">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-warning">{t('attention.title')}</p>
        <span className="text-xs text-muted">{t('attention.count', { count: signals.length })}</span>
      </div>
      <ul className="flex flex-col">
        {signals.map((signal) => {
          const copy = signalText(signal, rows.find((row) => row.key === signal.target), t);
          return (
            <li key={`${signal.kind}-${signal.target}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0" data-signal={signal.kind} data-signal-target={signal.target}>
              <span className="flex min-w-0 flex-col">
                <b className="text-sm">{copy.title}</b>
                <span className="text-xs text-secondary">{copy.text}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {signal.actions.includes('restart') && (
                  <Button size="sm" onClick={() => onRestart(signal.target)} className="max-[899px]:min-h-11" data-signal-action="restart">
                    {t('actions.restart')}
                  </Button>
                )}
                {signal.actions.includes('logs') && (
                  <Button size="sm" variant="secondary" onClick={() => onLogs(signal.target)} className="max-[899px]:min-h-11" data-signal-action="logs">
                    {t('actions.logs')}
                  </Button>
                )}
                {signal.actions.includes('queue_keys') && (
                  <Link href="/workbench/redis?server=queue" className="inline-flex h-8 items-center rounded-sm border border-border-strong bg-card px-3 text-xs font-semibold hover:bg-card-hover max-[899px]:h-11" data-signal-action="queue_keys">
                    {t('actions.queueKeys')}
                  </Link>
                )}
                {signal.actions.includes('detail') && (
                  <Button size="sm" variant="ghost" onClick={() => onDetail(signal.target)} className="max-[899px]:min-h-11" data-signal-action="detail">
                    {t('actions.serverDetail')}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
