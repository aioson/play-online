import { describe, expect, it } from 'vitest';

import {
  BackgroundEngine,
  INSTALLATION_SUSPENDED_REASON,
  RunStateError,
  presentSchedulesForInstallation,
  type TickOptions,
  type TickResult,
} from '../../src/background/engine.js';
import {
  DEFAULT_PLAY_ROOT,
  DEFAULT_PLAY_SRC,
  HeartbeatService,
  heartbeatStateFor,
  repairCommand,
  type BeatRecord,
  type HeartbeatStore,
  type NewBeat,
} from '../../src/background/heartbeat.js';
import type { BackgroundRunStore, RunRecord, ScheduleCursor, ScheduleRecord } from '../../src/background/run-store.js';
import type { PlannedRun } from '../../src/background/schedule-plan.js';
import type { RunStatus } from '../../src/background/types.js';

// CAP-pv-heartbeat: the state thresholds (AC-pv-03), recovered and skipped
// after a gap (AC-pv-04), the beat test and the missed beats with their reason
// (AC-pv-05), and the repair command.

const T0 = new Date('2026-10-01T12:00:00Z');
const at = (minutes: number, seconds = 0) => new Date(T0.getTime() + minutes * 60_000 + seconds * 1000);

class MemoryHeartbeatStore implements HeartbeatStore {
  beats: BeatRecord[] = [];
  private nextId = 1;

  async insertBeat(beat: NewBeat): Promise<BeatRecord> {
    const record: BeatRecord = {
      id: String(this.nextId++),
      source: beat.source,
      ok: beat.ok,
      reason: beat.reason ?? null,
      receivedAt: beat.receivedAt,
      responseMs: beat.responseMs ?? null,
      due: beat.due ?? 0,
      recovered: beat.recovered ?? 0,
      skipped: beat.skipped ?? 0,
      installationState: beat.installationState ?? null,
    };
    this.beats.push(record);
    this.beats.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
    return record;
  }

  private stateBeats() {
    return this.beats.filter((b) => b.ok && (b.source === 'system' || b.source === 'operator'));
  }

  async lastStateBeat() {
    return this.stateBeats().at(-1) ?? null;
  }

  async firstStateBeat() {
    return this.stateBeats()[0] ?? null;
  }

  async listBeatsSince(since: Date) {
    return this.beats.filter((b) => b.receivedAt.getTime() >= since.getTime());
  }
}

function tickResult(partial: Partial<TickResult> = {}): TickResult {
  return {
    due: 0,
    recovered: 0,
    missed: 0,
    skipped: 0,
    materialized: 0,
    released: 0,
    started: [],
    errors: [],
    ...partial,
  };
}

function schedule(partial: Partial<ScheduleRecord>): ScheduleRecord {
  return {
    id: '1',
    scheduleKey: 'app:1:job',
    appId: '1',
    appSlug: 'bg-probe',
    origin: 'app',
    name: 'job',
    route: '/job',
    method: 'POST',
    cron: '* * * * *',
    timezone: 'UTC',
    timeoutSeconds: 60,
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    paused: false,
    lastScheduledFor: null,
    createdAt: T0,
    ...partial,
  };
}

function setup(opts: {
  now: () => Date;
  schedules?: ScheduleRecord[];
  queued?: number;
  tick?: TickResult;
  heartbeatSource?: string | null;
}) {
  const store = new MemoryHeartbeatStore();
  const ticks: TickOptions[] = [];
  const service = new HeartbeatService({
    store,
    runStore: {
      listSchedules: async () => opts.schedules ?? [],
      listByStatus: async (statuses: readonly RunStatus[]) =>
        statuses.includes('queued')
          ? Array.from({ length: opts.queued ?? 0 }, (_, i) => ({ id: String(i) }) as RunRecord)
          : [],
    },
    engine: {
      tick: async (tickOpts?: TickOptions) => {
        ticks.push(tickOpts ?? {});
        return opts.tick ?? tickResult();
      },
    },
    now: opts.now,
    heartbeatSource: opts.heartbeatSource ?? null,
    rootDir: DEFAULT_PLAY_ROOT,
    srcDir: DEFAULT_PLAY_SRC,
    user: 'aioson',
  });
  return { store, service, ticks };
}

