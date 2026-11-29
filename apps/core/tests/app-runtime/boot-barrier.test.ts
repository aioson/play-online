import { describe, expect, it, vi } from 'vitest';
import { LifecycleResurrect } from '../../src/lifecycle/resurrect.js';

describe('protected boot barrier', () => {
  it('AC-CRP-11 AC-CRP-14: keeps DB intentions and executes nothing when protection is unavailable', async () => {
    const prisma = { app: { findMany: vi.fn(), update: vi.fn() } };
    const pm2 = { describe: vi.fn() };
    const runtime = { status: vi.fn().mockResolvedValue({ ready: false, reasons: ['migration_required'] }), request: vi.fn() };
    const result = await new LifecycleResurrect({ prisma, pm2, runtime, audit: {} } as never).resurrect({ actorUserId: 'system' });
    expect(result.ok).toBe(false);
    expect(prisma.app.findMany).not.toHaveBeenCalled();
    expect(prisma.app.update).not.toHaveBeenCalled();
    expect(runtime.request).not.toHaveBeenCalled();
  });

  it('AC-CRP-12 AC-CRP-14: restores only DB running apps and desired workers through protected profiles', async () => {
    const request = vi.fn().mockResolvedValue(true);
    const runtime = {
      status: vi.fn().mockResolvedValue({ ready: true }), request,
      app: vi.fn(async (slug) => ({ appId: '1', slug })),
      operations: { run: vi.fn(async (_slug, fn) => fn()) },
    };
    const prisma = {
      app: { findMany: vi.fn().mockResolvedValue([{ id: 1n, slug: 'alpha', status: 'running' }]), findUnique: vi.fn().mockResolvedValue({ status: 'running' }), update: vi.fn() },
      backgroundWorker: { findMany: vi.fn().mockResolvedValue([
        { name: 'up', desiredState: 'running', state: 'stopped', stateReason: null },
        { name: 'down', desiredState: 'stopped', state: 'stopped', stateReason: null },
        { name: 'crash', desiredState: 'running', state: 'crash_loop', stateReason: 'crash_loop' },
      ]) },
    };
    const pm2 = { describe: vi.fn().mockResolvedValue(null) };
    const resurrect = new LifecycleResurrect({ prisma, pm2, runtime, audit: {} } as never);
    expect((await resurrect.resurrect({ actorUserId: 'system' })).online).toEqual(['alpha']);
    expect(request).toHaveBeenCalledWith('start', { names: ['alpha', 'alpha.worker.up'] }, { appId: '1', slug: 'alpha' });
    expect(pm2.describe).not.toHaveBeenCalledWith('all');
    expect(prisma.app.update).not.toHaveBeenCalled();
    pm2.describe.mockResolvedValue({ status: 'online' });
    request.mockClear();
    await resurrect.resurrect({ actorUserId: 'system' });
    expect(request).not.toHaveBeenCalled();
    prisma.app.findUnique.mockResolvedValue({ status: 'stopped' });
    pm2.describe.mockResolvedValue(null);
    await resurrect.resurrect({ actorUserId: 'system' });
    expect(request).not.toHaveBeenCalled();
  });
});
