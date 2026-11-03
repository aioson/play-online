import { describe, expect, it } from 'vitest';

import {
  AppLimitsService,
  DEFAULT_APP_LIMITS,
  type AppLimits,
  type AppLimitsStore,
  type LimitPauseChange,
  type LimitSchedule,
} from '../../src/background/limits.js';
import {
  appScheduleKey,
  DeclarationSync,
  planDeclarationSync,
  type DeclarationStore,
  type DeclarationSyncPlan,
  type ScheduleDeclarationInput,
  type StoredAppSchedule,
} from '../../src/background/declarations.js';

// Declaration sync (CAP-pv-manifest-declarations, AC-pv-26): a new schedule
// appears, a removed one goes away with its runs kept in the history (app
// unlinked from the schedule), a changed one changes, and the owner's
// adjustment and pause survive. The in-memory store mirrors the database
// relation `background_runs.schedule_id ON DELETE SET NULL`.

const NOW = new Date('2026-10-01T12:00:30Z');

function decl(name: string, partial: Partial<ScheduleDeclarationInput> = {}): ScheduleDeclarationInput {
  return {
    name,
    route: `/api/${name}`,
    method: 'POST',
    cron: '* * * * *',
    every: null,
    timezone: 'America/Sao_Paulo',
    timeout: 60,
    missed: 'catch_up_once',
    overlap: 'skip',
    ...partial,
  };
}

interface Row extends StoredAppSchedule {
  appId: string;
  scheduleKey: string;
  paused: boolean;
  pausedReason: string | null;
  nextRunAt: Date | null;
  lastScheduledFor: Date | null;
}

interface Run {
  id: string;
  scheduleId: string | null;
  appId: string | null;
  name: string;
}

class MemoryState {
  rows: Row[] = [];
  runs: Run[] = [];
  limits = new Map<string, AppLimits>();
  seq = 0;
}

class MemoryDeclarationStore implements DeclarationStore {
  applied: DeclarationSyncPlan[] = [];
  constructor(private readonly state: MemoryState) {}

  async listAppSchedules(appId: string): Promise<StoredAppSchedule[]> {
    return this.state.rows.filter((r) => r.appId === appId).sort((a, b) => a.declaredOrder - b.declaredOrder);
  }

  async apply(appId: string, plan: DeclarationSyncPlan): Promise<{ createdIds: string[] }> {
    this.applied.push(plan);
    const removed = new Set(plan.remove);
    this.state.rows = this.state.rows.filter((r) => !(r.appId === appId && removed.has(r.id)));
    for (const run of this.state.runs) if (run.scheduleId && removed.has(run.scheduleId)) run.scheduleId = null;
    for (const update of plan.update) {
      const row = this.state.rows.find((r) => r.id === update.id)!;
      Object.assign(row, update.data);
    }
    const createdIds = plan.create.map((create) => {
      const id = String(++this.state.seq);
      this.state.rows.push({ id, appId, paused: false, pausedReason: null, lastScheduledFor: null, ...create });
      return id;
    });
    return { createdIds };
  }
}

class MemoryLimitsStore implements AppLimitsStore {
  constructor(
    private readonly state: MemoryState,
    private readonly slugs: Map<string, string>,
  ) {}
  async findApp(slug: string) {
    const id = this.slugs.get(slug);
    return id ? { id, ...(this.state.limits.get(id) ?? DEFAULT_APP_LIMITS) } : null;
  }
  async listSchedules(appId: string): Promise<LimitSchedule[]> {
    return this.state.rows.filter((r) => r.appId === appId);
  }
  async saveLimits(appId: string, limits: AppLimits) {
    this.state.limits.set(appId, limits);
  }
  async applyPauses(changes: readonly LimitPauseChange[]) {
    for (const change of changes) Object.assign(this.state.rows.find((r) => r.id === change.id)!, change);
  }
  async maxConcurrentRuns() {
    return new Map<string, number>();
  }
}

function setup() {
  const state = new MemoryState();
  const store = new MemoryDeclarationStore(state);
  const limits = new AppLimitsService(new MemoryLimitsStore(state, new Map([['bg-probe', '7']])));
  const sync = new DeclarationSync({ store, recalculateLimits: (slug) => limits.recalculate(slug), now: () => NOW });
  const app = { id: '7', slug: 'bg-probe' };
  const byName = (name: string) => state.rows.find((r) => r.name === name);
  return { state, store, sync, app, byName };
}

describe('DeclarationSync.sync — install', () => {
  it('creates every declared schedule in declared order with its key and next run', async () => {
    const { state, sync, app, byName } = setup();
    const result = await sync.sync(app, { schedules: [decl('tick'), decl('falha', { cron: '*/5 * * * *' })] });
    expect(result.created).toHaveLength(2);
    expect(state.rows.map((r) => r.name)).toEqual(['tick', 'falha']);
    expect(byName('tick')).toMatchObject({
      scheduleKey: appScheduleKey('7', 'tick'),
      route: '/api/tick',
      declaredOrder: 0,
      timeoutSeconds: 60,
      missedPolicy: 'catch_up_once',
      overlapPolicy: 'skip',
      paused: false,
    });
    expect(byName('falha')!.declaredOrder).toBe(1);
    expect(byName('tick')!.nextRunAt).toEqual(new Date('2026-10-01T12:01:00Z'));
  });

  it('a manifest without schedules creates nothing', async () => {
    const { state, sync, app } = setup();
    expect(await sync.sync(app, { schedules: [] })).toEqual({ created: [], updated: [], removed: [] });
    expect(state.rows).toHaveLength(0);
  });
});

