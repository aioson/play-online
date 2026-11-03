'use client';

import { useId } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, ChevronRight, Layers, Lock, LockOpen, Server, Trash2 } from 'lucide-react';

import type { RedisMetricsView, RedisOverviewView, RedisServer } from '../../../lib/redis-workbench-actions.js';
import { Button } from '../../ui/button.js';
import { TAB_CLASS, TAB_LIST_CLASS, Tab, TabList, TabPanel } from '../../ui/tabs.js';
import { ToastProvider } from '../../ui/toast.js';
import { formatSize } from '../services/server-labels.js';
import { ReauthDialog } from './ReauthDialog.js';
import { RedisConsole } from './RedisConsole.js';
import { RedisFlushDialog } from './RedisFlushDialog.js';
import { RedisKeyList } from './RedisKeyList.js';
import { RedisDeleteDialog, RedisTtlDialog, RedisValuePanel } from './RedisValuePanel.js';
import { useRedisWorkbench, type RedisWorkbenchState } from './useRedisWorkbench.js';
import { remainingLabel, remainingPercent, SEAL_PROTECTED_CLASS, SEAL_UNLOCKED_CLASS } from './WriteSeal.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32 to AC-bgr-35,
// RULE-bgr-14) — Dados › Redis, like the approved prototype: the Cache and
// Fila tabs, the app's prefix, the metrics in the owner's words, the seal of
// this prefix on this server, the keys beside the value, the administrator's
// "esvaziar" bar and the console. Without Redis, the empty state names the
// reason and the way (Serviços on a VPS; none on the image).

type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface RedisWorkbenchProps {
  overview: RedisOverviewView;
  server: RedisServer;
  prefix: string | null;
  /** The core did not answer: say so, never "no Redis". */
  unavailable?: boolean;
}

/** Why there is nothing to browse, if so (AC-bgr-35). */
export function redisEmptyReason(overview: RedisOverviewView): 'vps' | 'legacy' | 'image' | 'no_apps' | null {
  if (!overview.servers.some((row) => row.installed)) return overview.form === 'vps' ? 'vps' : overview.form === 'legacy_vps' ? 'legacy' : 'image';
  return overview.prefixes.length === 0 ? 'no_apps' : null;
}

/** Hits over reads, rounded; `null` before the first read. */
export function hitRate(metrics: Pick<RedisMetricsView, 'hits' | 'misses'>): number | null {
  const hits = metrics.hits ?? 0;
  const reads = hits + (metrics.misses ?? 0);
  return reads === 0 ? null : Math.round((hits / reads) * 100);
}

export function RedisWorkbenchShell(props: RedisWorkbenchProps) {
  return (
    <ToastProvider>
      <RedisWorkbench {...props} />
    </ToastProvider>
  );
}

function Header() {
  const t = useTranslations('workbench.redis');
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 max-w-[76ch] flex-col gap-2">
        <nav aria-label={t('breadcrumb')} className="flex items-center gap-1 text-xs text-muted">
          <Link href="/workbench" className="hover:text-fg max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center">
            {t('breadcrumb')}
          </Link>
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
          <span>{t('title')}</span>
        </nav>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-[13px] text-muted">{t('subtitle')}</p>
      </div>
      <Link href="/services" className="inline-flex h-9 items-center gap-2 rounded-sm border border-border-strong bg-card px-4 text-sm font-semibold hover:bg-card-hover max-[899px]:h-11">
        <Server className="h-4 w-4" aria-hidden="true" />
        {t('services')}
      </Link>
    </header>
  );
}

export function RedisEmptyState({ reason, server }: { reason: 'vps' | 'legacy' | 'image' | 'no_apps' | 'server'; server?: string }) {
  const t = useTranslations('workbench.redis.empty') as unknown as Translate;
  const title = reason === 'server' ? t('serverTitle', { server: server ?? '' }) : t(`${reason === 'no_apps' ? 'noApps' : reason}Title`);
  const body = reason === 'server' ? t('serverBody') : t(`${reason === 'no_apps' ? 'noApps' : reason}Body`);
  const withPath = reason === 'vps' || reason === 'server';
  return (
    <div className="rounded-md border border-border bg-card p-6" data-state="empty" data-redis-empty={reason}>
      <p className="flex items-center gap-2 text-base font-semibold">
        <Layers className="h-4 w-4 text-primary-ink" aria-hidden="true" />
        {title}
      </p>
      <p className="mt-2 max-w-[68ch] text-sm text-secondary">{body}</p>
      {withPath && (
        <Link href="/services" className="mt-4 inline-flex h-9 items-center gap-2 rounded-sm border border-border-strong bg-card px-4 text-sm font-semibold hover:bg-card-hover max-[899px]:h-11" data-redis-action="services">
          <Server className="h-4 w-4" aria-hidden="true" />
          {t('vpsCta')}
        </Link>
      )}
    </div>
  );
}

