import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';

import { buildServices } from '../../src/api/services.js';
import { DeployPipeline } from '../../src/lifecycle/deploy.js';
import type { ArtifactFetcherLike } from '../../src/delivery/artifact-fetcher.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/index.js';
import type { Downloader, Extractor } from '../../src/lifecycle/index.js';
import { AppRuntimeClient } from '../../src/app-runtime/client.js';
import { OperationBusyError } from '../../src/operations/operation-store.js';
import { isolatedRuntimeOptions } from '../../src/cli/services-factory.js';

// QA-PDC-05 — the defect this file exists to prevent.
//
// `ArtifactFetcher` was written, unit-tested and never constructed outside
// those tests: `buildServices` built the `DeployPipeline` with `git` but no
// `artifacts`. Because `deps.artifacts` is optional, nothing failed to compile
// and every artifact test stayed green — each one injects its own fetcher. In
// production `stageArtifact` hit `if (!fetcher)` and refused every delivery
// with `artifact fetcher not configured`, so the Projects channel could not
// publish at all (CAP-pdc-staged-deploy, AC-pdc-07, AC-pdc-14).
//
// A pipeline test cannot catch this class, because a pipeline test is exactly
// where the missing dependency gets supplied. Only the composition root can.

const noopExtractor: Extractor = {
  extract: async () => undefined,
} as unknown as Extractor;

const noopDownloader: Downloader = {
  download: async () => undefined,
} as unknown as Downloader;

/**
 * `buildServices` only constructs; it issues no query and starts no scheduler
 * while `caddyAdmin` is omitted. That is what lets the composition be asserted
 * without a database.
 */
function composeServices(runtime?: AppRuntimeClient, runtimeEngine?: 'docker' | 'pm2') {
  return buildServices({
    runtime,
    ...(runtimeEngine ? { runtimeEngine } : {}),
    prisma: {} as unknown as PrismaClient,
    pm2Client: {} as unknown as Pm2ClientLike,
    installRoot: '/opt/aioson/play-online',
    downloader: noopDownloader,
    extractor: noopExtractor,
  });
}

it('AC-vad-01: enables the app database catalog only in the Docker engine composition', () => {
  const deps = (runtimeEngine: 'docker' | 'pm2') => (composeServices(undefined, runtimeEngine).sqlWorkbench.catalog as unknown as {
    deps: { appContainers?: { metadata: unknown } };
  }).deps;
  expect(deps('docker').appContainers?.metadata).toBeTypeOf('function');
  expect(deps('pm2').appContainers).toBeUndefined();
  expect(composeServices(undefined, 'docker').sqlWorkbench.appCredential?.reveal).toBeTypeOf('function');
  expect(composeServices(undefined, 'pm2').sqlWorkbench.appCredential).toBeUndefined();
  expect(composeServices(undefined, 'docker').sqlWorkbench.databaseAccess?.grant).toBeTypeOf('function');
  expect(composeServices(undefined, 'pm2').sqlWorkbench.databaseAccess).toBeUndefined();
  expect(composeServices(undefined, 'docker').appRestore?.start).toBeTypeOf('function');
  expect(composeServices(undefined, 'pm2').appRestore).toBeNull();
});

it('AC-CRP-09: all isolated lifecycle methods compose before the API can start', () => {
  const runtime = new AppRuntimeClient({ root: '/opt/aioson/play-online', resolveApp: async () => null });
  expect(() => composeServices(runtime)).not.toThrow();
});

/** The pipeline keeps its dependencies private; the composition is the subject. */
function deployDeps(deploy: DeployPipeline): { artifacts?: ArtifactFetcherLike; git?: unknown } {
  return (deploy as unknown as { deps: { artifacts?: ArtifactFetcherLike; git?: unknown } }).deps;
}