describe('DeclarationSync.sync — update (AC-pv-26)', () => {
  it('a new schedule appears, a removed one goes away keeping its runs, a changed one changes', async () => {
    const { state, sync, app, byName } = setup();
    const v1 = { schedules: [decl('tick'), decl('falha'), decl('lenta', { cron: '0 * * * *' })] };
    await sync.sync(app, v1);
    const removedScheduleId = byName('falha')!.id;
    state.runs.push({ id: 'r1', scheduleId: removedScheduleId, appId: '7', name: 'falha' });

    const v2 = { schedules: [decl('tick'), decl('lenta', { cron: '*/30 * * * *' }), decl('nova')] };
    const result = await sync.sync(app, v2, { previous: v1 });

    expect(state.rows.map((r) => r.name).sort()).toEqual(['lenta', 'nova', 'tick']);
    expect(result.removed).toEqual([removedScheduleId]);
    expect(result.created).toHaveLength(1);
    expect(byName('lenta')).toMatchObject({ cron: '*/30 * * * *', declaredOrder: 1, lastScheduledFor: NOW });
    expect(byName('nova')!.declaredOrder).toBe(2);
    // History kept, unlinked from the removed schedule, still the app's.
    expect(state.runs).toEqual([{ id: 'r1', scheduleId: null, appId: '7', name: 'falha' }]);
  });

  it('an unchanged declaration is a no-op', async () => {
    const { store, sync, app } = setup();
    const v1 = { schedules: [decl('tick')] };
    await sync.sync(app, v1);
    const result = await sync.sync(app, v1, { previous: v1 });
    expect(result).toEqual({ created: [], updated: [], removed: [] });
    expect(store.applied[1]).toEqual({ create: [], update: [], remove: [] });
  });

  it("keeps the owner's adjustment and pause when the declaration did not change them", async () => {
    const { sync, app, byName } = setup();
    const v1 = { schedules: [decl('tick')] };
    await sync.sync(app, v1);
    Object.assign(byName('tick')!, {
      timezone: 'UTC',
      missedPolicy: 'skip',
      overlapPolicy: 'queue',
      paused: true,
      pausedReason: 'owner',
    });

    const v2 = { schedules: [decl('tick', { route: '/api/tick2' })] };
    await sync.sync(app, v2, { previous: v1 });
    expect(byName('tick')).toMatchObject({
      route: '/api/tick2',
      timezone: 'UTC',
      missedPolicy: 'skip',
      overlapPolicy: 'queue',
      paused: true,
      pausedReason: 'owner',
    });
  });

  it('a declared change of timezone or policy overrides the stored value', async () => {
    const { sync, app, byName } = setup();
    const v1 = { schedules: [decl('tick')] };
    await sync.sync(app, v1);
    Object.assign(byName('tick')!, { timezone: 'UTC', missedPolicy: 'skip' });

    const v2 = { schedules: [decl('tick', { timezone: 'Europe/Lisbon', overlap: 'queue' })] };
    await sync.sync(app, v2, { previous: v1 });
    expect(byName('tick')).toMatchObject({ timezone: 'Europe/Lisbon', missedPolicy: 'skip', overlapPolicy: 'queue' });
  });

  it('without the previous declaration every stored timezone and policy is kept', async () => {
    const { sync, app, byName } = setup();
    await sync.sync(app, { schedules: [decl('tick')] });
    Object.assign(byName('tick')!, { timezone: 'UTC' });
    await sync.sync(app, { schedules: [decl('tick', { timezone: 'Europe/Lisbon' })] });
    expect(byName('tick')!.timezone).toBe('UTC');
  });

  it('recalculates the limits in declared order after the sync', async () => {
    const { state, sync, app, byName } = setup();
    state.limits.set('7', { ...DEFAULT_APP_LIMITS, maxSchedules: 1 });
    await sync.sync(app, { schedules: [decl('tick'), decl('falha')] });
    expect(byName('tick')).toMatchObject({ paused: false, pausedReason: null });
    expect(byName('falha')).toMatchObject({ paused: true, pausedReason: 'limit_max_schedules' });

    // Removing the first frees the slot for the second.
    await sync.sync(app, { schedules: [decl('falha')] });
    expect(byName('falha')).toMatchObject({ paused: false, pausedReason: null });
  });
});

describe('DeclarationSync.sync — uninstall-like removal (AC-pv-26)', () => {
  it('an empty declaration removes every schedule and keeps every run', async () => {
    const { state, sync, app } = setup();
    await sync.sync(app, { schedules: [decl('tick'), decl('falha')] });
    for (const row of [...state.rows]) state.runs.push({ id: `r-${row.id}`, scheduleId: row.id, appId: '7', name: row.name });
    const result = await sync.sync(app, { schedules: [] });
    expect(result.removed).toHaveLength(2);
    expect(state.rows).toHaveLength(0);
    expect(state.runs.map((r) => r.scheduleId)).toEqual([null, null]);
  });
});

describe('planDeclarationSync', () => {
  it("never touches another app's rows", () => {
    const plan = planDeclarationSync({ appId: '7', stored: [], declared: [decl('tick')], now: NOW });
    expect(plan.create[0]!.scheduleKey).toBe('app:7:tick');
    expect(plan.remove).toEqual([]);
  });
});