function RedisWorkbench({ overview, server: initialServer, prefix: initialPrefix, unavailable = false }: RedisWorkbenchProps) {
  const t = useTranslations('workbench.redis') as unknown as Translate;
  if (unavailable) {
    return (
      <div className="flex min-w-0 flex-col gap-4" data-redis-workbench>
        <Header />
        <p className="text-sm text-danger" role="alert" data-redis-unavailable>
          {t('unavailable')}
        </p>
      </div>
    );
  }
  const reason = redisEmptyReason(overview);
  if (reason) {
    return (
      <div className="flex min-w-0 flex-col gap-4" data-redis-workbench>
        <Header />
        <RedisEmptyState reason={reason} />
      </div>
    );
  }
  return <RedisBench overview={overview} server={initialServer} prefix={initialPrefix ?? overview.prefixes[0]!.prefix} t={t} />;
}

function RedisBench({ overview, server, prefix, t }: RedisWorkbenchProps & { prefix: string; t: Translate }) {
  const bench = useRedisWorkbench({ overview, server, prefix });
  const tabs = useId();
  const prefixId = useId();
  const current = bench.prefix ?? prefix;
  const serverLabel = t(`serverNames.${bench.server}`);
  const port = overview.servers.find((row) => row.server === bench.server)?.port ?? null;

  return (
    <div className="flex min-w-0 flex-col gap-4" data-redis-workbench data-redis-server={bench.server} data-redis-prefix={current}>
      <Header />
      <section className="overflow-hidden rounded-md border border-border bg-card">
        <RedisSeal bench={bench} prefix={current} serverLabel={serverLabel} t={t} />
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border px-4 pb-3 pt-3">
          <TabList label={t('serversLabel')} className={TAB_LIST_CLASS}>
            {(['cache', 'queue'] as const).map((name) => (
              <Tab key={name} id={`${tabs}-${name}`} controls={`${tabs}-panel`} selected={bench.server === name} onSelect={() => bench.setServer(name)} className={TAB_CLASS} data-redis-tab={name}>
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {t(`servers.${name}`)}
              </Tab>
            ))}
          </TabList>
          <div className="flex min-w-[200px] flex-col gap-1">
            <label htmlFor={prefixId} className="text-xs font-medium text-secondary">
              {t('prefixLabel')}
            </label>
            <select
              id={prefixId}
              value={current}
              onChange={(e) => bench.setPrefix(e.target.value)}
              className="h-9 rounded border border-border bg-bg px-2 font-mono text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11"
              data-redis-prefix-select
            >
              {overview.prefixes.map((row) => (
                <option key={row.prefix} value={row.prefix}>
                  {row.prefix}
                </option>
              ))}
            </select>
          </div>
        </div>

        <TabPanel id={`${tabs}-panel`} labelledBy={`${tabs}-${bench.server}`}>
          {!bench.installed ? (
            <div className="p-4">
              <RedisEmptyState reason="server" server={t(`servers.${bench.server}`)} />
            </div>
          ) : (
            <>
              <RedisMetricsBar bench={bench} prefix={current} t={t} />
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] border-t border-border max-[899px]:grid-cols-1">
                <RedisKeyList
                  prefix={current}
                  rows={bench.keys.rows}
                  status={bench.keys.status}
                  cursor={bench.keys.cursor}
                  filter={bench.filter}
                  type={bench.type}
                  selected={bench.selected}
                  onFilter={bench.setFilter}
                  onType={bench.setType}
                  onOpen={bench.open}
                  onMore={bench.loadMore}
                />
                <RedisValuePanel
                  detail={bench.detail}
                  serverLabel={serverLabel}
                  port={port}
                  unlocked={bench.unlocked}
                  busy={bench.busy}
                  onEditTtl={() => bench.openDialog('ttl')}
                  onDelete={() => bench.openDialog('delete')}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3" data-redis-flush-bar>
                <Button size="sm" variant="danger" onClick={() => bench.openDialog('flushPrefix')} disabled={!bench.unlocked || bench.busy} className="gap-1.5 max-[899px]:min-h-11" data-redis-action="flush-prefix">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('flush.prefixCta', { prefix: current })}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => bench.openDialog('flushServer')} disabled={!bench.unlocked || bench.busy} className="max-[899px]:min-h-11" data-redis-action="flush-server">
                  {t('flush.serverCta')}
                </Button>
                <span className="text-xs text-muted">{t('flush.bar')}</span>
              </div>
              <RedisConsole prefix={current} lines={bench.lines} onRun={bench.runConsole} />
            </>
          )}
        </TabPanel>
      </section>

      <ReauthDialog
        open={bench.dialog === 'unlock'}
        title={t('seal.dialogTitle', { prefix: current, server: serverLabel })}
        text={t('seal.dialogText')}
        confirmName={current}
        submitLabel={t('seal.submit')}
        mode={bench.reauth.mode}
        busy={bench.busy}
        error={bench.reauth.error}
        onClose={bench.closeDialog}
        onSubmit={({ typedName, secret }) => bench.unlock(typedName, secret)}
      />
      <RedisTtlDialog
        open={bench.dialog === 'ttl'}
        keyName={bench.selected ?? ''}
        ttlMs={bench.detail.data?.ttlMs ?? -1}
        busy={bench.busy}
        error={bench.dialogError}
        onClose={bench.closeDialog}
        onSave={bench.saveTtl}
      />
      <RedisDeleteDialog open={bench.dialog === 'delete'} keyName={bench.selected ?? ''} busy={bench.busy} error={bench.dialogError} onClose={bench.closeDialog} onConfirm={bench.deleteSelected} />
      <RedisFlushDialog
        open={bench.dialog === 'flushPrefix' || bench.dialog === 'flushServer'}
        kind={bench.dialog === 'flushServer' ? 'server' : 'prefix'}
        server={bench.server}
        serverLabel={serverLabel}
        prefix={current}
        counts={{
          keys: bench.metrics.data?.keysPrefix ?? bench.keys.rows.length,
          ...(bench.metrics.data?.jobsWaiting !== undefined ? { waiting: bench.metrics.data.jobsWaiting, failed: bench.metrics.data.jobsFailed ?? 0 } : {}),
        }}
        busy={bench.busy}
        error={bench.dialogError}
        onClose={bench.closeDialog}
        onConfirm={(typed) => bench.flush(bench.dialog === 'flushServer' ? 'server' : 'prefix', typed)}
      />
    </div>
  );
}

