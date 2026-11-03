// Per-app background limits (play-vivo, CAP-pv-app-limits, RULE-pv-08,
// BR-pv-13, AC-pv-40, AC-pv-41).
//
// Each app carries three limits on `apps`: how many of its schedules may stay
// active (`bg_max_schedules`, 1 to 50 and never below what the app declares),
// the shortest interval a schedule may fire at (`bg_min_interval_minutes`: 1,
// 5 or 15) and how many of its runs go at once (`bg_max_concurrent_runs`, 1 to
// 10 — the engine reads it at dispatch and the rest wait in the queue).
//
// "Pausada pelo limite" is recalculated in declared order whenever the
// declaration syncs or the owner edits the limits: a schedule more frequent
// than the minimum interval pauses with `limit_min_interval`; past the maximum,
// the later ones pause with `limit_max_schedules`. A pause by the owner is the
// owner's and is never undone here; that schedule still holds its slot.

import type { PrismaClient } from '@prisma/client';
import { minIntervalMinutes, safeParseSchedule } from '@aioson-play-online/shared';

export interface AppLimits {
  maxSchedules: number;
  minIntervalMinutes: number;
  maxConcurrentRuns: number;
}

export const DEFAULT_APP_LIMITS: Readonly<AppLimits> = Object.freeze({
  maxSchedules: 10,
  minIntervalMinutes: 1,
  maxConcurrentRuns: 2,
});

export const MAX_SCHEDULES_RANGE = { min: 1, max: 50 } as const;
export const MIN_INTERVAL_OPTIONS = [1, 5, 15] as const;
export const MAX_CONCURRENT_RUNS_RANGE = { min: 1, max: 10 } as const;

export const LIMIT_PAUSE_REASONS = {
  maxSchedules: 'limit_max_schedules',
  minInterval: 'limit_min_interval',
} as const;

export type LimitPauseReason = (typeof LIMIT_PAUSE_REASONS)[keyof typeof LIMIT_PAUSE_REASONS];

const LIMIT_REASONS: ReadonlySet<string> = new Set(Object.values(LIMIT_PAUSE_REASONS));

export function isLimitPauseReason(reason: string | null | undefined): reason is LimitPauseReason {
  return reason !== null && reason !== undefined && LIMIT_REASONS.has(reason);
}

// ---------------------------------------------------------------------------
// Validation (AC-pv-40)

export type AppLimitsField = keyof AppLimits;

export type AppLimitsErrorCode = 'not_integer' | 'out_of_range' | 'below_declared' | 'not_allowed';

export interface AppLimitsFieldError {
  field: AppLimitsField;
  code: AppLimitsErrorCode;
  message: string;
}

export type AppLimitsValidation = { ok: true; limits: AppLimits } | { ok: false; errors: AppLimitsFieldError[] };

export interface AppLimitsValidationContext {
  /** Schedules the app declares today; the maximum never goes below it. */
  declaredSchedules: number;
}

