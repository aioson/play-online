import { router } from '../trpc.js';
import { installWizardRouter } from '../../install-wizard/wizard-router.js';
import { appsRouter } from './apps.js';
import { auditRouter } from './audit.js';
import { certsRouter } from './certs.js';
import { installationsRouter } from './installations.js';
import { proxyRouter } from './proxy.js';

// Phase 1 slice 8: apps + installations + audit.
// Phase 2 slice 20: proxy + certs.
// Phase 4 slice 49: installWizard.
export const appRouter = router({
  apps: appsRouter,
  installations: installationsRouter,
  audit: auditRouter,
  proxy: proxyRouter,
  certs: certsRouter,
  installWizard: installWizardRouter,
});

export type AppRouter = typeof appRouter;
