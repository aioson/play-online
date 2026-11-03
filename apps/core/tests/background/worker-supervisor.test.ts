// play-vivo Phase 4 — the worker supervisor (CAP-pv-app-workers).
//
// AC-pv-38: five exits nobody asked for within 60 s stop the worker, mark it
//   `crash_loop` and audit `crash_loop_triggered`; a requested stop never
//   counts; religar clears the count (and a new loop stops it again); manter
//   parado keeps it down and takes it out of "Precisa de você" (RULE-pv-07).
// AC-pv-39: the Workers tab rows carry command, memory, restarts and state;
//   the logs are the worker's last lines.
// The events go through `watch()` over the PM2 wrapper's `onProcessEvent`,
// the same path the core uses; the database is an in-memory stand-in.

import { describe, expect, it, vi } from 'vitest';

import type { AuditEvent } from '../../src/audit/types.js';
import type { ReadAppLogsInput, ReadAppLogsResult } from '../../src/api/log-reader.js';
import type { Pm2Process, Pm2ProcessEvent, Pm2ProcessEventListener } from '../../src/pm2-wrapper/client.js';
import {
  parseWorkerProcess,
  WorkerNotFoundError,
  WorkerSupervisor,
  type WorkerPm2,
  type WorkerSupervisorPrisma,
} from '../../src/background/worker-supervisor.js';

const PROC = 'bg-probe.worker.probe-worker';

interface WorkerRowData {
  id: bigint;
  appId: bigint;
  name: string;
  command: string;
  memory: string;
  source: string;
  declaredOrder: number;
  desiredState: string;
  state: string;
  stateReason: string | null;
  stateChangedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function setup() {
  let clock = new Date('2026-10-02T12:00:00Z').getTime();
  const now = () => new Date(clock);
  const advance = (ms: number) => {
    clock += ms;
  };

  const apps = [{ id: 7n, slug: 'bg-probe' }];
  const workers: WorkerRowData[] = [
    {
      id: 1n,
      appId: 7n,
      name: 'probe-worker',
      command: 'node worker.mjs',
      memory: '128M',
      source: 'workers',
      declaredOrder: 0,
      desiredState: 'running',
      state: 'running',
      stateReason: null,
      stateChangedAt: null,
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: 2n,
      appId: 7n,
      name: 'other',
      command: 'node other.mjs',
      memory: '256M',
      source: 'workers',
      declaredOrder: 1,
      desiredState: 'running',
      state: 'running',
      stateReason: null,
      stateChangedAt: null,
      createdAt: now(),
      updatedAt: now(),
    },
  ];
  const matches = (row: WorkerRowData, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([key, value]) => {
      if (value && typeof value === 'object' && 'in' in (value as object)) {
        return ((value as { in: unknown[] }).in).includes(row[key as keyof WorkerRowData]);
      }
      return row[key as keyof WorkerRowData] === value;
    });

  const prisma = {
    app: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => apps.find((a) => a.slug === where.slug) ?? null),
    },
    backgroundWorker: {
      findMany: vi.fn(async (args: { where?: Record<string, unknown>; include?: unknown }) => {
        const rows = workers.filter((row) => matches(row, args.where));
        return args.include
          ? rows.map((row) => ({ ...row, app: { slug: apps.find((a) => a.id === row.appId)!.slug } }))
          : rows.map((row) => ({ ...row }));
      }),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const row = workers.find((r) => matches(r, where));
        return row ? { ...row } : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<WorkerRowData> }) => {
        const row = workers.find((r) => r.id === where.id)!;
        Object.assign(row, data, { updatedAt: now() });
        return { ...row };
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<WorkerRowData> }) => {
        const rows = workers.filter((r) => matches(r, where));
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      }),
    },
  };

  let listener: Pm2ProcessEventListener | null = null;
  const processes: Record<string, Pm2Process> = {
    'probe-worker': { name: PROC, pmId: 3, status: 'online', restartTime: 2, unstableRestarts: 0, memoryBytes: 41_943_040 },
    other: { name: 'bg-probe.worker.other', pmId: 4, status: 'stopped', restartTime: 0, unstableRestarts: 0 },
  };
  const pm2 = {
    workerProcesses: vi.fn(async () => Object.entries(processes).map(([name, process]) => ({ name, process }))),
    startWorkers: vi.fn(async (input: { run: string[] }) => input.run),
    stopWorker: vi.fn(async () => undefined),
    onProcessEvent: vi.fn(async (l: Pm2ProcessEventListener) => {
      listener = l;
      return () => {
        listener = null;
      };
    }),
  };
  const auditLog: AuditEvent[] = [];
  const readLogs = vi.fn(
    async (input: ReadAppLogsInput): Promise<ReadAppLogsResult> => ({
      slug: input.slug,
      process: input.process,
      maxBytes: input.maxBytes ?? 0,
      chunks: [
        { stream: 'stdout', content: 'tick 1\ntick 2\ntick 3\n', missing: false },
        { stream: 'stderr', content: 'Error: crash file present\n', missing: false },
      ],
    }),
  );

  const supervisor = new WorkerSupervisor({
    prisma: prisma as unknown as WorkerSupervisorPrisma,
    pm2: pm2 as unknown as WorkerPm2,
    audit: { log: (event) => auditLog.push(event) },
    installRoot: '/opt/aioson/play-online',
    now,
    readLogs,
  });

  const emit = async (event: Partial<Pm2ProcessEvent> = {}) => {
    listener?.({ name: PROC, event: 'exit', manually: false, at: clock, ...event });
    await supervisor.idle();
  };
  const crash = async (times: number, gapMs = 1_000) => {
    for (let i = 0; i < times; i++) {
      advance(gapMs);
      await emit();
    }
  };
  const row = (name = 'probe-worker') => workers.find((w) => w.name === name)!;
  const crashAudits = () => auditLog.filter((e) => e.action === 'crash_loop_triggered');

  return { supervisor, prisma, pm2, auditLog, readLogs, emit, crash, row, advance, processes, crashAudits };
}