/** One message per field; the first broken rule of a field wins. */
export function validateAppLimits(input: AppLimits, ctx: AppLimitsValidationContext): AppLimitsValidation {
  const errors: AppLimitsFieldError[] = [];
  const declared = Math.max(0, Math.trunc(ctx.declaredSchedules));

  const max = input.maxSchedules;
  if (!Number.isInteger(max)) {
    errors.push({ field: 'maxSchedules', code: 'not_integer', message: 'O máximo de agendas precisa ser um número inteiro.' });
  } else if (max < MAX_SCHEDULES_RANGE.min || max > MAX_SCHEDULES_RANGE.max) {
    errors.push({
      field: 'maxSchedules',
      code: 'out_of_range',
      message: `O máximo de agendas vai de ${MAX_SCHEDULES_RANGE.min} a ${MAX_SCHEDULES_RANGE.max}.`,
    });
  } else if (max < declared) {
    errors.push({
      field: 'maxSchedules',
      code: 'below_declared',
      message: `O app declara ${declared} agendas; o máximo não pode ficar abaixo disso.`,
    });
  }

  const interval = input.minIntervalMinutes;
  if (!(MIN_INTERVAL_OPTIONS as readonly number[]).includes(interval)) {
    errors.push({
      field: 'minIntervalMinutes',
      code: 'not_allowed',
      message: 'O intervalo mínimo é de 1, 5 ou 15 minutos.',
    });
  }

  const concurrent = input.maxConcurrentRuns;
  if (!Number.isInteger(concurrent)) {
    errors.push({
      field: 'maxConcurrentRuns',
      code: 'not_integer',
      message: 'As execuções simultâneas precisam ser um número inteiro.',
    });
  } else if (concurrent < MAX_CONCURRENT_RUNS_RANGE.min || concurrent > MAX_CONCURRENT_RUNS_RANGE.max) {
    errors.push({
      field: 'maxConcurrentRuns',
      code: 'out_of_range',
      message: `As execuções simultâneas vão de ${MAX_CONCURRENT_RUNS_RANGE.min} a ${MAX_CONCURRENT_RUNS_RANGE.max}.`,
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, limits: { maxSchedules: max, minIntervalMinutes: interval, maxConcurrentRuns: concurrent } };
}

export class AppLimitsError extends Error {
  readonly errors: AppLimitsFieldError[];
  /** The first field in error, for a `BAD_REQUEST` that names it. */
  readonly field: AppLimitsField;

  constructor(errors: AppLimitsFieldError[]) {
    super(errors.map((e) => e.message).join(' '));
    this.name = 'AppLimitsError';
    this.errors = errors;
    this.field = errors[0]!.field;
  }
}

export class AppNotFoundError extends Error {
  constructor(slug: string) {
    super(`app ${slug} not found`);
    this.name = 'AppNotFoundError';
  }
}

// ---------------------------------------------------------------------------
// "Pausada pelo limite" (BR-pv-13)

export interface LimitSchedule {
  id: string;
  cron: string;
  timezone: string;
  declaredOrder: number;
  paused: boolean;
  pausedReason: string | null;
}

export interface LimitPauseChange {
  id: string;
  paused: boolean;
  pausedReason: LimitPauseReason | null;
}

/** Shortest gap of a schedule in minutes; null when the expression does not parse. */
export function scheduleIntervalMinutes(schedule: Pick<LimitSchedule, 'cron' | 'timezone'>): number | null {
  const parsed = safeParseSchedule({ cron: schedule.cron, timezone: schedule.timezone });
  if (!parsed.ok) return null;
  return minIntervalMinutes(parsed.schedule);
}

/**
 * The pause state each schedule should have under `limits`, walking the
 * declared order. Returns only the schedules whose state changes. Schedules
 * paused for any reason that is not a limit (the owner) are left as they are.
 */
export function computeLimitPauses(schedules: readonly LimitSchedule[], limits: AppLimits): LimitPauseChange[] {
  const ordered = [...schedules].sort(
    (a, b) => a.declaredOrder - b.declaredOrder || Number(a.id) - Number(b.id) || a.id.localeCompare(b.id),
  );
  const changes: LimitPauseChange[] = [];
  let slots = 0;
  for (const schedule of ordered) {
    const interval = scheduleIntervalMinutes(schedule);
    let reason: LimitPauseReason | null = null;
    if (interval !== null && interval < limits.minIntervalMinutes) reason = LIMIT_PAUSE_REASONS.minInterval;
    else if (slots >= limits.maxSchedules) reason = LIMIT_PAUSE_REASONS.maxSchedules;
    else slots += 1;

    const managed = !schedule.paused || isLimitPauseReason(schedule.pausedReason);
    if (!managed) continue;
    const paused = reason !== null;
    if (schedule.paused !== paused || (schedule.pausedReason ?? null) !== reason) {
      changes.push({ id: schedule.id, paused, pausedReason: reason });
    }
  }
  return changes;
}

// ---------------------------------------------------------------------------
// Persistence

export interface AppLimitsStore {
  findApp(slug: string): Promise<({ id: string } & AppLimits) | null>;
  listSchedules(appId: string): Promise<LimitSchedule[]>;
  saveLimits(appId: string, limits: AppLimits): Promise<void>;
  applyPauses(changes: readonly LimitPauseChange[]): Promise<void>;
  /** bg_max_concurrent_runs of each app id given; missing apps are left out. */
  maxConcurrentRuns(appIds: readonly string[]): Promise<Map<string, number>>;
}

export interface AppLimitsView extends AppLimits {
  /** Schedules the app declares ("Em uso: N"). */
  inUse: number;
  /** Of those, how many are paused by a limit right now. */
  pausedByLimit: number;
}

export interface SetAppLimitsResult {
  previous: AppLimits;
  limits: AppLimitsView;
  changes: LimitPauseChange[];
}

export class AppLimitsService {
  constructor(private readonly store: AppLimitsStore) {}

  async get(slug: string): Promise<AppLimitsView> {
    const app = await this.store.findApp(slug);
    if (!app) throw new AppNotFoundError(slug);
    const schedules = await this.store.listSchedules(app.id);
    return view(app, schedules);
  }

  /** Validates, saves and re-pauses in declared order. Throws AppLimitsError naming the field. */
  async set(slug: string, input: AppLimits): Promise<SetAppLimitsResult> {
    const app = await this.store.findApp(slug);
    if (!app) throw new AppNotFoundError(slug);
    const schedules = await this.store.listSchedules(app.id);
    const validation = validateAppLimits(input, { declaredSchedules: schedules.length });
    if (!validation.ok) throw new AppLimitsError(validation.errors);
    await this.store.saveLimits(app.id, validation.limits);
    const changes = computeLimitPauses(schedules, validation.limits);
    await this.store.applyPauses(changes);
    const byId = new Map(changes.map((c) => [c.id, c]));
    const after = schedules.map((s) => ({ ...s, ...(byId.get(s.id) ?? {}) }));
    return {
      previous: pickLimits(app),
      limits: view(validation.limits, after),
      changes,
    };
  }

  /** For the declaration sync: re-pauses an app's schedules under its current limits. */
  async recalculate(slug: string): Promise<LimitPauseChange[]> {
    const app = await this.store.findApp(slug);
    if (!app) throw new AppNotFoundError(slug);
    const changes = computeLimitPauses(await this.store.listSchedules(app.id), pickLimits(app));
    await this.store.applyPauses(changes);
    return changes;
  }
}

function pickLimits(source: AppLimits): AppLimits {
  return {
    maxSchedules: source.maxSchedules,
    minIntervalMinutes: source.minIntervalMinutes,
    maxConcurrentRuns: source.maxConcurrentRuns,
  };
}

function view(limits: AppLimits, schedules: readonly LimitSchedule[]): AppLimitsView {
  return {
    ...pickLimits(limits),
    inUse: schedules.length,
    pausedByLimit: schedules.filter((s) => s.paused && isLimitPauseReason(s.pausedReason)).length,
  };
}

/**
 * The engine's per-app cap (AC-pv-41): reads `bg_max_concurrent_runs` for the
 * apps with queued runs. Pass as `loadMaxConcurrentRuns` to BackgroundEngine.
 */
export function createConcurrencyLimitLoader(
  store: Pick<AppLimitsStore, 'maxConcurrentRuns'>,
): (appIds: readonly string[]) => Promise<Map<string, number>> {
  return (appIds) => store.maxConcurrentRuns(appIds);
}

export class PrismaAppLimitsStore implements AppLimitsStore {
  constructor(private readonly prisma: PrismaClient) {}

  async findApp(slug: string): Promise<({ id: string } & AppLimits) | null> {
    const app = await this.prisma.app.findUnique({
      where: { slug },
      select: { id: true, bgMaxSchedules: true, bgMinIntervalMinutes: true, bgMaxConcurrentRuns: true },
    });
    if (!app) return null;
    return {
      id: app.id.toString(),
      maxSchedules: app.bgMaxSchedules,
      minIntervalMinutes: app.bgMinIntervalMinutes,
      maxConcurrentRuns: app.bgMaxConcurrentRuns,
    };
  }

  async listSchedules(appId: string): Promise<LimitSchedule[]> {
    const rows = await this.prisma.backgroundSchedule.findMany({
      where: { appId: BigInt(appId), origin: 'app' },
      select: { id: true, cron: true, timezone: true, declaredOrder: true, paused: true, pausedReason: true },
      orderBy: [{ declaredOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      cron: row.cron,
      timezone: row.timezone,
      declaredOrder: row.declaredOrder,
      paused: row.paused,
      pausedReason: row.pausedReason,
    }));
  }

  async saveLimits(appId: string, limits: AppLimits): Promise<void> {
    await this.prisma.app.update({
      where: { id: BigInt(appId) },
      data: {
        bgMaxSchedules: limits.maxSchedules,
        bgMinIntervalMinutes: limits.minIntervalMinutes,
        bgMaxConcurrentRuns: limits.maxConcurrentRuns,
      },
    });
  }

  async applyPauses(changes: readonly LimitPauseChange[]): Promise<void> {
    if (changes.length === 0) return;
    await this.prisma.$transaction(
      changes.map((change) =>
        this.prisma.backgroundSchedule.update({
          where: { id: BigInt(change.id) },
          data: { paused: change.paused, pausedReason: change.pausedReason },
        }),
      ),
    );
  }

  async maxConcurrentRuns(appIds: readonly string[]): Promise<Map<string, number>> {
    const limits = new Map<string, number>();
    if (appIds.length === 0) return limits;
    const rows = await this.prisma.app.findMany({
      where: { id: { in: [...new Set(appIds)].map((id) => BigInt(id)) } },
      select: { id: true, bgMaxConcurrentRuns: true },
    });
    for (const row of rows) limits.set(row.id.toString(), row.bgMaxConcurrentRuns);
    return limits;
  }
}
