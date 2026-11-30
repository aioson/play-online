import { PrismaClient } from '@prisma/client';

import { buildServices, type AppServices, type BuildServicesOptions } from '../api/services.js';
import { HttpCaddyAdminClient } from '../caddy/index.js';
import { AppRuntimeClient } from '../app-runtime/client.js';
import { AppRuntimePm2Client } from '../app-runtime/pm2-client.js';
import { IsolatedScriptRunner } from '../app-runtime/script-runner.js';
import { AppEnvironmentStore, IsolatedTarExtractor } from '../app-runtime/environment.js';
import type { CliConfig } from './config.js';
import { LocalSourceDownloader } from './runners/local-source-downloader.js';
import { TarExtractor } from './runners/tar-extractor.js';

// CLI and API share this composition. App execution and filesystem access go
// through the isolated broker; the core never connects to privileged PM2 IPC.

export interface CliServicesHandle {
  services: AppServices;
  /** Close DB connections and PM2 IPC before process exit. */
  shutdown(): Promise<void>;
}

export async function buildCliServices(config: CliConfig): Promise<CliServicesHandle> {
  const prisma = new PrismaClient({
    datasourceUrl: config.databaseUrl,
  });
  const runtime = new AppRuntimeClient({
    root: config.installRoot,
    socketPath: process.env['AIOSON_APP_RUNTIME_SOCKET'],
    resolveApp: async (slug) => {
      const app = await prisma.app.findUnique({ where: { slug }, select: { id: true, slug: true } });
      return app ? { appId: app.id.toString(), slug: app.slug } : null;
    },
  });
  const pm2 = new AppRuntimePm2Client(runtime);

  const services = buildServices({
    ...buildCliServicesOptions(config, { prisma, pm2Client: pm2 }),
    ...isolatedRuntimeOptions(config, runtime),
  });

  return {
    services,
    async shutdown() {
      pm2.disconnect();
      await prisma.$disconnect();
    },
  };
}

/**
 * The PM2 apps' broker (SF-10): every app operation takes its lease and the
 * app's files are written through it. play-desktop-vps-bridge (F13): on a VPS
 * of the Play the apps are containers and no broker runs; the container is
 * the isolation, so none of this is composed there.
 */
export function isolatedRuntimeOptions(config: Pick<CliConfig, 'runtimeEngine'>, runtime: AppRuntimeClient): Partial<BuildServicesOptions> {
  if (config.runtimeEngine === 'docker') return {};
  return {
    runtime,
    scripts: new IsolatedScriptRunner(runtime),
    envWriter: new AppEnvironmentStore(runtime),
    extractor: new IsolatedTarExtractor(runtime),
  };
}

/** The production options for `buildServices`, from the CLI config and its live clients. */
export function buildCliServicesOptions(
  config: CliConfig,
  clients: Pick<BuildServicesOptions, 'prisma' | 'pm2Client'>,
): BuildServicesOptions {
  const buildOpts: BuildServicesOptions = {
    internalApiSecret: config.internalApiSecret,
    prisma: clients.prisma,
    pm2Client: clients.pm2Client,
    installRoot: config.installRoot,
    downloader: new LocalSourceDownloader(),
    extractor: new TarExtractor(),
    // banco-do-app: the server the apps' databases live on, and the one
    // database none of them may touch.
    playDatabaseUrl: config.databaseUrl,
    // play-vivo: the port the apps' schedules and queues call back on
    // (PLAY_BACKGROUND_URL) and the one the port allocator must never hand to
    // an app. loadCliConfig reads it from the merged .env; without this,
    // services.ts fell back to process.env and then 5181, so an override that
    // lived only in .env gave apps the wrong core URL.
    corePort: config.internalApiPort,
    // play-desktop-vps-bridge (CAP-pdvb-engine): the apps' engine of this VPS.
    runtimeEngine: config.runtimeEngine,
  };

  // auth-servico-embarcado Phase 1: both URLs come from the `.env` that
  // `backfill_auth_env` writes and systemd hands to this process —
  // AIOSON_AUTH_URL is the public face (`https://auth.<domain>`) and
  // AIOSON_AUTH_INTERNAL_URL the loopback the monitor probes. Hosts installed
  // before that backfill only have the first one; the monitor falls back to the
  // installer's default port rather than reporting a service that never answers.
  const authPublicUrl = process.env['AIOSON_AUTH_URL'];
  const authInternalUrl = process.env['AIOSON_AUTH_INTERNAL_URL'];
  if (authPublicUrl) buildOpts.authPublicUrl = authPublicUrl;
  if (authInternalUrl) buildOpts.authInternalUrl = authInternalUrl;
  // QA-ASE-401 correction: the restart goes through the socket unit the
  // installer enables (`aioson-auth-restart.socket`), never through `sudo` —
  // this unit runs under NoNewPrivileges=true (RULE-ase-14). The path is
  // backfilled into the .env; absent, the installer's default applies.
  const authRestartSocket = process.env['AIOSON_AUTH_RESTART_SOCKET'];
  if (authRestartSocket) buildOpts.authRestartSocketPath = authRestartSocket;

  // Phase 2: wire Caddy unless explicitly disabled via empty URL — operators
  // running pre-Phase-2 hosts can set CADDY_ADMIN_URL="" to keep the CLI
  // usable without Caddy installed.
  if (config.caddyAdminUrl.length > 0) {
    buildOpts.caddyAdmin = new HttpCaddyAdminClient({
      baseURL: config.caddyAdminUrl,
    });
    // C-02 slice 26: CADDY_STATE_DIR makes CertWatcher + probe executor
    // read cert metadata from Caddy's persisted state instead of the
    // admin endpoint (which returns config-shape, not live state).
    if (config.caddyStateDir.length > 0) {
      buildOpts.caddyStateDir = config.caddyStateDir;
    }
  }

  return buildOpts;
}
