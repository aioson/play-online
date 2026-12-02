import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { EngineAppState, EngineStartInput } from '../../src/lifecycle/ports.js';
import { OperationStore } from '../../src/operations/operation-store.js';
import { PlayChannel, PlayChannelRefusal } from '../../src/play-channel/publish.js';
import { PackageInvalidError } from '../../src/docker/app-image.js';
import { zipOf } from './zip-fixture.js';

// CAP-pdvb-do-play-channel (AC-pdvb-31 to 33, RULE-pdvb-05/06/07, BR-pdvb-07,
// BR-pdvb-10, BR-pdvb-18, BR-pdvb-21) — the "Do Play" channel end to end on
// fakes of Prisma and the engine: refusals before the build, the steps of a
// publication, a new version of the same app by the project key, and the
// version online kept when the new one fails.

const KEY = 'draft:0b6f1d1c-6b3e-4d3c-9f7a-1c2b3d4e5f60';
const OTHER_KEY = 'draft:1b6f1d1c-6b3e-4d3c-9f7a-1c2b3d4e5f61';
const PACKAGE_JSON = JSON.stringify({ name: 'loja', scripts: { start: 'node server.js' }, prisma: { seed: 'node seed.js' } });
const PRISMA = 'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n';
const DB_URL = 'postgresql://loja:pw-very-secret@aioson-app-loja-db:5432/loja';

function fakePrisma() {
  const apps: Array<Record<string, unknown> & { id: bigint; slug: string }> = [];
  const ports: Array<{ appId: bigint; port: number; id: bigint }> = [];
  const databases = new Map<bigint, Record<string, unknown>>();
  let nextId = 1n;
  const pick = (where: Record<string, unknown>) => apps.find((app) => Object.entries(where).every(([k, v]) => app[k] === v)) ?? null;
  return {
    apps, databases,
    app: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) => pick(where),
      findUniqueOrThrow: async ({ where }: { where: Record<string, unknown> }) => pick(where)!,
      findMany: async ({ where }: { where?: { id?: { not: bigint } } } = {}) => apps.filter((app) => !where?.id || app.id !== where.id.not),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const app = { ...data, id: nextId++ } as (typeof apps)[number];
        apps.push(app);
        return { id: app.id };
      },
      update: async ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => Object.assign(apps.find((a) => a.id === where.id)!, data),
    },
    appRuntime: { create: async () => ({}) },
    appPort: { findFirst: async ({ where }: { where: { appId: bigint } }) => ports.find((p) => p.appId === where.appId) ?? null },
    appDatabase: {
      upsert: async ({ where, create }: { where: { appId: bigint }; create: Record<string, unknown> }) => { if (!databases.has(where.appId)) databases.set(where.appId, create); },
      findUnique: async ({ where }: { where: { appId: bigint } }) => databases.get(where.appId) ?? null,
    },
    appRedis: { upsert: async () => ({}), findUnique: async () => null },
    allocate: async ({ appId }: { appId: bigint }) => { const port = 3300 + ports.length; ports.push({ appId, port, id: BigInt(ports.length + 1) }); return { port, appPortId: 1n }; },
  };
}

