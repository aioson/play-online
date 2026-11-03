// play-vivo Phase 2 (CAP-pv-runs-screen) — the view rules of the Runs screen:
// the tone of each state, which owner actions a run allows, the "Showing N of
// M" numbers, the page merge and the newer-runs merge. Pure functions, so the
// list, the drawer and the tests read the same rules.

import type { RunDetail, RunFilters, RunListItem, RunStatus } from './background-actions.js';
import { formatDateTime, type FormatLocale } from './background-format.js';

/** Runs per page, and per "Load 20 more" (IF-pv-05). */
export const RUNS_PAGE_SIZE = 20;
/** The longest text filter the core accepts (IF-pv-05 refuses above it). */
export const RUN_FILTER_TEXT_MAX = 200;

export const RUN_STATUS_OPTIONS: readonly RunStatus[] = [
  'running',
  'queued',
  'retrying',
  'succeeded',
  'failed',
  'timed_out',
  'missed',
  'skipped',
  'cancelled',
];

export type RunTone = 'success' | 'danger' | 'warning' | 'info' | 'neutral';

const TONES: Record<RunStatus, RunTone> = {
  succeeded: 'success',
  failed: 'danger',
  timed_out: 'danger',
  retrying: 'warning',
  missed: 'warning',
  running: 'info',
  queued: 'neutral',
  skipped: 'neutral',
  cancelled: 'neutral',
};

export function runTone(status: RunStatus): RunTone {
  return TONES[status] ?? 'neutral';
}

/** A run that ended in failure: the row carries the 2 px side stripe. */
export function isFailedRun(status: RunStatus): boolean {
  return status === 'failed' || status === 'timed_out';
}

/** "Retry now" only exists for a failed run (the core answers CONFLICT otherwise). */
export function canRetryRun(status: RunStatus): boolean {
  return isFailedRun(status);
}

/** "Cancel run" exists while the run is running or waiting in the queue. */
export function canCancelRun(status: RunStatus): boolean {
  return status === 'running' || status === 'queued' || status === 'retrying';
}

export interface RunDetailActions {
  retry: boolean;
  cancel: boolean;
  copy: boolean;
}

export function runDetailActions(run: Pick<RunDetail, 'status' | 'output'>): RunDetailActions {
  return {
    retry: canRetryRun(run.status),
    cancel: canCancelRun(run.status),
    copy: Boolean(run.output),
  };
}

/** The numbers of "Showing N of M"; never more shown than exist. */
export function showingCounts(shown: number, total: number): { shown: number; total: number } {
  const safeTotal = Math.max(total, shown);
  return { shown, total: safeTotal };
}

export function hasMoreRuns(shown: number, total: number): boolean {
  return shown < total;
}

/** Appends a page, keeping the first copy of any run already on screen. */
export function appendRunPage(current: RunListItem[], page: RunListItem[]): RunListItem[] {
  const seen = new Set(current.map((run) => run.id));
  return [...current, ...page.filter((run) => !seen.has(run.id))];
}

/**
 * "N new runs · show": the newer runs go on top and a run already on screen
 * is replaced by its fresher copy, so the rows under the cursor keep their
 * order and identity until the owner asks.
 */
export function mergeNewerRuns(current: RunListItem[], newer: RunListItem[]): RunListItem[] {
  const fresh = new Map(newer.map((run) => [run.id, run]));
  const kept = current.map((run) => fresh.get(run.id) ?? run);
  const keptIds = new Set(current.map((run) => run.id));
  return [...newer.filter((run) => !keptIds.has(run.id)), ...kept];
}

/** The newest id on screen — the anchor of `countNewer`. */
export function newestRunId(runs: RunListItem[]): string | null {
  let newest: bigint | null = null;
  for (const run of runs) {
    const id = BigInt(run.id);
    if (newest === null || id > newest) newest = id;
  }
  return newest === null ? null : newest.toString();
}

/** Trims the text, cuts it at the core's limit and drops what is empty. */
export function normalizeRunFilters(filters: RunFilters): RunFilters {
  const normalized: RunFilters = {};
  if (filters.status) normalized.status = filters.status;
  if (filters.origin) normalized.origin = filters.origin;
  if (filters.appSlug) normalized.appSlug = filters.appSlug;
  const q = filters.q?.trim().slice(0, RUN_FILTER_TEXT_MAX);
  if (q) normalized.q = q;
  return normalized;
}

export function hasActiveFilters(filters: RunFilters): boolean {
  return Object.keys(normalizeRunFilters(filters)).length > 0;
}

/** When a run started (or was due), in the display timezone and in UTC (RULE-pv-03). */
export function runStartTimes(
  run: Pick<RunDetail, 'startedAt' | 'scheduledFor'>,
  options: { timeZone: string; locale: FormatLocale },
): { local: string; utc: string } {
  const at = run.startedAt ?? run.scheduledFor;
  return {
    local: formatDateTime(at, options),
    utc: `${formatDateTime(at, { timeZone: 'UTC', locale: options.locale })} UTC`,
  };
}
