import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ContainerCopies } from '../../src/app-database/container-copies.js';
import { OperationStore } from '../../src/operations/operation-store.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'app-copies-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

function fixture(engine: 'mysql' | 'postgresql' = 'postgresql') {
  const operations = new OperationStore(dir);
  const database = { engine, appId: 4n, username: 'shop', adminUsername: null, databaseName: 'shop', app: { installDir: dir } };
  const dumpDatabase = vi.fn().mockResolvedValue({ id: '17' });
  const availableBytes = vi.fn().mockResolvedValue(64 * 1048576);
  const memory = { totalMb: 64, usedMb: 24, swapFreeMb: 0 };
  const args = [{ appDatabase: { findFirst: async () => database } }, { metadata: async () => ({ state: 'running', sizeBytes: 2 * 1048576 }) },
    { dumpDatabase, availableBytes }, operations, { read: async () => ({ memory }) }, {}] as unknown as ConstructorParameters<typeof ContainerCopies>;
  return { service: new ContainerCopies(...args), operations, dumpDatabase, memory, availableBytes };
}

it.each(['postgresql', 'mysql'] as const)('AC-vad-14 writes the %s app database only, through its own container', async engine => {
  const f = fixture(engine);
  await writeFile(join(dir, '.env'), `DATABASE_URL=${engine}://shop:sample@aioson-app-shop-db:${engine === 'mysql' ? 3306 : 5432}/shop`);
  await expect(f.service.create('shop', 'actor')).resolves.toMatchObject({ id: '17' });
  expect(f.dumpDatabase).toHaveBeenCalledWith(expect.objectContaining({ serverKey: 'app:4', actorUserId: 'actor', reason: 'manual',
    source: { via: 'docker', engine, containerRef: 'aioson-app-shop-db', user: 'shop', password: 'sample', database: 'shop' } }));
  expect(await f.operations.running()).toBeNull();
});

it('AC-vad-16 reports required and available disk space and releases the lock without starting a dump', async () => {
  const f = fixture();
  f.availableBytes.mockResolvedValue(1024);
  await expect(f.service.create('shop', 'actor')).rejects.toMatchObject({ refusal: { reason: 'disk_low', needed: 2621440, available: 1024 } });
  expect(f.dumpDatabase).not.toHaveBeenCalled();
  expect(await f.operations.running()).toBeNull();
});

it('AC-vad-16 insufficient RAM and swap refuse before a file is created', async () => {
  const f = fixture();
  f.memory.usedMb = 63;
  await expect(f.service.create('shop', 'actor')).rejects.toMatchObject({ refusal: { reason: 'memory_low' } });
  expect(f.dumpDatabase).not.toHaveBeenCalled();
  expect(await f.operations.running()).toBeNull();
});

it.each(['image_cleanup', 'install'] as const)('AC-vad-16 names the %s operation that holds the VPS lock', async kind => {
  const f = fixture();
  const holder = await f.operations.begin({ kind, steps: [] });
  await expect(f.service.create('shop', 'actor')).rejects.toMatchObject({ refusal: { reason: 'operation_busy', operation: kind } });
  expect(f.dumpDatabase).not.toHaveBeenCalled();
  expect((await f.operations.running())?.id).toBe(holder.id);
});

it('AC-vad-28 returns a pollable operation before the dump finishes, then stores its copy id', async () => {
  const f = fixture();
  await writeFile(join(dir, '.env'), 'DATABASE_URL=postgresql://shop:sample@aioson-app-shop-db:5432/shop');
  let finish!: (value: { id: string }) => void;
  f.dumpDatabase.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const started = await f.service.start('shop','owner');
  expect((await f.operations.get(started.operationId))?.state).toBe('running');
  await expect(f.service.start('shop','owner')).rejects.toMatchObject({ refusal: { reason: 'operation_busy', operation: 'copy' } });
  finish({ id: '19' });
  await started.done;
  expect(await f.operations.get(started.operationId)).toMatchObject({ state: 'succeeded', result: { copy_id: '19' } });
});
