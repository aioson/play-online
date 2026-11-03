import type { z } from 'zod';
import type { manifestV1Schema, manifestV2Schema, manifestV21Schema } from './schema-v2.js';

export type ManifestV1 = z.infer<typeof manifestV1Schema>;
export type ManifestV2 = z.infer<typeof manifestV2Schema>;
export type ManifestV21 = z.infer<typeof manifestV21Schema>;
export type Manifest = ManifestV1 | ManifestV2 | ManifestV21;

export type ManifestSchemaVersion = '1.0' | '2.0' | '2.1';

export type ManifestTarget = 'desktop' | 'vps';

export type {
  BackgroundDeclarations,
  DeclarationField,
  QueueConsumer,
  QueueDeclaration,
  ScheduleDeclaration,
  WorkerDeclaration,
} from './background-declarations.js';
