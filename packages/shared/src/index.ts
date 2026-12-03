// AIOSON Play Online — shared types and schemas.
//
// Populated as phases advance:
//   - Phase 1 (current): minimal — app status / audit action literal unions
//     mirror the Prisma enums so consumers outside core can refer to them
//     without pulling @prisma/client.
//   - Phase 3: panel imports `AppRouter` directly from `apps/core/src/api`
//     (workspace alias). Re-exporting it through this package would create
//     a circular dep risk since core already lives upstream.
//   - Phase 5: manifest v2 Zod schemas + cross-field validators move here so
//     both core (server-side parse) and aioson.com (marketplace catalog) can
//     share validation.

export const APP_STATUSES = [
  'installing',
  'running',
  'stopped',
  'error',
  'uninstalling',
] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

export const AUDIT_ACTIONS = [
  'install',
  'uninstall',
  'start',
  'stop',
  'restart',
  'update',
  'env_change',
  'status_change',
  'crash_loop_triggered',
  'docker_runtime_enable',
  'docker_runtime_check',
  'paas_project_create',
  'paas_service_create',
  'paas_database_create',
  'paas_database_destructive_action',
  'paas_database_backup',
  'paas_deployment_create',
  'paas_webhook_deploy',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_RESULTS = ['success', 'partial', 'fail'] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];

export const PORT_KINDS = ['marketplace'] as const;
export type PortKind = (typeof PORT_KINDS)[number];

export const CRASH_STATES = ['ok', 'crash_loop', 'stopped'] as const;
export type CrashState = (typeof CRASH_STATES)[number];

// Phase 5 — manifest v2.0 schemas + validator.
export {
  manifestV1Schema,
  manifestV2Schema,
  validateManifest,
  canInstallOnVps,
  detectSchemaVersion,
  type ValidationResult,
  type Manifest,
  type ManifestV1,
  type ManifestV2,
  type ManifestSchemaVersion,
  type ManifestTarget,
} from './manifest/index.js';

// Portal widget contract — apps expose GET /api/aioson-play/widget
export {
  widgetMetricSchema,
  widgetQuickActionSchema,
  widgetDataSchema,
  type WidgetMetric,
  type WidgetQuickAction,
  type WidgetData,
} from './widget.js';

export * from './paas/index.js';

// play-vivo — schedule expressions for the background engine (cron / every / IANA zone).
export * from './background/cron.js';

// play-desktop-vps-bridge — the contract with the Play desktop (manifest, mark, status, tunnel API).
export * from './play-contract/index.js';
export { appDataPathSchema } from './manifest/schema-v2.js';
export type * from './docker-services.js';
