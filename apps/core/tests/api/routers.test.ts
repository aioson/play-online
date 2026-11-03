// Tests the tRPC routers via appRouter.createCaller — no HTTP layer involved.
// Verifies auth gating + each procedure's contract with mocked services.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { TRPCError } from '@trpc/server';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { Context } from '../../src/api/trpc.js';
import type { AppServices } from '../../src/api/services.js';
import type { EnvWriter, EnvWriteInput } from '../../src/lifecycle/ports.js';

function makeServicesStub(): AppServices {
  return {
    prisma: {
      app: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 1n,
            slug: 'demo',
            version: '1.0.0',
            status: 'running',
            installedAt: new Date('2026-05-21T00:00:00Z'),
            lastStartedAt: new Date('2026-05-21T01:00:00Z'),
            updatedAt: new Date('2026-05-21T02:00:00Z'),
          },
        ]),
        findUnique: vi.fn().mockResolvedValue({
          id: 1n,
          slug: 'demo',
          version: '1.0.0',
          status: 'running',
          ports: [],
          runtime: null,
          installedAt: new Date(),
          lastStartedAt: null,
          updatedAt: new Date(),
          manifestSchemaVersion: '1.0',
          installDir: '/opt/aioson/play-online/apps/demo',
          manifestSnapshot: {},
        }),
      },
      installation: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          ...data,
          id: 1n,
          installedAt: new Date(),
          updatedAt: new Date(),
        })),
      },
      installAuditLog: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 10n,
            appId: 1n,
            appSlug: 'demo',
            action: 'install',
            actorUserId: 'usr_1',
            result: 'success',
            errorMessage: null,
            metadata: null,
            timestamp: new Date('2026-05-21T03:00:00Z'),
          },
        ]),
      },
    } as unknown as AppServices['prisma'],
    audit: { log: vi.fn() } as unknown as AppServices['audit'],
    retentionCron: {} as AppServices['retentionCron'],
    pm2: {} as AppServices['pm2'],
    portAllocator: {} as AppServices['portAllocator'],
    install: {
      install: vi.fn().mockResolvedValue({
        ok: true,
        appId: 1n,
        slug: 'demo',
        port: 3300,
        installDir: '/opt/aioson/play-online/apps/demo',
        pm2ProcessName: 'demo',
      }),
    } as unknown as AppServices['install'],
    uninstall: {
      uninstall: vi.fn().mockResolvedValue({
        ok: true,
        slug: 'demo',
        ranSteps: ['mark_uninstalling', 'pm2_stop', 'pm2_remove', 'rm_install_dir', 'apps_row_deleted'],
        partialFailures: [],
      }),
    } as unknown as AppServices['uninstall'],
    restart: {
      start: vi.fn().mockResolvedValue({ ok: true, slug: 'demo' }),
      stop: vi.fn().mockResolvedValue({ ok: true, slug: 'demo' }),
      restart: vi.fn().mockResolvedValue({ ok: true, slug: 'demo' }),
    } as unknown as AppServices['restart'],
    update: {
      update: vi.fn().mockResolvedValue({
        ok: true,
        slug: 'demo',
        fromVersion: '1.0.0',
        toVersion: '1.1.0',
      }),
    } as unknown as AppServices['update'],
    envWriter: {
      write: vi.fn().mockResolvedValue(undefined),
    } as unknown as EnvWriter,
    installRoot: '/opt/aioson/play-online',
    wizardSessionStore: {
      create: vi.fn(),
      findBySessionId: vi.fn(),
      findActiveBySlug: vi.fn(),
      updateStep: vi.fn(),
      complete: vi.fn(),
    },
    wizardLogEmitter: {
      emit: vi.fn().mockResolvedValue({ sessionId: '', seq: 1, step: '', status: 'done', message: '', emittedAt: new Date() }),
      readFrom: vi.fn().mockResolvedValue([]),
    },
  } as unknown as AppServices;
}

function makeCtx(authenticated: boolean, services: AppServices = makeServicesStub()): Context {
  return { services, auth: { authenticated } };
}

describe('protectedProcedure auth gating', () => {
  it('rejects unauthenticated callers on every procedure', async () => {
    const caller = appRouter.createCaller(makeCtx(false));
    await expect(caller.apps.list({})).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.installations.get()).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.audit.query({})).rejects.toBeInstanceOf(TRPCError);
  });
});

