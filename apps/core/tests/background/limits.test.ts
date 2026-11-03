import { describe, expect, it } from 'vitest';

import {
  AppLimitsError,
  AppLimitsService,
  AppNotFoundError,
  computeLimitPauses,
  createConcurrencyLimitLoader,
  DEFAULT_APP_LIMITS,
  LIMIT_PAUSE_REASONS,
  scheduleIntervalMinutes,
  validateAppLimits,
  type AppLimits,
  type AppLimitsStore,
  type LimitPauseChange,
  type LimitSchedule,
} from '../../src/background/limits.js';

// Per-app limits (CAP-pv-app-limits, BR-pv-13, AC-pv-40). The Prisma store is
// a thin mapping; the rules live in `validateAppLimits` and
// `computeLimitPauses`, exercised here and through the service against an
// in-memory store.

function schedule(id: string, cron: string, extra: Partial<LimitSchedule> = {}): LimitSchedule {
  return { id, cron, timezone: 'America/Sao_Paulo', declaredOrder: Number(id), paused: false, pausedReason: null, ...extra };
}

const limits = (partial: Partial<AppLimits> = {}): AppLimits => ({ ...DEFAULT_APP_LIMITS, ...partial });

class MemoryLimitsStore implements AppLimitsStore {
  readonly apps = new Map<string, { id: string } & AppLimits>();
  readonly schedules = new Map<string, LimitSchedule[]>();

  addApp(slug: string, id: string, app: Partial<AppLimits> = {}, schedules: LimitSchedule[] = []): void {
    this.apps.set(slug, { id, ...limits(app) });
    this.schedules.set(id, schedules);
  }

  async findApp(slug: string) {
    const app = this.apps.get(slug);
    return app ? { ...app } : null;
  }

  async listSchedules(appId: string) {
    return (this.schedules.get(appId) ?? []).map((s) => ({ ...s }));
  }

  async saveLimits(appId: string, next: AppLimits) {
    for (const app of this.apps.values()) if (app.id === appId) Object.assign(app, next);
  }

  async applyPauses(changes: readonly LimitPauseChange[]) {
    for (const list of this.schedules.values()) {
      for (const s of list) {
        const change = changes.find((c) => c.id === s.id);
        if (change) Object.assign(s, { paused: change.paused, pausedReason: change.pausedReason });
      }
    }
  }

  async maxConcurrentRuns(appIds: readonly string[]) {
    const out = new Map<string, number>();
    for (const app of this.apps.values()) if (appIds.includes(app.id)) out.set(app.id, app.maxConcurrentRuns);
    return out;
  }
}

