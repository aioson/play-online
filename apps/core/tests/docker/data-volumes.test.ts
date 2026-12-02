import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { AppDataVolumes, appDataMounts, dataPath } from '../../src/docker/data-volumes.js';
import { AppsView, appDataFile } from '../../src/play-channel/apps-view.js';

describe('AC-pdvb-35 application data volumes', () => {
  it.each(['.', '..', '/root', 'C:\\outside', 'data/../outside', 'data,readonly', 'data/%2e%2e'])('rejects an unsafe data path %s', (value) => {
    expect(dataPath(value)).toBeNull();
  });

  it('keeps the volumes of older installs and uses stable names for new folders', () => {
    const legacy = appDataMounts('loja', { sqlite: null, folders: ['files', 'data'] });
    const data = { sqlite: null, folders: ['files', 'data', 'more'], legacyFolders: ['files', 'data'] };
    const mounts = appDataMounts('loja', data);
    expect(mounts.slice(0, 2)).toEqual(legacy);
    expect(mounts[2]?.name).toMatch(/^aioson-app-loja-data-[a-f0-9]{24}$/);
    expect(appDataMounts('loja', { ...data, folders: [...data.folders].reverse() })).toEqual([...mounts].reverse());
  });

  it('creates owned volumes before starting jobs', async () => {
    const run = vi.fn().mockResolvedValue({ stdout: '', stderr: '' });
    await new AppDataVolumes({ run }).prepare('loja', [{ name: 'aioson-app-loja-data', target: '/app/data' }]);
    expect(run).toHaveBeenCalledWith([
      'volume', 'create', '--label', 'aioson.app=loja', '--label', 'aioson.role=data',
      '--label', 'aioson.data-path=data', 'aioson-app-loja-data',
    ], { timeoutMs: 30_000 });
  });
});

it('AC-pdvb-23 lists all five data kinds with their owning app and ignores stale records', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'play-data-'));
  try {
    const apps = ['loja-pg', 'loja-mysql', 'loja-sqlite', 'stale'].map((slug, index) => ({
      slug, installSource: 'play',
      appDatabase: index === 2 ? null : { engine: index === 1 ? 'mysql' : 'postgresql', databaseName: slug },
      appRedis: index === 0 ? { id: 1 } : null,
    }));
    const file = appDataFile(stateDir, 'loja-sqlite');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ sqlite: 'data/store.db', folders: ['data', 'old-folder'] }));
    const volumes = new AppDataVolumes({
      run: async (args) => {
        const owners = {
          'aioson-app-loja-pg-db': 'loja-pg',
          'aioson-app-loja-pg-redis': 'loja-pg',
          'aioson-app-loja-mysql-db': 'loja-mysql',
          'aioson-app-loja-sqlite-data': 'loja-sqlite',
          'aioson-app-stale-db': 'loja-pg',
        };
        return {
          stdout: args[1] === 'ls' ? Object.keys(owners).join('\n') : Object.entries(owners).map(([Name, owner]) => JSON.stringify({ Name, Labels: { 'aioson.app': owner } })).join('\n'),
          stderr: '',
        };
      },
    });
    const view = new AppsView({ stateDir, installRoot: stateDir, volumes, prisma: { app: { findMany: async () => apps } } as never, engine: {} as never });
    expect(await view.data()).toEqual([
      { kind: 'postgresql', app_id: 'loja-pg', name: 'loja-pg', key: 'app:loja-pg', can_open: false },
      { kind: 'redis', app_id: 'loja-pg', name: 'loja-pg' },
      { kind: 'mysql', app_id: 'loja-mysql', name: 'loja-mysql', key: 'app:loja-mysql', can_open: false },
      { kind: 'sqlite', app_id: 'loja-sqlite', name: 'data/store.db' },
      { kind: 'folder', app_id: 'loja-sqlite', name: 'data' },
    ]);
  } finally {
    await rm(stateDir, { recursive: true, force: true });
  }
});

it('AC-vad-26 keeps external, stopped, unreachable and protected databases closed in the real data view', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'play-db-state-'));
  try {
    const kinds = ['running','stopped','unreachable','external','protected'];
    const apps = kinds.map((slug, i) => ({ id: BigInt(i+1), slug, installSource: 'marketplace',
      appDatabase: { kind: slug === 'external' ? 'external' : 'container', engine: 'mysql', username: 'usr',
        databaseName: slug === 'protected' ? 'custom_platform' : slug } }));
    const view = new AppsView({ stateDir, installRoot: stateDir, engine: {} as never, prisma: { app: { findMany: async () => apps } } as never,
      playDatabaseUrl: 'mysql://usr:pw@localhost:3306/custom_platform',
      databases: { metadata: async ref => ({ state: ref.slug === 'stopped' ? 'stopped' : ref.slug === 'unreachable' ? 'unreachable' : 'running', sizeBytes: null, version: null }) } });
    const rows = await view.data();
    expect(rows.map(row => row.can_open)).toEqual([true,false,false,false,false]);
    expect(rows[0]).toMatchObject({ key: 'app:running', size_bytes: null, state: 'running' });
    expect(rows[1]?.state).toBe('stopped');
    expect(rows[2]).not.toHaveProperty('state');
  } finally { await rm(stateDir, { recursive: true, force: true }); }
});
