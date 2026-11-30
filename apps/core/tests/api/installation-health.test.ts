// play-online-cloud Phase 2 (CAP-cloud-health-version, AC-cloud-14,
// IF-cloud-05) — the authenticated probe an operator points at an installation
// from outside. Same pattern as the other router tests: createCaller over a
// stubbed AppServices, no HTTP layer.
//
// What these cases have to prove is not "the aggregator adds up" but the
// promise of AC-cloud-14: the probe answers the version and the state of each
// component, one dead component never takes the answer down, and without the
// shared secret nothing about the installation is said at all.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import { DEV_VERSION, buildInstallationHealth } from '../../src/api/installation-health.js';
import type { InstallationHealthDeps } from '../../src/api/installation-health.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';

const INSTALLED_VERSION = '1.4.2';
const RELEASE_VERSION = '2.0.0';

interface StubOptions {
  installation?: { aiosonPlayId: string; version: string } | null;
  installingApps?: number;
  activeSessions?: number;
  domains?: string[];
  runningApps?: string[];
  /** Rejects every read, standing in for a database that is not answering. */
  databaseDown?: boolean;
  /** PM2 answers by slug; a slug absent from the map answers null (unknown). */
  pm2Processes?: Record<string, 'online' | 'stopped' | 'errored'>;
  pm2Down?: boolean;
  caddy?: 'ok' | 'down' | 'not_configured';
  authState?: 'active' | 'restarting' | 'awaiting_setup' | 'stopped' | 'error';
  authThrows?: boolean;
}

function makeServices(opts: StubOptions = {}): AppServices {
  const {
    installation = { aiosonPlayId: 'install-1', version: INSTALLED_VERSION },
    installingApps = 0,
    activeSessions = 0,
    domains = [],
    runningApps = [],
    databaseDown = false,
    pm2Processes = {},
    pm2Down = false,
    caddy = 'ok',
    authState = 'active',
    authThrows = false,
  } = opts;

  const reject = () => Promise.reject(new Error('database unreachable'));

  return {
    prisma: {
      installation: { findFirst: databaseDown ? reject : async () => installation },
      app: {
        count: databaseDown ? reject : async () => installingApps,
        findMany: databaseDown ? reject : async () => runningApps.map((slug) => ({ slug })),
      },
      installSession: { count: databaseDown ? reject : async () => activeSessions },
      appDomain: {
        findMany: databaseDown ? reject : async () => domains.map((hostname) => ({ hostname })),
      },
    },
    pm2: {
      describe: async (slug: string) => {
        if (pm2Down) throw new Error('pm2 daemon not reachable');
        const status = pm2Processes[slug];
        return status ? { name: slug, pmId: 1, status, restartTime: 0, unstableRestarts: 0 } : null;
      },
    },
    caddy:
      caddy === 'not_configured'
        ? null
        : {
            admin: {
              listCertificates:
                caddy === 'down'
                  ? async () => { throw new Error('Caddy admin unreachable'); }
                  : async () => [],
            },
          },
    authService: {
      status: async () => {
        if (authThrows) throw new Error('monitor blew up');
        return { state: authState };
      },
    },
  } as unknown as AppServices;
}

function makeCtx(services: AppServices, authenticated = true): Context {
  return { services, auth: { authenticated }, actor: { kind: 'panel' } } as Context;
}

/** The aggregator reads `process.env` unless a case hands it another one. */
function health(services: AppServices, env: NodeJS.ProcessEnv = {}) {
  return buildInstallationHealth(services as unknown as InstallationHealthDeps, env);
}

