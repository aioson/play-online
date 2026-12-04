import { expect, it, vi } from 'vitest';

import { DockerBackingServices } from '../../src/docker/app-backing-services.js';
import { DockerCommandError } from '../../src/docker/client.js';
import { FakeDocker, noSuch } from './fake-docker.js';

it.each(['postgresql', 'mysql'] as const)('AC-vad-13 AC-vad-07: provisions separate administrator and app credentials for %s', async (engine) => {
  vi.stubEnv('INTERNAL_API_SECRET', 'test-key');
  try {
    const docker = new FakeDocker().on((args) => args[0] === 'inspect', noSuch());
    const services = new DockerBackingServices(docker);
    const db = await services.ensureDatabase({ slug: 'shop', engine, version: engine === 'mysql' ? '8.4' : '16' });
    const env = docker.find('run')!.env;
    const password = new URL(db.databaseUrl!).password;
    const adminPassword = env[engine === 'mysql' ? 'MYSQL_ROOT_PASSWORD' : 'POSTGRES_PASSWORD'];
    expect(adminPassword).toBeTruthy();
    expect(adminPassword).not.toEqual(password);
    expect(db.admin?.adminUsername).not.toBe(db.username);
    expect(db.admin?.adminSecretEncrypted).toBeTruthy();
    expect(JSON.stringify(db.admin)).not.toContain(adminPassword);
    expect(JSON.stringify(docker.argv())).not.toContain(password);
    expect(JSON.stringify(docker.argv())).not.toContain(adminPassword);
  } finally {
    vi.unstubAllEnvs();
  }
});

it('AC-vad-13: hands a new MySQL to migrations only after the app user can query its database over TCP', async () => {
  vi.stubEnv('INTERNAL_API_SECRET', 'test-key');
  try {
    let refusals = 2;
    const sleeps: number[] = [];
    const docker = new FakeDocker()
      .on((args) => args[0] === 'inspect', noSuch())
      .on((args) => args[0] === 'exec', () => (refusals-- > 0
        ? new DockerCommandError('docker exec failed', 1, '', "ERROR 2003 (HY000): Can't connect to MySQL server on '127.0.0.1:3306'")
        : { stdout: '1\n', stderr: '' }));
    const db = await new DockerBackingServices(docker, { sleep: async (ms) => { sleeps.push(ms); } })
      .ensureDatabase({ slug: 'shop', engine: 'mysql', version: '8.4' });
    const password = new URL(db.databaseUrl!).password;
    const probes = docker.calls.filter((call) => call.args[0] === 'exec');
    expect(probes).toHaveLength(3);
    expect(sleeps).toHaveLength(2);
    expect(probes.at(-1)!.args).toEqual(expect.arrayContaining(['mysql', '--protocol=tcp', '--host=127.0.0.1',
      `--user=${db.username}`, `--database=${db.databaseName}`, '--execute=SELECT 1']));
    expect(probes.some((call) => call.args.includes('mysqladmin'))).toBe(false);
    expect(probes.every((call) => call.env.MYSQL_PWD === password)).toBe(true);
    expect(JSON.stringify(probes.map((call) => call.args))).not.toContain(password);
  } finally {
    vi.unstubAllEnvs();
  }
});

it('AC-vad-13: retries a split publication with the original app password and preserves legacy PostgreSQL', async () => {
  vi.stubEnv('INTERNAL_API_SECRET', 'test-key');
  try {
    const docker = new FakeDocker();
    const service = new DockerBackingServices(docker);
    const env = (lines: string) => docker.on((args) => args[0] === 'inspect' && args[2]?.includes('.Config.Env') === true, lines);
    const input = { slug: 'shop', engine: 'postgresql' as const, version: '16' };
    env('AIOSON_DB_OWNER_SPLIT=1\nPOSTGRES_USER=aioson_owner\nPOSTGRES_PASSWORD=owner-login\nAIOSON_APP_PASSWORD=app-login');
    const retry = await service.ensureDatabase(input);
    expect(retry.created).toBe(false);
    expect(new URL(retry.databaseUrl!).password).toBe('app-login');
    expect(retry.admin?.adminUsername).toBe('aioson_owner');
    env('POSTGRES_USER=shop\nPOSTGRES_PASSWORD=legacy');
    const legacy = await service.ensureDatabase(input);
    expect(new URL(legacy.databaseUrl!).password).toBe('legacy');
    expect(legacy.admin).toBeUndefined();
  } finally { vi.unstubAllEnvs(); }
});

it('AC-vad-07: creates the database when a failed install left only the same-named volume', async () => {
  vi.stubEnv('INTERNAL_API_SECRET', 'test-key');
  try {
    // Real Docker: an untyped inspect finds the volume and the container template fails on it.
    const templateError = new DockerCommandError('docker inspect failed', 1, '',
      'template parsing error: template: :1:2: executing "" at <.Id>: map has no entry for key "Id"');
    const docker = new FakeDocker().on((args) => args[0] === 'inspect',
      (args) => (args[1] === '--type' && args[2] === 'container' ? noSuch('object') : templateError));
    const db = await new DockerBackingServices(docker).ensureDatabase({ slug: 'shop', engine: 'mysql', version: '8.4' });
    expect(db.created).toBe(true);
    expect(docker.find('run', 'aioson-app-shop-db')).toBeDefined();
  } finally {
    vi.unstubAllEnvs();
  }
});
