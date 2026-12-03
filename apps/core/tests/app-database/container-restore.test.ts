import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ContainerRestore } from '../../src/app-database/container-restore.js';
import { CopyRefused } from '../../src/app-database/container-copies.js';
import { DockerClient } from '../../src/docker/client.js';
import { OperationStore } from '../../src/operations/operation-store.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'app-restore-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

it.each([false, true])('AC-vad-19 streams the original bytes to the client (gzip: %s)', async gzip => {
  const source = Buffer.from([0x50, 0x47, 0x00, 0xff, 0x10, 0x0a]);
  const path = join(dir, 'copy');
  await writeFile(path, gzip ? gzipSync(source) : source);
  const inputHash = 'const hash = require("node:crypto").createHash("sha256"); process.stdin.on("data", chunk => hash.update(chunk)); process.stdin.on("end", () => console.log(hash.digest("hex")));';
  const result = await new DockerClient(process.execPath).runFromFile(['-e', inputHash], path, { gzip });
  expect(result.stdout.trim()).toBe(createHash('sha256').update(source).digest('hex'));
});

async function fixture(engine: 'mysql' | 'postgresql' = 'postgresql') {
  const postgres = engine === 'postgresql';
  const file = (name: string) => name + (postgres ? '.dump' : '.sql.gz');
  const selected = { file: file('selected'), path: join(dir, file('selected')) };
  const before = { id: '20', file: file('before'), path: join(dir, file('before')), bytes: 1 };
  await writeFile(selected.path, 'dump');
  const operations = new OperationStore(dir);
  const events: string[] = [];
  const ref = { slug: 'shop', appId: 4n, username: 'shop', adminUsername: null, engine, databaseName: 'shop' };
  const target = { serverKey: 'app:4', origin: 'app_container', source: { via: 'docker', containerRef: 'db',
    engine, database: 'shop', user: 'shop', password: 'secret-from-app' } };
  const prepare = vi.fn().mockResolvedValue({ needed: 1024, target });
  const copyFile = vi.fn().mockResolvedValue(selected);
  const dumpDatabase = vi.fn(async () => { events.push('copy'); return before; });
  const action = vi.fn(async (_slug: string, command: string) => {
    events.push(command);
    return command === 'stop' ? 'stopped' : 'running';
  });
  const run = vi.fn(async (args: string[]) => {
    if (args[0] === 'ps') return { stdout: '', stderr: '' };
    if (args[0] === 'inspect') return { stdout: 'db-id', stderr: '' };
    if (args.includes('USE `shop`;')) return { stdout: 'utf8mb4\tutf8mb4_0900_ai_ci\n', stderr: '' };
    return { stdout: 'utf8mb4\tutf8mb4_0900_ai_ci\n', stderr: '' };
  });
  const runFromFile = vi.fn(async (_args: string[], path: string) => {
    events.push(path);
    expect((await operations.running())?.steps.find(step => step.id === 'restore')?.state).toBe('running');
    return { stdout: '', stderr: '' };
  });
  const log = vi.fn();
  const service = new ContainerRestore({
    copies: { ref: async () => ref, prepare }, dumps: { copyFile, dumpDatabase },
    apps: { action }, operations, docker: { run, runFromFile }, audit: { log },
    prisma: { appDatabase: { findUnique: vi.fn() } }, users: { refresh: vi.fn() },
  } as unknown as ConstructorParameters<typeof ContainerRestore>[0]);
  return { service, operations, prepare, copyFile, dumpDatabase, action, run, runFromFile, selected, before, events, log };
}

it.each(['postgresql', 'mysql'] as const)('AC-vad-19 AC-vad-33 restores the %s copy between stop and start, and audits without credentials', async engine => {
  const f = await fixture(engine);
  const { operationId, done } = await f.service.start('shop', '19', 'shop', 'session:owner');
  await done;
  expect(f.copyFile).toHaveBeenCalledWith(4n, '19');
  expect(f.dumpDatabase).toHaveBeenCalledWith(expect.objectContaining({ reason: 'before_restore' }));
  expect(f.events).toEqual(['copy', 'stop', f.selected.path, 'start']);
  expect(f.runFromFile).toHaveBeenCalledWith(expect.arrayContaining([engine === 'mysql' ? 'mysql' : 'pg_restore']),
    f.selected.path, expect.objectContaining({ gzip: engine === 'mysql' }));
  expect(await f.service.status('other', operationId)).toBeNull();
  expect(await f.service.status('shop', operationId)).toMatchObject({ state: 'succeeded', result: { before: f.before.file, selected: f.selected.file } });
  expect((await f.operations.get(operationId))?.steps.map(step => step.state)).toEqual(['done', 'done', 'done', 'done']);
  expect(f.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'db_restore', result: 'success', actorUserId: 'session:owner',
    metadata: expect.objectContaining({ database: 'shop', source: 'panel' }) }));
  expect(JSON.stringify(f.log.mock.calls, (_key, value) => typeof value === 'bigint' ? String(value) : value)).not.toContain('secret-from-app');
});

it.each([{ reason: 'disk_low', needed: 1024, available: 1 }, { reason: 'memory_low' }] as const)(
  'AC-vad-19 refuses $reason before making a copy or stopping the app', async refusal => {
    const f = await fixture();
    f.prepare.mockRejectedValueOnce(new CopyRefused(refusal));
    await expect(f.service.start('shop', '19', 'shop', 'session:owner')).rejects.toMatchObject({ refusal });
    expect(f.events).toEqual([]);
    expect(await f.operations.running()).toBeNull();
  },
);

it('AC-vad-19 refuses a missing copy or wrong typed name before stopping the app', async () => {
  const f = await fixture();
  await expect(f.service.start('shop', '19', 'wrong', 'session:owner')).rejects.toMatchObject({ reason: 'typed_name' });
  f.copyFile.mockResolvedValueOnce(null);
  await expect(f.service.start('shop', '19', 'shop', 'session:owner')).rejects.toMatchObject({ reason: 'backup_not_found' });
  expect(f.events).toEqual([]);
});

it.each([false, true])('AC-vad-21 recovers from a partial load and reports both copies (rollback fails: %s)', async broken => {
  const f = await fixture();
  f.runFromFile.mockImplementationOnce(async (_args, path) => {
    f.events.push(path);
    throw new Error('partial load: private row');
  });
  if (broken) f.runFromFile.mockImplementationOnce(async (_args, path) => {
    f.events.push(path);
    throw new Error('rollback failed');
  });
  const { operationId, done } = await f.service.start('shop', '19', 'shop', 'session:owner');
  await done;
  const expected = ['copy', 'stop', f.selected.path, f.before.path];
  if (!broken) expected.push('start');
  expect(f.events).toEqual(expected);
  const outcome = await f.service.status('shop', operationId);
  expect(outcome).toMatchObject({ state: 'failed',
    result: { outcome: broken ? 'rollback_failed' : 'rolled_back', selected: f.selected.file, before: f.before.file } });
  expect(JSON.stringify(outcome)).not.toContain('private row');
  expect(await f.operations.running()).toBeNull();
});
