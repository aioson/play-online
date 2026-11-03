import { describe, expect, it } from 'vitest';

import {
  planSchedule,
  planTick,
  selectDispatchable,
  type PlanSchedule,
} from '../../src/background/schedule-plan.js';
import {
  MAX_RUN_ATTEMPTS,
  clampTimeoutSeconds,
  retryDelayMs,
  scheduleDedupKey,
} from '../../src/background/types.js';

const at = (hhmmss: string) => new Date(`2026-10-01T${hhmmss}Z`);

function schedule(overrides: Partial<PlanSchedule> = {}): PlanSchedule {
  return {
    id: 'sch-1',
    appId: 'app-1',
    cron: '* * * * *',
    timezone: 'UTC',
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    paused: false,
    lastScheduledFor: at('12:00:00'),
    createdAt: at('00:00:00'),
    ...overrides,
  };
}

const summary = (runs: ReturnType<typeof planSchedule>['runs']) =>
  runs.map((r) => `${r.scheduledFor.toISOString().slice(11, 16)} ${r.status} ${r.trigger}`);

describe('on-time beats', () => {
  it('a beat right after the minute queues exactly that occurrence', () => {
    const plan = planSchedule(schedule(), { now: at('12:01:02'), hasActiveRun: false });
    expect(summary(plan.runs)).toEqual(['12:01 queued schedule']);
    expect(plan.runs[0]?.dedupKey).toBe('s:sch-1:2026-10-01T12:01Z');
    expect(plan.lastScheduledFor?.toISOString()).toBe('2026-10-01T12:01:00.000Z');
    expect(plan.nextRunAt?.toISOString()).toBe('2026-10-01T12:02:00.000Z');
    expect(plan.counts).toEqual({ due: 1, recovered: 0, missed: 0, skipped: 0 });
  });

  it('replaying the same tick after the cursor advanced plans nothing (RULE-pv-11)', () => {
    const first = planSchedule(schedule(), { now: at('12:01:02'), hasActiveRun: false });
    const again = planSchedule(schedule({ lastScheduledFor: first.lastScheduledFor }), {
      now: at('12:01:40'),
      hasActiveRun: false,
    });
    expect(again.runs).toEqual([]);
  });

  it('a beat a few seconds late still treats the previous minute as on time', () => {
    const plan = planSchedule(schedule(), { now: at('12:02:01'), hasActiveRun: false });
    expect(summary(plan.runs)).toEqual(['12:01 queued schedule', '12:02 queued schedule']);
  });

  it('nothing due yet produces no rows and keeps the cursor', () => {
    const plan = planSchedule(schedule({ cron: '0 3 * * *' }), { now: at('12:30:00'), hasActiveRun: false });
    expect(plan.runs).toEqual([]);
    expect(plan.lastScheduledFor?.toISOString()).toBe('2026-10-01T12:00:00.000Z');
  });
});