describe('validateAppLimits (AC-pv-40)', () => {
  it('accepts the defaults and every value in range', () => {
    expect(validateAppLimits(limits(), { declaredSchedules: 4 })).toEqual({ ok: true, limits: limits() });
    for (const minIntervalMinutes of [1, 5, 15]) {
      expect(validateAppLimits(limits({ maxSchedules: 50, maxConcurrentRuns: 10, minIntervalMinutes }), { declaredSchedules: 50 }).ok).toBe(
        true,
      );
    }
    expect(validateAppLimits(limits({ maxSchedules: 1, maxConcurrentRuns: 1 }), { declaredSchedules: 0 }).ok).toBe(true);
  });

  it('AC-pv-40: each field out of range gets its own specific message', () => {
    const result = validateAppLimits({ maxSchedules: 51, minIntervalMinutes: 10, maxConcurrentRuns: 0 }, { declaredSchedules: 2 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      { field: 'maxSchedules', code: 'out_of_range', message: 'O máximo de agendas vai de 1 a 50.' },
      { field: 'minIntervalMinutes', code: 'not_allowed', message: 'O intervalo mínimo é de 1, 5 ou 15 minutos.' },
      { field: 'maxConcurrentRuns', code: 'out_of_range', message: 'As execuções simultâneas vão de 1 a 10.' },
    ]);
  });

  it('AC-pv-40: the maximum never goes below the schedules the app declares', () => {
    const result = validateAppLimits(limits({ maxSchedules: 3 }), { declaredSchedules: 4 });
    expect(result).toEqual({
      ok: false,
      errors: [
        {
          field: 'maxSchedules',
          code: 'below_declared',
          message: 'O app declara 4 agendas; o máximo não pode ficar abaixo disso.',
        },
      ],
    });
  });

  it('AC-pv-40: fractions and non-numbers are refused with the field', () => {
    const result = validateAppLimits({ maxSchedules: 2.5, minIntervalMinutes: Number.NaN, maxConcurrentRuns: 1.5 }, { declaredSchedules: 0 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map((e) => [e.field, e.code])).toEqual([
      ['maxSchedules', 'not_integer'],
      ['minIntervalMinutes', 'not_allowed'],
      ['maxConcurrentRuns', 'not_integer'],
    ]);
  });
});

describe('computeLimitPauses (BR-pv-13, AC-pv-40)', () => {
  it('measures the shortest interval of a schedule', () => {
    expect(scheduleIntervalMinutes({ cron: '* * * * *', timezone: 'UTC' })).toBe(1);
    expect(scheduleIntervalMinutes({ cron: '*/5 * * * *', timezone: 'UTC' })).toBe(5);
    expect(scheduleIntervalMinutes({ cron: '0 3 * * *', timezone: 'UTC' })).toBe(1440);
    expect(scheduleIntervalMinutes({ cron: 'not a cron', timezone: 'UTC' })).toBeNull();
  });

  it('AC-pv-40: schedules past the maximum pause with the reason, in declared order', () => {
    const schedules = [schedule('3', '0 * * * *'), schedule('1', '0 * * * *'), schedule('2', '0 * * * *')];
    expect(computeLimitPauses(schedules, limits({ maxSchedules: 2 }))).toEqual([
      { id: '3', paused: true, pausedReason: LIMIT_PAUSE_REASONS.maxSchedules },
    ]);
  });

  it('AC-pv-40: a schedule more frequent than the minimum interval pauses and frees its slot', () => {
    const schedules = [schedule('1', '* * * * *'), schedule('2', '*/15 * * * *'), schedule('3', '0 * * * *')];
    expect(computeLimitPauses(schedules, limits({ maxSchedules: 2, minIntervalMinutes: 5 }))).toEqual([
      { id: '1', paused: true, pausedReason: 'limit_min_interval' },
    ]);
  });

  it('raising the limits resumes what the limit paused', () => {
    const schedules = [
      schedule('1', '* * * * *', { paused: true, pausedReason: 'limit_min_interval' }),
      schedule('2', '0 * * * *', { paused: true, pausedReason: 'limit_max_schedules' }),
    ];
    expect(computeLimitPauses(schedules, limits())).toEqual([
      { id: '1', paused: false, pausedReason: null },
      { id: '2', paused: false, pausedReason: null },
    ]);
  });

  it("never undoes the owner's pause, and that schedule still holds its slot", () => {
    const schedules = [
      schedule('1', '* * * * *', { paused: true, pausedReason: 'owner' }),
      schedule('2', '0 * * * *'),
    ];
    expect(computeLimitPauses(schedules, limits({ maxSchedules: 1 }))).toEqual([
      { id: '2', paused: true, pausedReason: 'limit_max_schedules' },
    ]);
    expect(computeLimitPauses(schedules, limits({ maxSchedules: 1, minIntervalMinutes: 15 }))).toEqual([]);
  });

  it('changes nothing when every schedule already has its state', () => {
    const schedules = [schedule('1', '0 * * * *'), schedule('2', '0 * * * *', { paused: true, pausedReason: 'limit_max_schedules' })];
    expect(computeLimitPauses(schedules, limits({ maxSchedules: 1 }))).toEqual([]);
  });
});

describe('AppLimitsService (AC-pv-40)', () => {
  it('get returns the limits with "Em uso" and what the limit paused', async () => {
    const store = new MemoryLimitsStore();
    store.addApp('bg-probe', '7', { maxSchedules: 4 }, [
      schedule('1', '0 * * * *'),
      schedule('2', '* * * * *', { paused: true, pausedReason: 'limit_min_interval' }),
    ]);
    const service = new AppLimitsService(store);
    expect(await service.get('bg-probe')).toEqual({
      maxSchedules: 4,
      minIntervalMinutes: 1,
      maxConcurrentRuns: 2,
      inUse: 2,
      pausedByLimit: 1,
    });
    await expect(service.get('nope')).rejects.toBeInstanceOf(AppNotFoundError);
  });

  it('AC-pv-40: set saves, re-pauses in declared order and reports the change', async () => {
    const store = new MemoryLimitsStore();
    store.addApp('bg-probe', '7', {}, [
      schedule('1', '* * * * *'),
      schedule('2', '*/5 * * * *'),
      schedule('3', '0 * * * *'),
      schedule('4', '0 3 * * *'),
    ]);
    const service = new AppLimitsService(store);
    const result = await service.set('bg-probe', { maxSchedules: 4, minIntervalMinutes: 5, maxConcurrentRuns: 3 });

    expect(result.previous).toEqual(DEFAULT_APP_LIMITS);
    expect(result.changes).toEqual([{ id: '1', paused: true, pausedReason: 'limit_min_interval' }]);
    expect(result.limits).toEqual({ maxSchedules: 4, minIntervalMinutes: 5, maxConcurrentRuns: 3, inUse: 4, pausedByLimit: 1 });
    expect(await store.findApp('bg-probe')).toMatchObject({ maxSchedules: 4, minIntervalMinutes: 5, maxConcurrentRuns: 3 });
    expect(store.schedules.get('7')![0]).toMatchObject({ paused: true, pausedReason: 'limit_min_interval' });
  });

  it('AC-pv-40: set out of range is refused naming the field and changes nothing', async () => {
    const store = new MemoryLimitsStore();
    store.addApp('bg-probe', '7', {}, [schedule('1', '0 * * * *'), schedule('2', '0 * * * *'), schedule('3', '0 * * * *')]);
    const service = new AppLimitsService(store);

    const error = await service
      .set('bg-probe', { maxSchedules: 2, minIntervalMinutes: 1, maxConcurrentRuns: 2 })
      .catch((err: unknown) => err);
    expect(error).toBeInstanceOf(AppLimitsError);
    expect((error as AppLimitsError).field).toBe('maxSchedules');
    expect((error as AppLimitsError).message).toBe('O app declara 3 agendas; o máximo não pode ficar abaixo disso.');

    const concurrent = await service
      .set('bg-probe', { maxSchedules: 10, minIntervalMinutes: 1, maxConcurrentRuns: 11 })
      .catch((err: unknown) => err);
    expect((concurrent as AppLimitsError).field).toBe('maxConcurrentRuns');
    expect(await store.findApp('bg-probe')).toMatchObject(DEFAULT_APP_LIMITS);
  });

  it('BR-pv-13: recalculate pauses what a new declaration puts past the stored limits', async () => {
    const store = new MemoryLimitsStore();
    store.addApp('bg-probe', '7', { maxSchedules: 2 }, [
      schedule('1', '0 * * * *'),
      schedule('2', '0 * * * *'),
      schedule('3', '0 * * * *'),
    ]);
    const changes = await new AppLimitsService(store).recalculate('bg-probe');
    expect(changes).toEqual([{ id: '3', paused: true, pausedReason: 'limit_max_schedules' }]);
  });

  it('AC-pv-41: the concurrency loader answers bg_max_concurrent_runs per app id', async () => {
    const store = new MemoryLimitsStore();
    store.addApp('a', '1', { maxConcurrentRuns: 4 });
    store.addApp('b', '2', { maxConcurrentRuns: 1 });
    const load = createConcurrencyLimitLoader(store);
    expect(await load(['1', '2', '99'])).toEqual(
      new Map([
        ['1', 4],
        ['2', 1],
      ]),
    );
  });
});
