import { expect, it, vi } from 'vitest';
import { appRouter } from '../../src/api/routers/_root.js';
import { startApiServer } from '../../src/api/server.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';

it('AC-vad-10 AC-vad-33: requires internal authentication and the session actor, and rejects actor overrides', async () => {
  const reveal = vi.fn().mockResolvedValue({ user: 'shop', database: 'shop', password: 'sample' });
  const caller = (authenticated: boolean, userId?: string) => appRouter.createCaller({
    services: { sqlWorkbench: { appCredential: { reveal } } }, auth: { authenticated }, actor: { kind: 'panel', userId },
  } as unknown as Context).appContainerDatabases;
  const input = { databaseKey: 'app:shop' };
  await expect(caller(false, 'owner').revealAppCredential(input)).rejects.toThrow();
  await expect(caller(true).revealAppCredential(input)).rejects.toThrow();
  await expect(caller(true, 'owner').revealAppCredential({ ...input, actor: 'other' } as typeof input)).rejects.toThrow();
  expect(reveal).not.toHaveBeenCalled();
  await caller(true, 'session:coadmin').revealAppCredential(input);
  expect(reveal).toHaveBeenCalledWith('app:shop', 'session:coadmin');
});

it('sends no-store on the HTTP response containing the app credential', async () => {
  const core = await startApiServer({
    port: 0, sharedSecret: 'test-internal-secret',
    services: {
      dumps: {}, playDesktop: { docker: {} },
      sqlWorkbench: { appCredential: { reveal: async () => ({ password: 'test-only' }) } },
    } as unknown as AppServices,
  });
  try {
    const result = await core.inject({
      method: 'POST', url: '/trpc/appContainerDatabases.revealAppCredential',
      headers: { 'x-internal-auth': 'test-internal-secret', 'x-actor-user': 'session:owner' },
      payload: { databaseKey: 'app:shop' },
    });
    expect(result.statusCode).toBe(200);
    expect(result.json().result.data.password).toBe('test-only');
    expect(result.headers['cache-control']).toBe('no-store');
  } finally {
    await core.close();
  }
});

it('AC-vad-18 resolves the owner from an active server-side session and rejects role fields in the input', async () => {
  const remove = vi.fn().mockResolvedValue({ ok: false });
  const ctx = { auth: { authenticated: true }, actor: { kind: 'panel', userId: 'session:secondary' },
    services: { removedCopies: { delete: remove }, prisma: { ownerSession: { findFirst: vi.fn().mockResolvedValue({ ownerUserId: 'coadmin' }) },
      installation: { findFirst: vi.fn().mockResolvedValue({ ownerUserId: 'owner' }) } } } } as unknown as Context;
  const api = appRouter.createCaller(ctx).appContainerDatabases;
  const input = { id: 'shop-ABC123', typedName: 'Shop' };
  await expect(api.deleteRemoved({ ...input, isOwner: true } as typeof input)).rejects.toThrow();
  await api.deleteRemoved(input);
  expect(remove).toHaveBeenCalledWith(input.id, 'Shop', 'session:secondary', false);
});

it('AC-vad-19 AC-vad-20 AC-vad-33 requires the installation owner for restore and audits a refused session', async () => {
  const start = vi.fn().mockResolvedValue({ operationId: 'restore-op', done: Promise.resolve() });
  const status = vi.fn().mockResolvedValue(null);
  const log = vi.fn();
  const session = vi.fn().mockResolvedValue({ ownerUserId: 'secondary' });
  const api = appRouter.createCaller({
    auth: { authenticated: true }, actor: { kind: 'panel', userId: 'session:test' },
    services: { appRestore: { start, status }, audit: { log }, prisma: {
      ownerSession: { findFirst: session }, installation: { findFirst: async () => ({ ownerUserId: 'owner' }) },
    } },
  } as unknown as Context).appContainerDatabases;
  const input = { databaseKey: 'app:shop', id: '19', typedName: 'shop' };
  await expect(api.restore(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(api.restoreStatus({ databaseKey: input.databaseKey, operationId: 'restore-op' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  expect(start).not.toHaveBeenCalled();
  expect(status).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ action: 'db_restore', result: 'fail', appSlug: 'shop' }));

  session.mockResolvedValue({ ownerUserId: 'owner' });
  await expect(api.restore({ ...input, owner: true } as typeof input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  await expect(api.restore({ ...input, typedName: 'a'.repeat(129) })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  await expect(api.restore(input)).resolves.toEqual({ ok: true, operationId: 'restore-op' });
});
