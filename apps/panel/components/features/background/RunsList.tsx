'use client';

import { useTranslations } from 'next-intl';

import type { RunListItem, RunStatus } from '../../../lib/background-actions.js';
import { formatDateTime, formatDuration, type FormatLocale } from '../../../lib/background-format.js';
import { hasMoreRuns, isFailedRun, runTone, RUNS_PAGE_SIZE, showingCounts, type RunTone } from '../../../lib/background-view.js';
import { cn } from '../../../lib/cn.js';
import { Button } from '../../ui/button.js';

// play-vivo Phase 2 (CAP-pv-runs-screen) — the run list (AC-pv-22). Rows are
// keyed by run id, a failed run carries the 2 px side stripe, "Showing N of
// M" sits above and "Load 20 more" below. New runs never redraw the rows
// under the cursor: the screen counts them and the list only announces
// "N new runs · show" until the owner asks.

type Translate = (key: string, values?: Record<string, string | number>) => string;

const TONE_CLASSES: Record<RunTone, string> = {
  success: 'border-success/45 bg-success/10 text-success',
  danger: 'border-danger/30 bg-danger/10 text-danger',
  warning: 'border-warning/45 bg-warning/10 text-warning',
  info: 'border-info/45 bg-info/10 text-info',
  neutral: 'border-border bg-card text-secondary',
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const t = useTranslations('background.runs.status') as Translate;
  const tone = runTone(status);
  return (
    <span
      data-testid="run-status"
      data-tone={tone}
      data-status={status}
      className={cn(
        'inline-flex w-fit items-center rounded-sm border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider',
        TONE_CLASSES[tone],
      )}
    >
      {t(status)}
    </span>
  );
}

/** The name a row shows: the schedule name, under the app or "system task". */
export function runOriginLabel(run: Pick<RunListItem, 'origin' | 'appSlug'>, t: Translate): string {
  return run.origin === 'app' && run.appSlug ? run.appSlug : t('origins.system');
}

interface FormatProps {
  locale: FormatLocale;
  timeZone: string;
}

export interface RunRowProps extends FormatProps {
  run: RunListItem;
  selected?: boolean;
  onOpen: (run: RunListItem) => void;
}

export function RunRow({ run, locale, timeZone, selected = false, onOpen }: RunRowProps) {
  const t = useTranslations('background.runs.list') as Translate;
  const failed = isFailedRun(run.status);
  const at = run.startedAt ?? run.scheduledFor;
  return (
    <li data-run-id={run.id} className="border-b border-border last:border-b-0">
      <button
        type="button"
        data-act="open-run"
        data-testid="run-row"
        data-failed={failed ? 'true' : 'false'}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'run-row grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,9rem)_minmax(0,6rem)] items-center gap-3 px-4 py-3 text-left text-sm',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus',
          'max-[899px]:grid-cols-1 max-[899px]:gap-1',
          selected && 'bg-card',
        )}
        onClick={() => onOpen(run)}
      >
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{run.name}</span>
          <span className="truncate font-mono text-xs text-muted">
            {runOriginLabel(run, t)} · #{run.id}
          </span>
        </span>
        <RunStatusBadge status={run.status} />
        <span className="font-mono text-xs text-secondary">{formatDateTime(at, { timeZone, locale })}</span>
        <span className="font-mono text-xs text-secondary">
          {run.durationMs === null ? '—' : formatDuration(run.durationMs, locale)}
          {run.attempt > 1 ? ` · ${t('attempt', { attempt: run.attempt, max: run.maxAttempts })}` : ''}
        </span>
      </button>
    </li>
  );
}

export interface RunsListProps extends FormatProps {
  runs: RunListItem[];
  total: number;
  /** Runs that arrived after the newest one on screen. */
  newerCount: number;
  selectedId?: string | null;
  loadingMore?: boolean;
  onOpenRun: (run: RunListItem) => void;
  onShowNewer: () => void;
  onLoadMore: () => void;
}

export function RunsList({
  runs,
  total,
  newerCount,
  selectedId = null,
  loadingMore = false,
  locale,
  timeZone,
  onOpenRun,
  onShowNewer,
  onLoadMore,
}: RunsListProps) {
  const t = useTranslations('background.runs.list') as Translate;
  const counts = showingCounts(runs.length, total);

  return (
    <section data-testid="runs-list" aria-labelledby="runs-list-title" className="runs-list flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="runs-list-title" className="m-0 text-base font-semibold">
          {t('title')}
        </h2>
        <p className="m-0 font-mono text-xs text-muted" data-testid="runs-showing" aria-live="polite">
          {t('showing', counts)}
        </p>
      </div>
      {newerCount > 0 ? (
        <button
          type="button"
          data-act="show-newer"
          data-testid="runs-newer"
          className="w-fit rounded-sm border border-info/45 bg-info/10 px-3 py-1.5 text-xs font-medium text-info focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          onClick={onShowNewer}
        >
          {t('newer', { count: newerCount })}
        </button>
      ) : null}
      <ul className="m-0 list-none overflow-hidden rounded-md border border-border p-0">
        {runs.map((run) => (
          <RunRow
            key={run.id}
            run={run}
            locale={locale}
            timeZone={timeZone}
            selected={run.id === selectedId}
            onOpen={onOpenRun}
          />
        ))}
      </ul>
      {hasMoreRuns(runs.length, total) ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-act="load-more"
          className="w-fit"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? t('loadingMore') : t('loadMore', { count: RUNS_PAGE_SIZE })}
        </Button>
      ) : null}
    </section>
  );
}