function RedisSeal({ bench, prefix, serverLabel, t }: { bench: RedisWorkbenchState; prefix: string; serverLabel: string; t: Translate }) {
  if (bench.sealUntil) {
    const percent = remainingPercent(bench.sealUntil, bench.now);
    return (
      <div className={SEAL_UNLOCKED_CLASS} data-write-seal="unlocked" data-redis-seal={`${bench.server}:${prefix}`}>
        <span className="flex items-center gap-2 text-sm font-semibold text-primary-ink">
          <LockOpen className="h-4 w-4" aria-hidden="true" />
          {t('seal.unlocked')}
        </span>
        <p className="min-w-0 flex-[1_1_280px] text-[13px] text-secondary">{t('seal.unlockedText', { prefix, server: serverLabel })}</p>
        <span className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 font-mono text-xs text-primary-ink" title={t('seal.remaining')}>
            <span className="relative h-[17px] w-[88px]" aria-hidden="true">
              <span className="absolute inset-0 bg-[repeating-linear-gradient(to_bottom,currentColor_0_1px,transparent_1px_4px)] opacity-30" />
              <span
                className="absolute inset-0 bg-[repeating-linear-gradient(to_bottom,currentColor_0_1px,transparent_1px_4px)] transition-[clip-path] duration-1000 ease-linear"
                style={{ clipPath: `inset(0 ${(100 - percent).toFixed(1)}% 0 0)` }}
              />
            </span>
            <span role="timer" aria-live="off" aria-label={t('seal.remaining')} data-write-countdown>
              {remainingLabel(bench.sealUntil, bench.now)}
            </span>
          </span>
          <Button size="sm" variant="secondary" onClick={bench.lock} disabled={bench.busy} className="gap-1.5 max-[899px]:min-h-11" data-redis-action="lock">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('seal.lock')}
          </Button>
        </span>
      </div>
    );
  }
  return (
    <div className={SEAL_PROTECTED_CLASS} data-write-seal="protected" data-redis-seal={`${bench.server}:${prefix}`}>
      <span className="flex items-center gap-2 text-sm font-semibold text-protected">
        <Lock className="h-4 w-4" aria-hidden="true" />
        {t('seal.protected')}
      </span>
      <p className="min-w-0 flex-[1_1_280px] text-[13px] text-secondary">
        {t('seal.protectedText')} <span className="font-mono text-xs">{prefix}</span> {t('seal.onServer', { server: serverLabel })}
      </p>
      <Button size="sm" variant="secondary" onClick={() => bench.openDialog('unlock')} disabled={bench.busy || !bench.installed} className="gap-1.5 max-[899px]:min-h-11" data-redis-action="unlock">
        <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
        {t('seal.unlock')}
      </Button>
    </div>
  );
}

