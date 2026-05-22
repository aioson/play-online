import { PrismaClient } from '@prisma/client';

import { buildServices, type AppServices } from '../api/services.js';
import { createPm2Client } from '../pm2-wrapper/client.js';
import type { CliConfig } from './config.js';
import { LocalSourceDownloader } from './runners/local-source-downloader.js';
import { TarExtractor } from './runners/tar-extractor.js';

// Builds the production services bundle for the CLI: real Prisma + real PM2
// daemon + local-source Downloader (Phase 5 will add HTTPS marketplace) +
// tar-based Extractor.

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

  const services = buildServices({
    prisma,
    pm2Client: pm2,
    installRoot: config.installRoot,
    downloader: new LocalSourceDownloader(),
    extractor: new TarExtractor(),
  });

  return {
    services,
    async shutdown() {
      pm2.disconnect();
      await prisma.$disconnect();
    },
  };
}