function channel(over: { buildFails?: boolean; healthy?: boolean; freeMemoryMb?: number; swapFreeMb?: number; failMigration?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'play-channel-'));
  const prisma = fakePrisma();
  const started: EngineStartInput[] = [];
  const scripts: string[][] = [];
  const scriptMounts: Array<EngineStartInput['volumes']> = [];
  const events: string[] = [];
  const audits: unknown[] = [];
  const operations = new OperationStore(join(root, 'state', 'operations'));
  let healthy = over.healthy ?? true;
  const play = new PlayChannel({
    prisma: prisma as never,
    audit: { log: (event: unknown) => audits.push(event) } as never,
    operations,
    engine: {
      start: async (input) => { started.push(input); events.push('start'); return { ready: true, containerId: 'c' }; },
      resume: async () => { events.push('resume'); }, stop: async () => { events.push('stop'); }, restart: async () => undefined, remove: async () => undefined,
      state: async (): Promise<EngineAppState> => 'running', logs: async () => [],
    },
    images: {
      build: async ({ slug, tag }) => {
        if (over.buildFails) throw new PackageInvalidError('the image did not build', 'npm ERR! code ELIFECYCLE');
        return { image: `aioson-app/${slug}:${tag}`, facts: {} as never, log: '' };
      },
    },
    backing: {
      ensureDatabase: async ({ engine, version }) => ({ created: true, engine, version, host: 'aioson-app-loja-db', port: 5432, databaseName: 'loja', username: 'loja', admin: { adminUsername: 'server', adminSecretEncrypted: 'ciphertext', adminSecretIv: 'iv', adminSecretAuthTag: 'tag' }, databaseUrl: DB_URL, secrets: ['pw-very-secret', DB_URL] }),
      ensureRedis: async () => ({ created: true, host: 'r', variables: { REDIS_URL: 'redis://:x@r:6379' }, secrets: ['x'] }),
    },
    scripts: {
      run: async ({ command, volumes }) => {
        scripts.push(command);
        scriptMounts.push(volumes);
        events.push(command.at(-1)!);
        const failed = over.failMigration && command.at(-1) === 'deploy';
        return { exitCode: failed ? 1 : 0, stdout: '', stderr: failed ? 'migration failed' : '', durationMs: 1 };
      },
    },
    dataVolumes: { prepare: async () => undefined },
    ports: { allocate: prisma.allocate },
    host: { read: async () => ({ disk: { usedMb: 1000, totalMb: 40_000 }, memory: { usedMb: 1000, totalMb: 1000 + (over.freeMemoryMb ?? 4000), swapFreeMb: over.swapFreeMb ?? 0 } }) },
    installRoot: join(root, 'opt'),
    stateDir: join(root, 'state'),
    probeHealth: async () => healthy,
  });
  const artifact = (files: Record<string, string>) => {
    const path = join(root, 'state', 'uploads', `${Math.random()}.zip`);
    zipOf(path, files);
    return path;
  };
  return { play, prisma, started, scripts, scriptMounts, events, audits, operations, root, artifact, setHealthy: (v: boolean) => { healthy = v; } };
}

const FILES = (version: string) => ({
  'manifest.json': JSON.stringify({ slug: 'loja', version, name: 'Loja' }),
  'package.json': PACKAGE_JSON,
  'package-lock.json': '{}',
  'prisma/schema.prisma': PRISMA,
});

const meta = (over: Record<string, unknown> = {}) => ({ project_key: KEY, project_label: 'loja-da-ana', app_name: 'Loja da Ana', seed: false, ...over });

