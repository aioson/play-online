export { manifestV1Schema, manifestV2Schema } from './schema-v2.js';
export {
  validateManifest,
  canInstallOnVps,
  detectSchemaVersion,
  type ValidationResult,
  type ValidationSuccess,
  type ValidationFailure,
} from './validator.js';
export type {
  Manifest,
  ManifestV1,
  ManifestV2,
  ManifestSchemaVersion,
  ManifestTarget,
} from './types.js';
