import { router } from '../trpc.js';
import { appsRouter } from './apps.js';
import { auditRouter } from './audit.js';
import { certsRouter } from './certs.js';
import { installationsRouter } from './installations.js';
import { proxyRouter } from './proxy.js';

// Phase 1 slice 8: apps + installations + audit.
// Phase 2 slice 20: proxy + certs (gated by Caddy wiring — requireCaddy()
// inside each router returns PRECONDITION_FAILED when CADDY_ADMIN_URL is
// empty so panel can degrade gracefully).
// Later slices add ports + runtimes when explicit panel requirements appear.
export const appRouter = router({
  apps: appsRouter,
  installations: installationsRouter,
  audit: auditRouter,
  proxy: proxyRouter,
  certs: certsRouter,
});

export type AppRouter = typeof appRouter;