describe('AC-pdvb-31 a publication', () => {
  it('AC-vad-13 AC-pdvb-31 builds, creates the database, migrates, seeds on the first publication and goes online', async () => {
    const c = channel();
    const started = await c.play.publish({ meta: meta({ seed: true }), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'usr_1' });
    expect(started.app_id).toBe('loja');
    await started.done;
    const op = await c.operations.get(started.operation_id);
    expect(op?.state).toBe('succeeded');
    expect(op?.steps.map((s) => `${s.id}:${s.state}`)).toEqual(['receive:done', 'build:done', 'database:done', 'env:done', 'migrate:done', 'seed:done', 'start:done', 'health:done']);
    expect(c.scripts).toEqual([['npx', '--no-install', 'prisma', 'migrate', 'deploy'], ['npx', '--no-install', 'prisma', 'db', 'seed']]);
    expect(c.started[0]).toMatchObject({ slug: 'loja', port: 3300, memoryMb: 512 });
    expect(c.started[0]?.env['DATABASE_URL']).toBe(DB_URL);
    expect([...c.prisma.databases.values()][0]).toMatchObject({ username: 'loja', adminUsername: 'server', adminSecretEncrypted: 'ciphertext' });
    expect(c.prisma.apps[0]).toMatchObject({ installSource: 'play', projectKey: KEY, projectLabel: 'loja-da-ana', status: 'running', version: '1.0.0' });
    expect(readFileSync(join(c.root, 'opt', 'apps', 'loja', '.env'), 'utf8')).toContain('DATABASE_URL=');
  });

  it('AC-pdvb-33 refuses a seed script without prisma.seed before building', async () => {
    const c = channel({ buildFails: true });
    const artifactPath = c.artifact({
      ...FILES('1.0.0'), 'package.json': JSON.stringify({ scripts: { start: 'node server.js', seed: 'node seed.js' } }),
    });
    await expect(c.play.publish({ meta: meta({ seed: true }), artifactPath, actorUserId: 'u' }))
      .rejects.toMatchObject({ code: 'package_invalid', status: 400, detail: expect.stringContaining('prisma.seed') });
    expect(c.started).toEqual([]);
  });

  it('AC-pdvb-35 mounts the same SQLite volume on migration, seed and app across reordered declarations', async () => {
    const c = channel();
    for (let version = 0; version <= 3; version++) {
      const artifactPath = c.artifact({
        ...FILES(`1.0.${version}`),
        'manifest.json': JSON.stringify({ slug: 'loja', version: `1.0.${version}`, data_dirs: version % 2 ? ['uploads', 'data'] : ['data', 'uploads'] }),
        'prisma/schema.prisma': PRISMA.replace('postgresql', 'sqlite'),
        '.env.example': 'DATABASE_URL=file:./data/store.db\n',
      });
      const started = await c.play.publish({ meta: meta({ seed: version === 0 }), artifactPath, actorUserId: 'u' });
      await started.done;
      expect((await c.operations.get(started.operation_id))?.state).toBe('succeeded');
    }
    const initial = c.started[0]?.volumes;
    expect(initial?.map(({ target }) => target)).toEqual(['/app/data', '/app/uploads']);
    expect(new Set(initial?.map(({ name }) => name)).size).toBe(2);
    expect(c.started.map(({ volumes }) => volumes)).toEqual([initial, initial, initial, initial]);
    expect(c.scriptMounts).toEqual([initial, initial, initial, initial, initial]);
    expect(c.started.at(-1)?.env.DATABASE_URL).toBe('file:/app/data/store.db');
    expect(c.events).toEqual(['deploy', 'seed', 'start', 'stop', 'deploy', 'start', 'stop', 'deploy', 'start', 'stop', 'deploy', 'start']);
  });

  it('AC-pdvb-35 resumes the current SQLite app when an update migration fails', async () => {
    const options = { failMigration: false };
    const c = channel(options);
    const files = (version: string) => ({
      ...FILES(version),
      'prisma/schema.prisma': PRISMA.replace('postgresql', 'sqlite'),
    });
    const first = await c.play.publish({ meta: meta(), artifactPath: c.artifact(files('1.0.0')), actorUserId: 'u' });
    await first.done;
    options.failMigration = true;
    const update = await c.play.publish({ meta: meta(), artifactPath: c.artifact(files('1.0.1')), actorUserId: 'u' });
    await update.done;
    expect((await c.operations.get(update.operation_id))?.state).toBe('failed');
    expect(c.events).toEqual(['deploy', 'start', 'stop', 'deploy', 'resume']);
    expect(c.prisma.apps[0]?.version).toBe('1.0.0');
  });

  it('AC-pdvb-35 refuses a manifest folder that escapes the app', async () => {
    const c = channel({ buildFails: true });
    const artifactPath = c.artifact({
      ...FILES('1.0.0'),
      'manifest.json': JSON.stringify({ slug: 'loja', version: '1.0.0', data_dirs: ['data,readonly', '../outside'] }),
    });
    await expect(c.play.publish({ meta: meta(), artifactPath, actorUserId: 'u' }))
      .rejects.toMatchObject({ code: 'package_invalid', detail: expect.stringContaining('data_dirs') });
  });

  it('AC-pdvb-32 a publication makes no network call: the aioson.com is never asked', async () => {
    const calls: unknown[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (...args: unknown[]) => {
      calls.push(args[0]);
      throw new Error('no network in a publication');
    }) as typeof fetch;
    try {
      const c = channel();
      const started = await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' });
      await started.done;
      expect((await c.operations.get(started.operation_id))?.state).toBe('succeeded');
    } finally {
      globalThis.fetch = original;
    }
    expect(calls).toEqual([]);
  });

  it('AC-pdvb-31 the same project key is a new version of the same app; another key is another app', async () => {
    const c = channel();
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    const second = await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.1.0')), actorUserId: 'u' });
    await second.done;
    expect(second.app_id).toBe('loja');
    expect(c.prisma.apps).toHaveLength(1);
    expect(c.prisma.apps[0]?.version).toBe('1.1.0');
    const other = await c.play.publish({ meta: meta({ project_key: OTHER_KEY, app_name: 'Loja do Bruno' }), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' });
    await other.done;
    expect(other.app_id).toBe('loja-2');
  });

  it('AC-pdvb-34 RULE-pdvb-07: a new version keeps the variables set in the panel', async () => {
    const c = channel();
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    const envFile = join(c.root, 'opt', 'apps', 'loja', '.env');
    writeFileSync(envFile, readFileSync(envFile, 'utf8') + 'STRIPE_KEY=sk_live_from_panel\n');
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.1.0')), actorUserId: 'u' })).done;
    expect(c.started.at(-1)?.env['STRIPE_KEY']).toBe('sk_live_from_panel');
  });

  it('AC-pdvb-34 RULE-pdvb-07: variables saved in the panel recreate the container of the version online, with its limit', async () => {
    const c = channel();
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    c.prisma.apps[0]!.manifestSnapshot = { ...(c.prisma.apps[0]!.manifestSnapshot as object), resource_limit_mb: 768 };
    expect(await c.play.applyEnv('loja', { DATABASE_URL: DB_URL, STRIPE_KEY: 'sk_live_from_panel' })).toEqual({ ok: true, ready: true });
    expect(c.started.at(-1)).toMatchObject({ slug: 'loja', image: c.started[0]!.image, port: 3300, memoryMb: 768, env: { STRIPE_KEY: 'sk_live_from_panel' } });
  });

  it('AC-pdvb-34 an app with no version online answers ok false instead of starting anything', async () => {
    const c = channel();
    expect(await c.play.applyEnv('loja', {})).toMatchObject({ ok: false });
    expect(c.started).toEqual([]);
  });
});

describe('refusals before the build', () => {
  const refused = async (run: Promise<unknown>, code: string) => {
    const err = await run.then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(PlayChannelRefusal);
    expect((err as PlayChannelRefusal).code).toBe(code);
  };

  it('AC-pdvb-32 BR-pdvb-18: a key outside draft:{uuid} is project_key_invalid', async () => {
    const c = channel();
    await refused(c.play.publish({ meta: meta({ project_key: 'mine' }), artifactPath: c.artifact(FILES('1')), actorUserId: 'u' }), 'project_key_invalid');
  });

  it('BR-pdvb-07: seed on a later publication is seed_not_first_publication, and nothing changes', async () => {
    const c = channel();
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    await refused(c.play.publish({ meta: meta({ seed: true }), artifactPath: c.artifact(FILES('1.1.0')), actorUserId: 'u' }), 'seed_not_first_publication');
    expect(c.prisma.apps[0]?.version).toBe('1.0.0');
    expect(c.started).toHaveLength(1);
  });

  it('AC-pdvb-31 BR-pdvb-21: a name another app has is app_name_conflict', async () => {
    const c = channel();
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    await refused(c.play.publish({ meta: meta({ project_key: OTHER_KEY }), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' }), 'app_name_conflict');
  });

  it('AC-pdvb-31 BR-pdvb-10: without memory, resources_low', async () => {
    const c = channel({ freeMemoryMb: 200 });
    await refused(c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1')), actorUserId: 'u' }), 'resources_low');
  });

  it('the free swap of a 1 GB VPS counts toward the memory a publication needs', async () => {
    // Measured on the owner's Locaweb VPS: the platform leaves 370 MB of RAM and 1 GB of swap.
    const c = channel({ freeMemoryMb: 370, swapFreeMb: 1000 });
    const started = await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1')), actorUserId: 'u' });
    await started.done;
    expect(started.app_id).toBeTruthy();
    await refused(channel({ freeMemoryMb: 200, swapFreeMb: 100 }).play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1')), actorUserId: 'u' }), 'resources_low');
  });

  it('AC-pdvb-25 BR-pdvb-12: during another operation, operation_busy', async () => {
    const c = channel();
    await c.operations.begin({ kind: 'update', steps: [] });
    await refused(c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1')), actorUserId: 'u' }), 'operation_busy');
  });

  it('a zip that leaves its folder, or a package without a lockfile, is package_invalid', async () => {
    const c = channel();
    await refused(c.play.publish({ meta: meta(), artifactPath: c.artifact({ ...FILES('1'), '../evil.sh': 'x' }), actorUserId: 'u' }), 'package_invalid');
    const { 'package-lock.json': _lock, ...noLock } = FILES('1');
    await refused(c.play.publish({ meta: meta(), artifactPath: c.artifact(noLock), actorUserId: 'u' }), 'package_invalid');
  });

  it('a refusal releases the lock', async () => {
    const c = channel();
    await refused(c.play.publish({ meta: meta({ project_key: 'x' }), artifactPath: c.artifact(FILES('1')), actorUserId: 'u' }), 'project_key_invalid');
    expect(await c.operations.running()).toBeNull();
  });
});

describe('a new version that fails keeps the one online', () => {
  it('AC-pdvb-06: a build that fails ends package_invalid and the app is untouched', async () => {
    const c = channel();
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    const failing = channel({ buildFails: true });
    const started = await failing.play.publish({ meta: meta(), artifactPath: failing.artifact(FILES('1.0.0')), actorUserId: 'u' });
    await started.done;
    expect(await failing.operations.get(started.operation_id)).toMatchObject({ state: 'failed', steps: expect.arrayContaining([expect.objectContaining({ id: 'build', state: 'failed', reason_code: 'package_invalid' })]) });
    expect(failing.started).toHaveLength(0);
  });

  it('AC-pdvb-32 RULE-pdvb-05: a version that fails its health is app_failed_to_start, and the previous image starts again', async () => {
    const c = channel();
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    const previous = c.started[0]!.image;
    c.setHealthy(false);
    const started = await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.1.0')), actorUserId: 'u' });
    await started.done;
    const op = await c.operations.get(started.operation_id);
    expect(op?.steps.find((s) => s.id === 'health')).toMatchObject({ state: 'failed', reason_code: 'app_failed_to_start' });
    expect(c.started.at(-1)?.image).toBe(previous);
    expect(c.prisma.apps[0]?.version).toBe('1.0.0');
  });

  it('AC-pdvb-06 the version that comes back keeps its memory limit and its data volumes', async () => {
    const c = channel();
    const withData = (version: string) => ({ ...FILES(version), 'manifest.json': JSON.stringify({ slug: 'loja', version, name: 'Loja', data_dirs: ['uploads'] }) });
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(withData('1.0.0')), actorUserId: 'u' })).done;
    c.prisma.apps[0]!.manifestSnapshot = { ...(c.prisma.apps[0]!.manifestSnapshot as object), resource_limit_mb: 1024 };
    c.setHealthy(false);
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(withData('1.1.0')), actorUserId: 'u' })).done;
    const restored = c.started.at(-1)!;
    expect(restored.image).toBe(c.started[0]!.image);
    expect(restored.memoryMb).toBe(1024);
    expect(restored.volumes).toEqual(c.started[0]?.volumes);
    expect(restored.volumes).toEqual([{ name: expect.stringMatching(/^aioson-app-loja-data-/), target: '/app/uploads' }]);
  });

  it('AC-pdvb-24 RULE-pdvb-03: the detail of a failure carries no database password', async () => {
    const c = channel();
    c.setHealthy(false);
    const started = await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' });
    await started.done;
    expect(JSON.stringify(await c.operations.get(started.operation_id))).not.toContain('pw-very-secret');
    expect(JSON.stringify(c.audits, (_k, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain('pw-very-secret');
  });
});

describe('AC-pdvb-30 the precheck', () => {
  it('AC-pdvb-30 answers app_id, first_publication and needs, and keeps the links for the publication', async () => {
    const c = channel();
    const first = await c.play.precheck({ project_key: KEY, files: { prisma_schema: PRISMA, env_example: 'STRIPE_KEY=\n' }, links: [{ kind: 'postgresql', version: '16' }] });
    expect(first).toEqual({
      app_id: null,
      first_publication: true,
      needs: [
        { kind: 'postgresql', name: 'app', source: 'prisma', state: 'will_create', version: '16' },
        { kind: 'env', name: 'STRIPE_KEY', source: 'env_example', state: 'missing' },
      ],
    });
    await (await c.play.publish({ meta: meta(), artifactPath: c.artifact(FILES('1.0.0')), actorUserId: 'u' })).done;
    const after = await c.play.precheck({ project_key: KEY, files: {}, links: [] });
    expect(after).toMatchObject({ app_id: 'loja', first_publication: false });
  });

  it('refuses a key that is not a project key', async () => {
    await expect(channel().play.precheck({ project_key: 'x', files: {}, links: [] })).rejects.toMatchObject({ code: 'project_key_invalid' });
  });
});
