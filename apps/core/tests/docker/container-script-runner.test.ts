import { describe, expect, it } from 'vitest';

import { DockerCommandError } from '../../src/docker/client.js';
import { ContainerScriptRunner } from '../../src/docker/container-script-runner.js';
import { FakeDocker, noSuch } from './fake-docker.js';

// CAP-pdvb-engine (AC-pdvb-31, RULE-pdvb-03, RULE-pdvb-16) — the migrations and
// the seed of a Docker app run in a throwaway container of the app's image, on
// the app's network only.

describe('the migrations and the seed run in a throwaway container', () => {
  it('on the app network, removed after, with the variables as -e NAME', async () => {
    const docker = new FakeDocker();
    const result = await new ContainerScriptRunner(docker).run({ slug: 'loja', image: 'aioson-app/loja:1', env: { DATABASE_URL: 'postgresql://u:pw-123@db/x' }, command: ['npx', 'prisma', 'migrate', 'deploy'] });
    expect(result.exitCode).toBe(0);
    const call = docker.find('run')!;
    expect(call.args.slice(0, 4)).toEqual(['run', '--rm', '--network', 'aioson-app-loja']);
    expect(call.args.join(' ')).not.toContain('pw-123');
    expect(call.env['DATABASE_URL']).toContain('pw-123');
    expect(call.args.slice(-4)).toEqual(['npx', 'prisma', 'migrate', 'deploy']);
  });

  it('takes 512 MB unless the app has its own limit, and no new privileges', async () => {
    const docker = new FakeDocker();
    const runner = new ContainerScriptRunner(docker);
    await runner.run({ slug: 'loja', image: 'i', env: {}, command: ['x'] });
    await runner.run({ slug: 'loja', image: 'i', env: {}, command: ['x'], memoryMb: 1024 });
    const runs = docker.calls.filter((c) => c.args[0] === 'run').map((c) => c.args);
    expect(runs[0]).toEqual(expect.arrayContaining(['--memory', '512m', '--security-opt', 'no-new-privileges:true']));
    expect(runs[1]).toEqual(expect.arrayContaining(['--memory', '1024m']));
  });

  it('creates the app network first when the app has none yet', async () => {
    const docker = new FakeDocker().on((a) => a[0] === 'network' && a[1] === 'inspect', noSuch('network'));
    await new ContainerScriptRunner(docker).run({ slug: 'loja', image: 'i', env: {}, command: ['x'] });
    const order = docker.argv().map((a) => a.slice(0, 2).join(' '));
    expect(order.indexOf('network create')).toBeLessThan(order.indexOf('run --rm'));
  });

  it('a variable name that is not a shell name never becomes an argument', async () => {
    const docker = new FakeDocker();
    await new ContainerScriptRunner(docker).run({ slug: 'loja', image: 'i', env: { GOOD: '1', '--privileged': 'x', 'A=B': 'y' }, command: ['x'] });
    const call = docker.find('run')!;
    expect(call.args).toEqual(expect.arrayContaining(['--env', 'GOOD']));
    expect(call.args).not.toContain('--privileged');
    expect(call.args.join(' ')).not.toContain('A=B');
    expect(Object.keys(call.env)).toEqual(['GOOD']);
  });

  it('a failed command answers its exit and output instead of throwing', async () => {
    const docker = new FakeDocker().on((a) => a[0] === 'run', () => new DockerCommandError('exited 1', 1, '', 'migration failed'));
    expect(await new ContainerScriptRunner(docker).run({ slug: 'loja', image: 'i', env: {}, command: ['x'] })).toMatchObject({ exitCode: 1, stderr: 'migration failed' });
  });
});
