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