describe('missed policies with beats missing (AC-pv-10)', () => {
  // Last beat handled 12:00; beats stopped and came back at 12:06:05.
  // Occurrences 12:01..12:04 are older than the on-time window; 12:05 and 12:06 are on time.
  const now = at('12:06:05');

  it('AC-pv-10 / BR-pv-01 skip: the missed ones appear as missed, nothing is recovered', () => {
    const plan = planSchedule(schedule({ missedPolicy: 'skip' }), { now, hasActiveRun: false });
    expect(summary(plan.runs)).toEqual([
      '12:01 missed schedule',
      '12:02 missed schedule',
      '12:03 missed schedule',
      '12:04 missed schedule',
      '12:05 queued schedule',
      '12:06 queued schedule',
    ]);
    expect(plan.counts).toEqual({ due: 2, recovered: 0, missed: 4, skipped: 0 });
  });

  it('AC-pv-10 / BR-pv-02 catch_up_once: missed ones appear as missed and a single recovery runs', () => {
    const plan = planSchedule(schedule({ missedPolicy: 'catch_up_once', cron: '*/2 * * * *' }), {
      now: at('12:13:30'),
      hasActiveRun: false,
    });
    // 12:02..12:10 missed (5), 12:12 on time.
    expect(summary(plan.runs)).toEqual([
      '12:02 missed schedule',
      '12:04 missed schedule',
      '12:06 missed schedule',
      '12:08 missed schedule',
      '12:10 queued recovery',
      '12:12 queued schedule',
    ]);
    expect(plan.runs.filter((r) => r.trigger === 'recovery')).toHaveLength(1);
    expect(plan.counts).toEqual({ due: 1, recovered: 1, missed: 4, skipped: 0 });
  });

  it('AC-pv-10 / BR-pv-02 catch_up_once is the default and recovers even with no on-time occurrence', () => {
    const plan = planSchedule(schedule({ cron: '0 * * * *', lastScheduledFor: at('08:00:00') }), {
      now: at('12:30:00'),
      hasActiveRun: false,
    });
    expect(summary(plan.runs)).toEqual([
      '09:00 missed schedule',
      '10:00 missed schedule',
      '11:00 missed schedule',
      '12:00 queued recovery',
    ]);
  });

  it('AC-pv-10 / BR-pv-03 run_all: each missed one runs, in order', () => {
    const plan = planSchedule(schedule({ missedPolicy: 'run_all' }), { now, hasActiveRun: false });
    expect(summary(plan.runs)).toEqual([
      '12:01 queued recovery',
      '12:02 queued recovery',
      '12:03 queued recovery',
      '12:04 queued recovery',
      '12:05 queued schedule',
      '12:06 queued schedule',
    ]);
    expect(plan.counts).toEqual({ due: 2, recovered: 4, missed: 0, skipped: 0 });
  });

  it('every planned row has its own minute key, whatever the policy (RULE-pv-11)', () => {
    for (const missedPolicy of ['skip', 'catch_up_once', 'run_all'] as const) {
      const plan = planSchedule(schedule({ missedPolicy }), { now, hasActiveRun: false });
      const keys = plan.runs.map((r) => r.dedupKey);
      expect(new Set(keys).size, missedPolicy).toBe(keys.length);
    }
  });

  it('missed occurrences older than one day are not enumerated', () => {
    const plan = planSchedule(
      schedule({ missedPolicy: 'skip', cron: '0 * * * *', lastScheduledFor: new Date('2026-09-20T00:00:00Z') }),
      { now: at('12:30:00'), hasActiveRun: false },
    );
    expect(plan.runs).toHaveLength(24);
    expect(plan.runs[0]?.scheduledFor.toISOString()).toBe('2026-09-30T13:00:00.000Z');
  });

  it('a paused schedule produces nothing and its cursor moves past the pause', () => {
    const plan = planSchedule(schedule({ paused: true }), { now, hasActiveRun: false });
    expect(plan.runs).toEqual([]);
    expect(plan.lastScheduledFor?.toISOString()).toBe('2026-10-01T12:06:00.000Z');
  });
});

