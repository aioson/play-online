// Pure planning for one engine tick (play-vivo, CAP-pv-run-engine).
//
// Given the stored schedules, the clock and which schedules still have an
// active run, decide which rows the tick must materialize: on-time runs,
// missed occurrences per the missed policy (BR-pv-01..03) and overlap
// outcomes (BR-pv-04, BR-pv-05). No I/O: the run store writes the result with
// `dedup_key` uniqueness, so replaying the same plan never duplicates a minute
// (RULE-pv-11).
//
// Rules applied here:
// - Occurrences in (lastScheduledFor ?? createdAt, now] are considered,
//   bounded by MISSED_HORIZON_MS.
// - An occurrence younger than ON_TIME_WINDOW_MS is on time; older ones were
//   due during a heartbeat gap and are "missed".
// - skip:          every missed occurrence becomes a `missed` row.
// - catch_up_once: the older ones become `missed`; the most recent one
//                  becomes a single `recovery` run (it keeps its own minute,
//                  so it never shares a dedup key with an on-time run).
// - run_all:       every missed occurrence becomes a queued `recovery` run,
//                  oldest first; the overlap policy does not drop them.
// - Overlap is judged against runs active before this tick: with `skip` a new
//   run is recorded `skipped`; with `queue` it waits and `selectDispatchable`
//   only starts it once the schedule has nothing running.
// - A paused schedule produces nothing; its cursor advances so resuming does
//   not replay the paused period as missed.

import { nextOccurrences, occurrencesBetween, parseSchedule, type ParsedSchedule } from '@aioson-play-online/shared';

import {
  MISSED_HORIZON_MS,
  ON_TIME_WINDOW_MS,
  scheduleDedupKey,
  type MissedPolicy,
  type OverlapPolicy,
  type RunTrigger,
} from './types.js';

export interface PlanSchedule {
  id: string;
  appId: string | null;
  cron: string;
  timezone: string;
  missedPolicy: MissedPolicy;
  overlapPolicy: OverlapPolicy;
  paused: boolean;
  lastScheduledFor: Date | null;
  createdAt: Date;
}

export type PlannedRunStatus = 'queued' | 'skipped' | 'missed';

export interface PlannedRun {
  scheduleId: string;
  appId: string | null;
  scheduledFor: Date;
  dedupKey: string;
  status: PlannedRunStatus;
  trigger: Extract<RunTrigger, 'schedule' | 'recovery'>;
}

export interface SchedulePlanCounts {
  /** On-time runs queued. */
  due: number;
  /** Recovery runs queued for occurrences missed during a gap. */
  recovered: number;
  /** Occurrences recorded as `missed` (not run). */
  missed: number;
  /** Runs recorded as `skipped` by the overlap policy. */
  skipped: number;
}

export interface SchedulePlan {
  scheduleId: string;
  runs: PlannedRun[];
  /** New cursor: the latest occurrence considered (or the previous cursor). */
  lastScheduledFor: Date | null;
  nextRunAt: Date | null;
  counts: SchedulePlanCounts;
}

export interface PlanScheduleOptions {
  now: Date;
  /** The schedule already has a queued, running or retrying run. */
  hasActiveRun: boolean;
}

function emptyCounts(): SchedulePlanCounts {
  return { due: 0, recovered: 0, missed: 0, skipped: 0 };
}