describe('heartbeat state thresholds (AC-pv-03)', () => {
  it('is Batendo up to 2 min, Atrasado up to 5 min and Parado beyond', () => {
    expect(heartbeatStateFor(at(0), at(0, 30))).toBe('beating');
    expect(heartbeatStateFor(at(0), at(2))).toBe('beating');
    expect(heartbeatStateFor(at(0), at(2, 1))).toBe('late');
    expect(heartbeatStateFor(at(0), at(5))).toBe('late');
    expect(heartbeatStateFor(at(0), at(5, 1))).toBe('stopped');
    expect(heartbeatStateFor(null, at(0))).toBe('stopped');
  });

  it('reports Parado há N min with the waiting runs and the repair command once the timer stops', async () => {
    let now = at(0);
    const { service } = setup({
      now: () => now,
      schedules: [schedule({ lastScheduledFor: at(0) })],
      queued: 1,
    });
    await service.beat({ source: 'system' });

    now = at(3);
    expect((await service.heartbeatStatus(now)).state).toBe('late');

    now = at(7, 10);
    const status = await service.heartbeatStatus(now);
    expect(status.state).toBe('stopped');
    expect(status.minutesSinceLastBeat).toBe(7);
    // Occurrences 12:01..12:07 of the active schedule plus one queued run.
    expect(status.waiting).toBe(8);
    expect(status.mode).toBe('vps');
    expect(status.repairCommand).toBe(`sudo bash ${DEFAULT_PLAY_SRC}/scripts/install.sh --repair-heartbeat`);
  });

  it('ignores paused schedules when counting the waiting runs', async () => {
    const { service } = setup({
      now: () => at(10),
      schedules: [schedule({ paused: true, lastScheduledFor: at(0) })],
    });
    expect((await service.heartbeatStatus(at(10))).waiting).toBe(0);
  });

  it('a manual beat is recorded but does not change the state', async () => {
    let now = at(0);
    const { service, store } = setup({ now: () => now });
    await service.beat({ source: 'system' });
    now = at(6);
    await service.beat({ source: 'manual' });

    const status = await service.heartbeatStatus(now);
    expect(status.state).toBe('stopped');
    expect(status.lastBeatAt).toEqual(at(0));
    expect(store.beats.map((b) => b.source)).toEqual(['system', 'manual']);
  });
});

describe('beat records recovered and skipped runs (AC-pv-04)', () => {
  it('the beat that comes back after a gap stores the tick counts and the status shows them', async () => {
    let now = at(0);
    const tick = { value: tickResult() };
    const store = new MemoryHeartbeatStore();
    const service = new HeartbeatService({
      store,
      runStore: { listSchedules: async () => [], listByStatus: async () => [] },
      engine: { tick: async () => tick.value },
      now: () => now,
      srcDir: DEFAULT_PLAY_SRC,
      user: 'aioson',
    });
    await service.beat({ source: 'system' });

    now = at(9);
    tick.value = tickResult({ due: 4, recovered: 2, missed: 5 });
    const result = await service.beat({ source: 'system' });

    expect(result.beat).toMatchObject({ due: 4, recovered: 2, skipped: 5 });
    const status = await service.heartbeatStatus(at(9, 20));
    expect(status.state).toBe('beating');
    expect(status.lastReturn).toEqual({ at: at(9), recovered: 2, skipped: 5 });
  });

  it('does not plan while the installation is suspended (hosted)', async () => {
    const { service, ticks, store } = setup({ now: () => at(0) });
    await service.beat({ source: 'operator', installationState: 'suspended' });
    await service.beat({ source: 'operator', installationState: 'active' });
    expect(ticks).toEqual([{ suspended: true }, { suspended: false }]);
    expect(store.beats[0]!.installationState).toBe('suspended');
  });

  it('ignores installation state supplied by a non-operator beat', async () => {
    const { service, ticks, store } = setup({ now: () => at(0) });
    await service.beat({ source: 'system', installationState: 'suspended' });

    expect(ticks).toEqual([{ suspended: false }]);
    expect(store.beats[0]!.installationState).toBeNull();
    expect((await service.heartbeatStatus(at(0, 30))).installationState).toBe('active');
  });
});

