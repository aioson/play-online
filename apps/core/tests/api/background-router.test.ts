// play-vivo Phase 1 — the `background` router (IF-pv-02, IF-pv-03, IF-pv-04).
// Same pattern as the other router tests: createCaller over a stubbed
// AppServices, no HTTP layer. The heartbeat and the staff are the real
// services over in-memory stores; the schedules live in a small in-memory
// stand-in for `prisma.backgroundSchedule`.
//
// AC-pv-05: "Testar batida agora" (`manual`) answers the time and the core's
//   response time and does not change the state; missed beats come with reason.
// AC-pv-17: pause, resume and run now through the real router; no create or
//   delete procedure exists.
// AC-pv-45: each owner action is audited as `background_owner_action` with the
//   author, the object and the action (RULE-pv-12).

import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import { BACKGROUND_AUDIT_SLUG } from '../../src/api/routers/background.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import type { TickOptions, TickResult } from '../../src/background/engine.js';
import {
  HeartbeatService,
  type BeatRecord,
  type HeartbeatStore,
  type NewBeat,
} from '../../src/background/heartbeat.js';
import type { RunRecord, ScheduleRecord } from '../../src/background/run-store.js';
import { StaffService, type StaffRun } from '../../src/background/staff.js';
import type { RunStatus } from '../../src/background/types.js';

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
  return { due: 0, recovered: 0, missed: 0, skipped: 0, materialized: 0, released: 0, started: [], errors: [], ...partial };
}

interface ScheduleRow {
  id: bigint;
  scheduleKey: string;
  origin: string;
  name: string;
  cron: string;
  timezone: string;
  paused: boolean;
  pausedReason: string | null;
  declaredOrder: number;
  nextRunAt: Date | null;
}

function systemRow(id: number, name: string, cron: string, declaredOrder: number): ScheduleRow {
  return {
    id: BigInt(id),
    scheduleKey: `system:${name}`,
    origin: 'system',
    name,
    cron,
    timezone: 'UTC',
    paused: false,
    pausedReason: null,
    declaredOrder,
    nextRunAt: null,
  };
}

function setup(opts: {
  tick?: Partial<TickResult>;
  clock?: { now: Date };
  staffRuns?: StaffRun[];
  actorUserId?: string;
} = {}) {
  const clock = opts.clock ?? { now: at(0, 5) };
  const now = () => clock.now;
  const beats = new MemoryHeartbeatStore();
  const tick = vi.fn(async (_opts?: TickOptions) => tickResult(opts.tick));
  const runNow = vi.fn(async (scheduleId: string) => ({ id: '901', scheduleId, status: 'running' }) as RunRecord);

  const schedules: ScheduleRow[] = [
    systemRow(1, 'audit_retention', '0 3 * * *', 2),
    systemRow(2, 'ai_revocation', '*/10 * * * *', 3),
    systemRow(3, 'runs_retention', '30 3 * * *', 4),
  ];
  const runs = [{ id: 77n, scheduleId: 1n, status: 'succeeded', scheduledFor: at(-60), startedAt: at(-60, 1) }];

  const heartbeat = new HeartbeatService({
    store: beats,
    runStore: {
      listSchedules: async () => [] as ScheduleRecord[],
      listByStatus: async (_statuses: readonly RunStatus[]) => [] as RunRecord[],
    },
    engine: { tick },
    now,
    heartbeatSource: null,
    rootDir: '/opt/aioson/play-online',
    srcDir: '/opt/aioson/play-online-src',
    user: 'aioson',
  });
  const staff = new StaffService({
    beats,
    runs: { listRunsSince: async () => opts.staffRuns ?? [] },
    now,
  });

  const auditLog = vi.fn();
  const prisma = {
    app: {
      findUnique: async ({ where }: { where: { slug: string } }) => (where.slug === 'atendimento' ? { id: 5n } : null),
    },
    backgroundSchedule: {
      findUnique: async ({ where }: { where: { scheduleKey: string } }) =>
        schedules.find((row) => row.scheduleKey === where.scheduleKey) ?? null,
      findMany: async () => [...schedules].sort((a, b) => a.declaredOrder - b.declaredOrder),
      update: async ({ where, data }: { where: { id: bigint }; data: Partial<ScheduleRow> }) => {
        const row = schedules.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return row;
      },
    },
    backgroundRun: {
      findFirst: async ({ where }: { where: { scheduleId: bigint } }) =>
        runs.find((run) => run.scheduleId === where.scheduleId) ?? null,
    },
  };

  const services = {
    prisma,
    audit: { log: auditLog },
    background: { engine: { tick, runNow }, heartbeat, staff, certificates: false },
  } as unknown as AppServices;

  const ctx = (authenticated = true, actorUserId: string | null = opts.actorUserId ?? 'owner-1'): Context => ({
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(actorUserId ? { userId: actorUserId } : {}) },
  });
  return {
    caller: appRouter.createCaller(ctx()),
    anonymous: appRouter.createCaller(ctx(false)),
    missingActor: appRouter.createCaller(ctx(true, null)),
    clock,
    beats,
    tick,
    runNow,
    schedules,
    auditLog,
  };
}

