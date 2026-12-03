import { router } from '../trpc.js';
import { installWizardRouter } from '../../install-wizard/wizard-router.js';
import { appAccessRouter } from './app-access.js';
import { appDatabasesRouter } from './app-databases.js';
import { appRedisRouter } from './app-redis.js';
import { redisWorkbenchRouter } from './redis-workbench.js';
import { appQueuesRouter } from './app-queues.js';
import { appSchedulesRouter } from './app-schedules.js';
import { appWorkersRouter } from './app-workers.js';
import { appsRouter } from './apps.js';
import { auditRouter } from './audit.js';
import { authServiceRouter } from './auth-service.js';
import { backgroundRouter } from './background.js';
import { backgroundRunsRouter } from './background-runs.js';
import { certsRouter } from './certs.js';
import { deployRouter } from './deploy.js';
import { repositoryInstallRouter } from './repository-install.js';
import { deploymentsRouter } from './deployments.js';
import { databasesRouter } from './databases.js';
import { domainsRouter } from './domains.js';
import { installationsRouter } from './installations.js';
import { projectsRouter } from './projects.js';
import { proxyRouter } from './proxy.js';
import { runtimesRouter } from './runtimes.js';
import { servicesRouter } from './services.js';
import { appContainerDatabasesRouter } from './app-container-databases.js';
import { sqlWorkbenchRouter } from './sql-workbench.js';
import { serverViewRouter } from './server-view.js';
import { dbServersRouter } from './db-servers.js';
import { playDesktopRouter } from './play-desktop.js';
import { platformAddressesRouter } from './platform-addresses.js';
import { dockerServicesRouter } from './docker-services.js';

// Phase 1 slice 8: apps + installations + audit.
// Phase 2 slice 20: proxy + certs.
// Phase 4 slice 49: installWizard.
// Phase 8: deploy (GitHub deploy flow).
// auth-servico-embarcado Phase 1: authService (bundled Auth as a platform
// service — CAP-ase-services-surface, CAP-ase-service-restart).
// play-online-service Phase 1: appAccess — rota aditiva de integração. É a
// única do router que não se autentica pelo X-Internal-Auth: ela é chamada por
// um app instalado, que não recebe o segredo do painel (CAP-01, IF-01).
export const appRouter = router({
  apps: appsRouter,
  appAccess: appAccessRouter,
  // banco-do-app (CAP-bda-settings): the card "Banco do app" on the app page.
  appDatabases: appDatabasesRouter,
  // bancos-gerenciados (CAP-bgr-card-app): the card "Redis do app".
  appRedis: appRedisRouter,
  redisWorkbench: redisWorkbenchRouter,
  installations: installationsRouter,
  audit: auditRouter,
  authService: authServiceRouter,
  proxy: proxyRouter,
  certs: certsRouter,
  installWizard: installWizardRouter,
  deploy: deployRouter,
  // SF-canal-repositorio-07, -11: what the panel's Repository install asks of the core.
  repositoryInstall: repositoryInstallRouter,
  deployments: deploymentsRouter,
  databases: databasesRouter,
  domains: domainsRouter,
  runtimes: runtimesRouter,
  projects: projectsRouter,
  services: servicesRouter,
  // play-vivo (CAP-pv-heartbeat, CAP-pv-system-tasks): Marca-passo and the
  // Play's system tasks.
  background: backgroundRouter,
  // play-vivo (CAP-pv-runs-screen, CAP-pv-attention): the Runs screen.
  backgroundRuns: backgroundRunsRouter,
  // play-vivo (CAP-pv-app-schedules, CAP-pv-app-limits): an app's declared
  // schedules and its background limits.
  appSchedules: appSchedulesRouter,
  appWorkers: appWorkersRouter,
  // play-vivo (CAP-pv-app-queues): an app's declared queues.
  appQueues: appQueuesRouter,
  // bancos-gerenciados (CAP-bgr-bancada-sql): Dados › Bancada.
  sqlWorkbench: sqlWorkbenchRouter,
  appContainerDatabases: appContainerDatabasesRouter,
  // bancos-gerenciados (CAP-bgr-visao-servidor): Dados › Visão do servidor.
  serverView: serverViewRouter,
  // bancos-gerenciados (CAP-bgr-servidores): the database servers of Serviços.
  dbServers: dbServersRouter,
  // play-desktop-vps-bridge (CAP-pdvb-tunnel-api): what the Play API asks of the core.
  playDesktop: playDesktopRouter,
  platformAddresses: platformAddressesRouter,
  dockerServices: dockerServicesRouter,
});

export type AppRouter = typeof appRouter;
