// tRPC routers for Phase 2 (proxy + certs). Same pattern as routers.test.ts:
// createCaller against a stubbed AppServices, no HTTP layer.

import { TRPCError } from '@trpc/server';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { Context } from '../../src/api/trpc.js';
import type { AppServices, CaddyServices } from '../../src/api/services.js';
import type { CaddyProxy } from '../../src/caddy/proxy.js';
import type {
  CertJobScheduler,
  CertWatcher,
} from '../../src/cert-jobs/index.js';

function makeServicesStub(opts: { withCaddy?: boolean } = {}): AppServices {
  const caddy = opts.withCaddy === false ? null : makeCaddyStub();
  return {
    prisma: {
      certJob: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 50n,
            appId: 10n,
            appDomainId: 100n,
            hostname: 'demo.example.com',
            status: 'pending',
            challenge: 'http-01',
            attempts: 1,
            maxAttempts: 6,
            lastAttemptAt: new Date('2026-05-23T09:00:00Z'),
            nextRetryAt: new Date('2026-05-23T09:05:00Z'),
            lastError: 'DNS not propagated',
            createdAt: new Date('2026-05-23T08:59:00Z'),
            updatedAt: new Date('2026-05-23T09:00:00Z'),
          },
        ]),
      },
    } as unknown as AppServices['prisma'],
    audit: {} as AppServices['audit'],
    retentionCron: {} as AppServices['retentionCron'],
    pm2: {} as AppServices['pm2'],
    portAllocator: {} as AppServices['portAllocator'],
    install: {} as AppServices['install'],
    uninstall: {} as AppServices['uninstall'],
    restart: {} as AppServices['restart'],
    update: {} as AppServices['update'],
    resurrect: {} as AppServices['resurrect'],
    installRoot: '/opt/aioson/play-online',
    caddy,
  };
}

function makeCaddyStub(): CaddyServices {
  const proxy: Partial<CaddyProxy> = {
    bind: vi.fn().mockResolvedValue({
      ok: true,
      appDomainId: 100n,
      caddyRouteId: 'play-online-demo-abc123',
      certStatus: 'pending',
    }),
    unbind: vi.fn().mockResolvedValue({ ok: true, appDomainId: 100n }),
    status: vi.fn().mockResolvedValue([
      {
        id: 100n,
        appId: 10n,
        hostname: 'demo.example.com',
        scheme: 'https',
        caddyRouteId: 'play-online-demo-abc123',
        certStatus: 'pending',
        certIssuer: null,
        certChallenge: null,
        lastRenewAt: null,
        expiresAt: null,
        boundAt: new Date('2026-05-23T08:00:00Z'),
        removedAt: null,
        updatedAt: new Date('2026-05-23T08:00:00Z'),
      },
    ]),
  };
  const scheduler: Partial<CertJobScheduler> = {
    runNow: vi.fn().mockResolvedValue({ outcome: 'idle', jobId: null }),
  };
  const watcher: Partial<CertWatcher> = {
    runNow: vi.fn().mockResolvedValue({ certsSeen: 0, rowsUpdated: 0 }),
  };
  return {
    admin: {} as CaddyServices['admin'],
    appDomainStore: {} as CaddyServices['appDomainStore'],
    hostnameLock: {} as CaddyServices['hostnameLock'],
    proxy: proxy as CaddyProxy,
    certJobStore: {} as CaddyServices['certJobStore'],
    certJobScheduler: scheduler as CertJobScheduler,
    certWatcher: watcher as CertWatcher,
  };
}

function makeCtx(
  authenticated: boolean,
  services: AppServices = makeServicesStub(),
): Context {
  return { services, auth: { authenticated } };
}

// --- auth gating ---------------------------------------------------------

describe('Phase 2 routers — auth gating', () => {
  it('proxy.* and certs.* reject unauthenticated callers', async () => {
    const caller = appRouter.createCaller(makeCtx(false));
    await expect(
      caller.proxy.status({ slug: 'demo' }),
    ).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.certs.jobs.list({})).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.certs.refresh()).rejects.toBeInstanceOf(TRPCError);
  });
});

// --- requireCaddy gate ---------------------------------------------------

