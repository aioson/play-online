import { PrismaClient } from '@prisma/client';

import { buildServices, type AppServices, type BuildServicesOptions } from '../api/services.js';
import { HttpCaddyAdminClient } from '../caddy/index.js';
import { createPm2Client } from '../pm2-wrapper/client.js';
import type { CliConfig } from './config.js';
import { LocalSourceDownloader } from './runners/local-source-downloader.js';
import { TarExtractor } from './runners/tar-extractor.js';

// Builds the production services bundle for the CLI: real Prisma + real PM2
// daemon + local-source Downloader (Phase 5 will add HTTPS marketplace) +
// tar-based Extractor + (Phase 2) Caddy admin client.

export interface CliServicesHandle {
  services: AppServices;
  /** Close DB connections and PM2 IPC before process exit. */
  shutdown(): Promise<void>;
}

export async function buildCliServices(config: CliConfig): Promise<CliServicesHandle> {
  const prisma = new PrismaClient({
    datasourceUrl: config.databaseUrl,
  });
  const pm2 = await createPm2Client();

  const buildOpts: BuildServicesOptions = {
    prisma,
    pm2Client: pm2,
    installRoot: config.installRoot,
    downloader: new LocalSourceDownloader(),
    extractor: new TarExtractor(),
  };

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

  const services = buildServices(buildOpts);

  return {
    services,
    async shutdown() {
      pm2.disconnect();
      await prisma.$disconnect();
    },
  };
}