describe('beat test and missed beats (AC-pv-05)', () => {
  it('"Testar batida agora" returns the time and the core response time', async () => {
    const clock = [at(0), at(0, 1)];
    let calls = 0;
    const { service } = setup({ now: () => clock[Math.min(calls++, 1)]! });
    const result = await service.beat({ source: 'manual' });
    expect(result.receivedAt).toEqual(at(0));
    expect(result.responseMs).toBe(1000);
    expect(result.beat.responseMs).toBe(1000);
  });

  it('lists the missed intervals of the last 24 h with the known reason', async () => {
    const { service, store } = setup({ now: () => at(0) });
    const beat = (minute: number, source = 'system', extra: Partial<NewBeat> = {}) =>
      store.insertBeat({ source, ok: true, receivedAt: at(minute, 1), ...extra });

    // Beats 12:00..12:02, nothing at 12:03-12:04 (scheduler did not call),
    // beat at 12:05, CLI found the core down at 12:06, beat 12:07, the core
    // restarted at 12:09 (boot marker), beats from 12:10 on.
    for (const m of [0, 1, 2, 5, 7, 10, 11]) await beat(m);
    await beat(6, 'system', { ok: false, reason: 'core_unreachable' });
    await beat(9, 'boot');

    const status = await service.heartbeatStatus(at(12, 30));
    expect(status.missed).toEqual([
      { from: at(3), to: at(5), minutes: 2, reason: 'no_beat' },
      { from: at(6), to: at(7), minutes: 1, reason: 'core_unreachable' },
      { from: at(8), to: at(10), minutes: 2, reason: 'core_restart' },
    ]);
  });

  it('a manual beat does not fill a missed minute', async () => {
    const { service, store } = setup({ now: () => at(0) });
    await store.insertBeat({ source: 'system', ok: true, receivedAt: at(0) });
    await store.insertBeat({ source: 'manual', ok: true, receivedAt: at(1, 5) });
    await store.insertBeat({ source: 'system', ok: true, receivedAt: at(2) });
    const status = await service.heartbeatStatus(at(2, 30));
    expect(status.missed).toEqual([{ from: at(1), to: at(2), minutes: 1, reason: 'no_beat' }]);
  });

  it('nothing counts as missed before the first beat or outside 24 h', async () => {
    const { service, store } = setup({ now: () => at(0) });
    expect((await service.heartbeatStatus(at(10))).missed).toEqual([]);

    await store.insertBeat({ source: 'system', ok: true, receivedAt: at(-60 * 30) });
    await store.insertBeat({ source: 'system', ok: true, receivedAt: at(0) });
    const status = await service.heartbeatStatus(at(0, 30));
    expect(status.missed).toHaveLength(1);
    expect(status.missed[0]!.from).toEqual(at(-60 * 24));
    expect(status.missed[0]!.to).toEqual(at(0));
  });
});

