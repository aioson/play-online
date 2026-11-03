'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import type { AttentionItem, RunFilters as RunFilterValues, RunListItem } from '../../../lib/background-actions.js';
import {
  countNewerRunsAction,
  getStaffAction,
  getSummaryAction,
  listRunsAction,
  retryRunAction,
} from '../../../lib/background-actions.js';
import { DEFAULT_TIMEZONE, type FormatLocale } from '../../../lib/background-format.js';
import { appendRunPage, mergeNewerRuns, newestRunId, normalizeRunFilters } from '../../../lib/background-view.js';
import { attentionKey } from '../../../components/features/background/AttentionBlock.js';
import { BackgroundState } from '../../../components/features/background/BackgroundStates.js';
import { ClockStaff } from '../../../components/features/background/ClockStaff.js';
import { RunDetailDrawer } from '../../../components/features/background/RunDetailDrawer.js';
import { RunFilters, type RunFilterApp } from '../../../components/features/background/RunFilters.js';
import { RunsList } from '../../../components/features/background/RunsList.js';
import {
  RunsSummaryBlocks,
  runsListState,
  type RunsListLoad,
} from '../../../components/features/background/RunsSummaryBlocks.js';
import { useBackgroundPoll } from '../../../components/features/background/useBackgroundPoll.js';

// play-vivo Phase 2 (CAP-pv-runs-screen, CAP-pv-attention) — "Background
// work › Runs". The clock staff of the last 60 minutes with its explaining
// line and last-hour totals (AC-pv-19), the four blocks with "Needs you"
// dominant (AC-pv-20, AC-pv-21), then the filterable run list and the detail
// drawer. Every read goes through the owner-checked Server Actions; the
// summary, the staff and the newer-runs count re-read every 10 s while the
// tab is visible, and the list itself never redraws under the cursor — new
// runs are only announced until the owner asks (AC-pv-22). Loading, empty,
// read error with "Try again" and no-results states explain what to do
// (AC-pv-42).

type Notice = { tone: 'ok' | 'error'; text: string };

const NO_NEWER = { ok: true as const, data: { count: 0 } };

