import { z } from 'zod';

import { ImageLock } from '../docker/image-lock.js';
import { dataPath } from '../docker/data-volumes.js';
import { detectRedisRequirement, isRedisVariable } from '../app-redis/redis-requirement.js';
import { parseEnvExample } from '../install-wizard/env-example-parser.js';
import { envExampleKeys, normalizeDriver, readAppConfig, readPrismaProvider, sqlitePathOf } from './app-config.js';

// play-desktop-vps-bridge (CAP-pdvb-do-play-channel, AC-pdvb-30, BR-pdvb-08,
// BR-pdvb-09, BR-pdvb-16, BR-pdvb-24, contract changes 2, 3 and 14) — what a
// project needs on this VPS, said before the publication. The Play hands the
// project's manifest, `app-config.yaml`, Prisma schema and `.env.example`, and
// the databases and Redis linked to it; on the first publication the VPS has
// nothing of the app yet to read. Each item says what (`kind`, `name`), who
// asked for it (`source`) and what the VPS will do (`state`).
//
// One database per app (RULE-bda-02). An app that supports more than one gets
// the first of: what Prisma declares, what the Play linked, the first of
// `supported_drivers`. An engine the VPS does not run is `unsupported`, and the
// publication is refused with `needs_unsupported`.

export const NEED_KINDS = ['postgresql', 'mysql', 'redis', 'sqlite', 'folder', 'env', 'auth_address'] as const;
export const NEED_SOURCES = ['prisma', 'env_example', 'app_config', 'play_binding', 'manifest'] as const;
export const NEED_STATES = ['will_create', 'exists', 'missing', 'unsupported'] as const;

export type NeedKind = (typeof NEED_KINDS)[number];
export type NeedSource = (typeof NEED_SOURCES)[number];
export type NeedState = (typeof NEED_STATES)[number];

export interface NeedItem {
  kind: NeedKind | string;
  name: string;
  source: NeedSource;
  state: NeedState;
  /** The engine version the VPS runs, for a database or Redis. */
  version?: string;
}

const MAX_FILE = 512 * 1024;

/** The body the Play sends to the precheck (contract change 14). */
export const precheckInputSchema = z.object({
  project_key: z.string().max(80),
  files: z
    .object({
      manifest: z.string().max(MAX_FILE).nullish(),
      app_config: z.string().max(MAX_FILE).nullish(),
      prisma_schema: z.string().max(MAX_FILE).nullish(),
      env_example: z.string().max(MAX_FILE).nullish(),
    })
    .default({}),
  links: z
    .array(z.object({ kind: z.string().max(32), version: z.string().max(32).nullish() }))
    .max(10)
    .default([]),
});
export type PrecheckInput = z.infer<typeof precheckInputSchema>;

/** What the VPS already has of the app (a publication after the first). */
export interface ExistingApp {
  slug: string;
  database: { engine: 'postgresql' | 'mysql'; name: string } | null;
  redis: boolean;
  /** The variables the app has now (set by an earlier publication or in the panel). */
  envKeys: string[];
}

export interface PlannedDatabase {
  engine: 'postgresql' | 'mysql';
  version: string;
  source: NeedSource;
}

export interface PublishPlan {
  database: PlannedDatabase | null;
  sqlite: { path: string; source: NeedSource } | null;
  redis: { source: NeedSource } | null;
  folders: string[];
  unsupported: string[];
}

/** The variables the platform writes itself: never "missing". */
const PLATFORM_KEYS = new Set([
  'PORT',
  'HOST',
  'HOSTNAME',
  'NODE_ENV',
  'DATABASE_URL',
  'REDIS_URL',
  'REDIS_HOST',
  'REDIS_PORT',
  'REDIS_PASSWORD',
  'JWT_SECRET',
  'PLAY_BACKGROUND_URL',
  'PLAY_BACKGROUND_SECRET',
  'VITE_AIOSON_AUTH_URL',
  'VITE_AIOSON_AUTH_EMBEDDED',
  'VITE_AIOSON_AUTH_BINDING_ID',
]);

interface ManifestFacts {
  requiresAuth: boolean;
  dataDirs: string[];
}

function readManifestFacts(text: string | null | undefined): ManifestFacts {
  if (!text) return { requiresAuth: false, dataDirs: [] };
  try {
    const manifest = JSON.parse(text) as { requires_auth_embedded?: unknown; data_dirs?: unknown };
    return {
      requiresAuth: requiresAuthAddress(manifest),
      dataDirs: Array.isArray(manifest.data_dirs)
        ? manifest.data_dirs.flatMap((dir) => typeof dir === 'string' ? dataPath(dir) ?? [] : [])
        : [],
    };
  } catch {
    return { requiresAuth: false, dataDirs: [] };
  }
}

export function requiresAuthAddress(snapshot: unknown): boolean {
  return snapshot !== null && typeof snapshot === 'object'
    && 'requires_auth_embedded' in snapshot && snapshot.requires_auth_embedded === true;
}