describe('mode and repair command', () => {
  it('adds --root, --src and --user only when they differ from the defaults', () => {
    expect(repairCommand({ rootDir: DEFAULT_PLAY_ROOT, srcDir: DEFAULT_PLAY_SRC, user: 'aioson' })).toBe(
      'sudo bash /opt/aioson/play-online-src/scripts/install.sh --repair-heartbeat',
    );
    expect(repairCommand({ rootDir: '/srv/play', srcDir: '/srv/play-src/', user: 'play' })).toBe(
      'sudo bash /srv/play-src/scripts/install.sh --repair-heartbeat --root /srv/play --src /srv/play-src --user play',
    );
  });

  it('is hosted, without a repair command, when the operator beats or the environment says so', async () => {
    const env = setup({ now: () => at(0), heartbeatSource: 'operator' });
    expect((await env.service.heartbeatStatus(at(0))).repairCommand).toBeNull();

    const beaten = setup({ now: () => at(0) });
    await beaten.service.beat({ source: 'operator' });
    const status = await beaten.service.heartbeatStatus(at(0, 30));
    expect(status.mode).toBe('hosted');
    expect(status.repairCommand).toBeNull();
  });

  it('records a boot marker that does not count as a beat', async () => {
    const { service, store } = setup({ now: () => at(0) });
    await service.recordBootMarker();
    expect(store.beats[0]!.source).toBe('boot');
    expect((await service.heartbeatStatus(at(0))).lastBeatAt).toBeNull();
  });
});

// CAP-pv-hosted-heartbeat: the operator's beat drives a hosted Play; a
// `suspended` beat stops new runs and the schedules read "instalação
// suspensa"; the first `active` beat applies the missed policy (AC-pv-06,
// RULE-pv-10); the hosted card never offers the repair command (AC-pv-47).

class PlanStore implements BackgroundRunStore {
  readonly runs: PlannedRun[] = [];
  constructor(readonly schedules: ScheduleRecord[]) {}
  async listSchedules() {
    return this.schedules;
  }
  async findSchedule(id: string) {
    return this.schedules.find((s) => s.id === id) ?? null;
  }
  async activeScheduleIds() {
    return new Set<string>();
  }
  async materialize(runs: readonly PlannedRun[]) {
    this.runs.push(...runs);
    return runs.length;
  }
  async saveCursors(cursors: readonly ScheduleCursor[]) {
    for (const cursor of cursors) {
      const s = this.schedules.find((x) => x.id === cursor.scheduleId)!;
      s.lastScheduledFor = cursor.lastScheduledFor;
    }
  }
  async createRun(): Promise<RunRecord | null> {
    throw new Error('no manual run expected');
  }
  async releaseDueRetries() {
    return 0;
  }
  async listByStatus() {
    return [] as RunRecord[];
  }
  async findRun() {
    return null;
  }
  async claimQueued() {
    return null;
  }
  async finish() {
    return false;
  }
  async scheduleRetry() {
    return false;
  }
  async cancelPending() {
    return false;
  }
}

function hostedSetup() {
  let now = at(0);
  const runStore = new PlanStore([schedule({ id: '7', lastScheduledFor: at(0) })]);
  const engine = new BackgroundEngine({ store: runStore, executors: {}, now: () => now });
  const store = new MemoryHeartbeatStore();
  const service = new HeartbeatService({
    store,
    runStore,
    engine,
    now: () => now,
    heartbeatSource: 'operator',
    srcDir: DEFAULT_PLAY_SRC,
    user: 'aioson',
  });
  return { service, engine, runStore, store, setNow: (d: Date) => (now = d) };
}

