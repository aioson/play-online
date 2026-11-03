// play-vivo Phase 3 — the `appSchedules` router (IF-pv-11).
// Same pattern as the other router tests: createCaller over a stubbed
// AppServices, no HTTP layer. The schedule and limits services are the real
// ones (ScheduleService, AppLimitsService over PrismaAppLimitsStore); the
// database is a small in-memory stand-in for `app`, `backgroundSchedule` and
// `backgroundRun`, and the engine's "rodar agora" is a spy (the minute it
// lands on is proven in tests/background/app-schedule-integration.test.ts).
//
// AC-pv-29: the Agendas tab lists name, route, expression, timezone, next and
//   last run and state; "rodar agora" queues a run.
// AC-pv-30: paused, a schedule refuses "rodar agora"; adjust changes only the
//   timezone and the policies; no create or delete procedure exists.
// AC-pv-40: limits.set refuses a value out of range naming the field and
//   pauses the schedules past the limit with the reason.
// AC-pv-45: every owner action is audited as `background_owner_action` with
//   the author, the object and the action (RULE-pv-12).

import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AppLimitsService, PrismaAppLimitsStore } from '../../src/background/limits.js';
import { ScheduleService } from '../../src/background/schedule-service.js';

const NOW = new Date('2026-10-01T12:00:30Z');

interface AppRow {
  id: bigint;
  slug: string;
  installDir: string;
  bgMaxSchedules: number;
  bgMinIntervalMinutes: number;
  bgMaxConcurrentRuns: number;
}

interface ScheduleRow {
  id: bigint;
  appId: bigint | null;
  origin: string;
  scheduleKey: string;
  name: string;
  route: string | null;
  method: string;
  cron: string;
  every: string | null;
  timezone: string;
  missedPolicy: string;
  overlapPolicy: string;
  timeoutSeconds: number;
  paused: boolean;
  pausedReason: string | null;
  declaredOrder: number;
  nextRunAt: Date | null;
  lastScheduledFor: Date | null;
}

interface RunRow {
  id: bigint;
  scheduleId: bigint;
  status: string;
  scheduledFor: Date;
  startedAt: Date | null;
}

function schedule(id: number, name: string, cron: string, declaredOrder: number, extra: Partial<ScheduleRow> = {}): ScheduleRow {
  return {
    id: BigInt(id),
    appId: 5n,
    origin: 'app',
    scheduleKey: `app:5:${name}`,
    name,
    route: `/api/cron/${name}`,
    method: 'POST',
    cron,
    every: null,
    timezone: 'America/Sao_Paulo',
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'skip',
    timeoutSeconds: 30,
    paused: false,
    pausedReason: null,
    declaredOrder,
    nextRunAt: null,
    lastScheduledFor: null,
    ...extra,
  };
}

function matches<T extends object>(row: T, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, value]) => {
    const actual = (row as Record<string, unknown>)[key];
    if (value && typeof value === 'object' && 'in' in (value as object)) {
      return ((value as { in: unknown[] }).in).includes(actual);
    }
    return actual === value;
  });
}

