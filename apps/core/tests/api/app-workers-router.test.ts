// play-vivo Phase 4 — the `appWorkers` router (CAP-pv-app-workers).
// Same pattern as the other router tests: createCaller over a stubbed
// AppServices, no HTTP layer. The supervisor is the real WorkerSupervisor
// over an in-memory `app` / `backgroundWorker` stand-in and a fake PM2
// wrapper; the logs come from real files under a temporary install root.
//
// AC-pv-39: the Workers tab lists command, memory, restarts and state;
//   restart, religar, parar and manter parado act on the worker; "Logs"
//   returns the worker's last lines.
// AC-pv-45: every owner action is audited as `background_owner_action` with
//   the transport's author (never the body's), the object and the action;
//   without authentication every procedure is refused.

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import type { AuditEvent } from '../../src/audit/types.js';
import {
  WorkerSupervisor,
  type WorkerPm2,
  type WorkerSupervisorPrisma,
} from '../../src/background/worker-supervisor.js';

interface Row {
  id: bigint;
  appId: bigint;
  name: string;
  command: string;
  memory: string;
  declaredOrder: number;
  desiredState: string;
  state: string;
  stateReason: string | null;
  stateChangedAt: Date | null;
  updatedAt: Date;
}

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function setup() {
  const installRoot = mkdtempSync(join(tmpdir(), 'app-workers-router-'));
  roots.push(installRoot);
  const logDir = join(installRoot, 'logs', 'bg-probe', 'workers', 'probe-worker');
  mkdirSync(logDir, { recursive: true });
  writeFileSync(join(logDir, 'stdout.log'), Array.from({ length: 10 }, (_, i) => `consumed ${i + 1}`).join('\n') + '\n');
  writeFileSync(join(logDir, 'stderr.log'), 'Error: crash file present\n');

  const rows: Row[] = [
    {
      id: 1n,
      appId: 7n,
      name: 'probe-worker',
      command: 'node worker.mjs',
      memory: '128M',
      declaredOrder: 0,
      desiredState: 'running',
      state: 'crash_loop',
      stateReason: 'crash_loop',
      stateChangedAt: new Date('2026-10-02T12:00:00Z'),
      updatedAt: new Date('2026-10-02T12:00:00Z'),
    },
  ];
  const prisma = {
    app: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => (where.slug === 'bg-probe' ? { id: 7n } : null)),
    },
    backgroundWorker: {
      findMany: vi.fn(async ({ where }: { where: { appId?: bigint } }) =>
        rows.filter((r) => where.appId === undefined || r.appId === where.appId).map((r) => ({ ...r })),
      ),
      findFirst: vi.fn(async ({ where }: { where: { appId: bigint; name: string } }) => {
        const row = rows.find((r) => r.appId === where.appId && r.name === where.name);
        return row ? { ...row } : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<Row> }) => {
        const row = rows.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return { ...row };
      }),
    },
  };
  const pm2 = {
    workerProcesses: vi.fn(async () => [
      {
        name: 'probe-worker',
        process: { name: 'bg-probe.worker.probe-worker', pmId: 3, status: 'stopped', restartTime: 5, unstableRestarts: 0 },
      },
    ]),
    startWorkers: vi.fn(async (input: { run: string[] }) => input.run),
    stopWorker: vi.fn(async () => undefined),
    onProcessEvent: vi.fn(async () => () => undefined),
  };
  const auditLog: AuditEvent[] = [];
  const workerSupervisor = new WorkerSupervisor({
    prisma: prisma as unknown as WorkerSupervisorPrisma,
    pm2: pm2 as unknown as WorkerPm2,
    audit: { log: (event) => auditLog.push(event) },
    installRoot,
  });
  const services = { prisma, workerSupervisor } as unknown as AppServices;
  const ctx = (authenticated = true, actorUserId: string | null = 'owner-1'): Context => ({
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(actorUserId ? { userId: actorUserId } : {}) },
  });
  return {
    caller: appRouter.createCaller(ctx()),
    anonymous: appRouter.createCaller(ctx(false)),
    missingActor: appRouter.createCaller(ctx(true, null)),
    rows,
    pm2,
    auditLog,
  };
}

