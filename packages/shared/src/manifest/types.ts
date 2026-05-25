import type { z } from 'zod';
import type { manifestV1Schema, manifestV2Schema } from './schema-v2.js';

export type ManifestV1 = z.infer<typeof manifestV1Schema>;
export type ManifestV2 = z.infer<typeof manifestV2Schema>;
export type Manifest = ManifestV1 | ManifestV2;

export type ManifestSchemaVersion = '1.0' | '2.0';

export type ManifestTarget = 'desktop' | 'vps';