describe('overlap policies with the previous run still active (AC-pv-11)', () => {
  it('AC-pv-11 / BR-pv-04 skip (default): the new occurrence is recorded as skipped', () => {
    const plan = planSchedule(schedule(), { now: at('12:01:02'), hasActiveRun: true });
    expect(summary(plan.runs)).toEqual(['12:01 skipped schedule']);
    expect(plan.counts).toEqual({ due: 0, recovered: 0, missed: 0, skipped: 1 });
  });

  it('AC-pv-11 / BR-pv-05 queue: the new occurrence waits in the queue', () => {
    const plan = planSchedule(schedule({ overlapPolicy: 'queue' }), { now: at('12:01:02'), hasActiveRun: true });
    expect(summary(plan.runs)).toEqual(['12:01 queued schedule']);
  });

  it('AC-pv-11 / BR-pv-05 queue: the waiting run only starts after the previous one finishes, right away', () => {
    const queued = [{ id: 'run-2', scheduleId: 'sch-1', appId: 'app-1', scheduledFor: at('12:01:00') }];
    const limit = () => 5;
    expect(
      selectDispatchable({
        queued,
        running: [{ scheduleId: 'sch-1', appId: 'app-1' }],
        maxConcurrentForApp: limit,
      }),
    ).toEqual([]);
    expect(selectDispatchable({ queued, running: [], maxConcurrentForApp: limit })).toEqual(['run-2']);
  });

  it('skip also applies to a catch_up_once recovery, but run_all recoveries still run', () => {
    const now = at('12:06:05');
    const catchUp = planSchedule(schedule(), { now, hasActiveRun: true });
    expect(catchUp.runs.filter((r) => r.status === 'queued')).toEqual([]);
    const runAll = planSchedule(schedule({ missedPolicy: 'run_all' }), { now, hasActiveRun: true });
    expect(summary(runAll.runs)).toEqual([
      '12:01 queued recovery',
      '12:02 queued recovery',
      '12:03 queued recovery',
      '12:04 queued recovery',
      '12:05 skipped schedule',
      '12:06 skipped schedule',
    ]);
  });
});

describe('selectDispatchable', () => {
  it('starts one run per schedule, oldest first (run_all keeps order)', () => {
    const queued = [
      { id: 'b', scheduleId: 'sch-1', appId: null, scheduledFor: at('12:02:00') },
      { id: 'a', scheduleId: 'sch-1', appId: null, scheduledFor: at('12:01:00') },
      { id: 'c', scheduleId: 'sch-2', appId: null, scheduledFor: at('12:03:00') },
    ];
    expect(selectDispatchable({ queued, running: [], maxConcurrentForApp: () => 1 })).toEqual(['a', 'c']);
  });

  it('respects the per-app simultaneous run limit', () => {
    const queued = [
      { id: 'x', scheduleId: 'sch-1', appId: 'app-1', scheduledFor: at('12:01:00') },
      { id: 'y', scheduleId: 'sch-2', appId: 'app-1', scheduledFor: at('12:01:00') },
      { id: 'z', scheduleId: 'sch-3', appId: 'app-2', scheduledFor: at('12:01:00') },
    ];
    expect(
      selectDispatchable({
        queued,
        running: [{ scheduleId: 'sch-9', appId: 'app-1' }],
        maxConcurrentForApp: () => 2,
      }),
    ).toEqual(['x', 'z']);
  });
});

describe('planTick', () => {
  it('aggregates plans and isolates a schedule whose expression no longer parses', () => {
    const tick = planTick({
      now: at('12:01:02'),
      schedules: [schedule(), schedule({ id: 'sch-bad', cron: 'nope' }), schedule({ id: 'sch-2' })],
      activeScheduleIds: new Set(['sch-2']),
    });
    expect(tick.runs.map((r) => `${r.scheduleId} ${r.status}`)).toEqual(['sch-1 queued', 'sch-2 skipped']);
    expect(tick.totals).toEqual({ due: 1, recovered: 0, missed: 0, skipped: 1 });
    expect(tick.errors.map((e) => e.scheduleId)).toEqual(['sch-bad']);
  });
});

describe('engine constants', () => {
  it('retries at 1, 5 and 30 min, then closes (AC-pv-12 context)', () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([60_000, 300_000, 1_800_000, null]);
    expect(MAX_RUN_ATTEMPTS).toBe(4);
  });

  it('time limit defaults to 60 s and is capped at 15 min (AC-pv-13 context)', () => {
    expect(clampTimeoutSeconds(undefined)).toBe(60);
    expect(clampTimeoutSeconds(5000)).toBe(900);
    expect(clampTimeoutSeconds(0)).toBe(1);
  });

  it('dedup key is the schedule plus the UTC minute', () => {
    expect(scheduleDedupKey('abc', new Date('2026-10-01T12:01:59.999Z'))).toBe('s:abc:2026-10-01T12:01Z');
  });
});
