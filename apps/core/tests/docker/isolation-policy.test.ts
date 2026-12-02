import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DockerBackingServices } from '../../src/docker/app-backing-services.js';
import { DockerAppEngine } from '../../src/docker/app-engine.js';
import { AppImageBuilder } from '../../src/docker/app-image.js';
import { ContainerScriptRunner } from '../../src/docker/container-script-runner.js';
import { ImageLock } from '../../src/docker/image-lock.js';
import { FakeDocker, noSuch } from './fake-docker.js';

// CAP-pdvb-security-gate (RULE-pdvb-16) — nothing an app runs reaches the
// Docker socket, the platform's network or another app: the app, its jobs,
// its database, its Redis and its build. Checked on every `docker` call the
// engine makes for one app; the runtime proof with the probe app is the
// bench's `--scenario=isolation`.

beforeEach(() => vi.stubEnv('INTERNAL_API_SECRET', 'isolation-test-key'));
afterEach(() => vi.unstubAllEnvs());

const FORBIDDEN = [/docker\.sock/, /--network[= ]host/, /--privileged/, /--network[= ]aioson-play-online\b/, /--cap-add/, /--pid[= ]host/, /0\.0\.0\.0:/];

async function everyCallForOneApp(): Promise<string[]> {
  const docker = new FakeDocker()
    .on((a) => a[0] === 'inspect' || (a[0] === 'network' && a[1] === 'inspect'), noSuch())
    .on((a) => a[0] === 'create', 'cid');
  const dir = mkdtempSync(join(tmpdir(), 'iso-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { start: 'node .' } }));
  writeFileSync(join(dir, 'package-lock.json'), '{}');
  mkdirSync(join(dir, 'prisma'));
  await new AppImageBuilder(docker, new ImageLock()).build({ slug: 'loja', contextDir: dir, tag: 't' });
  const backing = new DockerBackingServices(docker, { lock: new ImageLock(), sleep: async () => undefined, password: () => 'pw' });
  await backing.ensureDatabase({ slug: 'loja', engine: 'postgresql', version: '16' });
  await backing.ensureRedis({ slug: 'loja' });
  await new ContainerScriptRunner(docker).run({ slug: 'loja', image: 'i', env: {}, command: ['npx', 'prisma', 'migrate', 'deploy'] });
  await new DockerAppEngine(docker, { waitReady: async () => true }).start({ slug: 'loja', image: 'i', port: 3301, env: {}, volumes: [{ name: 'aioson-app-loja-data', target: '/app/data' }] });
  return docker.argv().map((args) => args.join(' '));
}

describe('RULE-pdvb-16 an app reaches nothing of the platform', () => {
  it('no call for the app mounts the socket, joins the host or platform network, or publishes outside the loopback', async () => {
    for (const call of await everyCallForOneApp()) {
      for (const pattern of FORBIDDEN) expect(call, call).not.toMatch(pattern);
    }
  });

  it('every container of the app is on the app network, and only the app publishes a port', async () => {
    const calls = await everyCallForOneApp();
    const containers = calls.filter((call) => call.startsWith('run ') || call.startsWith('create '));
    expect(containers.length).toBe(4);
    for (const call of containers) expect(call).toContain('--network aioson-app-loja');
    expect(containers.filter((call) => call.includes('--publish'))).toEqual([expect.stringContaining('--publish 127.0.0.1:3301:3301')]);
  });

  it('the database and the Redis passwords never reach the arguments', async () => {
    for (const call of await everyCallForOneApp()) expect(call).not.toMatch(/PASSWORD=|requirepass pw/);
  });
});

describe('the database of an app', () => {
  it('is created on the app network, which exists before it, and a half-made container is removed', async () => {
    const docker = new FakeDocker()
      .on((a) => a[0] === 'inspect' || (a[0] === 'network' && a[1] === 'inspect'), noSuch())
      .on((a) => a[0] === 'run', () => new Error('docker run failed: network not found'));
    const backing = new DockerBackingServices(docker, { lock: new ImageLock(), sleep: async () => undefined, password: () => 'pw' });
    await expect(backing.ensureDatabase({ slug: 'loja', engine: 'postgresql', version: '16' })).rejects.toThrow();
    const order = docker.argv().map((a) => a.slice(0, 2).join(' '));
    expect(order.indexOf('network create')).toBeLessThan(order.indexOf('run --detach'));
    expect(docker.argv()).toContainEqual(['rm', '--force', 'aioson-app-loja-db']);
  });

  it('that exists gives back its URL, rebuilt from the container, so a stopped publication loses nothing', async () => {
    const docker = new FakeDocker().on((a) => a[0] === 'inspect' && a.includes('{{range .Config.Env}}{{println .}}{{end}}'), 'POSTGRES_USER=loja\nPOSTGRES_PASSWORD=s3cr3t\n');
    const db = await new DockerBackingServices(docker, { lock: new ImageLock() }).ensureDatabase({ slug: 'loja', engine: 'postgresql', version: '16' });
    expect(db).toMatchObject({ created: false, databaseUrl: 'postgresql://loja:s3cr3t@aioson-app-loja-db:5432/loja' });
  });
});
