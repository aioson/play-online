import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppCredential } from '../../src/app-database/app-credential.js';
import type { CatalogDatabase } from '../../src/sql-workbench/database-catalog.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'app-credential-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

function service(adminUsername: string | null) {
  const log = vi.fn();
  const ref = { kind: 'app_container', slug: 'shop', databaseName: 'shop', appId: 1n, engine: 'postgresql', username: 'shop', adminUsername, installDir: dir };
  const api = new AppCredential({ find: vi.fn().mockResolvedValue({ ref } as CatalogDatabase) }, { locate: vi.fn() }, { rotate: vi.fn() }, { log });
  return { api, log };
}

it.each([null, 'server_owner'])('AC-vad-10 AC-vad-11 AC-vad-33: reveals only the app login and audits the actor and entry point', async (owner) => {
  const { api, log } = service(owner);
  await writeFile(join(dir, '.env'), 'DATABASE_URL=postgresql://shop:p%40ss@aioson-app-shop-db:5432/shop');
  await expect(api.reveal('app:shop', 'session:coadmin')).resolves.toEqual({ user: 'shop', password: 'p@ss', database: 'shop', administrator: owner === null });
  expect(log).toHaveBeenCalledWith({ appId: 1n, appSlug: 'shop', actorUserId: 'session:coadmin', action: 'db_credential_reveal',
    result: 'success', metadata: { database: 'shop', source: 'panel' } });
});

it.each(['owner:private@aioson-app-shop-db/shop', 'shop:private@platform/shop', 'shop:private@aioson-app-shop-db/other'])(
  'AC-vad-13: rejects credentials that do not belong to this app', async (target) => {
    const { api, log } = service('owner');
    await writeFile(join(dir, '.env'), 'DATABASE_URL=postgresql://' + target);
    await expect(api.reveal('app:shop', 'session:owner')).rejects.toThrow('credential_invalid');
    expect(log.mock.calls[0]?.[0]).toMatchObject({ result: 'fail', metadata: { database: 'shop', source: 'panel' } });
    expect(log.mock.calls.flat().map((event) => JSON.stringify(event.metadata)).join('')).not.toContain('private');
  });
