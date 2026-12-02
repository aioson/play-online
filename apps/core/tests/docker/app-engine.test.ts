import { describe, expect, it } from 'vitest';

import { createAppContainerArgs, DockerAppEngine } from '../../src/docker/app-engine.js';
import { FakeDocker, noSuch } from './fake-docker.js';

// CAP-pdvb-engine (AC-pdvb-02, RULE-pdvb-01, RULE-pdvb-03, RULE-pdvb-13) — the
// container of an app: its port on the loopback only, 512 MB unless the app
// asks otherwise, journald, restart by Docker counted by the crash policy, and
// the app's variables never in the arguments.

const SECRET = 'postgresql://loja:s3cr3t-pw@aioson-app-loja-db:5432/loja';

function engine(docker = new FakeDocker(), ready = true) {
  return { docker, engine: new DockerAppEngine(docker, { waitReady: async () => ready }) };
}

describe('AC-pdvb-02 the container of an app', () => {
  it('AC-pdvb-02 publishes the port on 127.0.0.1 only, on the app network, with 512 MB and no swap on top', () => {
    const args = createAppContainerArgs({ slug: 'loja', image: 'aioson-app/loja:1.0.0-abc', port: 3301, env: { DATABASE_URL: SECRET } });
    expect(args).toEqual(expect.arrayContaining(['--publish', '127.0.0.1:3301:3301', '--network', 'aioson-app-loja', '--memory', '512m', '--memory-swap', '512m']));
    expect(args.join(' ')).not.toMatch(/0\.0\.0\.0|--network host|aioson-play-online|docker\.sock|--privileged/);
  });

  it('AC-pdvb-02 logs to journald, restarts unless stopped and takes no new privileges', () => {
    const args = createAppContainerArgs({ slug: 'loja', image: 'i', port: 3301, env: {} });
    expect(args).toEqual(expect.arrayContaining(['--log-driver', 'journald', '--restart', 'unless-stopped', '--security-opt', 'no-new-privileges:true']));
  });

  it('AC-pdvb-02 takes the limit the app has', () => {
    expect(createAppContainerArgs({ slug: 'loja', image: 'i', port: 1, env: {}, memoryMb: 1024 })).toEqual(expect.arrayContaining(['--memory', '1024m']));
  });

  it('RULE-pdvb-03: hands the variables as -e NAME with the values in the environment of the call', async () => {
    const { docker, engine: e } = engine(new FakeDocker().on((a) => a[0] === 'create', 'cid\n'));
    const started = await e.start({ slug: 'loja', image: 'aioson-app/loja:1', port: 3301, env: { DATABASE_URL: SECRET } });
    expect(started).toEqual({ ready: true, containerId: 'cid' });
    const create = docker.find('create')!;
    expect(create.args.join(' ')).not.toContain('s3cr3t-pw');
    expect(create.args).toEqual(expect.arrayContaining(['--env', 'DATABASE_URL', '--env', 'PORT']));
    expect(create.env['DATABASE_URL']).toBe(SECRET);
    expect(create.env['PORT']).toBe('3301');
    // The old container goes first; the new one starts after.
    expect(docker.argv().map((a) => a[0])).toEqual(['network', 'rm', 'create', 'start']);
  });

  it('creates the app network once', async () => {
    const docker = new FakeDocker().on((a) => a[0] === 'network' && a[1] === 'inspect', noSuch('network'));
    await engine(docker).engine.start({ slug: 'loja', image: 'i', port: 3301, env: {} });
    expect(docker.find('network', 'create')?.args).toEqual(['network', 'create', '--driver', 'bridge', '--label', 'aioson.app=loja', 'aioson-app-loja']);
  });
});

describe('RULE-pdvb-21 the state comes from the engine', () => {
  const inspect = (state: object) => new FakeDocker().on((a) => a[0] === 'container' && a[1] === 'inspect', JSON.stringify(state));

  it('reads running, restarting, a stop and a kill from outside', async () => {
    expect(await engine(inspect({ Status: 'running' })).engine.state('loja')).toBe('running');
    expect(await engine(inspect({ Status: 'restarting', Restarting: true })).engine.state('loja')).toBe('starting');
    expect(await engine(inspect({ Status: 'exited', ExitCode: 143 })).engine.state('loja')).toBe('stopped');
    expect(await engine(inspect({ Status: 'exited', ExitCode: 137 })).engine.state('loja')).toBe('crashed');
    expect(await engine(inspect({ Status: 'exited', ExitCode: 0, OOMKilled: true })).engine.state('loja')).toBe('crashed');
  });

  it('an app without a container is missing', async () => {
    const docker = new FakeDocker().on((a) => a[0] === 'container' && a[1] === 'inspect', noSuch());
    expect(await engine(docker).engine.state('loja')).toBe('missing');
  });

  it('can publish on an existing app network when the app container is missing', async () => {
    const docker = new FakeDocker()
      .on((a) => a[0] === 'container' && a[1] === 'inspect', noSuch())
      .on((a) => a[0] === 'create', 'new-id');
    const app = new DockerAppEngine(docker, { expectStop: () => () => undefined, waitReady: async () => true });
    await expect(app.start({ slug: 'loja', image: 'i', port: 3301, env: {} })).resolves.toEqual({
      ready: true, containerId: 'new-id',
    });
    expect(docker.argv().map((args) => args.slice(0, 2))).toContainEqual(['container', 'inspect']);
  });

  it('reads the tail of the log through docker logs', async () => {
    const docker = new FakeDocker().on((a) => a[0] === 'logs', 'one\ntwo\n');
    expect(await engine(docker).engine.logs('loja', 200)).toEqual(['one', 'two']);
    expect(docker.find('logs')?.args).toEqual(['logs', '--tail', '200', 'aioson-app-loja']);
  });
});
