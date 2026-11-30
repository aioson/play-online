import { parse } from 'yaml';

// play-desktop-vps-bridge (CAP-pdvb-do-play-channel) — the parts of a Play
// project's `app-config.yaml` the VPS reads: the database the app supports
// (`database.supported_drivers`, `database.default_url`). Anything else in the
// file is the app's business. A file that does not parse counts as absent: the
// other sources still say what the app needs.

export type DriverKind = 'postgresql' | 'mysql' | 'sqlite' | 'redis';

export interface AppConfigFacts {
  supportedDrivers: string[];
  defaultUrl: string | null;
}

const ALIASES: Record<string, DriverKind> = {
  postgres: 'postgresql',
  postgresql: 'postgresql',
  pg: 'postgresql',
  mysql: 'mysql',
  mariadb: 'mysql',
  sqlite: 'sqlite',
  sqlite3: 'sqlite',
  redis: 'redis',
};

/** `postgres` and `postgresql` are one engine to the VPS; `null` for one it does not know. */
export function normalizeDriver(raw: string): DriverKind | null {
  return ALIASES[raw.trim().toLowerCase()] ?? null;
}

export function readAppConfig(text: string | null | undefined): AppConfigFacts {
  const empty: AppConfigFacts = { supportedDrivers: [], defaultUrl: null };
  if (!text || text.length > 512 * 1024) return empty;
  let doc: unknown;
  try {
    doc = parse(text, { maxAliasCount: 50 });
  } catch {
    return empty;
  }
  const database = (doc as { database?: { supported_drivers?: unknown; default_url?: unknown } } | null)?.database;
  if (!database || typeof database !== 'object') return empty;
  const drivers = Array.isArray(database.supported_drivers)
    ? database.supported_drivers.filter((d): d is string => typeof d === 'string').map((d) => d.trim().toLowerCase())
    : [];
  return {
    supportedDrivers: drivers,
    defaultUrl: typeof database.default_url === 'string' ? database.default_url : null,
  };
}

/** The Prisma `provider` of the datasource, as written. */
export function readPrismaProvider(schema: string | null | undefined): string | null {
  if (!schema) return null;
  const block = schema.match(/datasource\s+\w+\s*\{([\s\S]*?)\}/);
  const provider = block?.[1]?.match(/provider\s*=\s*"([^"]+)"/);
  return provider?.[1]?.trim().toLowerCase() ?? null;
}

/** The SQLite file a `DATABASE_URL` or `default_url` names (`file:./data/app.db`, `sqlite://./data/app.db`). */
export function sqlitePathOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/^(?:file:|sqlite:\/\/|sqlite:)(.+?)(?:\?.*)?$/i);
  if (!match?.[1]) return null;
  return match[1].replace(/^\.\//, '');
}

/** The variable names of an `.env.example`, in order, without their sample values. */
export function envExampleKeys(text: string | null | undefined): string[] {
  if (!text) return [];
  const keys: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.replace(/^export\s+/, '').match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match?.[1] && !keys.includes(match[1])) keys.push(match[1]);
  }
  return keys;
}