function setup(opts: { schedules?: ScheduleRow[]; actorUserId?: string | null; installationState?: 'active' | 'suspended' } = {}) {
  const apps: AppRow[] = [
    { id: 5n, slug: 'bg-probe', installDir: '/opt/apps/bg-probe', bgMaxSchedules: 10, bgMinIntervalMinutes: 1, bgMaxConcurrentRuns: 2 },
    { id: 6n, slug: 'vazio', installDir: '/opt/apps/vazio', bgMaxSchedules: 10, bgMinIntervalMinutes: 1, bgMaxConcurrentRuns: 2 },
  ];
  const schedules: ScheduleRow[] = opts.schedules ?? [
    schedule(11, 'tick', '* * * * *', 0),
    schedule(12, 'falha', '*/5 * * * *', 1),
    schedule(13, 'lenta', '0 8 * * *', 2, { paused: true, pausedReason: 'owner' }),
    schedule(14, 'redireciona', '*/15 * * * *', 3),
    // Another app's schedule and a system task: never listed for bg-probe.
    schedule(21, 'tick', '* * * * *', 0, { appId: 7n, scheduleKey: 'app:7:tick' }),
    schedule(31, 'audit_retention', '0 3 * * *', 0, { appId: null, origin: 'system', scheduleKey: 'system:audit_retention' }),
  ];
  const runs: RunRow[] = [
    { id: 900n, scheduleId: 11n, status: 'succeeded', scheduledFor: new Date('2026-10-01T11:59:00Z'), startedAt: new Date('2026-10-01T11:59:01Z') },
    { id: 899n, scheduleId: 11n, status: 'failed', scheduledFor: new Date('2026-10-01T11:58:00Z'), startedAt: new Date('2026-10-01T11:58:01Z') },
  ];

  const pick = <T extends object>(row: T, select?: Record<string, boolean>) =>
    select ? Object.fromEntries(Object.keys(select).map((k) => [k, (row as Record<string, unknown>)[k]])) : { ...row };

  const prisma = {
    app: {
      findUnique: async ({ where, select }: { where: { slug?: string; id?: bigint }; select?: Record<string, boolean> }) => {
        const row = apps.find((a) => (where.slug !== undefined ? a.slug === where.slug : a.id === where.id));
        return row ? pick(row, select) : null;
      },
      findMany: async ({ where }: { where: Record<string, unknown> }) => apps.filter((a) => matches(a, where)),
      update: async ({ where, data }: { where: { id: bigint }; data: Partial<AppRow> }) => {
        const row = apps.find((a) => a.id === where.id)!;
        Object.assign(row, data);
        return row;
      },
    },
    backgroundSchedule: {
      findMany: async ({ where, select }: { where: Record<string, unknown>; select?: Record<string, boolean> }) =>
        schedules
          .filter((s) => matches(s, where))
          .sort((a, b) => a.declaredOrder - b.declaredOrder || Number(a.id - b.id))
          .map((s) => pick(s, select)),
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const row = schedules.find((s) => matches(s, where));
        return row ? { ...row } : null;
      },
      update: async ({ where, data }: { where: { id: bigint }; data: Partial<ScheduleRow> }) => {
        const row = schedules.find((s) => s.id === where.id)!;
        Object.assign(row, data);
        return row;
      },
    },
    backgroundRun: {
      findFirst: async ({ where }: { where: { scheduleId: bigint } }) =>
        runs
          .filter((r) => r.scheduleId === where.scheduleId)
          .sort((a, b) => b.scheduledFor.getTime() - a.scheduledFor.getTime())[0] ?? null,
    },
    $transaction: async (work: Array<Promise<unknown>>) => Promise.all(work),
  };

  const runNow = vi.fn(async (scheduleId: string) => ({ id: '901', scheduleId, status: 'running' }));
  const auditLog = vi.fn();
  const audit = { log: auditLog };
  const scheduleService = new ScheduleService({
    prisma: prisma as unknown as PrismaClient,
    engine: { runNow } as unknown as ConstructorParameters<typeof ScheduleService>[0]['engine'],
    audit,
    now: () => NOW,
  });
  const limits = new AppLimitsService(new PrismaAppLimitsStore(prisma as unknown as PrismaClient));
  const heartbeatStatus = vi.fn(async () => ({ installationState: opts.installationState ?? 'active' }));

  const services = {
    prisma,
    audit,
    background: { engine: { runNow }, scheduleService, limits, heartbeat: { heartbeatStatus } },
  } as unknown as AppServices;

  const actor = opts.actorUserId === undefined ? 'owner-1' : opts.actorUserId;
  const ctx = (authenticated = true, actorUserId: string | null = actor): Context => ({
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(actorUserId ? { userId: actorUserId } : {}) },
  });
  return {
    caller: appRouter.createCaller(ctx()),
    anonymous: appRouter.createCaller(ctx(false)),
    missingActor: appRouter.createCaller(ctx(true, null)),
    schedules,
    apps,
    runNow,
    auditLog,
    heartbeatStatus,
  };
}

const byName = (rows: ScheduleRow[], name: string) => rows.find((r) => r.appId === 5n && r.name === name)!;

