import { expect, it, vi } from 'vitest';
import { CopyRefused } from '../../src/app-database/container-copies.js';
import { playDesktopRouter } from '../../src/api/routers/play-desktop.js';
import type { Context } from '../../src/api/trpc.js';
import { DatabaseAccess } from '../../src/play-channel/database-access.js';
import { CredentialUnavailableError } from '../../src/sql-workbench/connection-resolver.js';

const ref = { kind: 'app_container', engine: 'postgresql', appId: 2n, slug: 'shop', databaseName: 'shop', username: 'app' };
const target = { host: '172.18.0.2', port: 5432, database: 'shop', engine: 'postgresql', user: 'wb', password: 'fixture-password' };
function fixture() {
  const find = vi.fn().mockResolvedValue({ ref });
  const app = vi.fn().mockResolvedValue({ id: 2n });
  const resolveAppContainer = vi.fn().mockResolvedValue({ target, credentialId: 'v1' });
  const close = vi.fn(), log = vi.fn();
  const open = vi.fn().mockResolvedValue({ meta: async () => [{ version: '16.2' }], close });
  const args = [{ find }, { app: { findUnique: app } }, { resolveAppContainer }, { postgresql: { open } }, { log }] as unknown as ConstructorParameters<typeof DatabaseAccess>;
  return { access: new DatabaseAccess(...args), find, app, open, close, resolveAppContainer, log };
}

it('AC-vad-27 AC-vad-29 resolves each address and records only actor, entry and database', async () => {
  const f = fixture();
  expect(await f.access.grant('app:shop','owner')).toEqual({ ...target, engine_version: '16.2', credential_id: 'v1' });
  f.resolveAppContainer.mockResolvedValueOnce({ target: { ...target, host: '172.18.0.3' }, credentialId: 'v1' });
  expect(await f.access.grant('app:shop','owner','v1')).toMatchObject({ host: '172.18.0.3' });
  expect(f.open).toHaveBeenCalledTimes(2);
  expect(f.close).toHaveBeenCalledTimes(2);
  expect(f.log).toHaveBeenCalledWith({ action: 'db_access_grant', appId: 2n, appSlug: 'shop', actorUserId: 'owner', metadata: { database: 'shop', source: 'tunnel' }, result: 'success' });
});

it('AC-vad-28 refuses an old generation, a stopped database and an unreachable server without leaking the driver detail', async () => {
  const f = fixture();
  await expect(f.access.grant('app:shop','owner','old')).rejects.toMatchObject({ code: 'credential_rotated' });
  expect(f.open).not.toHaveBeenCalled();
  f.resolveAppContainer.mockRejectedValueOnce(new CredentialUnavailableError('database_stopped','stopped'));
  await expect(f.access.grant('app:shop','owner')).rejects.toMatchObject({ code: 'database_stopped' });
  f.open.mockRejectedValueOnce(new Error(target.password));
  await expect(f.access.grant('app:shop','owner')).rejects.toMatchObject({ code: 'database_unreachable', detail: 'the database could not be reached' });
  expect(f.log).toHaveBeenCalledTimes(3);
});

it('AC-vad-27 limits the grant to app containers, distinguishes an absent app, and never asks for other credentials', async () => {
  const f = fixture();
  f.find.mockResolvedValue(null);
  await expect(f.access.grant('app:shop','owner')).rejects.toMatchObject({ code: 'database_not_found' });
  f.app.mockResolvedValue(null);
  await expect(f.access.grant('app:shop','owner')).rejects.toMatchObject({ name: 'AppNotFoundError' });
  await expect(f.access.grant('play:platform','owner')).rejects.toMatchObject({ code: 'database_not_found' });
  expect(f.resolveAppContainer).not.toHaveBeenCalled();
});

it.each([
  [{ reason: 'disk_low', needed: 200, available: 100 }, 'disk_low', 507, 'needed=200 available=100'],
  [{ reason: 'memory_low' }, 'memory_low', 503, 'insufficient memory'],
  [{ reason: 'operation_busy', operation: 'image_cleanup' }, 'operation_busy', 409, 'image_cleanup'],
  [{ reason: 'database_unavailable', state: 'stopped' }, 'database_stopped', 409, 'the database is stopped'],
  [{ reason: 'database_unavailable', state: 'unreachable' }, 'database_unreachable', 503, 'the database could not be reached'],
] as const)('AC-vad-28 the core translates a real copy refusal into the tunnel contract', async (refusal, code, status, detail) => {
  const start = vi.fn().mockRejectedValue(new CopyRefused(refusal));
  const services = {
    playDesktop: { docker: {} }, prisma: { installation: { findFirst: async () => ({ ownerUserId: 'owner' }) } },
    sqlWorkbench: { databaseAccess: { ref: async () => ref } }, appCopies: { start }, removedCopies: {},
  };
  const caller = playDesktopRouter.createCaller({ services, auth: { authenticated: true } } as unknown as Context);
  await expect(caller.startDatabaseBackup({ key: 'app:shop' })).resolves.toEqual({ ok: false, code, status, detail });
  expect(start).toHaveBeenCalledWith('shop', 'owner');
});
