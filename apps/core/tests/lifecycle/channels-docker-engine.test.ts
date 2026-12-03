import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { WorkerSupervisor } from '../../src/background/worker-supervisor.js';
import { DockerAppEngine } from '../../src/docker/app-engine.js';
import { DockerCommandError } from '../../src/docker/client.js';
import { AppImageBuilder } from '../../src/docker/app-image.js';
import { ImageLock } from '../../src/docker/image-lock.js';
import { ContainerScriptRunner } from '../../src/docker/container-script-runner.js';
import { DockerBackingServices } from '../../src/docker/app-backing-services.js';
import { DockerLifecycleBacking } from '../../src/docker/lifecycle-backing.js';
import { DockerLifecycle } from '../../src/docker/lifecycle.js';
import { DockerWorkerEngine } from '../../src/docker/worker-engine.js';
import { LifecycleResurrect } from '../../src/lifecycle/resurrect.js';
import { AppsView } from '../../src/play-channel/apps-view.js';
import { FakeDocker, noSuch } from '../docker/fake-docker.js';

describe('Docker lifecycle on a VPS', () => {
  it('AC-vad-19 allows Docker to finish the worker stop grace period', async () => {
    const run = vi.fn().mockResolvedValue({ stdout: '', stderr: '' });
    await new DockerWorkerEngine({ run }).stopWorker('shop', 'consumer');
    const [, [args, options]] = run.mock.calls;
    expect(args).toEqual(['stop', '--time', '10', 'aioson-app-shop.worker.consumer']);
    expect(options.timeoutMs).toBeGreaterThan(Number(args[2]) * 1_000);
  });

  it('AC-pdvb-05 builds a repository with its lockfile and starts its image on the app network', async () => {
    const root = await mkdtemp(join(tmpdir(), 'play-repository-image-'));
    const docker = new FakeDocker()
      .on((args) => args[0] === 'rm', noSuch())
      .on((args) => args[0] === 'create', 'container-id');
    const engine = new DockerAppEngine(docker, { waitReady: async () => true });
    const lifecycle = new DockerLifecycle(engine, docker, new AppImageBuilder(docker, new ImageLock()), new ContainerScriptRunner(docker));
    try {
      await writeFile(join(root, 'package.json'), JSON.stringify({ scripts: { start: 'node server.js' } }));
      await writeFile(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0');
      const built = await lifecycle.build({ slug: 'repo-app', contextDir: root, repository: true });
      expect(built.facts.manager).toBe('pnpm');
      await expect(lifecycle.start(built, {
        slug: 'repo-app', port: 3301, rootDir: root,
        ecosystem: { cwd: root, script: 'npm', args: ['start'], env: { PLAY_BACKGROUND_URL: 'http://host.docker.internal/background/v1' } },
      })).resolves.toMatchObject({ ready: true, pm2ProcessName: 'aioson-app-repo-app' });
      expect(docker.find('build')?.args).toContain(built.image);
      expect(docker.find('create')?.args).toEqual(expect.arrayContaining([
        'aioson-app-repo-app', '--network', '--publish', '127.0.0.1:3301:3301', 'host.docker.internal:host-gateway', built.image,
      ]));
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('AC-pdvb-45 starts a limited worker from the app image and parks it after the fifth unexpected exit', async () => {
    const root = await mkdtemp(join(tmpdir(), 'play-worker-'));
    const docker = new FakeDocker()
      .on((args) => args[0] === 'inspect', 'sha256:fixture')
      .on((args) => args[0] === 'stats', 'aioson-app-catalog-app.worker.consumer 24.5MiB / 128MiB\n')
      .on((args) => args[0] === 'update' || args[0] === 'rm', noSuch());
    const worker = new DockerWorkerEngine(docker);
    const audit = { log: vi.fn() };
    const update = vi.fn();
    const row = { id: 3n, name: 'consumer', command: 'node worker.js', memory: '128M', state: 'running', desiredState: 'running' };
    const supervisor = new WorkerSupervisor({
      pm2: worker, audit, installRoot: root,
      prisma: {
        app: { findUnique: async () => ({ id: 1n }) },
        backgroundWorker: { findFirst: async () => row, findMany: async () => [row], updateMany: vi.fn(), update },
      } as never,
    });
    try {
      await mkdir(join(root, 'apps', 'catalog-app'), { recursive: true });
      await writeFile(join(root, 'apps', 'catalog-app', '.env'), 'PORT=3300\nPLAY_BACKGROUND_SECRET=opaque\n');
      await expect(supervisor.startWorkers('catalog-app')).resolves.toEqual(['consumer']);
      const run = docker.find('run');
      expect(run?.args).toEqual(expect.arrayContaining(['--network', 'aioson-app-catalog-app', '--memory', '128M', 'journald', 'sha256:fixture']));
      expect(run?.args).not.toContain('opaque');
      expect(run?.env).toEqual({ PLAY_BACKGROUND_SECRET: 'opaque' });
      await expect(worker.memory('catalog-app', ['consumer'])).resolves.toEqual({ consumer: 24.5 * 1024 * 1024 });
      docker.on((args) => args[0] === 'update', '');
      for (let i = 0; i < 4; i++) await supervisor.handleEvent({ event: 'exit', name: 'catalog-app.worker.consumer', manually: false, at: 0 });
      expect(update).not.toHaveBeenCalled();
      await supervisor.handleEvent({ event: 'exit', name: 'catalog-app.worker.consumer', manually: false, at: 0 });
      expect(docker.argv()).toContainEqual(['update', '--restart', 'no', 'aioson-app-catalog-app.worker.consumer']);
      expect(update).toHaveBeenCalledWith({ where: { id: 3n }, data: expect.objectContaining({ state: 'crash_loop' }) });
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('AC-pdvb-48 restores apps desired running and skips stopped and parked apps', async () => {
    const rows = [{ slug: 'repo-app', status: 'running' }, { slug: 'stopped', status: 'stopped' }, { slug: 'parked', status: 'running' }];
    const findMany = vi.fn(async ({ where }) => rows.filter((row) => row.status === where.status));
    const docker = new FakeDocker().on((args) => args[0] === 'container' && args[1] === 'inspect', '{"Status":"exited","ExitCode":0}');
    const engine = new DockerAppEngine(docker);
    const startWorkers = vi.fn().mockResolvedValue([]);
    const resurrect = new LifecycleResurrect({
      prisma: { app: { findMany } } as never, pm2: {} as never, audit: {} as never,
      docker: { engine, workers: { startWorkers, stopWorkers: vi.fn() }, isCrashed: async (slug) => slug === 'parked' },
    });
    await expect(resurrect.resurrect({ actorUserId: 'system' })).resolves.toMatchObject({ ok: true, online: ['repo-app'] });
    expect(docker.argv().filter(([command]) => command === 'start')).toEqual([['start', 'aioson-app-repo-app']]);
    expect(startWorkers.mock.calls).toEqual([['repo-app']]);
  });

  it('AC-pdvb-48 preserves an owner stop when Docker had to kill the app after its grace period', async () => {
    const root = await mkdtemp(join(tmpdir(), 'play-stopped-state-'));
    const row = { id: 1n, slug: 'repo-app', status: 'running', installSource: 'github', domains: [] };
    const stop = vi.fn();
    const view = new AppsView({
      prisma: {
        app: { findUnique: async () => row, update: async ({ data }: { data: { status: string } }) => Object.assign(row, data) },
      } as never,
      engine: { stop, state: async () => 'crashed' } as never,
      stateDir: root, installRoot: root,
    });
    try {
      await expect(view.action('repo-app', 'stop')).resolves.toBe('stopped');
      expect(stop).toHaveBeenCalledWith('repo-app');
      await expect(view.get('repo-app')).resolves.toMatchObject({ state: 'stopped' });
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it.each([
    ['takes longer than the CLI default to go away', 'slow'],
    ['is already gone', 'gone'],
  ])('AC-vad-07 AC-vad-13: a failed install removes the database volume, network and image when its container %s', async (_, container) => {
    // Bench evidence (2026-12-03): with a busy disk, removing the database
    // container killed during its first initialization took over 10 s.
    const removalMs = 15_000;
    const docker = new FakeDocker()
      .on((args) => args[0] === 'ps', 'db-container\n')
      .on((args) => args[0] === 'volume' && args[1] === 'ls', 'aioson-app-shop-db\n')
      .on((args) => args[0] === 'network' && args[1] === 'ls', 'shop-network\n')
      .on((args) => args[0] === 'image' && args[1] === 'ls', 'shop-image\n');
    const runner = {
      run: async (args: string[], opts: { timeoutMs?: number } = {}) => {
        if (args[0] === 'rm' && container === 'gone') throw noSuch();
        if (args[0] === 'rm' && (opts.timeoutMs ?? 10_000) < removalMs) {
          throw new DockerCommandError(`docker rm failed: Command failed: docker ${args.join(' ')}`, null, '', '');
        }
        return docker.run(args, opts);
      },
    };
    const lifecycle = new DockerLifecycle(new DockerAppEngine(runner), runner, new AppImageBuilder(runner, new ImageLock()), new ContainerScriptRunner(runner));

    await expect(lifecycle.removeResources('shop')).resolves.toBeUndefined();
    expect(docker.argv()).toEqual(expect.arrayContaining([
      ['volume', 'rm', 'aioson-app-shop-db'],
      ['network', 'rm', 'shop-network'],
      ['image', 'rm', '--force', 'shop-image'],
    ]));
  });
});

it.each(['catalog', 'repository'])('AC-vad-13: installs an app with its own login and persists the encrypted server credential through %s', async (channel) => {
  const dir = await mkdtemp(join(tmpdir(), 'database-channel-'));
  vi.stubEnv('INTERNAL_API_SECRET', 'test-install-key');
  try {
    await mkdir(join(dir, 'prisma'));
    await writeFile(join(dir, 'prisma/schema.prisma'), 'datasource db {\n provider = "postgresql"\n url = env("DATABASE_URL")\n}');
    const docker = new FakeDocker().on((args) => args[0] === 'inspect', noSuch());
    const create = vi.fn();
    const database = new DockerLifecycleBacking({ appDatabase: { create } } as never, new DockerBackingServices(docker)).database({} as never);
    const input = { appId: 2n, slug: 'shop', installDir: dir };
    const connection = channel === 'repository' ? await database.provisionForRepository(input)
      : await database.provisionForInstall({ ...input, serverKey: 'postgresql' } as never);
    expect(connection?.databaseUrl).toMatch(/^postgresql:\/\/shop:/);
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ appId: 2n, username: 'shop', adminUsername: 'aioson_owner', adminSecretEncrypted: expect.any(String) }) });
    expect(JSON.stringify(create.mock.calls, (_, v) => typeof v === 'bigint' ? String(v) : v)).not.toContain(docker.find('run')!.env.POSTGRES_PASSWORD);
  } finally {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
});
