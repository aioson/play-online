import { parseEnvExample, type EnvExampleResult } from '../install-wizard/env-example-parser.js';

// banco-do-app (CAP-bda-wizard-step, BR-bda-01, BR-bda-02, BR-bda-03) — does
// the build the owner is about to install need a database, and of which
// engine? The answer comes from what the build already carries: the Prisma
// schema (the `provider` of its `datasource` block) and the `.env.example`
// (`DATABASE_URL` and its default). The manifest has no database field: adding
// one would change the contract shared with aioson.com and the desktop (PRD,
// "Deferred").
//
// The Play only provisions and tests MySQL/MariaDB and PostgreSQL. A build on
// any other engine (SQLite, SQL Server, MongoDB, …) keeps today's wizard, with
// `DATABASE_URL` as a plain Envs field when the app declares it.

export type AppDatabaseEngine = 'mysql' | 'postgresql';

export interface DatabaseRequirement {
  needed: boolean;
  /** The app's engine; `unknown` when the build needs a database but does not say which. */
  engine: AppDatabaseEngine | 'unknown';
  /** Where the answer came from — `none` when the build says nothing about a database. */
  source: 'prisma_schema' | 'env_example' | 'none';
}

export interface DetectDatabaseRequirementInput {
  /** `prisma/schema.prisma` of the build, when it has one. */
  prismaSchema?: string | null;
  /** The build's `.env.example`, raw or already parsed. */
  envExample?: string | EnvExampleResult | null;
}

const NOT_NEEDED: DatabaseRequirement = { needed: false, engine: 'unknown', source: 'none' };

export function detectDatabaseRequirement(input: DetectDatabaseRequirementInput): DatabaseRequirement {
  const provider = input.prismaSchema ? datasourceProvider(input.prismaSchema) : null;
  if (provider) {
    const engine = engineOfProvider(provider);
    // A schema on an engine the Play neither creates nor tests keeps the
    // wizard of today — the same answer as SQLite (BR-bda-02).
    return engine
      ? { needed: true, engine, source: 'prisma_schema' }
      : { needed: false, engine: 'unknown', source: 'prisma_schema' };
  }

  const field = databaseUrlField(input.envExample);
  if (!field) return NOT_NEEDED;

  const value = defaultOf(field.defaultValue);
  if (value === '') return { needed: true, engine: 'unknown', source: 'env_example' };

  const engine = engineOfUrl(value);
  return engine
    ? { needed: true, engine, source: 'env_example' }
    : { needed: false, engine: 'unknown', source: 'env_example' };
}

/**
 * The `provider` of the schema's `datasource` block, lower-cased. Comment lines
 * are skipped; inline comments cannot hide a provider, whose value never holds
 * a `//`.
 */
export function datasourceProvider(schema: string): string | null {
  const block = /datasource\s+\w+\s*\{([^}]*)\}/.exec(stripLineComments(schema));
  if (!block) return null;
  const provider = /\bprovider\s*=\s*"([^"]+)"/.exec(block[1] ?? '');
  return provider ? provider[1]!.trim().toLowerCase() : null;
}

function stripLineComments(schema: string): string {
  return schema
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');
}

function engineOfProvider(provider: string): AppDatabaseEngine | null {
  if (provider === 'mysql') return 'mysql';
  // CockroachDB speaks the PostgreSQL protocol and takes `postgresql://` URLs.
  if (provider === 'postgresql' || provider === 'postgres' || provider === 'cockroachdb') return 'postgresql';
  return null;
}

/** MySQL/MariaDB or PostgreSQL from a connection URL; `null` for anything else (`file:`, `sqlite:`, …). */
export function engineOfUrl(url: string): AppDatabaseEngine | null {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.trim())?.[1]?.toLowerCase();
  if (scheme === 'mysql' || scheme === 'mariadb') return 'mysql';
  if (scheme === 'postgres' || scheme === 'postgresql') return 'postgresql';
  return null;
}

/** The default as a value: quotes off, and an unquoted `# comment` is not part of it. */
function defaultOf(raw: string): string {
  const value = raw.trim();
  if (value.startsWith('#')) return '';
  if (/^["']/.test(value)) return value.replace(/^["']|["']$/g, '');
  return value.replace(/\s+#.*$/, '');
}

function databaseUrlField(envExample: DetectDatabaseRequirementInput['envExample']) {
  if (!envExample) return null;
  const parsed = typeof envExample === 'string' ? parseEnvExample(envExample) : envExample;
  return parsed.fields.find((field) => field.key === 'DATABASE_URL') ?? null;
}
