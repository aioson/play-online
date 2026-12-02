import { z } from 'zod';
import {
  queueDeclarationSchema,
  scheduleDeclarationSchema,
  workerDeclarationSchema,
} from './background-declarations.js';

const slugPattern = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;

export const appDataPathSchema = z.string().max(240).transform((path) =>
  path.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''),
).refine((path) => path.split('/').every((part) =>
  /^[A-Za-z0-9_.-]+$/.test(part) && part !== '.' && part !== '..',
), 'data paths must be relative paths inside the app');

export const manifestV1Schema = z
  .object({
    slug: z.string().min(2).max(64).regex(slugPattern, 'slug must be kebab-case lowercase'),
    version: z.string().min(1),
    name: z.string().min(1).max(128),
    manifest_schema_version: z.literal('1.0').optional().default('1.0'),
  })
  .passthrough();

export const manifestV2Schema = z
  .object({
    slug: z.string().min(2).max(64).regex(slugPattern, 'slug must be kebab-case lowercase'),
    version: z.string().min(1),
    name: z.string().min(1).max(128),
    manifest_schema_version: z.literal('2.0'),
    targets: z
      .array(z.enum(['desktop', 'vps']))
      .min(1)
      .default(['desktop']),
    vps_partial: z.boolean().default(false),
    vps_partial_notes: z.string().max(1000).optional(),
    supports_subpath: z.boolean().default(false),
    requires_auth_embedded: z.boolean().default(false),
    disable_hsts: z.boolean().default(false),
    processes: z.number().int().min(1).default(1),
    requires_services: z.array(z.string()).default([]),
    data_dirs: z.array(appDataPathSchema).max(32).optional(),
  })
  .passthrough();

// play-vivo (D-eco-4): "2.1" is "2.0" plus the optional background declarations.
export const manifestV21Schema = manifestV2Schema.extend({
  manifest_schema_version: z.literal('2.1'),
  schedules: z.array(scheduleDeclarationSchema).optional(),
  workers: z.array(workerDeclarationSchema).optional(),
  queues: z.array(queueDeclarationSchema).optional(),
});
