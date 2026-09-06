// tRPC `authService` router — same pattern as routers-caddy.test.ts:
// createCaller against a stubbed AppServices, no HTTP layer.
//
// The monitor under the router is the real one, wired to fake I/O, so these
// tests prove the pair the panel actually calls: IF-ase-01 (`authService.status`)
// and IF-ase-02 (`authService.restart` / `authService.recover`), with AC-ase-02,
// AC-ase-03 and AC-ase-29 as the observable contract.

import { TRPCError } from '@trpc/server';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AUTH_SERVICE_ROUTE_ID, AuthServiceMonitor } from '../../src/auth-service/monitor.js';
import type { AuthServiceMonitorOptions } from '../../src/auth-service/monitor.js';
import type { RestartTrigger } from '../../src/auth-service/restart-trigger.js';
import type { CaddyAdminClient } from '../../src/caddy/admin-client.js';
import type { ScriptRunner } from '../../src/lifecycle/ports.js';

const ACTOR_USER_ID = 'operator-42';

function makeAdmin(): CaddyAdminClient {
  return {
    postRoute: vi.fn().mockResolvedValue({ routeId: AUTH_SERVICE_ROUTE_ID }),
    deleteRoute: vi.fn().mockResolvedValue(undefined),
    getRoute: vi.fn().mockResolvedValue({ '@id': AUTH_SERVICE_ROUTE_ID, handle: [] }),
    listCertificates: vi.fn().mockResolvedValue([]),
    reloadConfig: vi.fn().mockResolvedValue(undefined),
  };
}

function makeScripts(reply: { exitCode?: number; stderr?: string } = {}): ScriptRunner {
  return {
    run: vi.fn().mockResolvedValue({
      exitCode: reply.exitCode ?? 0,
      stdout: '',
      stderr: reply.stderr ?? '',
      durationMs: 1,
    }),
    hasPackageJson: vi.fn().mockResolvedValue(false),
    hasNpmScript: vi.fn().mockResolvedValue(false),
    hasPrismaSchema: vi.fn().mockResolvedValue(false),
  };
}

/** The socket unit, faked (ADR-ase-04): the restart boundary the router never sees directly. */
function makeTrigger(result: Awaited<ReturnType<RestartTrigger['trigger']>>): RestartTrigger {
  return { trigger: async () => result };
}

function makeMonitor(overrides: Partial<AuthServiceMonitorOptions> = {}): AuthServiceMonitor {
  return new AuthServiceMonitor({
    publicUrl: 'https://auth.example.com',
    internalUrl: 'http://127.0.0.1:3001',
    scripts: makeScripts(),
    restartTrigger: makeTrigger({ ok: true, durationMs: 1 }),
    caddy: {
      admin: makeAdmin(),
      certLister: async () => [
        { subjects: ['auth.example.com'], notAfter: new Date('2027-01-01T00:00:00Z') },
      ],
    },
    fetch: async (input) =>
      new Response(
        JSON.stringify({ status: 'ok', version: '1.4.2', databaseProvider: 'mysql' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ) as Response & { url: typeof input },
    readyTimeoutMs: 0,
    readyIntervalMs: 1,
    ...overrides,
  });
}

function makeServicesStub(authService = makeMonitor()): AppServices {
  return {
    audit: { log: vi.fn(), logAwait: vi.fn(), flush: vi.fn() },
    authService,
  } as unknown as AppServices;
}

/** `actorUserId: null` reproduces a request whose transport carried no `x-actor-user`. */
function makeCtx(
  authenticated: boolean,
  services: AppServices = makeServicesStub(),
  actorUserId: string | null = ACTOR_USER_ID,
): Context {
  return {
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(actorUserId !== null ? { userId: actorUserId } : {}) },
  };
}

describe('authService router — session gate (AC-ase-29)', () => {
  it('rejects every procedure for a caller without a valid session', async () => {
    const caller = appRouter.createCaller(makeCtx(false));

    await expect(caller.authService.status()).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.authService.status()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller.authService.restart()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller.authService.recover()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('refuses a mutation the transport could not attribute to an operator (SF-04)', async () => {
    const caller = appRouter.createCaller(makeCtx(true, makeServicesStub(), null));

    await expect(caller.authService.restart()).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('authService.status — IF-ase-01 (AC-ase-02, AC-ase-03)', () => {
  it('serves state, version, domain, database engine and signals', async () => {
    const caller = appRouter.createCaller(makeCtx(true));

    await expect(caller.authService.status()).resolves.toEqual({
      state: 'active',
      version: '1.4.2',
      publicUrl: 'https://auth.example.com',
      https: true,
      databaseProvider: 'mysql',
      routePublished: true,
      cause: null,
      signals: [],
    });
  });

  it('answers instead of throwing when the service is down', async () => {
    const monitor = makeMonitor({
      fetch: async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:3001');
      },
    });
    const caller = appRouter.createCaller(makeCtx(true, makeServicesStub(monitor)));

    const status = await caller.authService.status();
    expect(status.state).toBe('stopped');
    expect(status.signals).toContainEqual({ kind: 'service_down', cause: 'service_unreachable' });
  });
});

describe('authService.restart / recover — IF-ase-02 (AC-ase-04)', () => {
  it('restarts and records the operator in the audit trail', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(caller.authService.restart()).resolves.toEqual({ ok: true, state: 'active' });
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        appSlug: 'aioson-auth',
        action: 'auth_service_restart',
        actorUserId: ACTOR_USER_ID,
        result: 'success',
        metadata: expect.objectContaining({
          actor_kind: 'panel',
          service: 'aioson-auth',
          operation: 'restart',
          state: 'active',
        }),
      }),
    );
  });

  it('records an unavailable restart path as a failure with its reason (BR-ase-17)', async () => {
    const monitor = makeMonitor({
      restartTrigger: makeTrigger({
        ok: false,
        reason: 'unavailable',
        message: '/run/aioson/auth-restart.sock: ENOENT',
      }),
    });
    const services = makeServicesStub(monitor);
    const caller = appRouter.createCaller(makeCtx(true, services));

    const result = await caller.authService.restart();
    expect(result).toMatchObject({ ok: false, reason: 'restart_unavailable' });
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        result: 'fail',
        errorMessage: '/run/aioson/auth-restart.sock: ENOENT',
        metadata: expect.objectContaining({ operation: 'restart', reason: 'restart_unavailable' }),
      }),
    );
  });

  it('audits the connection recovery as its own operation', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(caller.authService.recover()).resolves.toEqual({ ok: true, state: 'active' });
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        appSlug: 'aioson-auth',
        actorUserId: ACTOR_USER_ID,
        result: 'success',
        metadata: expect.objectContaining({ operation: 'recover' }),
      }),
    );
  });
});
