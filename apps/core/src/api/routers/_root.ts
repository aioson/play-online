import { router } from '../trpc.js';
import { appsRouter } from './apps.js';
import { auditRouter } from './audit.js';
import { installationsRouter } from './installations.js';

// Phase 1 slice 8: apps + installations + audit. Phase 2 will add proxy +
// certs routers; later slices add ports + runtimes once explicit panel
// requirements appear.
export const appRouter = router({
  apps: appsRouter,
  installations: installationsRouter,
  audit: auditRouter,
});

export type AppRouter = typeof appRouter;
