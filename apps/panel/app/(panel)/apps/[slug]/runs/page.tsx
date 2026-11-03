'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { ArrowLeft } from 'lucide-react';

import {
  countNewerRunsAction,
  getStaffAction,
  listRunsAction,
  type RunListItem,
} from '../../../../../lib/background-actions.js';
import { DEFAULT_TIMEZONE, type FormatLocale } from '../../../../../lib/background-format.js';
import { appendRunPage, mergeNewerRuns, newestRunId } from '../../../../../lib/background-view.js';
import { AppBackgroundSection } from '../../../../../components/features/background/AppLimitsDrawer.js';
import { BackgroundState } from '../../../../../components/features/background/BackgroundStates.js';
import { ClockStaff } from '../../../../../components/features/background/ClockStaff.js';
import { RunDetailDrawer } from '../../../../../components/features/background/RunDetailDrawer.js';
import { RunsList } from '../../../../../components/features/background/RunsList.js';
import { useBackgroundPoll } from '../../../../../components/features/background/useBackgroundPoll.js';

// play-vivo Phase 3 (CAP-pv-app-schedules) — the Runs sub-route of an app:
// the tab strip, the app's staff and its runs, newest first, with the same
// list and detail drawer as /runs, filtered to this app. "Limits" goes to
// the Schedules sub-route, where the drawer lives.

type ListLoad = 'loading' | 'ready' | 'error';

export default function AppRunsPage() {
  const { slug } = useParams<{ slug: string }>();
  const locale = (useLocale() === 'en' ? 'en' : 'pt-BR') satisfies FormatLocale;
  const filters = { appSlug: slug };

  const staffAction = useCallback(() => getStaffAction(slug), [slug]);
  const staff = useBackgroundPoll(staffAction);

  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [load, setLoad] = useState<ListLoad>('loading');
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadFirstPage = useCallback(async () => {
    const request = ++requestRef.current;
    setLoad('loading');
    const result = await listRunsAction({ filters: { appSlug: slug } });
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
  }, [slug]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage]);

  const anchor = newestRunId(runs);
  const newerAction = useCallback(
    () =>
      anchor
        ? countNewerRunsAction(anchor, { appSlug: slug })
        : Promise.resolve({ ok: true as const, data: { count: 0 } }),
    [anchor, slug],
  );
  const newer = useBackgroundPoll(newerAction, { initialData: { count: 0 } });
  const { refresh: refreshNewer } = newer;
  useEffect(() => {
    void refreshNewer();
  }, [anchor, refreshNewer]);

  const showNewer = useCallback(async () => {
    const result = await listRunsAction({ filters: { appSlug: slug } });
    if (!result.ok) {
      setLoadError(result.errorMessage);
      return;
    }
    setRuns((current) => mergeNewerRuns(current, result.data.items));
    setTotal(result.data.total);
  }, [slug]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const result = await listRunsAction({ filters: { appSlug: slug }, cursor });
    setLoadingMore(false);
    if (!result.ok) {
      setLoadError(result.errorMessage);
      return;
    }
    setRuns((current) => appendRunPage(current, result.data.items));
    setTotal(result.data.total);
    setCursor(result.data.nextCursor);
  }, [cursor, loadingMore, slug]);

  const listKind = load === 'ready' ? (total === 0 ? 'empty' : 'list') : load;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header>
        <Link href={`/apps/${encodeURIComponent(slug)}`} className="inline-flex items-center text-sm text-muted hover:text-fg">
          <ArrowLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {slug}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{slug}</h1>
      </header>
      <AppBackgroundSection slug={slug} appName={slug} active="runs">
        <ClockStaff window={staff.data} locale={locale} timeZone={DEFAULT_TIMEZONE} onOpenRun={setSelectedRunId} />
        <section
          className="flex min-w-0 flex-col gap-3 rounded-md border border-border bg-card p-4"
          data-testid="app-runs-section"
          data-app={filters.appSlug}
        >
          {listKind === 'list' ? (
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
              kind={listKind}
              detail={listKind === 'error' ? loadError : undefined}
              onRetry={() => void loadFirstPage()}
            />
          )}
          {listKind === 'list' && loadError ? (
            <BackgroundState kind="error" detail={loadError} onRetry={() => void loadFirstPage()} />
          ) : null}
        </section>
      </AppBackgroundSection>
      <RunDetailDrawer
        runId={selectedRunId}
        onClose={() => setSelectedRunId(null)}
        onChanged={() => {
          void staff.refresh();
          void refreshNewer();
        }}
        locale={locale}
        timeZone={DEFAULT_TIMEZONE}
      />
    </div>
  );
}