describe('background.beat (IF-pv-02)', () => {
  it('ticks the engine and answers the beat with the core response time and counts (AC-pv-04)', async () => {
    const { caller, tick, beats } = setup({ tick: { due: 3, recovered: 2, missed: 1 } });
    const result = await caller.background.beat({ source: 'system' });

    expect(tick).toHaveBeenCalledWith({ suspended: false });
    expect(result).toEqual({
      beatId: '1',
      at: at(0, 5).toISOString(),
      coreMs: 0,
      due: 3,
      recovered: 2,
      skipped: 1,
    });
    expect(beats.beats).toHaveLength(1);
    expect(beats.beats[0]).toMatchObject({ source: 'system', ok: true, recovered: 2, skipped: 1 });
  });

  it('plans nothing while the hosted installation is suspended', async () => {
    const { caller, tick } = setup();
    await caller.background.beat({ source: 'operator', installationState: 'suspended' });
    expect(tick).toHaveBeenCalledWith({ suspended: true });
  });

  it('refuses an unknown source with BAD_REQUEST and never ticks', async () => {
    const { caller, tick } = setup();
    await expect(caller.background.beat({ source: 'boot' } as never)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(tick).not.toHaveBeenCalled();
  });

  it('refuses every procedure without x-internal-auth (UNAUTHORIZED)', async () => {
    const { anonymous, tick, auditLog } = setup();
    await expect(anonymous.background.beat({ source: 'system' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.background.heartbeatStatus()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.background.staff({ minutes: 60 })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.background.systemTasks.list()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(
      anonymous.background.systemTasks.pause({ key: 'audit_retention', actorUserId: 'owner-1' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(tick).not.toHaveBeenCalled();
    expect(auditLog).not.toHaveBeenCalled();
  });
});

describe('background.heartbeatStatus (IF-pv-03)', () => {
  it('reads Batendo after a system beat, with the repair command of a VPS', async () => {
    const { caller } = setup();
    await caller.background.beat({ source: 'system' });
    const status = await caller.background.heartbeatStatus();
    expect(status).toMatchObject({
      state: 'beating',
      mode: 'vps',
      lastBeatAt: at(0, 5).toISOString(),
      lastBeatSource: 'system',
      minutesSinceBeat: 0,
      waitingCount: 0,
      missedBeats: [],
      repairCommand: 'sudo bash /opt/aioson/play-online-src/scripts/install.sh --repair-heartbeat',
    });
    expect(status).not.toHaveProperty('lastRecovery');
  });

  it('"Testar batida agora" (manual) answers time and response time and does not change the state (AC-pv-05)', async () => {
    const { caller, clock } = setup();
    await caller.background.beat({ source: 'system' });
    clock.now = at(6, 0);
    const test = await caller.background.beat({ source: 'manual' });
    expect(test.at).toBe(at(6, 0).toISOString());
    expect(typeof test.coreMs).toBe('number');

    const status = await caller.background.heartbeatStatus();
    expect(status.state).toBe('stopped');
    expect(status.lastBeatAt).toBe(at(0, 5).toISOString());
    expect(status.minutesSinceBeat).toBe(5);
  });

  it('lists the missed minutes with their known reason and the last recovery (AC-pv-04, AC-pv-05)', async () => {
    const { caller, clock, beats } = setup({ tick: { recovered: 1, missed: 2 } });
    await beats.insertBeat({ source: 'system', ok: true, receivedAt: at(0, 2) });
    await beats.insertBeat({ source: 'system', ok: false, reason: 'core_unreachable', receivedAt: at(1, 2) });
    await beats.insertBeat({ source: 'system', ok: false, reason: 'core_unreachable', receivedAt: at(2, 2) });
    clock.now = at(3, 4);
    await caller.background.beat({ source: 'system' });

    const status = await caller.background.heartbeatStatus();
    expect(status.state).toBe('beating');
    expect(status.missedBeats).toEqual([
      { from: at(1).toISOString(), to: at(3).toISOString(), count: 2, reason: 'core_unreachable' },
    ]);
    expect(status.lastRecovery).toEqual({ recovered: 1, skipped: 2, at: at(3, 4).toISOString() });
  });
});

describe('background.staff (IF-pv-03)', () => {
  it('answers one entry per minute with its beat and the run notes', async () => {
    const { caller, beats } = setup({
      clock: { now: at(2, 30) },
      staffRuns: [
        {
          id: '11',
          status: 'succeeded',
          origin: 'system',
          name: 'ai_revocation',
          appSlug: null,
          scheduledFor: at(1),
          startedAt: at(1, 1),
        },
      ],
    });
    await beats.insertBeat({ source: 'system', ok: true, receivedAt: at(0, 1) });
    await beats.insertBeat({ source: 'system', ok: true, receivedAt: at(1, 1) });

    const window = await caller.background.staff({ minutes: 3 });
    expect(window.minutes.map((m) => [m.minute, m.beat])).toEqual([
      [at(0).toISOString(), true],
      [at(1).toISOString(), true],
      [at(2).toISOString(), false],
    ]);
    expect(window.minutes[1]!.notes).toEqual([
      { runId: '11', status: 'succeeded', name: 'ai_revocation', origin: 'system', appSlug: null },
    ]);
    expect(window.minutes[0]!.notes).toEqual([]);
  });

  it('answers NOT_FOUND for an app that does not exist', async () => {
    const { caller } = setup();
    await expect(caller.background.staff({ minutes: 60, appSlug: 'nao-existe' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(caller.background.staff({ minutes: 60, appSlug: 'atendimento' })).resolves.toHaveProperty('minutes');
  });
});

describe('background.systemTasks (IF-pv-04, AC-pv-17, AC-pv-45)', () => {
  it('lists the persisted system tasks with expression, next and last run, and state', async () => {
    const { caller } = setup();
    const tasks = await caller.background.systemTasks.list();
    expect(tasks.map((task) => task.key)).toEqual(['audit_retention', 'ai_revocation', 'runs_retention']);
    expect(tasks[0]).toMatchObject({
      key: 'audit_retention',
      label: 'Retenção da auditoria',
      cron: '0 3 * * *',
      timezone: 'UTC',
      state: 'active',
      lastRun: { id: '77', status: 'succeeded', at: at(-60, 1).toISOString() },
    });
    expect(Date.parse(tasks[0]!.nextRunAt!)).toBeGreaterThan(Date.now() - 60_000);
    expect(tasks[1]!.lastRun).toBeNull();
  });

  it('pauses and resumes a task and audits author, object and action (AC-pv-45)', async () => {
    const { caller, schedules, auditLog } = setup();

    await expect(
      caller.background.systemTasks.pause({ key: 'audit_retention', actorUserId: 'forged-user' }),
    ).resolves.toEqual({ ok: true });
    expect(schedules[0]).toMatchObject({ paused: true, pausedReason: 'owner' });
    const paused = await caller.background.systemTasks.list();
    expect(paused[0]).toMatchObject({ state: 'paused', nextRunAt: null });

    await caller.background.systemTasks.resume({ key: 'system:audit_retention', actorUserId: 'owner-1' });
    expect(schedules[0]).toMatchObject({ paused: false, pausedReason: null });

    expect(auditLog).toHaveBeenCalledTimes(2);
    expect(auditLog.mock.calls.map(([event]) => event)).toEqual([
      expect.objectContaining({
        appSlug: BACKGROUND_AUDIT_SLUG,
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        result: 'success',
        metadata: expect.objectContaining({ object: 'system_task', objectKey: 'audit_retention', action: 'pause' }),
      }),
      expect.objectContaining({
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        metadata: expect.objectContaining({ object: 'system_task', objectKey: 'audit_retention', action: 'resume' }),
      }),
    ]);
  });

  it('"Rodar agora" asks the engine for a manual run of that schedule and audits it', async () => {
    const { caller, runNow, auditLog } = setup();
    await expect(
      caller.background.systemTasks.runNow({ key: 'runs_retention', actorUserId: 'forged-user' }),
    ).resolves.toEqual({ ok: true, runId: '901' });
    expect(runNow).toHaveBeenCalledWith('3');
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        metadata: expect.objectContaining({ objectKey: 'runs_retention', action: 'run_now', runId: '901' }),
      }),
    );
  });

  it('answers NOT_FOUND for an unknown task and for a certificate task absent without Caddy', async () => {
    const { caller, auditLog, runNow } = setup();
    await expect(
      caller.background.systemTasks.pause({ key: 'rm_rf', actorUserId: 'owner-1' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      caller.background.systemTasks.runNow({ key: 'cert_retry', actorUserId: 'owner-1' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(runNow).not.toHaveBeenCalled();
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('refuses an owner action without an author', async () => {
    const { missingActor, schedules } = setup();
    await expect(
      missingActor.background.systemTasks.pause({ key: 'audit_retention', actorUserId: 'body-only-user' }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(schedules[0]!.paused).toBe(false);
  });

  it('has no procedure to create or delete a system task', () => {
    const procedures = Object.keys(appRouter._def.procedures).filter((path) =>
      path.startsWith('background.systemTasks.'),
    );
    expect(procedures.sort()).toEqual([
      'background.systemTasks.list',
      'background.systemTasks.pause',
      'background.systemTasks.resume',
      'background.systemTasks.runNow',
    ]);
  });
});