describe('hosted heartbeat (CAP-pv-hosted-heartbeat)', () => {
  it('AC-pv-06: the operator beat runs the schedules every minute', async () => {
    const env = hostedSetup();
    for (const m of [1, 2, 3]) {
      env.setNow(at(m, 2));
      await env.service.beat({ source: 'operator', installationState: 'active' });
    }
    expect(env.runStore.runs.map((r) => r.scheduledFor)).toEqual([at(1), at(2), at(3)]);
    const status = await env.service.heartbeatStatus(at(3, 30));
    expect(status).toMatchObject({ state: 'beating', mode: 'hosted', lastBeatSource: 'operator', installationState: 'active' });
  });

  it('AC-pv-06: suspended beats create no run, refuse manual runs and show the schedules paused', async () => {
    const env = hostedSetup();
    env.setNow(at(1, 2));
    await env.service.beat({ source: 'operator', installationState: 'active' });
    const before = env.runStore.runs.length;

    for (const m of [2, 3, 4, 5]) {
      env.setNow(at(m, 2));
      const result = await env.service.beat({ source: 'operator', installationState: 'suspended' });
      expect(result.tick).toMatchObject({ due: 0, recovered: 0, missed: 0, materialized: 0 });
    }
    expect(env.runStore.runs).toHaveLength(before);
    expect(env.engine.installationSuspended).toBe(true);
    await expect(env.engine.runNow('7')).rejects.toBeInstanceOf(RunStateError);
    await expect(env.engine.retry('1')).rejects.toBeInstanceOf(RunStateError);

    const status = await env.service.heartbeatStatus(at(5, 30));
    expect(status.installationState).toBe('suspended');
    const views = presentSchedulesForInstallation(
      [
        { name: 'job', state: 'active' as const, pausedReason: null, nextRunAt: at(6).toISOString() },
        { name: 'owner', state: 'paused' as const, pausedReason: 'owner', nextRunAt: null },
      ],
      status.installationState,
    );
    expect(views).toEqual([
      { name: 'job', state: 'paused', pausedReason: INSTALLATION_SUSPENDED_REASON, nextRunAt: null },
      { name: 'owner', state: 'paused', pausedReason: 'owner', nextRunAt: null },
    ]);
    expect(presentSchedulesForInstallation(views.slice(1), 'active')).toEqual(views.slice(1));
  });

  it('AC-pv-06: resuming applies the missed policy over the whole suspension (RULE-pv-10)', async () => {
    const env = hostedSetup();
    env.setNow(at(1, 2));
    await env.service.beat({ source: 'operator', installationState: 'active' });
    for (const m of [2, 3, 4, 5, 6, 7, 8, 9]) {
      env.setNow(at(m, 2));
      await env.service.beat({ source: 'operator', installationState: 'suspended' });
    }
    env.setNow(at(10, 2));
    const resumed = await env.service.beat({ source: 'operator', installationState: 'active' });

    // catch_up_once: one recovery run for the gap, the rest recorded missed.
    expect(resumed.tick.recovered).toBe(1);
    expect(resumed.tick.missed).toBeGreaterThan(0);
    expect(resumed.beat).toMatchObject({ recovered: 1, skipped: resumed.tick.missed, installationState: 'active' });
    expect(env.runStore.runs.filter((r) => r.trigger === 'recovery')).toHaveLength(1);
    expect(env.engine.installationSuspended).toBe(false);
    expect((await env.service.heartbeatStatus(at(10, 30))).installationState).toBe('active');
  });

  it('AC-pv-47: hosted Atrasado and Parado never carry the repair command', async () => {
    const env = hostedSetup();
    env.setNow(at(0, 1));
    await env.service.beat({ source: 'operator', installationState: 'active' });

    const late = await env.service.heartbeatStatus(at(4));
    expect(late).toMatchObject({ state: 'late', mode: 'hosted', repairCommand: null });
    const stopped = await env.service.heartbeatStatus(at(12));
    expect(stopped).toMatchObject({ state: 'stopped', mode: 'hosted', repairCommand: null, minutesSinceLastBeat: 11 });
  });

  it('a system beat never reads as a suspended installation', async () => {
    const { service, store } = setup({ now: () => at(0) });
    await store.insertBeat({ source: 'system', ok: true, receivedAt: at(0), installationState: 'suspended' });
    expect((await service.heartbeatStatus(at(0, 30))).installationState).toBe('active');
    await service.beat({ source: 'operator', installationState: 'suspended' });
    expect((await service.heartbeatStatus(at(0, 30))).installationState).toBe('suspended');
  });
});
