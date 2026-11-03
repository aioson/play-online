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
import {
  LlmConnectionService,
  PrismaLlmConnectionStore,
  isAdminSurfaceEnabled,
} from '../llm/connections.js';
import { AiGateway, HttpProviderClient, PrismaAiAccessPolicy, hostedCredentialSeal } from '../llm/gateway.js';
import {
  BillingEventConsumer,
  HttpBillingFeed,
  PrismaBillingCursorStore,
} from '../llm/billing-events.js';
import { OwnershipRevalidator, PrismaRevalidationStore } from '../llm/ownership-revalidator.js';
import { AiRateLimiter } from '../llm/rate-limiter.js';
import { AiUsageDirectory } from '../llm/usage-directory.js';
import { UsageLedger } from '../llm/usage-ledger.js';
import { PrismaLedgerStore } from '../llm/usage-ledger-prisma.js';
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

  // play-online-service Phase 3 (CAP-04) - a oferta de IA do operador.
  // O armazenamento e o Prisma do diretorio: as tabelas da oferta central
  // moram no mesmo banco do hosting, que ja e o banco do operador e nunca o de
  // um cliente. O gateway recebe a mesma chave de API como raiz de assinatura,
  // e nenhuma instancia a ve - so a credencial derivada dela.
  const connections = new LlmConnectionService({ store: new PrismaLlmConnectionStore(prisma) });
  // gateway-ia-central Phase 1 (RULE-gic-04): o gateway recebe o proprio
  // ledger e segura uma unidade para toda geracao que concede, com ou sem a
  // reserva do app. A reserva do app continua valendo - ela so deixa de ser a
  // unica coisa entre o app e a IA sem fim.
  const ledger = new UsageLedger({ store: new PrismaLedgerStore(prisma) });
  const servedApps = new Set(config.ai.servedApps);
  if (servedApps.size === 0) {
    // Nao e erro: um operador que nao vende IA sobe sem lista. Mas um que vende
    // e esqueceu a variavel veria todo app recusado sem saber por que.
    logger.warn(
      'HOSTING_AI_SERVED_APPS esta vazio: nenhum app recebe credencial nem e atendido pelo gateway de IA. ' +
        'Liste os apps que este operador serve, por exemplo HOSTING_AI_SERVED_APPS=atendimento-pwa.',
    );
  }
  const limiter = new AiRateLimiter({
    pairPerMinute: config.ai.pairRatePerMinute,
    ipPerMinute: config.ai.ipRatePerMinute,
    issuePerHour: config.ai.issueRatePerHour,
  });
  const gateway = new AiGateway({
    seal: hostedCredentialSeal(config.apiKey),
    connections,
    provider: new HttpProviderClient(),
    policy: new PrismaAiAccessPolicy(prisma, { servedApps }),
    usage: ledger,
    limiter,
    logger: { warn: (message) => logger.warn(message) },
  });

  const fastify = await startHostingApi({
    apiKey: config.apiKey,
    baseDomain: config.baseDomain,
    publicAiHostname: config.ai.publicHostname,
    provisioner,
    directory,
    edge,
    version: createTenantVersionLookup({ docker, probe }),
    ai: {
      gateway,
      connections,
      registry: prisma,
      adminSurface: isAdminSurfaceEnabled(process.env),
      ledger,
      servedApps,
      usageDirectory: new AiUsageDirectory({ prisma, ledger, servedApps }),
    },
  });

  // Os jobs com a credencial do operador no aioson.com: o feed de concessoes e
  // a revalidacao da posse das instalacoes de VPS. Sem a credencial nao ha o
  // que sincronizar, e a ausencia nao e erro: uma instalacao que nao vende IA
  // simplesmente nao liga os dois.
  const operatorBearer = process.env.AIOSON_COM_OPERATOR_BEARER?.trim();
  const stopOperatorJobs = operatorBearer
    ? startOperatorJobs({ config, prisma, ledger, bearer: operatorBearer, log: fastify.log })
    : () => undefined;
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
        reattached: report.reattached,
        publicAiPublished: report.publicAiPublished,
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
    stopOperatorJobs();
    await fastify.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.once('SIGINT', () => void close('SIGINT'));
  process.once('SIGTERM', () => void close('SIGTERM'));
}

interface OperatorJobsInput {
  config: HostingConfig;
  prisma: PrismaClient;
  ledger: UsageLedger;
  bearer: string;
  log: { info(object: object, message: string): void; warn(message: string): void; error(object: object, message: string): void };
}

/** Liga o feed de concessoes e a revalidacao da posse; devolve o que os desliga. */
function startOperatorJobs(input: OperatorJobsInput): () => void {
  const stopBilling = startBillingSync(input);
  // gateway-ia-central (RULE-gic-13): credenciais de VPS cuja instalacao foi
  // removida ou mudou de dono no aioson.com caem na passada seguinte.
  const aiosonCom = new HttpAiosonComClient({ baseURL: input.config.aiosonComUrl });
  const revalidator = new OwnershipRevalidator({
    store: new PrismaRevalidationStore(input.prisma),
    check: { revalidate: (items) => aiosonCom.revalidateInstallations(input.bearer, items) },
    intervalMinutes: input.config.ai.revalidateMinutes,
    logger: {
      info: (message) => input.log.info({}, message),
      warn: (message) => input.log.warn(message),
    },
  });
  revalidator.start();
  return () => {
    stopBilling();
    revalidator.stop();
  };
}

function startBillingSync(input: OperatorJobsInput): () => void {
  const consumer = new BillingEventConsumer({
    ledger: input.ledger,
    feed: new HttpBillingFeed({ baseUrl: input.config.aiosonComUrl, bearer: input.bearer }),
    cursors: new PrismaBillingCursorStore(input.prisma),
    logger: { warn: (message) => input.log.warn(message) },
  });
  const sync = async () => {
    try {
      const report = await consumer.syncOnce();
      if (report.applied > 0 || report.invalid > 0) {
        input.log.info(
          { applied: report.applied, skipped: report.skipped, invalid: report.invalid },
          'billing sync finished',
        );
      }
    } catch (error) {
      // Falha de sincronizacao nao credita antecipadamente: a proxima
      // passada reprocessa a mesma pagina.
      input.log.error({ err: error }, 'billing sync failed');
    }
  };
  void sync();
  const timer = setInterval(() => void sync(), 60_000);
  timer.unref();
  return () => clearInterval(timer);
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
