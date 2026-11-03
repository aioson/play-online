// Background engine vocabulary (play-vivo, CAP-pv-run-engine).
//
// Literal unions here mirror the columns of `background_schedules` /
// `background_runs` (stored as strings) so the pure planner, the run store,
// the engine and the routers agree on one spelling.

/** Run lifecycle states (plan "Políticas"). */
export const RUN_STATUSES = [
  'queued',
  'running',
  'succeeded',
  'retrying',
  'failed',
  'timed_out',
  'skipped',
  'missed',
  'cancelled',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** States that still occupy the schedule (overlap policy looks at these). */
export const ACTIVE_RUN_STATUSES = ['queued', 'running', 'retrying'] as const satisfies readonly RunStatus[];
export type ActiveRunStatus = (typeof ACTIVE_RUN_STATUSES)[number];

export const TERMINAL_RUN_STATUSES = [
  'succeeded',
  'failed',
  'timed_out',
  'skipped',
  'missed',
  'cancelled',
] as const satisfies readonly RunStatus[];

export function isActiveRunStatus(status: string): status is ActiveRunStatus {
  return (ACTIVE_RUN_STATUSES as readonly string[]).includes(status);
}

/** What happens to occurrences that were due while no beat arrived (BR-pv-01..03). */
export const MISSED_POLICIES = ['catch_up_once', 'skip', 'run_all'] as const;
export type MissedPolicy = (typeof MISSED_POLICIES)[number];
export const DEFAULT_MISSED_POLICY: MissedPolicy = 'catch_up_once';

/** What happens when an occurrence is due while the previous run is active (BR-pv-04, BR-pv-05). */
export const OVERLAP_POLICIES = ['skip', 'queue'] as const;
export type OverlapPolicy = (typeof OVERLAP_POLICIES)[number];
export const DEFAULT_OVERLAP_POLICY: OverlapPolicy = 'skip';

/** Who owns the schedule: a Play system task or a declared app schedule. */
export const RUN_ORIGINS = ['system', 'app'] as const;
export type RunOrigin = (typeof RUN_ORIGINS)[number];

/** Why a run exists. */
export const RUN_TRIGGERS = ['schedule', 'recovery', 'manual', 'retry'] as const;
export type RunTrigger = (typeof RUN_TRIGGERS)[number];

/** Failure reasons recorded alongside a failed / timed out attempt. */
export const RUN_FAILURE_REASONS = [
  'error',
  'timed_out',
  'interrupted',
  'redirect_refused',
  'target_refused',
] as const;
export type RunFailureReason = (typeof RUN_FAILURE_REASONS)[number];

/** Retry delays after attempt 1, 2 and 3 fail (AC-pv-12): 1 min, 5 min, 30 min. */
export const RETRY_BACKOFF_MS = [60_000, 300_000, 1_800_000] as const;
/** The original attempt plus one retry per backoff step. */
export const MAX_RUN_ATTEMPTS = 1 + RETRY_BACKOFF_MS.length;

/**
 * Delay before the next attempt after `failedAttempt` (1-based) failed, or
 * null when it was the last one and the run closes as `failed`.
 */
export function retryDelayMs(failedAttempt: number): number | null {
  if (!Number.isInteger(failedAttempt) || failedAttempt < 1) return null;
  return RETRY_BACKOFF_MS[failedAttempt - 1] ?? null;
}

/** Per-schedule time limit (AC-pv-13): 60 s by default, at most 15 min. */
export const DEFAULT_RUN_TIMEOUT_SECONDS = 60;
export const MAX_RUN_TIMEOUT_SECONDS = 900;
export const MIN_RUN_TIMEOUT_SECONDS = 1;

export function clampTimeoutSeconds(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return DEFAULT_RUN_TIMEOUT_SECONDS;
  return Math.min(MAX_RUN_TIMEOUT_SECONDS, Math.max(MIN_RUN_TIMEOUT_SECONDS, Math.floor(value)));
}

/** Stored output per run: the tail is kept (AC-pv-23). */
export const RUN_OUTPUT_LIMIT_BYTES = 32 * 1024;

/**
 * An occurrence still counts as on time while it is younger than this; older
 * ones were due during a heartbeat gap and follow the missed policy. Matches
 * the "Batendo" threshold of the heartbeat state (2 min).
 */
export const ON_TIME_WINDOW_MS = 2 * 60_000;

/** Missed occurrences older than this are not enumerated (one day). */
export const MISSED_HORIZON_MS = 24 * 60 * 60_000;

/** Truncates a date to its UTC minute. */
export function floorToMinute(date: Date): Date {
  return new Date(Math.floor(date.getTime() / 60_000) * 60_000);
}

/** `YYYY-MM-DDTHH:MMZ`, the minute part of a dedup key. */
export function minuteKey(date: Date): string {
  return `${floorToMinute(date).toISOString().slice(0, 16)}Z`;
}

/** Unique per schedule and UTC minute (RULE-pv-11): `s:<schedule_id>:<minute>`. */
export function scheduleDedupKey(scheduleId: string, scheduledFor: Date): string {
  return `s:${scheduleId}:${minuteKey(scheduledFor)}`;
}
