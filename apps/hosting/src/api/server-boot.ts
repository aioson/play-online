// AIOSON Play Online — boot of the hosting mode (CAP-cloud-hosting-provision).
// play-online-cloud Phase 4 (AC-cloud-09, AC-cloud-11, AC-cloud-12, AC-cloud-15).
//
// The composition root, and the only file in `apps/hosting` that reaches for a
// real socket: it turns one operator's environment into the directory, the
// Docker client, the edge admin client and the aioson.com client, hands them to
// the provisioner and the reconciler, and starts the API on
// `0.0.0.0:5191` (`docker/hosting/docker-compose.yml`).
//
// Two boot-time promises worth stating, because both are load-bearing:
//
//   - **A bad configuration dies here, loudly and by variable name.**
//     `loadHostingConfig` throws `HostingConfigError` with one issue per
//     offending variable; this file prints them and exits non-zero, so an
//     operator reads `HOSTING_BASE_DOMAIN: must be a hostname such as …`
//     instead of watching a container restart-loop (AC-cloud-12).
//   - **The reconciler runs one pass before the interval starts.** The hosting
//     mode is not in anybody's serving path (RULE-cloud-07): while it was down,
//     containers may have gone and the edge may have restarted empty. That first
//     pass is what puts the routes back and marks a Play whose container
//     disappeared as `failed` instead of leaving an address that answers nothing.
//
// The tenant directory's Prisma client is generated into a workspace-local path
// (see `prisma/schema.prisma`), so it is imported by relative path — the
// `.prisma/hosting-client` specifier only resolves under CommonJS, and this
// package is ESM. `pnpm --filter @aioson-play-online/hosting prisma:generate`
// creates it; the release image runs that before `pnpm build`.

import { DockerClient, caddy } from '@aioson-play-online/core';

import { PrismaClient } from '../../node_modules/.prisma/hosting-client/index.js';
import { HttpAiosonComClient } from '../aioson-com-client.js';
import {
  HostingConfigError,
  loadHostingConfig,
  loadHostingConfigFromFile,
  type HostingConfig,
} from '../config.js';
import { EdgeRouter } from '../edge/routes.js';
import { HttpTenantProbe, TenantProvisioner, type HostingLogger } from '../provisioner.js';
import { TenantReconciler } from '../reconciler.js';
import { PrismaTenantDirectory } from '../tenant-directory.js';
import { createTenantVersionLookup, startHostingApi } from './server.js';

/** Caddy server name in `docker/hosting/edge.json`. Routes are published to it. */
const EDGE_SERVER_NAME = 'srv0';

/**
 * The Docker CLI the hosting mode drives the daemon with.
 *
 * The release image carries the product, not a Docker client — it has no reason
 * to, since a self-hosted instance never creates sibling containers. The compose
 * file copies a static `docker` binary into a shared volume and points this
 * variable at it, which is also the escape hatch for an operator who mounts
 * their own.
 */
function dockerBinary(): string {
  const configured = process.env.HOSTING_DOCKER_BIN?.trim();
  return configured && configured.length > 0 ? configured : 'docker';
}

function readConfig(): HostingConfig {
  const envFile = process.env.HOSTING_ENV_FILE?.trim();
  return envFile ? loadHostingConfigFromFile(envFile) : loadHostingConfig(process.env);
}

/** `pino` is already under the Fastify instance; the services log through this. */
function makeLogger(): HostingLogger {
  return {
    info: (message) => console.log(`[hosting] ${message}`),
    warn: (message) => console.warn(`[hosting] ${message}`),
    error: (message) => console.error(`[hosting] ${message}`),
  };
}

async function main(): Promise<void> {
  const config = readConfig();
  const logger = makeLogger();

  const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  const directory = new PrismaTenantDirectory(prisma);

  const docker = new DockerClient(dockerBinary());
  const probe = new HttpTenantProbe();
  const edge = new EdgeRouter({
    admin: new caddy.HttpCaddyAdminClient({
      baseURL: config.edgeAdminUrl,
      defaultServer: EDGE_SERVER_NAME,
    }),
    baseDomain: config.baseDomain,
    server: EDGE_SERVER_NAME,
  });

  const provisioner = new TenantProvisioner({
    config,
    directory,
    docker,
    edge,
    aiosonCom: new HttpAiosonComClient({ baseURL: config.aiosonComUrl }),
    probe,
    logger,
  });

  const reconciler = new TenantReconciler({ config, directory, docker, edge, probe, logger });

  const fastify = await startHostingApi({
    apiKey: config.apiKey,
    baseDomain: config.baseDomain,
    provisioner,
    directory,
    edge,
    version: createTenantVersionLookup({ docker, probe }),
  });
  fastify.log.info(
    { baseDomain: config.baseDomain, releaseImage: config.releaseImage },
    'hosting API listening',
  );

  // Before the interval, and never fatal: an operator's first boot has an empty
  // directory, and a daemon that is not up yet must not cost them the API.
  try {
    const report = await reconciler.reconcileOnce();
    fastify.log.info(
      {
        checked: report.checked,
        missing: report.missing,
        orphans: report.orphans,
        routesPublished: report.routesPublished,
      },
      'boot reconciliation finished',
    );
  } catch (error) {
    fastify.log.error({ err: error }, 'boot reconciliation failed');
  }
  reconciler.start();

  let closing = false;
  const close = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    fastify.log.info({ signal }, 'shutting down the hosting API');
    reconciler.stop();
    await fastify.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.once('SIGINT', () => void close('SIGINT'));
  process.once('SIGTERM', () => void close('SIGTERM'));
}

main().catch((error: unknown) => {
  if (error instanceof HostingConfigError) {
    // The operator's own mistake, printed as the list of variables to fix
    // (AC-cloud-12). No stack trace: none of it would help.
    console.error(error.message);
    process.exit(2);
  }
  console.error('[hosting] fatal:', error);
  process.exit(1);
});