describe('parseWorkerProcess', () => {
  it('splits a worker process name and ignores the app process', () => {
    expect(parseWorkerProcess(PROC)).toEqual({ slug: 'bg-probe', name: 'probe-worker' });
    expect(parseWorkerProcess('bg-probe')).toBeNull();
    expect(parseWorkerProcess('.worker.x')).toBeNull();
  });
});

describe('WorkerSupervisor crash-loop (AC-pv-38)', () => {
  it('five unrequested exits in 60 s stop the worker, mark crash_loop and audit it', async () => {
    const t = setup();
    await t.supervisor.watch();
    expect(t.pm2.onProcessEvent).toHaveBeenCalledTimes(1);

    await t.crash(4);
    expect(t.pm2.stopWorker).not.toHaveBeenCalled();
    expect(t.row().state).toBe('running');

    await t.crash(1);
    expect(t.pm2.stopWorker).toHaveBeenCalledWith('bg-probe', 'probe-worker');
    expect(t.row()).toMatchObject({ state: 'crash_loop', stateReason: 'crash_loop', desiredState: 'running' });
    expect(t.crashAudits()).toHaveLength(1);
    expect(t.crashAudits()[0]).toMatchObject({
      appId: 7n,
      appSlug: 'bg-probe',
      actorUserId: 'system',
      result: 'success',
      metadata: { object: 'worker', objectKey: 'probe-worker', process: PROC, restarts_60s: 5 },
    });

    const items = await t.supervisor.crashLoopItems();
    expect(items).toEqual([
      expect.objectContaining({
        kind: 'worker_crash_loop',
        target: 'probe-worker',
        appSlug: 'bg-probe',
        actions: ['restart', 'keep_stopped', 'view_logs'],
      }),
    ]);

    // The exits PM2 still reports while it stops are not a second loop.
    await t.crash(3);
    expect(t.crashAudits()).toHaveLength(1);
  });

  it('exits spread beyond 60 s do not trip the policy', async () => {
    const t = setup();
    await t.supervisor.watch();
    await t.crash(8, 20_000);
    expect(t.row().state).toBe('running');
    expect(t.crashAudits()).toHaveLength(0);
  });

  it('a requested stop never counts: manually flag, stop events and the Play own stops', async () => {
    const t = setup();
    await t.supervisor.watch();
    for (let i = 0; i < 6; i++) {
      t.advance(500);
      await t.emit({ manually: true });
      await t.emit({ event: 'stop' });
    }
    expect(t.crashAudits()).toHaveLength(0);

    // Owner stop + lifecycle stop: PM2 may report the exit without `manually`.
    await t.supervisor.stop({ slug: 'bg-probe', name: 'probe-worker', actorUserId: 'owner-1' });
    await t.emit();
    await t.supervisor.stopWorkers('bg-probe');
    await t.emit();
    await t.crash(3);
    expect(t.crashAudits()).toHaveLength(0);
    expect(t.row()).toMatchObject({ state: 'stopped', desiredState: 'stopped', stateReason: 'owner_stopped' });
  });

  it('religar clears the count, and a new loop stops it again', async () => {
    const t = setup();
    await t.supervisor.watch();
    await t.crash(5);
    expect(t.row().state).toBe('crash_loop');

    await t.supervisor.start({ slug: 'bg-probe', name: 'probe-worker', actorUserId: 'owner-1' });
    expect(t.pm2.startWorkers).toHaveBeenCalledWith({
      rootDir: '/opt/aioson/play-online',
      slug: 'bg-probe',
      workers: [
        { name: 'probe-worker', command: 'node worker.mjs', memory: '128M' },
        { name: 'other', command: 'node other.mjs', memory: '256M' },
      ],
      run: ['probe-worker'],
    });
    expect(t.row()).toMatchObject({ state: 'running', desiredState: 'running', stateReason: null });
    expect(await t.supervisor.crashLoopItems()).toEqual([]);
    expect(t.auditLog.at(-1)).toMatchObject({
      action: 'background_owner_action',
      actorUserId: 'owner-1',
      metadata: { object: 'worker', objectKey: 'probe-worker', action: 'start', previousState: 'crash_loop' },
    });

    await t.crash(4);
    expect(t.row().state).toBe('running');
    await t.crash(1);
    expect(t.row().state).toBe('crash_loop');
    expect(t.crashAudits()).toHaveLength(2);
  });

  it('manter parado keeps it down and takes it out of "Precisa de você"', async () => {
    const t = setup();
    await t.supervisor.watch();
    await t.crash(5);
    await t.supervisor.keepStopped({ slug: 'bg-probe', name: 'probe-worker', actorUserId: 'owner-1' });
    expect(t.row()).toMatchObject({ state: 'stopped', desiredState: 'stopped', stateReason: 'kept_stopped' });
    expect(await t.supervisor.crashLoopItems()).toEqual([]);
    expect(t.pm2.startWorkers).not.toHaveBeenCalled();
    expect(t.auditLog.at(-1)).toMatchObject({
      action: 'background_owner_action',
      metadata: { object: 'worker', action: 'keep_stopped', previousState: 'crash_loop' },
    });
  });

  it('close() unsubscribes from the bus', async () => {
    const t = setup();
    await t.supervisor.watch();
    await t.supervisor.close();
    await t.crash(6);
    expect(t.crashAudits()).toHaveLength(0);
  });

  it('a PM2 client without events does not break the boot', async () => {
    const t = setup();
    const onError = vi.fn();
    t.pm2.onProcessEvent.mockRejectedValueOnce(new Error('pm2 client does not expose process events'));
    const supervisor = new WorkerSupervisor({
      prisma: t.prisma as unknown as WorkerSupervisorPrisma,
      pm2: t.pm2 as unknown as WorkerPm2,
      audit: { log: () => undefined },
      installRoot: '/x',
      onError,
    });
    await expect(supervisor.watch()).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'watch');
  });
});