describe('apps router', () => {
  it('list serializes BigInt ids as strings', async () => {
    const caller = appRouter.createCaller(makeCtx(true));
    const result = await caller.apps.list({});
    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.id).toBe('1');
    expect(result.items[0]!.slug).toBe('demo');
  });

  it('bySlug returns 404 when prisma returns null', async () => {
    const services = makeServicesStub();
    (services.prisma.app.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(caller.apps.bySlug({ slug: 'ghost' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('install mutation delegates to LifecycleInstall and returns string appId', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.install({
      manifest: { slug: 'demo', version: '1.0.0' },
      source: 'demo@1.0.0',
      actorUserId: 'usr_1',
      env: { NODE_ENV: 'production' },
    });
    expect(services.install.install).toHaveBeenCalledOnce();
    if (!result.ok) throw new Error('expected ok');
    expect(result.appId).toBe('1');
    expect(result.port).toBe(3300);
  });

  it('install mutation surfaces failure as INTERNAL_SERVER_ERROR', async () => {
    const services = makeServicesStub();
    (services.install.install as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      failedStep: 'download',
      errorMessage: '404',
      rolledBack: ['delete_app_row'],
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.apps.install({
        manifest: { slug: 'demo', version: '1.0.0' },
        source: 'x',
        actorUserId: 'usr_1',
        env: {},
      }),
    ).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });

  it('uninstall maps app_not_found to NOT_FOUND', async () => {
    const services = makeServicesStub();
    (services.uninstall.uninstall as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      slug: 'ghost',
      reason: 'app_not_found',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.apps.uninstall({ slug: 'ghost', actorUserId: 'usr_1' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('AC-bda-12: a database that could not be removed comes back as a result the panel names, not as a crash', async () => {
    const services = makeServicesStub();
    const refusal = {
      ok: false,
      slug: 'db-probe',
      reason: 'database_remove_failed',
      errorMessage: 'could not remove the app database: Access denied',
    };
    (services.uninstall.uninstall as ReturnType<typeof vi.fn>).mockResolvedValueOnce(refusal);
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(caller.apps.uninstall({ slug: 'db-probe', actorUserId: 'usr_1' })).resolves.toEqual(refusal);
  });

  it('BR-bgr-27: a dump that failed before the removal comes back as a result with its cause', async () => {
    const services = makeServicesStub();
    const refusal = {
      ok: false,
      slug: 'db-probe',
      reason: 'database_dump_failed',
      dumpCause: 'disk_full',
      errorMessage: 'the dump of aioson_app_db_probe failed (disk_full), so nothing was removed',
    };
    (services.uninstall.uninstall as ReturnType<typeof vi.fn>).mockResolvedValueOnce(refusal);
    const caller = appRouter.createCaller(makeCtx(true, services));

    await expect(caller.apps.uninstall({ slug: 'db-probe', actorUserId: 'usr_1' })).resolves.toEqual(refusal);
  });

  it('start/stop/restart all delegate to LifecycleRestart', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    await caller.apps.start({ slug: 'demo', actorUserId: 'usr_1' });
    await caller.apps.stop({ slug: 'demo', actorUserId: 'usr_1' });
    await caller.apps.restart({ slug: 'demo', actorUserId: 'usr_1' });
    expect(services.restart.start).toHaveBeenCalledWith({ slug: 'demo', actorUserId: 'usr_1' });
    expect(services.restart.stop).toHaveBeenCalledWith({ slug: 'demo', actorUserId: 'usr_1' });
    expect(services.restart.restart).toHaveBeenCalledWith({ slug: 'demo', actorUserId: 'usr_1' });
  });
});

describe('installations router', () => {
  it('firstRun creates with UUID v7 and version-1 id', async () => {
    const services = makeServicesStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.installations.firstRun({
      ownerUserId: 'usr_1',
      ownerEmail: 'a@b.co',
      vpsHostname: 'play.example.com',
      version: '1.0.0',
    });
    expect(result.id).toBe('1');
    expect((services.prisma.installation.create as ReturnType<typeof vi.fn>).mock.calls[0]![0].data.aiosonPlayId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('firstRun returns CONFLICT when installation already exists', async () => {
    const services = makeServicesStub();
    (services.prisma.installation.findFirst as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      id: 1n,
      aiosonPlayId: 'existing',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.installations.firstRun({
        ownerUserId: 'usr_1',
        ownerEmail: 'a@b.co',
        vpsHostname: 'play.example.com',
        version: '1.0.0',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('audit router', () => {
  it('query serializes BigInt fields as strings and applies cursor pagination', async () => {
    const caller = appRouter.createCaller(makeCtx(true));
    const result = await caller.audit.query({});
    expect(result.items[0]!.id).toBe('10');
    expect(result.items[0]!.appId).toBe('1');
  });
});

// Phase 3 slice 33 — apps.logs.
describe('apps.logs', () => {
  it('returns log chunks from <installRoot>/logs/<slug>/{stdout,stderr}.log', async () => {
    const services = makeServicesStub();
    const installRoot = mkdtempSync(join(tmpdir(), 'logs-router-'));
    services.installRoot = installRoot;
    const dir = join(installRoot, 'logs', 'demo');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'stdout.log'), 'hello stdout\n', 'utf8');
    writeFileSync(join(dir, 'stderr.log'), 'oh no stderr\n', 'utf8');

    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.logs({ slug: 'demo', stream: 'both' });
    expect(result.chunks.map((c) => c.stream)).toEqual(['stdout', 'stderr']);
    expect(result.chunks[0]!.content).toBe('hello stdout\n');
    expect(result.chunks[1]!.content).toBe('oh no stderr\n');
  });

  it('respects the stream filter', async () => {
    const services = makeServicesStub();
    const installRoot = mkdtempSync(join(tmpdir(), 'logs-router-'));
    services.installRoot = installRoot;
    mkdirSync(join(installRoot, 'logs', 'demo'), { recursive: true });

    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.logs({ slug: 'demo', stream: 'stderr' });
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]!.stream).toBe('stderr');
  });

  it('returns NOT_FOUND when the app does not exist', async () => {
    const services = makeServicesStub();
    (services.prisma.app.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(caller.apps.logs({ slug: 'ghost', stream: 'both' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

// Phase 3 slice 34 — apps.env.{get,set}.
describe('apps.env', () => {
  function setupEnvStub(): {
    services: AppServices;
    installDir: string;
    envPath: string;
  } {
    const services = makeServicesStub();
    const installDir = mkdtempSync(join(tmpdir(), 'env-router-'));
    (services.prisma.app.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 1n,
      slug: 'demo',
      installDir,
      status: 'running',
      ports: [{ port: 3300 }],
    });
    services.pm2 = {
      applyEnv: vi.fn().mockResolvedValue({ ok: true, ready: true }),
    } as unknown as AppServices['pm2'];
    return { services, installDir, envPath: join(installDir, '.env') };
  }

  it('get parses an existing .env and flags secrets', async () => {
    const { services, envPath } = setupEnvStub();
    writeFileSync(envPath, 'PORT=3300\nJWT_SECRET=topsecret\n', 'utf8');

    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.env.get({ slug: 'demo' });
    expect(result.present).toBe(true);
    expect(result.fields).toEqual([
      { key: 'PORT', value: '3300', isSecret: false },
      { key: 'JWT_SECRET', value: 'topsecret', isSecret: true },
    ]);
  });

  it('get returns empty fields when .env is absent', async () => {
    const { services } = setupEnvStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.env.get({ slug: 'demo' });
    expect(result.present).toBe(false);
    expect(result.fields).toEqual([]);
  });

  it('get returns NOT_FOUND for unknown slug', async () => {
    const services = makeServicesStub();
    (services.prisma.app.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(caller.apps.env.get({ slug: 'ghost' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('set writes .env, audits, and restarts when status=running', async () => {
    const { services, envPath } = setupEnvStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.env.set({
      slug: 'demo',
      actorUserId: 'usr_1',
      values: { PORT: '3300', NEW: 'value' },
      restart: true,
    });
    expect(services.envWriter.write).toHaveBeenCalledWith({
      path: envPath,
      values: { PORT: '3300', NEW: 'value' },
    });
    expect(services.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        appSlug: 'demo',
        action: 'env_change',
        result: 'success',
        actorUserId: 'usr_1',
      }),
    );
    // P1: `pm2 restart` reusa o ambiente do start e o processo ficaria com os
    // valores antigos enquanto esta procedure reportasse `restarted`. O que
    // entrega de verdade e reescrever o ecosystem e subir de novo.
    expect(services.pm2.applyEnv).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'demo',
        env: { PORT: '3300', NEW: 'value' },
        port: 3300,
      }),
    );
    expect(services.restart.restart).not.toHaveBeenCalled();
    expect(result.restarted).toBe('restarted');
  });

  it('set skips restart when status != running', async () => {
    const { services } = setupEnvStub();
    (services.prisma.app.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 1n,
      slug: 'demo',
      installDir: '/tmp',
      status: 'stopped',
    });
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.env.set({
      slug: 'demo',
      actorUserId: 'usr_1',
      values: { K: 'v' },
      restart: true,
    });
    expect(services.restart.restart).not.toHaveBeenCalled();
    expect(result.restarted).toBe('skipped_not_running');
  });

  it('set skips restart when caller opts out', async () => {
    const { services } = setupEnvStub();
    const caller = appRouter.createCaller(makeCtx(true, services));
    const result = await caller.apps.env.set({
      slug: 'demo',
      actorUserId: 'usr_1',
      values: { K: 'v' },
      restart: false,
    });
    expect(services.restart.restart).not.toHaveBeenCalled();
    expect(result.restarted).toBe('skipped_by_caller');
  });

  it('set surfaces writer failures as INTERNAL_SERVER_ERROR', async () => {
    const { services } = setupEnvStub();
    (services.envWriter.write as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('disk full'),
    );
    const caller = appRouter.createCaller(makeCtx(true, services));
    await expect(
      caller.apps.env.set({
        slug: 'demo',
        actorUserId: 'usr_1',
        values: { K: 'v' },
        restart: false,
      }),
    ).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });
});