function Metric({ label, value, sub, children }: { label: string; value: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-[150px] flex-[1_1_150px] flex-col gap-1 px-4 py-3">
      <span className="text-xs text-muted">{label}</span>
      <b className="text-lg font-semibold">{value}</b>
      {sub && <span className="text-xs text-secondary">{sub}</span>}
      {children}
    </div>
  );
}

function RedisMetricsBar({ bench, prefix, t }: { bench: RedisWorkbenchState; prefix: string; t: Translate }) {
  const locale = useLocale();
  if (bench.metrics.status === 'loading') return <div className="h-[86px] border-b border-border" aria-busy="true" data-redis-metrics="loading" />;
  if (bench.metrics.status === 'failed' || !bench.metrics.data) {
    return (
      <p className="border-b border-border px-4 py-3 text-sm text-danger" role="alert" data-redis-metrics="failed">
        {t('metrics.unavailable')}
      </p>
    );
  }
  const m = bench.metrics.data;
  const percent = m.memoryMax > 0 ? Math.round((m.memoryUsed / m.memoryMax) * 100) : null;
  const rate = hitRate(m);
  return (
    <>
      <div className="flex flex-wrap divide-x divide-border border-b border-border max-[899px]:divide-x-0" aria-label={t('metrics.label')} data-redis-metrics="ok">
        <Metric
          label={t('metrics.keys')}
          value={m.keysTotal.toLocaleString(locale)}
          sub={m.keysCapped ? t('metrics.keysPrefixCapped', { count: m.keysPrefix, prefix }) : t('metrics.keysPrefix', { count: m.keysPrefix, prefix })}
        />
        <Metric label={t('metrics.memory')} value={m.memoryMax > 0 ? t('metrics.memoryValue', { used: formatSize(m.memoryUsed), max: formatSize(m.memoryMax) }) : t('metrics.memoryNoCap', { used: formatSize(m.memoryUsed) })}>
          {percent !== null && (
            <span className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-subtle" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t('metrics.memoryMeter')} data-redis-memory={percent}>
              <span className={`block h-full ${percent >= 85 ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${Math.min(100, percent)}%` }} />
            </span>
          )}
        </Metric>
        {bench.server === 'queue' ? (
          <Metric label={t('metrics.jobs')} value={t('metrics.jobsWaiting', { count: m.jobsWaiting ?? 0 })} sub={t('metrics.jobsFailed', { count: m.jobsFailed ?? 0 })} />
        ) : (
          <Metric label={t('metrics.hits')} value={rate === null ? '—' : `${rate} %`} sub={rate === null ? t('metrics.hitsNone') : t('metrics.hitsSince')} />
        )}
        <Metric label={t('metrics.cap')} value={<span className="text-base">{t(`metrics.policy.${m.policy}`)}</span>} sub={t(`metrics.persistence.${m.persistence}`)} />
      </div>
      {bench.server === 'queue' && percent !== null && percent >= 85 && (
        <div className="border-b border-border px-4 py-3" data-redis-queue-warning={percent}>
          <div className="rounded-md border border-warning/45 bg-warning/[0.06] px-4 py-3">
            <p className="flex items-start gap-2 text-sm font-semibold">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              {t('metrics.queueWarningTitle', { percent })}
            </p>
            <p className="mt-1 pl-6 text-sm text-secondary">{t('metrics.queueWarningBody')}</p>
          </div>
        </div>
      )}
    </>
  );
}