describe('WorkerSupervisor Workers tab (AC-pv-39)', () => {
  it('lists command, declared and live memory, restarts and state', async () => {
    const t = setup();
    expect(await t.supervisor.list('bg-probe')).toEqual([
      expect.objectContaining({
        name: 'probe-worker',
        command: 'node worker.mjs',
        memory: '128M',
        memoryBytes: 41_943_040,
        restarts: 2,
        state: 'running',
      }),
      expect.objectContaining({ name: 'other', memoryBytes: null, restarts: 0, state: 'stopped' }),
    ]);
    t.row().state = 'crash_loop';
    t.processes['probe-worker']!.status = 'stopped';
    expect((await t.supervisor.list('bg-probe'))[0]).toMatchObject({ state: 'crash_loop', memoryBytes: null });
  });

  it('restart brings the worker up and audits it', async () => {
    const t = setup();
    await t.supervisor.restart({ slug: 'bg-probe', name: 'probe-worker', actorUserId: 'owner-1', auditMetadata: { actor_kind: 'panel' } });
    expect(t.pm2.startWorkers).toHaveBeenCalledWith(expect.objectContaining({ run: ['probe-worker'] }));
    expect(t.auditLog.at(-1)).toMatchObject({
      action: 'background_owner_action',
      metadata: { actor_kind: 'panel', object: 'worker', action: 'restart', previousState: 'running' },
    });
  });

  it('logs return the worker last lines, stderr marked', async () => {
    const t = setup();
    const logs = await t.supervisor.logs('bg-probe', 'probe-worker', 3);
    expect(t.readLogs).toHaveBeenCalledWith(expect.objectContaining({ slug: 'bg-probe', process: 'probe-worker' }));
    expect(logs).toEqual({ name: 'probe-worker', lines: ['tick 2', 'tick 3', '[stderr] Error: crash file present'], missing: false });
  });

  it('unknown worker or app is refused', async () => {
    const t = setup();
    await expect(t.supervisor.stop({ slug: 'bg-probe', name: 'nope', actorUserId: 'o' })).rejects.toBeInstanceOf(WorkerNotFoundError);
    await expect(t.supervisor.list('ghost')).rejects.toThrow('app ghost not found');
    expect(t.auditLog).toHaveLength(0);
  });
});