describe('appSchedules.list (AC-pv-29)', () => {
  it('lists the app\'s declared schedules in declared order with route, expression, timezone, next and last run and state', async () => {
    const { caller } = setup();
    const rows = await caller.appSchedules.list({ slug: 'bg-probe' });

    expect(rows.map((r) => r.name)).toEqual(['tick', 'falha', 'lenta', 'redireciona']);
    expect(rows[0]).toMatchObject({
      id: '11',
      name: 'tick',
      route: '/api/cron/tick',
      cron: '* * * * *',
      timezone: 'America/Sao_Paulo',
      missed: 'catch_up_once',
      overlap: 'skip',
      nextRunAt: '2026-10-01T12:01:00.000Z',
      lastRun: { id: '900', status: 'succeeded', at: '2026-10-01T11:59:01.000Z' },
      state: 'active',
      pausedReason: null,
    });
    const paused = rows.find((r) => r.name === 'lenta')!;
    expect(paused).toMatchObject({ state: 'paused', pausedReason: 'owner', nextRunAt: null, lastRun: null });
  });

  it('an app without declared schedules lists nothing; an unknown app is NOT_FOUND', async () => {
    const { caller } = setup();
    await expect(caller.appSchedules.list({ slug: 'vazio' })).resolves.toEqual([]);
    await expect(caller.appSchedules.list({ slug: 'nao-existe' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('requires X-Internal-Auth', async () => {
    const { anonymous } = setup();
    await expect(anonymous.appSchedules.list({ slug: 'bg-probe' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(anonymous.appSchedules.limits.get({ slug: 'bg-probe' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('AC-pv-06 / RULE-pv-10: suspended installation schedule presentation', () => {
  it('presents active schedules paused with no next run, preserves owner/limit reasons, and never changes stored declarations', async () => {
    const { caller, schedules } = setup({
      installationState: 'suspended',
      schedules: [
        schedule(11, 'tick', '* * * * *', 0),
        schedule(12, 'owner-paused', '*/5 * * * *', 1, { paused: true, pausedReason: 'owner' }),
        schedule(13, 'limit-paused', '* * * * *', 2, { paused: true, pausedReason: 'limit_min_interval' }),
      ],
    });
    const stored = structuredClone(schedules);
    const listed = await caller.appSchedules.list({ slug: 'bg-probe' });
    expect(listed[0]).toMatchObject({ state: 'paused', pausedReason: 'installation_suspended', nextRunAt: null });
    expect(listed[1]).toMatchObject({ state: 'paused', pausedReason: 'owner', nextRunAt: null });
    expect(listed[2]).toMatchObject({ state: 'paused', pausedReason: 'limit_min_interval', nextRunAt: null });
    expect(schedules).toEqual(stored);
  });

  it('removes only the installation overlay when the operator resumes; the owner pause remains', async () => {
    const { caller, schedules, heartbeatStatus } = setup();
    const active = await caller.appSchedules.list({ slug: 'bg-probe' });
    const stored = structuredClone(schedules);
    heartbeatStatus.mockResolvedValue({ installationState: 'suspended' });
    expect((await caller.appSchedules.list({ slug: 'bg-probe' })).every(row => row.state === 'paused')).toBe(true);
    heartbeatStatus.mockResolvedValue({ installationState: 'active' });
    expect(await caller.appSchedules.list({ slug: 'bg-probe' })).toEqual(active);
    expect(schedules).toEqual(stored);
  });
});

describe('appSchedules owner actions (AC-pv-29, AC-pv-30, AC-pv-45)', () => {
  it('runNow queues a manual run of that schedule and audits it', async () => {
    const { caller, runNow, auditLog } = setup();
    const result = await caller.appSchedules.runNow({ slug: 'bg-probe', name: 'falha', actorUserId: 'owner-1' });

    expect(result).toEqual({ ok: true, runId: '901' });
    expect(runNow).toHaveBeenCalledWith('12');
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        appId: 5n,
        appSlug: 'bg-probe',
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        result: 'success',
        metadata: expect.objectContaining({
          object: 'schedule',
          objectKey: 'falha',
          route: '/api/cron/falha',
          action: 'run_now',
          runId: '901',
          actor_kind: 'panel',
        }),
      }),
    );
  });

  it('pause stops the schedule: no next run and "rodar agora" refused with CONFLICT; resume brings it back', async () => {
    const { caller, runNow, schedules, auditLog } = setup();

    await expect(caller.appSchedules.pause({ slug: 'bg-probe', name: 'tick' })).resolves.toEqual({ ok: true });
    expect(byName(schedules, 'tick')).toMatchObject({ paused: true, pausedReason: 'owner' });
    const listed = (await caller.appSchedules.list({ slug: 'bg-probe' })).find((r) => r.name === 'tick')!;
    expect(listed).toMatchObject({ state: 'paused', nextRunAt: null });

    await expect(caller.appSchedules.runNow({ slug: 'bg-probe', name: 'tick' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(runNow).not.toHaveBeenCalled();

    await expect(caller.appSchedules.resume({ slug: 'bg-probe', name: 'tick' })).resolves.toEqual({ ok: true });
    expect(byName(schedules, 'tick')).toMatchObject({ paused: false, pausedReason: null, lastScheduledFor: NOW });

    const actions = auditLog.mock.calls.map(([event]) => [event.metadata.objectKey, event.metadata.action]);
    expect(actions).toEqual([
      ['tick', 'pause'],
      ['tick', 'resume'],
    ]);
  });

  it('resume of a schedule paused by the limits is refused (the limits own it)', async () => {
    const { caller } = setup({
      schedules: [schedule(11, 'tick', '* * * * *', 0, { paused: true, pausedReason: 'limit_min_interval' })],
    });
    await expect(caller.appSchedules.resume({ slug: 'bg-probe', name: 'tick' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('adjust changes only the timezone and the policies; the expression and route stay as declared', async () => {
    const { caller, schedules, auditLog } = setup();
    const before = { ...byName(schedules, 'falha') };

    await caller.appSchedules.adjust({
      slug: 'bg-probe',
      name: 'falha',
      timezone: 'UTC',
      missed: 'skip',
      overlap: 'queue',
    });

    const after = byName(schedules, 'falha');
    expect(after).toMatchObject({ timezone: 'UTC', missedPolicy: 'skip', overlapPolicy: 'queue' });
    expect({ cron: after.cron, route: after.route, method: after.method, name: after.name }).toEqual({
      cron: before.cron,
      route: before.route,
      method: before.method,
      name: before.name,
    });
    // Only that row changed.
    expect(byName(schedules, 'tick').timezone).toBe('America/Sao_Paulo');
    expect(auditLog.mock.calls.at(-1)![0].metadata).toMatchObject({
      object: 'schedule',
      objectKey: 'falha',
      action: 'adjust',
      before: { timezone: 'America/Sao_Paulo', missed: 'catch_up_once', overlap: 'skip' },
      after: { timezone: 'UTC', missed: 'skip', overlap: 'queue' },
    });
  });

  it('adjust refuses an unknown timezone naming the field; the expression cannot travel', async () => {
    const { caller, schedules } = setup();
    await expect(
      caller.appSchedules.adjust({ slug: 'bg-probe', name: 'falha', timezone: 'Mars/Olympus', missed: 'skip', overlap: 'skip' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: expect.stringContaining('timezone') });
    await caller.appSchedules.adjust({
      slug: 'bg-probe',
      name: 'falha',
      timezone: 'UTC',
      missed: 'skip',
      overlap: 'skip',
      // @ts-expect-error — the declared expression is read-only (RULE-pv-05)
      cron: '* * * * *',
    });
    expect(byName(schedules, 'falha').cron).toBe('*/5 * * * *');
  });

  it('a declared schedule has no create or delete procedure, and an unknown one is NOT_FOUND', async () => {
    const { caller } = setup();
    const procedures = Object.keys((appRouter as unknown as { _def: { procedures: object } })._def.procedures).filter((k) =>
      k.startsWith('appSchedules.'),
    );
    expect(procedures.sort()).toEqual([
      'appSchedules.adjust',
      'appSchedules.limits.get',
      'appSchedules.limits.set',
      'appSchedules.list',
      'appSchedules.pause',
      'appSchedules.resume',
      'appSchedules.runNow',
    ]);
    await expect(caller.appSchedules.pause({ slug: 'bg-probe', name: 'nao-declarada' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('the actor comes from the transport: without it every action is refused and nothing changes', async () => {
    const { missingActor, schedules, runNow, auditLog } = setup();
    await expect(missingActor.appSchedules.pause({ slug: 'bg-probe', name: 'tick', actorUserId: 'forged' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(missingActor.appSchedules.runNow({ slug: 'bg-probe', name: 'tick' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(byName(schedules, 'tick').paused).toBe(false);
    expect(runNow).not.toHaveBeenCalled();
    expect(auditLog).not.toHaveBeenCalled();
  });
});

describe('appSchedules.limits (AC-pv-40, AC-pv-45)', () => {
  it('get answers the current limits with the declared count in use', async () => {
    const { caller } = setup();
    await expect(caller.appSchedules.limits.get({ slug: 'bg-probe' })).resolves.toEqual({
      maxSchedules: 10,
      minIntervalMinutes: 1,
      maxConcurrentRuns: 2,
      inUse: 4,
      pausedByLimit: 0,
    });
  });

  it('set refuses values out of range naming each field, and changes nothing', async () => {
    const { caller, apps, auditLog } = setup();
    const cases: Array<[Record<string, number>, string]> = [
      [{ maxSchedules: 51 }, 'maxSchedules'],
      [{ maxSchedules: 3 }, 'maxSchedules'], // below the 4 declared
      [{ minIntervalMinutes: 2 }, 'minIntervalMinutes'],
      [{ maxConcurrentRuns: 11 }, 'maxConcurrentRuns'],
      [{ maxConcurrentRuns: 0 }, 'maxConcurrentRuns'],
    ];
    for (const [patch, field] of cases) {
      const error = await caller.appSchedules.limits
        .set({ slug: 'bg-probe', maxSchedules: 10, minIntervalMinutes: 1, maxConcurrentRuns: 2, ...patch })
        .catch((err: unknown) => err as { code: string; message: string });
      expect(error, JSON.stringify(patch)).toMatchObject({ code: 'BAD_REQUEST' });
      expect((error as { message: string }).message.startsWith(`${field}: `)).toBe(true);
    }
    expect(apps[0]).toMatchObject({ bgMaxSchedules: 10, bgMinIntervalMinutes: 1, bgMaxConcurrentRuns: 2 });
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('set saves, pauses the schedules under the minimum interval with the reason, and audits before/after', async () => {
    const { caller, apps, schedules, auditLog } = setup();
    const result = await caller.appSchedules.limits.set({
      slug: 'bg-probe',
      maxSchedules: 10,
      minIntervalMinutes: 5,
      maxConcurrentRuns: 3,
    });

    expect(result).toEqual({
      ok: true,
      limits: { maxSchedules: 10, minIntervalMinutes: 5, maxConcurrentRuns: 3, inUse: 4, pausedByLimit: 1 },
    });
    expect(apps[0]).toMatchObject({ bgMaxSchedules: 10, bgMinIntervalMinutes: 5, bgMaxConcurrentRuns: 3 });
    expect(byName(schedules, 'tick')).toMatchObject({ paused: true, pausedReason: 'limit_min_interval' });
    expect(byName(schedules, 'falha').paused).toBe(false);
    // The owner's pause stays the owner's.
    expect(byName(schedules, 'lenta')).toMatchObject({ paused: true, pausedReason: 'owner' });

    const listed = (await caller.appSchedules.list({ slug: 'bg-probe' })).find((r) => r.name === 'tick')!;
    expect(listed).toMatchObject({ state: 'paused', pausedReason: 'limit_min_interval' });

    expect(auditLog).toHaveBeenCalledTimes(1);
    expect(auditLog.mock.calls[0]![0]).toMatchObject({
      appId: 5n,
      appSlug: 'bg-probe',
      action: 'background_owner_action',
      actorUserId: 'owner-1',
      result: 'success',
      metadata: {
        object: 'limits',
        objectKey: 'bg-probe',
        action: 'set_limits',
        before: { maxSchedules: 10, minIntervalMinutes: 1, maxConcurrentRuns: 2 },
        after: { maxSchedules: 10, minIntervalMinutes: 5, maxConcurrentRuns: 3 },
        pauseChanges: [{ scheduleId: '11', paused: true, pausedReason: 'limit_min_interval' }],
      },
    });
  });

  it('the maximum can match the declared count but never go below it', async () => {
    const { caller, schedules } = setup({
      schedules: [
        schedule(11, 'a', '*/5 * * * *', 0),
        schedule(12, 'b', '*/5 * * * *', 1),
        schedule(13, 'c', '*/5 * * * *', 2),
      ],
    });
    // Pausing the excess in declared order is computeLimitPauses' job
    // (tests/background/limits.test.ts); here the router keeps the floor.
    await caller.appSchedules.limits.set({ slug: 'bg-probe', maxSchedules: 3, minIntervalMinutes: 1, maxConcurrentRuns: 2 });
    expect(schedules.every((s) => !s.paused)).toBe(true);
    // Lower the floor below the declared count: refused (never below the declared).
    await expect(
      caller.appSchedules.limits.set({ slug: 'bg-probe', maxSchedules: 2, minIntervalMinutes: 1, maxConcurrentRuns: 2 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: expect.stringContaining('maxSchedules') });
  });

  it('set of an unknown app is NOT_FOUND and requires the actor', async () => {
    const { caller, missingActor } = setup();
    await expect(
      caller.appSchedules.limits.set({ slug: 'nao-existe', maxSchedules: 10, minIntervalMinutes: 1, maxConcurrentRuns: 2 }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      missingActor.appSchedules.limits.set({ slug: 'bg-probe', maxSchedules: 10, minIntervalMinutes: 1, maxConcurrentRuns: 2 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
