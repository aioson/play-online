'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { RunFilters, RunsSummary } from '../../../lib/background-actions.js';
import { hasActiveFilters } from '../../../lib/background-view.js';
import { AttentionBlock, type AttentionHandlers } from './AttentionBlock.js';
import { BackgroundState, type BackgroundStateKind } from './BackgroundStates.js';

// play-vivo Phase 2 (CAP-pv-runs-screen, AC-pv-20) — the four blocks under the
// clock staff: "Needs you" dominant, then Heartbeat, App schedules and
// Queues, each leading to the screen it summarizes. The three small blocks
// read `backgroundRuns.summary` (IF-pv-06), whose `heartbeat`, `schedules`
// and `queues` parts are open records: a part the core does not fill shows
// "no reading" instead of a made-up zero.

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type HeartbeatBlockState = 'beating' | 'late' | 'stopped' | 'unknown';

export interface SummaryBlocksView {
  heartbeat: { state: HeartbeatBlockState; missedLast24h: number | null; href: string };
  schedules: { schedules: number | null; apps: number | null; nextHourRuns: number | null; href: string };
  queues: { queues: number | null; waiting: number | null; stopped: number | null; href: string };
}

function count(part: Record<string, unknown> | undefined, key: string): number | null {
  const value = part?.[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

const HEARTBEAT_STATES = new Set<string>(['beating', 'late', 'stopped']);

/** What the three small blocks show, from the summary parts the core filled. */
export function summaryBlocks(summary: RunsSummary | undefined): SummaryBlocksView {
  const state = summary?.heartbeat?.state;
  return {
    heartbeat: {
      state: typeof state === 'string' && HEARTBEAT_STATES.has(state) ? (state as HeartbeatBlockState) : 'unknown',
      missedLast24h: count(summary?.heartbeat, 'missedLast24h'),
      href: '/heartbeat',
    },
    schedules: {
      schedules: count(summary?.schedules, 'schedules'),
      apps: count(summary?.schedules, 'apps'),
      nextHourRuns: count(summary?.schedules, 'nextHourRuns'),
      href: '/apps',
    },
    queues: {
      queues: count(summary?.queues, 'queues'),
      waiting: count(summary?.queues, 'waiting'),
      stopped: count(summary?.queues, 'stopped'),
      href: '/apps',
    },
  };
}

export type RunsListLoad = 'loading' | 'error' | 'ready';

/**
 * Which state the run list shows (AC-pv-42): loading, a read error with "Try
 * again", no runs at all, no runs for these filters, or the list itself.
 */
export function runsListState(load: RunsListLoad, total: number, filters: RunFilters): BackgroundStateKind | 'list' {
  if (load === 'loading') return 'loading';
  if (load === 'error') return 'error';
  if (total > 0) return 'list';
  return hasActiveFilters(filters) ? 'no_results' : 'empty';
}

const HEARTBEAT_TONE: Record<HeartbeatBlockState, string> = {
  beating: 'text-success',
  late: 'text-warning',
  stopped: 'text-danger',
  unknown: 'text-muted',
};

const BLOCK_CLASS =
  'flex min-h-11 flex-col gap-1 rounded-md border border-border bg-card p-4 text-fg no-underline hover:border-border-hover hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus';

function Block({ id, href, eyebrow, value, sub }: { id: string; href: string; eyebrow: string; value: ReactNode; sub: string }) {
  return (
    <Link href={href} className={BLOCK_CLASS} data-block={id}>
      <span className="font-mono text-xs uppercase tracking-wider text-muted">{eyebrow}</span>
      <span className="text-2xl font-semibold">{value}</span>
      <span className="text-sm text-secondary">{sub}</span>
    </Link>
  );
}

export interface RunsSummaryBlocksProps {
  summary: RunsSummary | undefined;
  /** The last summary read failed; with no summary yet the blocks show the error. */
  error?: string;
  onRetry?: () => void;
  attentionHandlers?: AttentionHandlers;
  attentionPendingKey?: string | null;
  attentionNotice?: { tone: 'ok' | 'error'; text: string } | null;
}

export function RunsSummaryBlocks({
  summary,
  error,
  onRetry,
  attentionHandlers,
  attentionPendingKey,
  attentionNotice,
}: RunsSummaryBlocksProps) {
  const t = useTranslations('background.runs.blocks') as Translate;

  if (!summary) {
    return error ? (
      <BackgroundState kind="error" detail={error} onRetry={onRetry} />
    ) : (
      <BackgroundState kind="loading" />
    );
  }

  const view = summaryBlocks(summary);
  const unavailable = t('unavailable');
  const number = (value: number | null) => (value === null ? '—' : value);

  const schedulesSub =
    view.schedules.schedules === 0
      ? t('schedules.none')
      : view.schedules.nextHourRuns === null
        ? unavailable
        : t('schedules.nextHour', { count: view.schedules.nextHourRuns });
  const queuesSub =
    view.queues.queues === null
      ? unavailable
      : view.queues.queues === 0
        ? t('queues.none')
        : view.queues.stopped
          ? t('queues.stopped', { count: view.queues.stopped })
          : t('queues.declared', { count: view.queues.queues });

  return (
    <section
      aria-label={t('label')}
      data-testid="runs-summary-blocks"
      className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]"
    >
      <AttentionBlock
        className="md:col-span-3 xl:col-span-1"
        items={summary.attention}
        handlers={attentionHandlers}
        pendingKey={attentionPendingKey}
        notice={attentionNotice}
      />
      <Block
        id="heartbeat"
        href={view.heartbeat.href}
        eyebrow={t('heartbeat.eyebrow')}
        value={<span className={HEARTBEAT_TONE[view.heartbeat.state]}>{t(`heartbeat.state.${view.heartbeat.state}`)}</span>}
        sub={view.heartbeat.missedLast24h === null ? unavailable : t('heartbeat.missed', { count: view.heartbeat.missedLast24h })}
      />
      <Block
        id="schedules"
        href={view.schedules.href}
        eyebrow={t('schedules.eyebrow')}
        value={
          <>
            {number(view.schedules.schedules)}{' '}
            <span className="text-sm font-normal text-secondary">{t('schedules.count', { apps: number(view.schedules.apps) })}</span>
          </>
        }
        sub={schedulesSub}
      />
      <Block
        id="queues"
        href={view.queues.href}
        eyebrow={t('queues.eyebrow')}
        value={
          <>
            {number(view.queues.waiting)} <span className="text-sm font-normal text-secondary">{t('queues.waiting')}</span>
          </>
        }
        sub={queuesSub}
      />
    </section>
  );
}
