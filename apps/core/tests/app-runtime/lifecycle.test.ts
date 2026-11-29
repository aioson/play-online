import { describe, expect, it, vi } from 'vitest';
import { AppOperationGuard } from '../../src/app-runtime/operation-guard.js';
import { trustedGitEnvironment, validateRepositorySource } from '../../src/app-runtime/repository-source.js';
import { AppEnvironmentStore } from '../../src/app-runtime/environment.js';
import { AppRuntimePm2Client } from '../../src/app-runtime/pm2-client.js';

describe('exclusive app operations (AC-CRP-09, AC-CRP-10, AC-CRP-17)', () => {
  it('carries one reentrant lease through nested lifecycle steps, then releases it', async () => {
    const request = vi.fn(async (action: string) => action === 'lease' ? { token: 'fence-1' } : true);
    const guard = new AppOperationGuard({ request } as never);
    await guard.run('alpha', async () => {
      expect(guard.tokenFor('alpha')).toBe('fence-1');
      await guard.run('alpha', async () => expect(guard.tokenFor('alpha')).toBe('fence-1'));
    });
    expect(request.mock.calls.map((row) => row[0])).toEqual(['lease', 'release']);
    expect(guard.tokenFor('alpha')).toBeUndefined();
  });

  it('does not release an operation before its awaited build or migration finishes', async () => {
    const request = vi.fn(async (action: string) => action === 'lease' ? { token: 'fence-2' } : true);
    const guard = new AppOperationGuard({ request } as never);
    let finish!: () => void;
    const job = guard.run('alpha', () => new Promise<void>((resolve) => { finish = resolve; }));
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(request.mock.calls.map((row) => row[0])).toEqual(['lease']);
    finish();
    await job;
    expect(request.mock.calls.map((row) => row[0])).toEqual(['lease', 'release']);
  });

  it('preserves the release failure when the broker still sees a live child', async () => {
    const request = vi.fn(async (action: string) => {
      if (action === 'release') throw new Error('app_busy');
      return { token: 'fence-3' };
    });
    const guard = new AppOperationGuard({ request } as never);
    await expect(guard.run('alpha', async () => true)).rejects.toThrow('app_busy');
  });
});

it('AC-CRP-10: owner environment IO and worker process controls retain the selected app scope', async () => {
  const alpha = { appId: '10', slug: 'alpha' };
  let ownEnv = 'OWN_VALUE=before\nDATABASE_URL=mysql://own:private@db/alpha\n';
  const file = vi.fn(async (_app, operation, _path, data) => {
    if (operation === 'exists') return true;
    if (operation === 'write') { ownEnv = data.content; return true; }
    return ownEnv;
  });
  const request = vi.fn().mockResolvedValue({ name: 'alpha.worker.jobs', status: 'stopped' });
  const runtime = {
    scope: vi.fn().mockResolvedValue({ app: alpha, path: '.env' }), file, request,
    app: vi.fn(async (slug) => { if (slug !== 'alpha') throw new Error('unknown_app'); return alpha; }),
  };
  const store = new AppEnvironmentStore(runtime as never);
  await store.write({ path: '/runtime/apps/alpha/.env', values: { OWN_VALUE: 'after', DATABASE_URL: 'mysql://own:private@db/alpha' } });
  expect((await store.read('/runtime/apps/alpha/.env'))?.values).toEqual({ OWN_VALUE: 'after', DATABASE_URL: 'mysql://own:private@db/alpha' });
  expect(file.mock.calls.every((call) => call[0] === alpha && call[2] === '.env')).toBe(true);
  const pm2 = new AppRuntimePm2Client(runtime as never);
  expect(await pm2.describe('alpha.worker.jobs')).toMatchObject({ status: 'stopped' });
  expect(request).toHaveBeenCalledWith('describe', { name: 'alpha.worker.jobs' }, alpha);
  await pm2.stop('alpha.worker.jobs');
  expect(request).toHaveBeenCalledWith('stop', { name: 'alpha.worker.jobs' }, alpha);
  await expect(pm2.stop('beta.worker.jobs')).rejects.toThrow('unknown_app');
  expect(request.mock.calls.every((call) => call[2] === alpha)).toBe(true);
});

describe('trusted repository authentication (AC-CRP-08)', () => {
  it('AC-CRP-08: cannot load platform environment or caller Git configuration into the authenticated fetch', () => {
    const env = trustedGitEnvironment('/private/stage', 'sentinel-github-token');
    expect(env).toEqual({ PATH: '/usr/local/bin:/usr/bin:/bin', HOME: '/private/stage', TMPDIR: '/private/stage', LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', AIOSON_GIT_TOKEN: 'sentinel-github-token' });
    for (const key of ['NODE_OPTIONS', 'LD_PRELOAD', 'INTERNAL_API_SECRET', 'DATABASE_URL', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS']) expect(key in env).toBe(false);
  });
  it('refuses executable/local Git transports and credential-bearing URLs', () => {
    for (const url of ['file:///etc', '/tmp/repo', 'ext::evil', 'https://token@github.com/a/b', 'http://127.0.0.1/repo']) expect(() => validateRepositorySource(url, 'main')).toThrow();
    expect(() => validateRepositorySource('https://github.com/owner/repo', 'main')).not.toThrow();
    expect(() => validateRepositorySource('https://github.com/owner/repo', '--upload-pack=evil')).toThrow();
  });
});