describe('appWorkers router (AC-pv-39, AC-pv-45)', () => {
  it('list returns command, memory, restarts and state', async () => {
    const t = setup();
    expect(await t.caller.appWorkers.list({ slug: 'bg-probe' })).toEqual([
      expect.objectContaining({
        name: 'probe-worker',
        command: 'node worker.mjs',
        memory: '128M',
        memoryBytes: null,
        restarts: 5,
        state: 'crash_loop',
      }),
    ]);
  });

  it('religar, parar, reiniciar and manter parado act and audit with the transport author', async () => {
    const t = setup();
    const input = { slug: 'bg-probe', name: 'probe-worker', actorUserId: 'forged' };

    await expect(t.caller.appWorkers.start(input)).resolves.toEqual({ ok: true });
    expect(t.pm2.startWorkers).toHaveBeenLastCalledWith(expect.objectContaining({ slug: 'bg-probe', run: ['probe-worker'] }));
    expect(t.rows[0]).toMatchObject({ state: 'running', desiredState: 'running' });

    await expect(t.caller.appWorkers.stop(input)).resolves.toEqual({ ok: true });
    expect(t.pm2.stopWorker).toHaveBeenLastCalledWith('bg-probe', 'probe-worker');
    expect(t.rows[0]).toMatchObject({ state: 'stopped', desiredState: 'stopped', stateReason: 'owner_stopped' });

    await expect(t.caller.appWorkers.restart(input)).resolves.toEqual({ ok: true });
    expect(t.rows[0]).toMatchObject({ state: 'running', desiredState: 'running' });

    await expect(t.caller.appWorkers.keepStopped(input)).resolves.toEqual({ ok: true });
    expect(t.rows[0]).toMatchObject({ state: 'stopped', desiredState: 'stopped', stateReason: 'kept_stopped' });

    expect(t.auditLog.map((e) => e.metadata?.action)).toEqual(['start', 'stop', 'restart', 'keep_stopped']);
    for (const event of t.auditLog) {
      expect(event).toMatchObject({
        appId: 7n,
        appSlug: 'bg-probe',
        action: 'background_owner_action',
        actorUserId: 'owner-1',
        result: 'success',
        metadata: { actor_kind: 'panel', actor_transport: 'http', object: 'worker', objectKey: 'probe-worker' },
      });
    }
  });

  it('logs return the last lines of the worker', async () => {
    const t = setup();
    const logs = await t.caller.appWorkers.logs({ slug: 'bg-probe', name: 'probe-worker', lines: 3 });
    expect(logs).toEqual({
      name: 'probe-worker',
      lines: ['consumed 9', 'consumed 10', '[stderr] Error: crash file present'],
      missing: false,
    });
    const all = await t.caller.appWorkers.logs({ slug: 'bg-probe', name: 'probe-worker' });
    expect(all.lines).toHaveLength(11);
    await expect(t.caller.appWorkers.logs({ slug: 'bg-probe', name: 'probe-worker', lines: 501 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('an unknown worker or app is NOT_FOUND and not audited', async () => {
    const t = setup();
    await expect(t.caller.appWorkers.stop({ slug: 'bg-probe', name: 'nope' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(t.caller.appWorkers.list({ slug: 'ghost' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(t.caller.appWorkers.logs({ slug: 'bg-probe', name: '../x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(t.auditLog).toHaveLength(0);
  });

  it('without authentication every procedure is refused; without an actor the actions are', async () => {
    const t = setup();
    const input = { slug: 'bg-probe', name: 'probe-worker' };
    await expect(t.anonymous.appWorkers.list({ slug: 'bg-probe' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(t.anonymous.appWorkers.logs(input)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    for (const action of ['restart', 'start', 'stop', 'keepStopped'] as const) {
      await expect(t.anonymous.appWorkers[action](input)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
      await expect(t.missingActor.appWorkers[action]({ ...input, actorUserId: 'forged' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    }
    expect(t.pm2.startWorkers).not.toHaveBeenCalled();
    expect(t.pm2.stopWorker).not.toHaveBeenCalled();
    expect(t.auditLog).toHaveLength(0);
  });
});
