import { router } from '../trpc.js';
import { installWizardRouter } from '../../install-wizard/wizard-router.js';
import { appsRouter } from './apps.js';
import { auditRouter } from './audit.js';
import { authServiceRouter } from './auth-service.js';
import { certsRouter } from './certs.js';
import { deployRouter } from './deploy.js';
import { deploymentsRouter } from './deployments.js';
import { databasesRouter } from './databases.js';
import { domainsRouter } from './domains.js';
import { installationsRouter } from './installations.js';
import { projectsRouter } from './projects.js';
import { proxyRouter } from './proxy.js';
import { runtimesRouter } from './runtimes.js';
import { servicesRouter } from './services.js';

// Phase 1 slice 8: apps + installations + audit.
// Phase 2 slice 20: proxy + certs.
// Phase 4 slice 49: installWizard.
// Phase 8: deploy (GitHub deploy flow).
// auth-servico-embarcado Phase 1: authService (bundled Auth as a platform
// service — CAP-ase-services-surface, CAP-ase-service-restart).
export const appRouter = router({
  apps: appsRouter,
  installations: installationsRouter,
  audit: auditRouter,
  authService: authServiceRouter,
  proxy: proxyRouter,
  certs: certsRouter,
  installWizard: installWizardRouter,
  deploy: deployRouter,
  deployments: deploymentsRouter,
  databases: databasesRouter,
  domains: domainsRouter,
  runtimes: runtimesRouter,
  projects: projectsRouter,
  services: servicesRouter,
});

export type AppRouter = typeof appRouter;