export function computeNeeds(input: {
  files: PrecheckInput['files'];
  links: PrecheckInput['links'];
  existing: ExistingApp | null;
  authAddress: string | null;
}): { needs: NeedItem[]; plan: PublishPlan } {
  const needs: NeedItem[] = [];
  const plan: PublishPlan = { database: null, sqlite: null, redis: null, folders: [], unsupported: [] };
  const config = readAppConfig(input.files.app_config);
  const manifest = readManifestFacts(input.files.manifest);
  const envKeys = envExampleKeys(input.files.env_example);
  const example = parseEnvExample(input.files.env_example ?? '');
  const exampleUrl = example.fields.find((field) => field.key === 'DATABASE_URL')?.defaultValue.trim().replace(/^(['"])(.*)\1$/, '$2');
  const exampleSqlite = sqlitePathOf(exampleUrl);
  const linked = input.links.map((link) => ({ kind: normalizeDriver(link.kind), raw: link.kind, version: link.version ?? null }));

  // BR-pdvb-24: Prisma, then the Play's link, then the first supported driver.
  const prismaProvider = readPrismaProvider(input.files.prisma_schema);
  const linkedDatabase = linked.find((link) => link.kind === 'postgresql' || link.kind === 'mysql' || link.kind === 'sqlite');
  const firstDriver = config.supportedDrivers.find((driver) => normalizeDriver(driver) !== 'redis');
  const choice: { raw: string; source: NeedSource } | null = prismaProvider
    ? { raw: prismaProvider, source: 'prisma' }
    : linkedDatabase
      ? { raw: linkedDatabase.raw, source: 'play_binding' }
      : firstDriver
        ? { raw: firstDriver, source: 'app_config' }
        : exampleSqlite ? { raw: 'sqlite', source: 'env_example' } : null;

  if (choice) {
    const kind = normalizeDriver(choice.raw);
    if (kind === 'postgresql' || kind === 'mysql') {
      const wantedVersion = linked.find((link) => link.kind === kind)?.version ?? null;
      const version = ImageLock.pickVersion(kind, wantedVersion);
      if (!version) {
        needs.push({ kind, name: `${kind} ${wantedVersion}`, source: choice.source, state: 'unsupported' });
        plan.unsupported.push(`${kind} ${wantedVersion}`);
      } else if (input.existing?.database && input.existing.database.engine !== kind) {
        // The app already has a database of the other engine; the VPS never swaps one for another.
        needs.push({ kind, name: input.existing.slug, source: choice.source, state: 'unsupported', version });
        plan.unsupported.push(`${kind} in place of ${input.existing.database.engine}`);
      } else {
        const exists = input.existing?.database?.engine === kind;
        needs.push({ kind, name: input.existing?.database?.name ?? 'app', source: choice.source, state: exists ? 'exists' : 'will_create', version });
        plan.database = { engine: kind, version, source: choice.source };
      }
    } else if (kind === 'sqlite') {
      const rawPath = exampleSqlite ?? sqlitePathOf(config.defaultUrl) ?? 'data/app.db';
      const path = dataPath(rawPath.replace(/^\/app\//, ''));
      if (!path || rawPath.endsWith('/')) {
        needs.push({ kind: 'sqlite', name: 'DATABASE_URL', source: choice.source, state: 'unsupported' });
        plan.unsupported.push('SQLite path outside the app data folders');
      } else {
        const file = path.includes('/') ? path : `data/${path}`;
        needs.push({ kind: 'sqlite', name: file, source: choice.source, state: input.existing ? 'exists' : 'will_create' });
        plan.sqlite = { path: file, source: choice.source };
      }
    } else {
      needs.push({ kind: choice.raw, name: choice.raw, source: choice.source, state: 'unsupported' });
      plan.unsupported.push(choice.raw);
    }
  }

  // Redis: linked in the Play, or named in `.env.example`.
  const linkedRedis = linked.some((link) => link.kind === 'redis');
  const redisSource: NeedSource | null = linkedRedis ? 'play_binding' : detectRedisRequirement(example).needed ? 'env_example' : null;
  if (redisSource) {
    needs.push({ kind: 'redis', name: 'redis', source: redisSource, state: input.existing?.redis ? 'exists' : 'will_create', version: '7' });
    plan.redis = { source: redisSource };
  }

  // Data folders kept across versions: the manifest's, and the SQLite file's folder.
  const folders = new Set(manifest.dataDirs);
  if (plan.sqlite) {
    const folder = plan.sqlite.path.includes('/') ? plan.sqlite.path.slice(0, plan.sqlite.path.lastIndexOf('/')) : '';
    if (folder) folders.add(folder);
  }
  for (const folder of folders) {
    needs.push({ kind: 'folder', name: folder, source: manifest.dataDirs.includes(folder) ? 'manifest' : 'app_config', state: input.existing ? 'exists' : 'will_create' });
  }
  plan.folders = [...folders];

  // BR-pdvb-08: a variable of `.env.example` the app has no value for yet.
  const present = new Set(input.existing?.envKeys ?? []);
  for (const key of envKeys) {
    if (PLATFORM_KEYS.has(key) || isRedisVariable(key)) continue;
    needs.push({ kind: 'env', name: key, source: 'env_example', state: present.has(key) ? 'exists' : 'missing' });
  }

  // BR-pdvb-16: the app logs in through the platform's Auth, and no address was chosen.
  if (manifest.requiresAuth) {
    needs.push({ kind: 'auth_address', name: input.authAddress ?? 'auth', source: 'manifest', state: input.authAddress ? 'exists' : 'missing' });
  }

  return { needs, plan };
}

/** `draft:{uuid}`, the only project key the Play makes (BR-pdvb-18). */
export const PROJECT_KEY = /^draft:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isProjectKey(value: unknown): value is string {
  return typeof value === 'string' && PROJECT_KEY.test(value);
}
