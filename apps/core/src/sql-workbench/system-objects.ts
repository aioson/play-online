import { parseDatabaseTarget } from '../app-database/server-provisioner.js';
import type { Token } from './statement-classifier.js';

// bancos-gerenciados (RULE-bgr-01, F6, AC-bgr-01, AC-bgr-12) — the databases,
// users and schemas of the system. They never show in the workbench tree nor
// in the server view, and a statement that names one is refused before it
// reaches any server.
//
// The panel's own database is hidden whatever its name: the one the core's
// `DATABASE_URL` names, plus the two names the install forms give it
// (`aioson_play_online` on a VPS, `play_online` on the hosted instance), so a
// hosted tenant and a VPS both hide it even when the URL is not known.

/** The fixed names of the panel's database on each install form. */
const PANEL_DATABASES = ['aioson_play_online', 'play_online'];

/** The bundled Auth's database (`scripts/install.sh`). */
const AUTH_DATABASE = 'aioson_auth';

/** The users of the panel and of the Auth, the servers' superusers. */
const SYSTEM_USERS = ['aioson', 'play', 'aioson_auth', 'root', 'postgres'];

/** Schemas of the servers themselves. `information_schema` stays readable: it only shows what the user may see. */
const SYSTEM_SCHEMAS = ['mysql', 'performance_schema', 'sys', 'pg_catalog'];

/** Credential tables reachable without their schema in front. `mysql.user` is caught by its schema. */
const CREDENTIAL_TABLES = ['global_priv', 'pg_authid', 'pg_shadow'];

/** Statements whose bare identifiers name a database or schema (`SHOW TABLES FROM mysql`, `USE sys`). */
const SCHEMA_ADDRESSING_STATEMENTS = new Set(['SHOW', 'USE', 'DESCRIBE', 'DESC']);

export interface SystemObjects {
  databases: ReadonlySet<string>;
  users: ReadonlySet<string>;
  schemas: ReadonlySet<string>;
  credentialTables: ReadonlySet<string>;
  /** What the tree's footer names as hidden on this install: the panel's database and the Auth's. */
  hidden: string[];
}

export interface SystemObjectsInput {
  /** The core's own `DATABASE_URL`. */
  playDatabaseUrl?: string | null;
}

export function systemObjectsFor(input: SystemObjectsInput = {}): SystemObjects {
  const play = parseDatabaseTarget(input.playDatabaseUrl ?? null);
  const playUser = playUserOf(input.playDatabaseUrl ?? null);
  const panelDatabase = play?.database || PANEL_DATABASES[0]!;
  const databases = new Set([...PANEL_DATABASES, AUTH_DATABASE, panelDatabase].map(lower));
  const users = new Set([...SYSTEM_USERS, ...(playUser ? [playUser] : [])].map(lower));
  return {
    databases,
    users,
    schemas: new Set(SYSTEM_SCHEMAS),
    credentialTables: new Set(CREDENTIAL_TABLES),
    hidden: [panelDatabase, AUTH_DATABASE],
  };
}

export function isSystemDatabase(objects: SystemObjects, name: string): boolean {
  const value = lower(name);
  return objects.databases.has(value) || objects.schemas.has(value);
}

export function isSystemUser(objects: SystemObjects, name: string): boolean {
  return objects.users.has(lower(name));
}

/**
 * The first system object a statement names, or `null`. Identifiers are what
 * count — a string literal `'mysql'` is data — with one exception: a MySQL
 * account spec (`'root'@'localhost'`) names a user through quotes.
 */
export function systemReferenceIn(tokens: readonly Token[], objects: SystemObjects): string | null {
  const first = tokens.find((token) => token.kind === 'word')?.upper ?? '';
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const next = tokens[i + 1];
    if (token.kind === 'word' || token.kind === 'quoted_ident') {
      const value = token.value;
      if (objects.databases.has(value)) return value;
      if (objects.credentialTables.has(value)) return value;
      if (objects.schemas.has(value)) {
        const qualifies = next?.kind === 'punct' && next.text === '.';
        if (qualifies || SCHEMA_ADDRESSING_STATEMENTS.has(first)) return value;
      }
    }
    if ((token.kind === 'string' || token.kind === 'word' || token.kind === 'quoted_ident') && next?.kind === 'punct' && next.text === '@') {
      if (objects.users.has(token.value.toLowerCase())) return token.value.toLowerCase();
    }
  }
  return null;
}

function playUserOf(url: string | null): string | null {
  if (!url) return null;
  try {
    const user = decodeURIComponent(new URL(url).username);
    return user || null;
  } catch {
    return null;
  }
}

function lower(value: string): string {
  return value.toLowerCase();
}