describe('Phase 2 routers — requireCaddy gate (PRECONDITION_FAILED)', () => {
  it('proxy.status returns PRECONDITION_FAILED when caddy=null', async () => {
    const services = makeServicesStub({ withCaddy: false });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(caller.proxy.status({ slug: 'demo' })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });
  });

  it('certs.refresh returns PRECONDITION_FAILED when caddy=null', async () => {
    const services = makeServicesStub({ withCaddy: false });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(caller.certs.refresh()).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
    });
  });
});

// --- proxy router --------------------------------------------------------

describe('proxy router', () => {
  it('bind happy path returns serialized BigInt + cert pending', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    expect(result).toMatchObject({
      ok: true,
      appDomainId: '100',
      caddyRouteId: 'play-online-demo-abc123',
      certStatus: 'pending',
    });
  });

  it('bind maps app_not_found → NOT_FOUND', async () => {
    const services = makeServicesStub();
    (services.caddy!.proxy.bind as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      reason: 'app_not_found',
      errorMessage: 'app not found: ghost',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.proxy.bind({
        slug: 'ghost',
        hostname: 'ghost.example.com',
        port: 3300,
        actorUserId: 'usr_owner',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('bind maps invalid_hostname → BAD_REQUEST', async () => {
    const services = makeServicesStub();
    (services.caddy!.proxy.bind as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      reason: 'invalid_hostname',
      errorMessage: 'bad fqdn',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.proxy.bind({
        slug: 'demo',
        hostname: 'bad-host',
        port: 3300,
        actorUserId: 'usr_owner',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('bind maps hostname_taken → CONFLICT', async () => {
    const services = makeServicesStub();
    (services.caddy!.proxy.bind as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      reason: 'hostname_taken',
      errorMessage: 'already bound',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.proxy.bind({
        slug: 'demo',
        hostname: 'demo.example.com',
        port: 3300,
        actorUserId: 'usr_owner',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('bind maps caddy_unreachable → BAD_GATEWAY', async () => {
    const services = makeServicesStub();
    (services.caddy!.proxy.bind as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      reason: 'caddy_unreachable',
      errorMessage: 'ECONNREFUSED',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.proxy.bind({
        slug: 'demo',
        hostname: 'demo.example.com',
        port: 3300,
        actorUserId: 'usr_owner',
      }),
    ).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
  });

  it('unbind happy path returns serialized appDomainId', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.proxy.unbind({
      slug: 'demo',
      hostname: 'demo.example.com',
      actorUserId: 'usr_owner',
    });
    expect(result).toEqual({ ok: true, appDomainId: '100' });
  });

  it('unbind maps domain_not_found → NOT_FOUND', async () => {
    const services = makeServicesStub();
    (services.caddy!.proxy.unbind as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      reason: 'domain_not_found',
      errorMessage: 'no active row',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.proxy.unbind({
        slug: 'demo',
        hostname: 'demo.example.com',
        actorUserId: 'usr_owner',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('status serializes BigInt id + appId', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const rows = await caller.proxy.status({ slug: 'demo' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: '100', appId: '10' });
  });
});

// --- certs router --------------------------------------------------------

describe('certs router', () => {
  it('jobs.list serializes BigInt ids and supports status filter', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.certs.jobs.list({ status: 'pending' });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: '50',
      appId: '10',
      appDomainId: '100',
      status: 'pending',
    });
  });

  it('refresh fires both scheduler.runNow and watcher.runNow', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.certs.refresh();
    expect(result).toEqual({
      job: { outcome: 'idle', jobId: null },
      watcher: { certsSeen: 0, rowsUpdated: 0 },
    });
    expect(services.caddy!.certJobScheduler.runNow).toHaveBeenCalledTimes(1);
    expect(services.caddy!.certWatcher.runNow).toHaveBeenCalledTimes(1);
  });

  it('refresh serializes jobId when scheduler returns a bigint', async () => {
    const services = makeServicesStub();
    (services.caddy!.certJobScheduler.runNow as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      outcome: 'issued',
      jobId: 42n,
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.certs.refresh();
    expect(result.job).toEqual({ outcome: 'issued', jobId: '42' });
  });
});