describe('service composition — deploy pipeline (QA-PDC-05)', () => {
  it('gives the deploy pipeline an artifact fetcher', () => {
    const deps = deployDeps(composeServices().deploy as DeployPipeline);

    expect(
      deps.artifacts,
      'the Projects channel cannot publish without an artifact fetcher wired here',
    ).toBeDefined();
  });

  it('wires a fetcher that answers the whole ArtifactFetcherLike surface', () => {
    const artifacts = deployDeps(composeServices().deploy as DeployPipeline).artifacts;

    // The pipeline calls all four across the publish and the rollback paths, so
    // a partial stub slipping into the composition would fail only in
    // production, on the recovery path nobody exercises by hand.
    for (const method of ['fetch', 'activate', 'restore', 'discard'] as const) {
      expect(typeof artifacts?.[method], `artifacts.${method} must be callable`).toBe('function');
    }
  });

  it('keeps the Repository channel git source alongside it', () => {
    // The two channels share one pipeline (deploy.ts). Wiring the artifact
    // source must not displace the git one.
    expect(deployDeps(composeServices().deploy as DeployPipeline).git).toBeDefined();
  });
});

// SF-canal-repositorio-02 — the same class of defect: without `installRoot`,
// `LifecycleRestart.start` falls back to `pm2 restart` without a sound, and a
// stopped app comes back with the environment of its first start.
describe('service composition — starting a stopped app', () => {
  it('gives the restart lifecycle the install root', () => {
    const { deps } = composeServices().restart as unknown as { deps: { installRoot?: string } };

    expect(deps.installRoot).toBe('/opt/aioson/play-online');
  });
});

// gateway-ia-central Phase 2 (RULE-gic-09, AC-gic-16) — the same class of
// defect as above: `LifecycleUninstall.aiRevoker` is optional, so an uninstall
// test that injects its own revoker would stay green while production wipes the
// `.env` and leaves the credential alive. Only the composition root can tell.
describe('service composition — platform AI revocation (AC-gic-16)', () => {
  it('builds the revoker and the retry worker', () => {
    const services = composeServices();

    expect(typeof services.aiRevoker.revokeOrEnqueue).toBe('function');
    expect(typeof services.aiRevocationWorker.start).toBe('function');
    expect(typeof services.aiRevocationWorker.runNow).toBe('function');
  });

  it('hands the uninstall the same revoker the wizard uses', () => {
    const services = composeServices();
    const uninstallDeps = (services.uninstall as unknown as { deps: { aiRevoker?: unknown } }).deps;

    expect(uninstallDeps.aiRevoker, 'uninstall would wipe the .env with the credential still alive').toBe(
      services.aiRevoker,
    );
  });
});

// banco-do-app (CAP-bda-uninstall, AC-bda-12) — the same class again:
// `LifecycleUninstall.appDatabases` is optional, so the uninstall tests that
// inject the service stay green while a composition without it deletes the app
// and leaves its database orphaned on the server. The CLI `uninstall` builds
// its services here too.
describe('service composition — the app database on uninstall (AC-bda-12)', () => {
  it('hands the uninstall the same app-database service the install uses, with a docker runner for container databases', () => {
    const services = composeServices();
    const uninstallDeps = (services.uninstall as unknown as { deps: { appDatabases?: unknown } }).deps;
    const installDeps = (services.install as unknown as { deps: { appDatabases?: unknown } }).deps;
    const appDatabaseDeps = (services.appDatabases as unknown as { deps: { dockerRunner?: unknown } }).deps;

    expect(uninstallDeps.appDatabases, 'uninstall would leave the database the Play created behind').toBe(services.appDatabases);
    expect(installDeps.appDatabases).toBe(services.appDatabases);
    expect(appDatabaseDeps.dockerRunner, 'a container database would survive its app').toBe(services.dockerRunner);
  });
});

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api) — the same class: the facts of
// the Play's GET /status are composed here, not only in their unit tests.
describe('service composition — the Play desktop status', () => {
  it('builds the metrics history, the host reader and the release manifest reader', () => {
    const { playDesktop } = composeServices();
    expect(typeof playDesktop.metrics.record).toBe('function');
    expect(typeof playDesktop.metrics.summarize).toBe('function');
    expect(typeof playDesktop.host.read).toBe('function');
    expect(typeof playDesktop.releases.updateFor).toBe('function');
  });
});

