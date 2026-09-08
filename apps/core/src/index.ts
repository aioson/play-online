// AIOSON Play Online — core public surface (consumed by tests, panel, and
// the CLI bootstrap). The `play-online` binary entry lives at src/cli/index.ts.

export * from './api/index.js';
export * from './lifecycle/index.js';
export * from './pm2-wrapper/index.js';
export * from './port-allocator/index.js';
export * from './audit/index.js';
export * from './ssh/index.js';
export * from './docker/index.js';
export * from './projects/index.js';
export * from './services/index.js';

// play-online-cloud Phase 4 (CAP-cloud-hosting-provision) — the hosting mode
// drives the same edge Caddy through the same admin client the panel uses, so
// `apps/hosting` needs `HttpCaddyAdminClient` and `buildDockerReverseProxyRoute`
// from outside this package. Exported as a namespace, not flattened: the caddy
// module carries generic names (`CertStatus`, `buildRouteId`) that would collide
// with the flat re-exports above the day another module grows a sibling.
export * as caddy from './caddy/index.js';

export const VERSION = '0.0.0';