export function planSchedule(schedule: PlanSchedule, opts: PlanScheduleOptions): SchedulePlan {
  const parsed: ParsedSchedule = parseSchedule({ cron: schedule.cron, timezone: schedule.timezone });
  const now = opts.now;
  const nextRunAt = nextOccurrences(parsed, 1, now)[0] ?? null;

  const cursor = schedule.lastScheduledFor ?? schedule.createdAt;
  const horizon = new Date(now.getTime() - MISSED_HORIZON_MS);
  const from = cursor.getTime() < horizon.getTime() ? horizon : cursor;
  const occurrences = occurrencesBetween(parsed, from, now);
  const lastScheduledFor = occurrences[occurrences.length - 1] ?? schedule.lastScheduledFor;

  const counts = emptyCounts();
  if (schedule.paused || occurrences.length === 0) {
    return { scheduleId: schedule.id, runs: [], lastScheduledFor, nextRunAt, counts };
  }

  const onTimeFrom = now.getTime() - ON_TIME_WINDOW_MS;
  const missed = occurrences.filter((at) => at.getTime() <= onTimeFrom);
  const onTime = occurrences.filter((at) => at.getTime() > onTimeFrom);

  const runs: PlannedRun[] = [];
  const row = (scheduledFor: Date, status: PlannedRunStatus, trigger: PlannedRun['trigger']): PlannedRun => ({
    scheduleId: schedule.id,
    appId: schedule.appId,
    scheduledFor,
    dedupKey: scheduleDedupKey(schedule.id, scheduledFor),
    status,
    trigger,
  });
  const overlapSkips = opts.hasActiveRun && schedule.overlapPolicy === 'skip';
  const pushRunnable = (scheduledFor: Date, trigger: PlannedRun['trigger'], exemptFromOverlap = false) => {
    if (overlapSkips && !exemptFromOverlap) {
      runs.push(row(scheduledFor, 'skipped', trigger));
      counts.skipped += 1;
      return;
    }
    runs.push(row(scheduledFor, 'queued', trigger));
    if (trigger === 'recovery') counts.recovered += 1;
    else counts.due += 1;
  };

  if (missed.length > 0) {
    switch (schedule.missedPolicy) {
      case 'skip':
        for (const at of missed) runs.push(row(at, 'missed', 'schedule'));
        counts.missed += missed.length;
        break;
      case 'catch_up_once': {
        const latest = missed[missed.length - 1] as Date;
        for (const at of missed.slice(0, -1)) runs.push(row(at, 'missed', 'schedule'));
        counts.missed += missed.length - 1;
        pushRunnable(latest, 'recovery');
        break;
      }
      case 'run_all':
        for (const at of missed) pushRunnable(at, 'recovery', true);
        break;
    }
  }
  for (const at of onTime) pushRunnable(at, 'schedule');

  return { scheduleId: schedule.id, runs, lastScheduledFor, nextRunAt, counts };
}

export interface TickPlanInput {
  now: Date;
  schedules: readonly PlanSchedule[];
  /** Schedule ids that already have a queued, running or retrying run. */
  activeScheduleIds: ReadonlySet<string>;
}

export interface TickPlan {
  plans: SchedulePlan[];
  /** Every row to materialize, in schedule order then time order. */
  runs: PlannedRun[];
  totals: SchedulePlanCounts;
  /** Schedules whose stored expression no longer parses; they are left untouched. */
  errors: Array<{ scheduleId: string; message: string }>;
}

export function planTick(input: TickPlanInput): TickPlan {
  const plans: SchedulePlan[] = [];
  const errors: TickPlan['errors'] = [];
  const totals = emptyCounts();
  for (const schedule of input.schedules) {
    try {
      const plan = planSchedule(schedule, {
        now: input.now,
        hasActiveRun: input.activeScheduleIds.has(schedule.id),
      });
      plans.push(plan);
      totals.due += plan.counts.due;
      totals.recovered += plan.counts.recovered;
      totals.missed += plan.counts.missed;
      totals.skipped += plan.counts.skipped;
    } catch (err) {
      errors.push({ scheduleId: schedule.id, message: err instanceof Error ? err.message : String(err) });
    }
  }
  return { plans, runs: plans.flatMap((p) => p.runs), totals, errors };
}

export interface DispatchCandidate {
  id: string;
  scheduleId: string | null;
  appId: string | null;
  scheduledFor: Date;
}

export interface DispatchInput {
  queued: readonly DispatchCandidate[];
  running: ReadonlyArray<Pick<DispatchCandidate, 'scheduleId' | 'appId'>>;
  /** Per-app simultaneous run limit; system runs (appId null) are not capped. */
  maxConcurrentForApp: (appId: string) => number;
}

/**
 * Which queued runs may start now: oldest first, at most one per schedule and
 * never while that schedule has a run in progress (overlap `queue`, BR-pv-05),
 * and never above the app's simultaneous run limit.
 */
export function selectDispatchable(input: DispatchInput): string[] {
  const busySchedules = new Set<string>();
  const perApp = new Map<string, number>();
  for (const run of input.running) {
    if (run.scheduleId) busySchedules.add(run.scheduleId);
    if (run.appId) perApp.set(run.appId, (perApp.get(run.appId) ?? 0) + 1);
  }
  const ordered = [...input.queued].sort(
    (a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime() || a.id.localeCompare(b.id),
  );
  const picked: string[] = [];
  for (const run of ordered) {
    if (run.scheduleId && busySchedules.has(run.scheduleId)) continue;
    if (run.appId) {
      const inUse = perApp.get(run.appId) ?? 0;
      if (inUse >= input.maxConcurrentForApp(run.appId)) continue;
      perApp.set(run.appId, inUse + 1);
    }
    if (run.scheduleId) busySchedules.add(run.scheduleId);
    picked.push(run.id);
  }
  return picked;
}