// play-desktop-vps-bridge (CAP-pdvb-engine, CAP-pdvb-do-play-channel,
// RULE-pdvb-22) — on a VPS of the Play the composition mounts the Docker
// engine, its reconciler, the operation store and the "Do Play" channel, and
// the panel's installs take the same VPS lock as a publication.
describe('service composition — the Docker engine of a VPS of the Play', () => {
  function composeDocker(prisma = {} as PrismaClient) {
    const stateDir = mkdtempSync(join(tmpdir(), 'play-state-'));
    const services = buildServices({
      prisma,
      pm2Client: {} as unknown as Pm2ClientLike,
      installRoot: '/opt/aioson/play-online',
      downloader: noopDownloader,
      extractor: noopExtractor,
      runtimeEngine: 'docker',
      playStateDir: stateDir,
    });
    return { services, stateDir };
  }

  it('mounts the engine, the reconciler, the operations, the channel and the apps view', () => {
    const docker = composeDocker().services.playDesktop.docker;
    expect(docker).not.toBeNull();
    expect(typeof docker!.channel.publish).toBe('function');
    expect(typeof docker!.channel.precheck).toBe('function');
    expect(typeof docker!.apps.list).toBe('function');
    expect(typeof docker!.servicesView.read).toBe('function');
    expect(typeof docker!.reconciler.watch).toBe('function');
    expect(typeof docker!.operations.begin).toBe('function');
  });

  it('AC-pdvb-37 with the proxy, the platform addresses and the domains are mounted', () => {
    const services = buildServices({
      prisma: {} as unknown as PrismaClient,
      pm2Client: {} as unknown as Pm2ClientLike,
      installRoot: '/opt/aioson/play-online',
      downloader: noopDownloader,
      extractor: noopExtractor,
      runtimeEngine: 'docker',
      playStateDir: mkdtempSync(join(tmpdir(), 'play-state-')),
      caddyAdmin: {} as never,
      playDatabaseUrl: 'mysql://aioson:x@127.0.0.1:3306/aioson_play_online',
    });
    const docker = services.playDesktop.docker!;
    expect(typeof docker.platformAddresses?.set).toBe('function');
    expect(typeof docker.platformAddresses?.clear).toBe('function');
    expect(typeof docker.domains?.set).toBe('function');
  });

  it('without the proxy there are no platform addresses to put', () => {
    expect(composeDocker().services.playDesktop.docker!.platformAddresses).toBeNull();
  });

  it('the PM2 mode mounts none of it', () => {
    const services = composeServices();
    expect(services.playDesktop.docker).toBeNull();
    expect(Object.prototype.hasOwnProperty.call(services.restart, 'restart')).toBe(false);
  });

  it('AC-pdvb-34 the panel actions of the lifecycle are routed for the apps "Do Play"', () => {
    const { services } = composeDocker();
    for (const name of ['start', 'stop', 'restart']) expect(Object.prototype.hasOwnProperty.call(services.restart, name), name).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(services.pm2, 'applyEnv')).toBe(true);
  });

  it('AC-pdvb-25 an install started in the panel during a publication is operation_busy', async () => {
    const { services } = composeDocker({ app: { findUnique: async () => null } } as never);
    const operations = services.playDesktop.docker!.operations;
    const publication = await operations.begin({ kind: 'publish', steps: [{ id: 'receive', name: 'receive' }] });
    await expect(services.install.install({ manifest: {}, actorUserId: 'u' } as never)).rejects.toBeInstanceOf(OperationBusyError);
    await expect(services.uninstall.uninstall({ slug: 'loja', actorUserId: 'u' } as never)).rejects.toBeInstanceOf(OperationBusyError);
    await operations.succeed(publication.id);
    expect(await operations.running()).toBeNull();
  });
});

// play-desktop-vps-bridge (F13, AC-pdvb-34) — a VPS of the Play runs no PM2
// broker: composing it there made every panel call that asks it for a lease
// (the saved variables of an app) fail with "app runtime: unavailable".
describe('service composition — the PM2 broker only where PM2 runs the apps', () => {
  const runtime = new AppRuntimeClient({ root: '/opt/aioson/play-online', resolveApp: async () => null });

  it('the PM2 mode composes the broker, its script runner, env writer and extractor', () => {
    const options = isolatedRuntimeOptions({ runtimeEngine: 'pm2' }, runtime);
    expect(options.runtime).toBe(runtime);
    expect(Object.keys(options).sort()).toEqual(['envWriter', 'extractor', 'runtime', 'scripts']);
  });

  it('AC-pdvb-34 the docker mode composes none of it', () => {
    expect(isolatedRuntimeOptions({ runtimeEngine: 'docker' }, runtime)).toEqual({});
  });
});
