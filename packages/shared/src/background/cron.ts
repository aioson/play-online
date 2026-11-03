// Schedule expressions for the background engine (play-vivo, CAP-pv-run-engine).
//
// One place validates a schedule for core (engine, manifest install) and the
// panel (adjust drawer, "next runs" preview): a 5-field cron expression or an
// `every` shorthand, plus an IANA time zone. `every` accepts `Nm` (N divides
// 60) and `Nh` (N divides 24) and is rewritten to cron. Minute granularity is
// the floor (RULE-pv-11): seconds are never part of an expression.

import { Cron } from 'croner';

/** Display/default zone for app schedules (RULE-pv-03). System tasks use UTC. */
export const DEFAULT_SCHEDULE_TIMEZONE = 'America/Sao_Paulo';

/** Safety bound for one enumeration; one day of every-minute occurrences. */
export const MAX_OCCURRENCES_PER_QUERY = 1440;

export interface ScheduleInput {
  cron?: string | null;
  every?: string | null;
  timezone?: string | null;
}

export interface ParsedSchedule {
  /** Normalized 5-field cron expression (an `every` is already rewritten). */
  cron: string;
  timezone: string;
  source: 'cron' | 'every';
}

export type ScheduleErrorCode =
  | 'schedule_missing'
  | 'schedule_ambiguous'
  | 'invalid_cron'
  | 'invalid_every'
  | 'invalid_timezone';

export class ScheduleError extends Error {
  constructor(
    readonly code: ScheduleErrorCode,
    readonly field: 'cron' | 'every' | 'timezone',
    message: string,
  ) {
    super(message);
    this.name = 'ScheduleError';
  }
}

export function isValidTimeZone(timezone: string): boolean {
  if (typeof timezone !== 'string' || timezone.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

const EVERY_RE = /^(\d{1,2})([mh])$/;

/** Rewrites `Nm` / `Nh` into a cron expression; throws ScheduleError otherwise. */
export function everyToCron(every: string): string {
  const match = EVERY_RE.exec(every.trim());
  const n = match ? Number(match[1]) : NaN;
  const unit = match?.[2];
  if (unit === 'm' && n >= 1 && n <= 60 && 60 % n === 0) {
    if (n === 1) return '* * * * *';
    if (n === 60) return '0 * * * *';
    return `*/${n} * * * *`;
  }
  if (unit === 'h' && n >= 1 && n <= 24 && 24 % n === 0) {
    if (n === 1) return '0 * * * *';
    if (n === 24) return '0 0 * * *';
    return `0 */${n} * * *`;
  }
  throw new ScheduleError(
    'invalid_every',
    'every',
    `every "${every}" must be Nm with N dividing 60 or Nh with N dividing 24`,
  );
}

function buildCron(schedule: ParsedSchedule): Cron {
  return new Cron(schedule.cron, { timezone: schedule.timezone, mode: '5-part', paused: true });
}

/**
 * Validates and normalizes a schedule. Exactly one of `cron` / `every` must be
 * given; the time zone falls back to DEFAULT_SCHEDULE_TIMEZONE.
 */
export function parseSchedule(input: ScheduleInput): ParsedSchedule {
  const cron = input.cron?.trim() || null;
  const every = input.every?.trim() || null;
  const timezone = input.timezone?.trim() || DEFAULT_SCHEDULE_TIMEZONE;

  if (cron && every) {
    throw new ScheduleError('schedule_ambiguous', 'cron', 'declare either cron or every, not both');
  }
  if (!cron && !every) {
    throw new ScheduleError('schedule_missing', 'cron', 'a schedule needs cron or every');
  }
  if (!isValidTimeZone(timezone)) {
    throw new ScheduleError('invalid_timezone', 'timezone', `unknown time zone "${timezone}"`);
  }

  const expression = every ? everyToCron(every) : (cron as string).split(/\s+/).join(' ');
  if (!every && expression.split(' ').length !== 5) {
    throw new ScheduleError('invalid_cron', 'cron', `cron "${cron}" must have exactly 5 fields`);
  }
  const parsed: ParsedSchedule = { cron: expression, timezone, source: every ? 'every' : 'cron' };
  try {
    const probe = buildCron(parsed);
    if (probe.nextRun(new Date(0)) === null) throw new Error('never fires');
  } catch (err) {
    throw new ScheduleError(
      'invalid_cron',
      'cron',
      `cron "${cron}" is invalid: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return parsed;
}

export type SafeParseScheduleResult =
  | { ok: true; schedule: ParsedSchedule }
  | { ok: false; error: ScheduleError };

export function safeParseSchedule(input: ScheduleInput): SafeParseScheduleResult {
  try {
    return { ok: true, schedule: parseSchedule(input) };
  } catch (err) {
    if (err instanceof ScheduleError) return { ok: false, error: err };
    throw err;
  }
}

/** The next `count` occurrences strictly after `after`. */
export function nextOccurrences(schedule: ParsedSchedule, count: number, after: Date): Date[] {
  const n = Math.max(0, Math.min(Math.floor(count), MAX_OCCURRENCES_PER_QUERY));
  if (n === 0) return [];
  return buildCron(schedule).nextRuns(n, after);
}

/**
 * Occurrences in the half-open interval (from, to], oldest first, at most
 * `limit` (default MAX_OCCURRENCES_PER_QUERY). When the limit cuts the list,
 * the most recent occurrences are the ones kept.
 */
export function occurrencesBetween(
  schedule: ParsedSchedule,
  from: Date,
  to: Date,
  limit: number = MAX_OCCURRENCES_PER_QUERY,
): Date[] {
  if (to.getTime() <= from.getTime() || limit <= 0) return [];
  const cron = buildCron(schedule);
  const out: Date[] = [];
  let cursor: Date | null = from;
  while (cursor) {
    const next: Date | null = cron.nextRun(cursor);
    if (!next || next.getTime() > to.getTime()) break;
    out.push(next);
    if (out.length > limit) out.shift();
    cursor = next;
  }
  return out;
}

/**
 * Smallest gap, in whole minutes, between consecutive occurrences over a
 * sample of upcoming runs. Used to enforce the per-app minimum interval.
 */
export function minIntervalMinutes(
  schedule: ParsedSchedule,
  from: Date = new Date(Date.UTC(2026, 0, 1)),
  sample = 500,
): number {
  const runs = nextOccurrences(schedule, sample, from);
  let min = Number.POSITIVE_INFINITY;
  for (let i = 1; i < runs.length; i += 1) {
    const gap = Math.round(((runs[i] as Date).getTime() - (runs[i - 1] as Date).getTime()) / 60_000);
    if (gap < min) min = gap;
  }
  return Number.isFinite(min) ? min : 0;
}