describe('installations.health (AC-cloud-14)', () => {
  it('AC-CRP-11 AC-CRP-16: an answering management API reports blocked protection explicitly', async () => {
    const services = makeServices();
    services.runtime = { status: vi.fn().mockResolvedValue({ version: 1, ready: false, controlReady: false, phase: 'migration_pending', reasons: ['migration_pending'], apps: [{ appId: '1', slug: 'legacy', phase: 'failed', reason: 'intent_conflict' }] }) } as never;
    const result = await appRouter.createCaller(makeCtx(services)).installations.health();
    expect(result.busy).toBe(true);
    expect(result.components.database).toBe('ok');
    expect(result.isolation).toMatchObject({ ready: false, phase: 'migration_pending' });
    expect(result.isolation?.apps[0]).toMatchObject({ slug: 'legacy', reason: 'intent_conflict' });
  });
  it('AC-CRP-17: a lifecycle lease keeps the installation busy independently of installer rows', async () => {
    const services = makeServices();
    services.runtime = { status: vi.fn().mockResolvedValue({ version: 1, ready: true, phase: 'protected', reasons: [], apps: [], operations: [{ slug: 'alpha', purpose: 'mutation', jobs: 1, recovered: false }] }) } as never;
    expect((await health(services)).busy).toBe(true);
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('AC-cloud-14: refuses the probe without the shared secret', async () => {
    const caller = appRouter.createCaller(makeCtx(makeServices(), false));

    await expect(caller.installations.health()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('AC-cloud-14: an authenticated probe answers version, components and hostnames', async () => {
    vi.stubEnv('PLAY_RELEASE_VERSION', '');
    vi.stubEnv('PLAY_ONLINE_DOMAIN', 'example.com');
    const services = makeServices({
      domains: ['App.Example.com', 'blog.example.com'],
      runningApps: ['app'],
      pm2Processes: { app: 'online' },
    });

    await expect(
      appRouter.createCaller(makeCtx(services)).installations.health(),
    ).resolves.toEqual({
      version: INSTALLED_VERSION,
      aiosonPlayId: 'install-1',
      busy: false,
      components: { database: 'ok', pm2: 'ok', caddy: 'ok', auth_service: 'ok' },
      hostnames: ['app.example.com', 'blog.example.com', 'play.example.com'],
    });
  });

  it('IF-cloud-05: the release version wins over the version on the installation row', async () => {
    const withRelease = await health(makeServices(), { PLAY_RELEASE_VERSION: RELEASE_VERSION });
    expect(withRelease.version).toBe(RELEASE_VERSION);

    const withoutRelease = await health(makeServices(), {});
    expect(withoutRelease.version).toBe(INSTALLED_VERSION);
  });

  it('IF-cloud-07: an installation with neither falls back to the development version', async () => {
    const result = await health(makeServices({ installation: null }), {});

    expect(result.version).toBe(DEV_VERSION);
    expect(result.aiosonPlayId).toBeNull();
  });

  it('BR-cloud-17: an app install in flight reports the installation as busy', async () => {
    await expect(health(makeServices({ installingApps: 1 }), {})).resolves.toMatchObject({
      busy: true,
    });
    await expect(health(makeServices({ activeSessions: 1 }), {})).resolves.toMatchObject({
      busy: true,
    });
    await expect(health(makeServices(), {})).resolves.toMatchObject({ busy: false });
  });

  it('AC-cloud-14: a running app that PM2 does not report as online is degraded', async () => {
    const stopped = await health(
      makeServices({ runningApps: ['app'], pm2Processes: { app: 'stopped' } }),
      {},
    );
    expect(stopped.components.pm2).toBe('degraded');

    const unknown = await health(makeServices({ runningApps: ['app'], pm2Processes: {} }), {});
    expect(unknown.components.pm2).toBe('degraded');
  });

  it('AC-cloud-14: an installation with no apps is not a degraded installation', async () => {
    const result = await health(makeServices({ runningApps: [] }), {});

    expect(result.components.pm2).toBe('ok');
  });

  it('IF-cloud-05: an unreachable component is reported down without taking the answer down', async () => {
    const result = await health(
      makeServices({
        runningApps: ['app'],
        pm2Down: true,
        caddy: 'down',
        authState: 'stopped',
        domains: ['app.example.com'],
      }),
      { PLAY_RELEASE_VERSION: RELEASE_VERSION },
    );

    expect(result.components).toEqual({
      database: 'ok',
      pm2: 'down',
      caddy: 'down',
      auth_service: 'down',
    });
    // The probe still answers everything the caller came for.
    expect(result.version).toBe(RELEASE_VERSION);
    expect(result.aiosonPlayId).toBe('install-1');
    expect(result.hostnames).toEqual(['app.example.com']);
  });

  it('IF-cloud-05: an installation without the Caddy admin is degraded, not down', async () => {
    const result = await health(makeServices({ caddy: 'not_configured' }), {});

    expect(result.components.caddy).toBe('degraded');
  });

  it('AC-cloud-14: an Auth mid-restart or awaiting setup is degraded, a dead one is down', async () => {
    await expect(health(makeServices({ authState: 'restarting' }), {})).resolves.toMatchObject({
      components: expect.objectContaining({ auth_service: 'degraded' }),
    });
    await expect(health(makeServices({ authState: 'awaiting_setup' }), {})).resolves.toMatchObject({
      components: expect.objectContaining({ auth_service: 'degraded' }),
    });
    await expect(health(makeServices({ authState: 'error' }), {})).resolves.toMatchObject({
      components: expect.objectContaining({ auth_service: 'down' }),
    });
    await expect(health(makeServices({ authThrows: true }), {})).resolves.toMatchObject({
      components: expect.objectContaining({ auth_service: 'down' }),
    });
  });

  it('BR-cloud-17: a database that does not answer is down, and "unknown" never reads as idle', async () => {
    const result = await health(makeServices({ databaseDown: true }), {
      PLAY_ONLINE_DOMAIN: 'example.com',
    });

    expect(result.components.database).toBe('down');
    // Nothing to enumerate, so PM2 could not be checked either.
    expect(result.components.pm2).toBe('degraded');
    expect(result.busy).toBe(true);
    expect(result.aiosonPlayId).toBeNull();
    expect(result.version).toBe(DEV_VERSION);
    // The panel host comes from the environment, so it survives a dead database.
    expect(result.hostnames).toEqual(['play.example.com']);
  });

  it('IF-cloud-05: hostnames are deduplicated and sorted', async () => {
    const result = await health(
      makeServices({ domains: ['b.example.com', 'play.example.com', 'A.example.com'] }),
      { PLAY_ONLINE_DOMAIN: 'Example.com' },
    );

    expect(result.hostnames).toEqual(['a.example.com', 'b.example.com', 'play.example.com']);
  });
});

// play-desktop-vps-bridge (D2, RULE-pdvb-18): a VPS on the Docker engine reports
// the daemon the core drives, never PM2 nor the app-runtime broker.
describe('installations.health on the Docker engine', () => {
  it('reports engine docker with the docker component in place of pm2', async () => {
    const services = makeServices({ pm2Down: true });
    services.runtime = { status: vi.fn().mockRejectedValue(new Error('no broker on the Docker engine')) } as never;
    (services as unknown as { dockerRunner: unknown }).dockerRunner = {
      run: vi.fn().mockResolvedValue({ stdout: '28.0.4\n', stderr: '' }),
    };
    const result = await health(services, { AIOSON_RUNTIME_ENGINE: 'docker', PLAY_RELEASE_VERSION: '1.5.0' });
    expect(result.engine).toBe('docker');
    expect(result.components).toEqual({ database: 'ok', docker: 'ok', caddy: 'ok', auth_service: 'ok' });
    expect(result).not.toHaveProperty('isolation');
    expect(result.busy).toBe(false);
  });

  it('reports docker down when the daemon does not answer', async () => {
    const services = makeServices();
    (services as unknown as { dockerRunner: unknown }).dockerRunner = {
      run: vi.fn().mockRejectedValue(new Error('Cannot connect to the Docker daemon')),
    };
    const result = await health(services, { AIOSON_RUNTIME_ENGINE: 'docker' });
    expect(result.components.docker).toBe('down');
  });

  it('keeps the PM2 answer without an engine field', async () => {
    const result = await health(makeServices(), {});
    expect(result).not.toHaveProperty('engine');
    expect(result.components).toHaveProperty('pm2');
    expect(result.components).not.toHaveProperty('docker');
  });
});