export default function RunsPage() {
  const t = useTranslations('background.runs.page');
  const tAttention = useTranslations('background.attention');
  const locale = (useLocale() === 'en' ? 'en' : 'pt-BR') satisfies FormatLocale;

  const summary = useBackgroundPoll(getSummaryAction);
  const staff = useBackgroundPoll(() => getStaffAction());

  const [filters, setFilters] = useState<RunFilterValues>({});
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [load, setLoad] = useState<RunsListLoad>('loading');
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [apps, setApps] = useState<RunFilterApp[]>([]);
  const [attentionPending, setAttentionPending] = useState<string | null>(null);
  const [attentionNotice, setAttentionNotice] = useState<Notice | null>(null);
  const requestRef = useRef(0);

  // The app filter offers every app the screen has seen in a run or in an
  // attention item; a choice never makes the other apps disappear.
  const rememberApps = useCallback((slugs: Array<string | null | undefined>) => {
    setApps((current) => {
      const known = new Set(current.map((app) => app.slug));
      const added = slugs.filter((slug): slug is string => Boolean(slug) && !known.has(slug as string));
      if (added.length === 0) return current;
      return [...current, ...[...new Set(added)].map((slug) => ({ slug, name: slug }))].sort((a, b) =>
        a.slug.localeCompare(b.slug),
      );
    });
  }, []);

  const loadFirstPage = useCallback(
    async (next: RunFilterValues) => {
      const request = ++requestRef.current;
      setLoad('loading');
      const result = await listRunsAction({ filters: next });
      if (request !== requestRef.current) return;
      if (!result.ok) {
        setLoad('error');
        setLoadError(result.errorMessage);
        return;
      }
      setRuns(result.data.items);
      setTotal(result.data.total);
      setCursor(result.data.nextCursor);
      setLoadError(undefined);
      setLoad('ready');
      rememberApps(result.data.items.map((run) => run.appSlug));
    },
    [rememberApps],
  );

  useEffect(() => {
    void loadFirstPage(filters);
  }, [filters, loadFirstPage]);

  useEffect(() => {
    if (summary.data) rememberApps(summary.data.attention.map((item) => item.appSlug));
  }, [summary.data, rememberApps]);

  const anchor = newestRunId(runs);
  const newer = useBackgroundPoll(
    () => (anchor ? countNewerRunsAction(anchor, filters) : Promise.resolve(NO_NEWER)),
    { initialData: { count: 0 } },
  );
  const { refresh: refreshNewer } = newer;
  useEffect(() => {
    void refreshNewer();
  }, [anchor, filters, refreshNewer]);

  const showNewer = useCallback(async () => {
    const result = await listRunsAction({ filters });
    if (!result.ok) {
      setLoadError(result.errorMessage);
      return;
    }
    setRuns((current) => mergeNewerRuns(current, result.data.items));
    setTotal(result.data.total);
    rememberApps(result.data.items.map((run) => run.appSlug));
  }, [filters, rememberApps]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const result = await listRunsAction({ filters, cursor });
    setLoadingMore(false);
    if (!result.ok) {
      setLoadError(result.errorMessage);
      return;
    }
    setRuns((current) => appendRunPage(current, result.data.items));
    setTotal(result.data.total);
    setCursor(result.data.nextCursor);
    rememberApps(result.data.items.map((run) => run.appSlug));
  }, [cursor, filters, loadingMore, rememberApps]);

  const refreshAround = useCallback(() => {
    void summary.refresh();
    void staff.refresh();
    void refreshNewer();
  }, [summary, staff, refreshNewer]);

  const attentionHandlers = useMemo(
    () => ({
      retry: async (item: AttentionItem) => {
        if (!item.runId) return;
        setAttentionPending(attentionKey(item));
        const result = await retryRunAction(item.runId);
        setAttentionPending(null);
        setAttentionNotice(
          result.ok
            ? { tone: 'ok', text: tAttention('retried', { id: result.data.runId }) }
            : { tone: 'error', text: tAttention('commandFailed', { message: result.errorMessage }) },
        );
        refreshAround();
      },
      view_output: (item: AttentionItem) => {
        if (item.runId) setSelectedRunId(item.runId);
      },
    }),
    [refreshAround, tAttention],
  );

  const listState = runsListState(load, total, filters);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-muted">{t('subtitle')}</p>
        </div>
        <Link
          href="/heartbeat"
          className="inline-flex min-h-11 items-center rounded-sm border border-border-strong bg-card px-4 text-sm font-semibold hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('heartbeatLink')}
        </Link>
      </header>

      <ClockStaff window={staff.data} locale={locale} timeZone={DEFAULT_TIMEZONE} onOpenRun={setSelectedRunId} />

      <RunsSummaryBlocks
        summary={summary.data}
        error={summary.error}
        onRetry={() => void summary.refresh()}
        attentionHandlers={attentionHandlers}
        attentionPendingKey={attentionPending}
        attentionNotice={attentionNotice}
      />

      <section className="flex min-w-0 flex-col gap-3 rounded-md border border-border bg-card p-4" data-testid="runs-section">
        <RunFilters value={filters} apps={apps} onChange={(next) => setFilters(normalizeRunFilters(next))} />
        {listState === 'list' ? (
          <RunsList
            runs={runs}
            total={total}
            newerCount={newer.data?.count ?? 0}
            selectedId={selectedRunId}
            loadingMore={loadingMore}
            locale={locale}
            timeZone={DEFAULT_TIMEZONE}
            onOpenRun={(run) => setSelectedRunId(run.id)}
            onShowNewer={() => void showNewer()}
            onLoadMore={() => void loadMore()}
          />
        ) : (
          <BackgroundState
            kind={listState}
            detail={listState === 'error' ? loadError : undefined}
            onRetry={() => void loadFirstPage(filters)}
            onClearFilters={() => setFilters({})}
          />
        )}
        {listState === 'list' && loadError ? (
          <BackgroundState kind="error" detail={loadError} onRetry={() => void loadFirstPage(filters)} />
        ) : null}
      </section>

      <RunDetailDrawer
        runId={selectedRunId}
        onClose={() => setSelectedRunId(null)}
        onChanged={refreshAround}
        locale={locale}
        timeZone={DEFAULT_TIMEZONE}
      />
    </div>
  );
}
