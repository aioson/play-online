import { describe, expect, it, vi } from 'vitest';

import type { AppServices, Context } from '../../src/api/trpc.js';
import { dockerServicesRouter } from '../../src/api/routers/docker-services.js';
import { DockerServicesView } from '../../src/docker/services-view.js';

function fixture(options: { failed?: boolean; authHost?: string; authBindingId?: string; requiresAuth?: boolean; authExit?: number } = {}) {
  const containers = [
    ['aioson-panel', 'running', 'Up 5 minutes', '', '', '', '1'],
    ['aioson-play-api', 'running', 'Up 5 minutes', '', '', '', '1'],
    ['aioson-db', 'running', 'Up 5 minutes', '', '', '', '1'],
    ['new-platform-service', 'exited', 'Exited (0)', '', '', '', '1'],
    ['aioson-app-loja', 'running', 'Up 1 minute', 'loja', 'app', '', ''],
    ['aioson-app-loja-worker-email', 'running', 'Up 1 minute', 'loja', 'worker', 'email', ''],
    ['loja-db', 'running', 'Up 1 minute', 'loja', 'database', '', ''],
    ['another-app-job', 'exited', 'Exited (0)', 'another-app', 'job', '', ''],
    ['unrelated-container', 'running', 'Up 1 minute', '', '', '', ''],
  ];
  if (options.authHost) containers.push(['aioson-auth', 'exited', `Exited (${options.authExit ?? 2})`, '', '', '', '1']);
  const run = vi.fn(async (args: string[]) => {
    if (options.failed) throw new Error('secret Docker stderr');
    const stdout = args[0] === 'ps' ? containers.map((row) => JSON.stringify(row)).join('\n')
      : 'aioson-panel 72MiB / 1GiB\naioson-play-api 17MiB / 1GiB\naioson-app-loja-worker-email 1.5MiB / 1GiB\nloja-db 51MiB / 1GiB';
    return { stdout, stderr: '' };
  });
  const prisma = {
    installation: { findFirst: async () => ({ authHost: options.authHost ?? null }) },
    app: { findMany: async () => [{
      slug: 'loja', manifestSnapshot: { name: 'Loja', requires_auth_embedded: options.requiresAuth },
      authBindingId: options.authBindingId ?? null, appDatabase: { kind: 'container' }, appRedis: null,
    }] },
  } as never;
  const host = { read: async () => ({ disk: { totalMb: 20000, usedMb: 170 }, memory: { totalMb: 1024, usedMb: 700, swapUsedMb: 112 } }) };
  const monitor = { status: vi.fn() };
  return { run, monitor, view: new DockerServicesView({ run }, host, prisma) };
}

function caller(options: { view?: DockerServicesView; authenticated?: boolean; actor?: string } = {}) {
  const resume = vi.fn(async () => ({ ok: true }));
  const log = vi.fn();
  const ctx = {
    auth: { authenticated: options.authenticated ?? true },
    actor: { kind: 'panel', userId: options.actor },
    services: {
      audit: { log },
      playDesktop: {
        docker: options.view ? { servicesView: options.view, platformAddresses: { resume } } : null,
      },
    } as unknown as AppServices,
  } satisfies Context;
  return { api: dockerServicesRouter.createCaller(ctx), resume, log };
}

describe('Docker services', () => {
  it('AC-vad-22, AC-vad-23 classifies each owned container, reads live memory and preserves unmanaged rows by app', async () => {
    const { view, run, monitor } = fixture();
    const result = await view.read(monitor);
    expect(result.memory).toEqual({ totalMb: 1024, usedMb: 700, swapUsedMb: 112 });
    expect(result.platform.map(({ role, name }) => [role, name])).toEqual([
      ['proxy', null], ['panel', 'aioson-panel'], ['core', null], ['playApi', 'aioson-play-api'],
      ['auth', null], ['portal', null], ['database', 'aioson-db'], ['other', 'new-platform-service'],
    ]);
    expect(result.apps[0]).toEqual({ slug: 'loja', name: 'Loja', workbenchKey: 'app:loja', rows: [
      { role: 'app', name: 'aioson-app-loja', state: 'running', memoryBytes: null },
      { role: 'worker', name: 'aioson-app-loja-worker-email', state: 'running', memoryBytes: 1572864, worker: 'email' },
      { role: 'database', name: 'loja-db', state: 'running', memoryBytes: 51 * 1024 ** 2 },
      { role: 'redis', name: null, state: 'missing', memoryBytes: null },
    ] });
    expect(result.apps[1]?.rows).toContainEqual({ role: 'other', name: 'another-app-job', state: 'stopped', memoryBytes: null });
    expect(run.mock.calls[1]?.[0]).toEqual([
      'stats', '--no-stream', '--format', '{{.Name}} {{.MemUsage}}',
      'aioson-panel', 'aioson-play-api', 'aioson-db', 'aioson-app-loja', 'aioson-app-loja-worker-email', 'loja-db',
    ]);
    expect(monitor.status).not.toHaveBeenCalled();
  });

  it('AC-vad-24 identifies requests from manifest or binding and reports an errored exit with a configured host', async () => {
    for (const options of [{ requiresAuth: true }, { authBindingId: 'binding-42' }]) {
      const { view, monitor } = fixture(options);
      expect((await view.read(monitor)).auth).toEqual({ host: null, requested: true, issue: null });
    }
    const { view, monitor } = fixture({ authHost: 'auth.example.com' });
    expect((await view.read(monitor)).auth).toEqual({ host: 'auth.example.com', requested: false, issue: 'exited' });
    const stopped = fixture({ authHost: 'auth.example.com', authExit: 143 });
    expect((await stopped.view.read(stopped.monitor)).auth.issue).toBeNull();
  });

  it('AC-vad-25 keeps legacy mode and returns an unavailable view on a failed Docker read', async () => {
    await expect(caller({ actor: 'owner' }).api.view()).resolves.toEqual({ kind: 'legacy' });
    await expect(caller({ actor: 'owner', view: fixture({ failed: true }).view }).api.view()).resolves.toEqual({ kind: 'unavailable' });
  });

  it('AC-vad-24 requires the trusted panel transport and an attributed session before starting Auth', async () => {
    const view = fixture().view;
    const unauthenticated = caller({ authenticated: false, actor: 'owner', view });
    await expect(unauthenticated.api.startAuth()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const anonymous = caller({ view });
    await expect(anonymous.api.startAuth()).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(unauthenticated.resume).not.toHaveBeenCalled();
    expect(anonymous.resume).not.toHaveBeenCalled();
    const owner = caller({ actor: 'owner', view });
    await expect(owner.api.startAuth()).resolves.toEqual({ ok: true });
    expect(owner.resume).toHaveBeenCalledWith('auth');
    expect(owner.log).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: 'owner', result: 'success' }));
  });
});
