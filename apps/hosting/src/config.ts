// AIOSON Play Online — operator configuration of the hosting mode.
// play-online-cloud Phase 4 (CAP-cloud-operator-config, AC-cloud-12).
//
// The hosting mode ships in the public repository with no operator baked into
// it (RULE-cloud-06): AIOSON's own edition is this file reading AIOSON's `.env`,
// and a third-party operator is the same code reading theirs. That is the whole
// contract of this module, and it is why every function here is pure over the
// environment record it receives — no module-level cache, no `process.env`
// reached behind the caller's back. Two operator environments loaded in the
// same process produce two independent configurations, which is exactly what
// AC-cloud-12 asks for and what `tests/config.test.ts` measures.
//
// Failures name the variable. An operator who mistypes `HOSTING_BASE_DOMAIN`
// must read the name of the variable they mistyped, not a stack trace.

import { readFileSync } from 'node:fs';
import { z } from 'zod';

import { MIN_VPS_CREDENTIAL_KEY_LENGTH } from './llm/ai-credential.js';
import { normalizeProofAudience, parseProofKeyset, type ProofKeyset } from './llm/proof-verifier.js';

export interface HostingConfig {
  /** Operator credential at aioson.com; provisioning tokens are issued with it. */
  operatorBearer: string;
  /** Base domain every tenant subdomain hangs from, e.g. `play.aioson.com`. */
  baseDomain: string;
  /** Hostname a customer's own domain CNAMEs to; injected as `PLAY_EDGE_TARGET`. */
  edgeTarget: string;
  /** FREE apps one account may install; injected as `PLAY_FREE_APP_QUOTA`. */
  freeAppQuota: number;
  /** Release image a tenant instance is created from, e.g. `play-online:v0.1.0`. */
  releaseImage: string;
  /** aioson.com base URL, without a trailing slash. */
  aiosonComUrl: string;
  /** Shared key the hosting API requires on tenant lifecycle endpoints. */
  apiKey: string;
  /** Caddy admin API of the edge, without a trailing slash, e.g. `http://edge:2019`. */
  edgeAdminUrl: string;
  /** Directory database (MariaDB/MySQL). Holds references only (RULE-cloud-08). */
  databaseUrl: string;
  /**
   * The operator's own Docker network: where the edge and the hosting API
   * live, and where the edge's admin API listens. No tenant container ever
   * joins it (RULE-cloud-05): a hosted app that could reach the edge's admin
   * API could rewrite every other tenant's routing.
   */
  dockerNetwork: string;
  /**
   * Container name of the edge (Caddy). The provisioner attaches it to each
   * tenant's private network so it can dial that tenant — and only the edge
   * gets in, not the other tenants.
   */
  edgeContainer: string;
  /**
   * Container name of the hosting API itself, attached to each tenant network
   * the same way so it can probe the instance. Null when the API is not running
   * in Docker; provisioning then fails with a message naming the variable,
   * because the health probe would never reach the instance.
   */
  apiContainer: string | null;
  /**
   * Extra networks every tenant instance joins besides its own. Empty in
   * production — aioson.com is on the internet. The simulation sets it to the
   * `docker/dev-vps` network so tenants reach the simulated marketplace and
   * Auth; the edge's admin API is not on that network, so the isolation holds.
   */
  tenantNetworks: string[];
  /**
   * Public URL of the aioson-auth every tenant instance points its apps at
   * (`AIOSON_AUTH_URL`), and the URL the instance itself reaches it through
   * (`AIOSON_AUTH_INTERNAL_URL`, defaults to the public one). The release
   * image ships no Auth of its own, and the Catálogo wizard binds an app to
   * the Auth before installing — without these a hosted tenant cannot
   * install an app that does not declare `requires_auth_embedded`. Optional
   * until the owner decides how the Auth ships with the image.
   */
  tenantAuthUrl: string | null;
  tenantAuthInternalUrl: string | null;
  /** gateway-ia-central — a oferta central de IA deste operador. */
  ai: HostingAiConfig;
}

/**
 * gateway-ia-central Phase 1 (CAP-gic-remote-access, RULE-gic-17, OQ-2) — o que
 * o operador declara sobre a IA que serve. Tudo tem padrão: um operador que não
 * vende IA não precisa declarar nada, e a lista vazia não serve app nenhum.
 */
export interface HostingAiConfig {
  /**
   * Apps que o operador serve (`HOSTING_AI_SERVED_APPS`). Só eles recebem
   * credencial e são atendidos; tirar um app da lista recusa as chamadas dele
   * como revogadas.
   */
  servedApps: string[];
  /** Chamadas de IA e reservas por minuto, por (instalação, app). */
  pairRatePerMinute: number;
  /** Chamadas por minuto por IP em qualquer rota pública. */
  ipRatePerMinute: number;
  /** Emissões de credencial por hora, por instalação. */
  issueRatePerHour: number;
  /**
   * Fase 3 — hostname público do gateway de IA (`HOSTING_AI_PUBLIC_HOSTNAME`).
   * Definido, a borda publica as rotas de app para o `hosting-ai` e o `ask`
   * autoriza o certificado dele; ausente, só existe o caminho hospedado.
   */
  publicHostname: string | null;
  /** Janela da revalidação da posse das instalações de VPS, em minutos (≤ 1.440). */
  revalidateMinutes: number;
}

export interface HostingConfigIssue {
  /** The environment variable at fault — never a Zod path. */
  variable: string;
  message: string;
}

/** Thrown by `loadHostingConfig`; carries one issue per offending variable. */
export class HostingConfigError extends Error {
  readonly issues: HostingConfigIssue[];

  constructor(issues: HostingConfigIssue[]) {
    super(
      `Invalid hosting configuration:\n${issues
        .map((issue) => `  - ${issue.variable}: ${issue.message}`)
        .join('\n')}`,
    );
    this.name = 'HostingConfigError';
    this.issues = issues;
  }
}

export const DEFAULT_FREE_APP_QUOTA = '3';
export const DEFAULT_DOCKER_NETWORK = 'aioson-play-online';
export const DEFAULT_EDGE_CONTAINER = 'hosting-edge';

/** Padrões de OQ-2, decididos no plano e ajustáveis pelo operador. */
export const DEFAULT_AI_PAIR_RATE_PER_MINUTE = '120';
export const DEFAULT_AI_IP_RATE_PER_MINUTE = '300';
export const DEFAULT_AI_ISSUE_RATE_PER_HOUR = '10';
/** OQ-1: revalidação de hora em hora, nunca mais espaçada que um dia (RULE-gic-13). */
export const DEFAULT_AI_REVALIDATE_MINUTES = '60';
export const MAX_AI_REVALIDATE_MINUTES = 1_440;

/** O mesmo formato de slug do manifest (`packages/shared`, schema v2). */
const APP_SLUG_PATTERN = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;

const positiveInteger = (fallback: string) =>
  z
    .string()
    .trim()
    .default(fallback)
    .refine((value) => /^\d+$/.test(value) && Number(value) > 0, {
      message: 'must be a positive integer',
    })
    .transform((value) => Number(value));

/**
 * A hostname with at least one dot, in the shape DNS actually accepts: labels of
 * letters, digits and inner hyphens. Deliberately permissive about the TLD so a
 * simulation base domain like `127-0-0-1.sslip.io` passes.
 */
const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** Docker's own constraint for network names. */
const DOCKER_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;

/**
 * Only a non-negative decimal integer describes a quota. Same form
 * `apps/panel/lib/free-app-quota.ts` accepts, on purpose: the provisioner
 * injects this number as `PLAY_FREE_APP_QUOTA`, and the panel fails closed on
 * anything it cannot parse. Rejecting the typo here — where the operator can
 * still see it — is what keeps that fail-closed path from ever being reached by
 * a configuration mistake.
 */
const QUOTA_PATTERN = /^\d+$/;

/** Lowercase and drop the root label, so `Edge.Example.com.` === `edge.example.com`. */
function normalizeDnsName(name: string): string {
  return name.trim().toLowerCase().replace(/\.+$/, '');
}

const dnsName = (hint: string) =>
  z
    .string()
    .transform((value) => normalizeDnsName(value).replace(/^\*\./, ''))
    .refine((value) => HOSTNAME_PATTERN.test(value), {
      message: `must be a hostname such as ${hint}`,
    });

const httpUrl = () =>
  z
    .string()
    .trim()
    .refine(
      (value) => {
        try {
          const url = new URL(value);
          return url.protocol === 'http:' || url.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'must be an http:// or https:// URL' },
    )
    .transform((value) => value.replace(/\/+$/, ''));

const nonEmpty = (message: string) => z.string().trim().min(1, { message });

// Keys are the environment variable names, so a Zod issue path already *is* the
// name the operator has to fix.
const hostingEnvSchema = z.object({
  HOSTING_OPERATOR_BEARER: nonEmpty('is required — the operator credential at aioson.com'),
  HOSTING_BASE_DOMAIN: dnsName('play.aioson.com'),
  HOSTING_EDGE_TARGET: dnsName('edge.play.aioson.com'),
  HOSTING_FREE_APP_QUOTA: z
    .string()
    .trim()
    .default(DEFAULT_FREE_APP_QUOTA)
    .refine((value) => QUOTA_PATTERN.test(value), {
      message: 'must be a non-negative integer (0 means "paid apps only")',
    })
    .transform((value) => Number(value)),
  HOSTING_RELEASE_IMAGE: nonEmpty(
    'is required — the release image a tenant instance is created from, e.g. play-online:v0.1.0',
  ),
  HOSTING_AIOSON_COM_URL: httpUrl(),
  HOSTING_API_KEY: z
    .string()
    .trim()
    .min(16, {
      message:
        'must be at least 16 characters — it is the only thing between the internet and the tenant lifecycle endpoints',
    }),
  HOSTING_EDGE_ADMIN_URL: httpUrl(),
  DATABASE_URL: z
    .string()
    .trim()
    .refine((value) => value.startsWith('mysql://'), {
      message:
        'must be a mysql:// URL — the tenant directory has no Postgres variant in this slice',
    }),
  HOSTING_DOCKER_NETWORK: z
    .string()
    .trim()
    .default(DEFAULT_DOCKER_NETWORK)
    .refine((value) => DOCKER_NAME_PATTERN.test(value), {
      message: 'must be a valid Docker network name',
    }),
  HOSTING_TENANT_AUTH_URL: httpUrl().optional(),
  HOSTING_TENANT_AUTH_INTERNAL_URL: httpUrl().optional(),
  HOSTING_EDGE_CONTAINER: z
    .string()
    .trim()
    .default(DEFAULT_EDGE_CONTAINER)
    .refine((value) => DOCKER_NAME_PATTERN.test(value), {
      message: 'must be the Docker container name of the edge',
    }),
  HOSTING_API_CONTAINER: z
    .string()
    .trim()
    .refine((value) => DOCKER_NAME_PATTERN.test(value), {
      message: 'must be the Docker container name of the hosting API',
    })
    .optional(),
  HOSTING_TENANT_NETWORKS: z
    .string()
    .trim()
    .default('')
    .transform((value) => value.split(',').map((name) => name.trim()).filter(Boolean))
    .refine((names) => names.every((name) => DOCKER_NAME_PATTERN.test(name)), {
      message: 'must be a comma-separated list of Docker network names',
    }),
  HOSTING_AI_SERVED_APPS: z
    .string()
    .trim()
    .default('')
    .transform((value) => [...new Set(value.split(',').map((slug) => slug.trim()).filter(Boolean))])
    .refine((slugs) => slugs.every((slug) => APP_SLUG_PATTERN.test(slug)), {
      message: 'must be a comma-separated list of app slugs, e.g. atendimento-pwa',
    }),
  HOSTING_AI_PAIR_RATE_PER_MINUTE: positiveInteger(DEFAULT_AI_PAIR_RATE_PER_MINUTE),
  HOSTING_AI_IP_RATE_PER_MINUTE: positiveInteger(DEFAULT_AI_IP_RATE_PER_MINUTE),
  HOSTING_AI_ISSUE_RATE_PER_HOUR: positiveInteger(DEFAULT_AI_ISSUE_RATE_PER_HOUR),
  HOSTING_AI_PUBLIC_HOSTNAME: dnsName('ia.aioson.com').optional(),
  HOSTING_AI_REVALIDATE_MINUTES: positiveInteger(DEFAULT_AI_REVALIDATE_MINUTES).refine(
    (minutes) => minutes <= MAX_AI_REVALIDATE_MINUTES,
    { message: `must be at most ${MAX_AI_REVALIDATE_MINUTES} minutes (24 hours)` },
  ),
});

export type HostingEnv = Record<string, string | undefined>;

/**
 * Read one operator's configuration out of an environment record.
 *
 * Blank values are treated as absent, so an `.env` that carries a variable with
 * nothing after the `=` falls back to the default (or fails as missing) instead
 * of silently configuring an empty base domain.
 *
 * @throws HostingConfigError with one issue per offending variable.
 */
export function loadHostingConfig(env: HostingEnv): HostingConfig {
  const values = parseOrThrow(hostingEnvSchema, env);
  return {
    operatorBearer: values.HOSTING_OPERATOR_BEARER,
    baseDomain: values.HOSTING_BASE_DOMAIN,
    edgeTarget: values.HOSTING_EDGE_TARGET,
    freeAppQuota: values.HOSTING_FREE_APP_QUOTA,
    releaseImage: values.HOSTING_RELEASE_IMAGE,
    aiosonComUrl: values.HOSTING_AIOSON_COM_URL,
    apiKey: values.HOSTING_API_KEY,
    edgeAdminUrl: values.HOSTING_EDGE_ADMIN_URL,
    databaseUrl: values.DATABASE_URL,
    dockerNetwork: values.HOSTING_DOCKER_NETWORK,
    tenantAuthUrl: values.HOSTING_TENANT_AUTH_URL ?? null,
    tenantAuthInternalUrl:
      values.HOSTING_TENANT_AUTH_INTERNAL_URL ?? values.HOSTING_TENANT_AUTH_URL ?? null,
    edgeContainer: values.HOSTING_EDGE_CONTAINER,
    apiContainer: values.HOSTING_API_CONTAINER ?? null,
    tenantNetworks: values.HOSTING_TENANT_NETWORKS,
    ai: {
      servedApps: values.HOSTING_AI_SERVED_APPS,
      pairRatePerMinute: values.HOSTING_AI_PAIR_RATE_PER_MINUTE,
      ipRatePerMinute: values.HOSTING_AI_IP_RATE_PER_MINUTE,
      issueRatePerHour: values.HOSTING_AI_ISSUE_RATE_PER_HOUR,
      publicHostname: values.HOSTING_AI_PUBLIC_HOSTNAME ?? null,
      revalidateMinutes: values.HOSTING_AI_REVALIDATE_MINUTES,
    },
  };
}

/** Zod issues → one `HostingConfigIssue` per variable, named as the operator wrote it. */
function parseOrThrow<Schema extends z.ZodTypeAny>(schema: Schema, env: HostingEnv): z.output<Schema> {
  const parsed = schema.safeParse(withoutBlanks(env));
  if (parsed.success) return parsed.data;
  throw new HostingConfigError(
    parsed.error.issues.map((issue) => ({
      variable: String(issue.path[0] ?? 'unknown'),
      message:
        issue.code === 'invalid_type' && issue.received === 'undefined'
          ? 'is required but missing'
          : issue.message,
    })),
  );
}

// ---- Superfície pública do gateway de IA (gateway-ia-central Phase 3) -----------

/**
 * O que o processo `hosting-ai` precisa — e nada além disso (RULE-gic-19). Não
 * lê `HOSTING_API_KEY`, o bearer do operador nem o endereço da borda: um
 * processo exposto à internet que não tem esses segredos não pode vazá-los.
 * Tudo aqui é obrigatório; ligar a superfície pública pela metade é recusado
 * pelo nome da variável (AC-gic-33).
 */
export interface PublicAiConfig {
  databaseUrl: string;
  /** Origem HTTPS do gateway — a audiência que o aioson.com põe na prova. */
  audience: string;
  /** Raiz das credenciais `pac2` (`HOSTING_AI_CREDENTIAL_KEY`, ≥ 32). */
  credentialKey: string;
  /** Chaves públicas das provas, por `kid`. */
  proofKeyset: ProofKeyset;
  /** Quem pode dizer o IP do cliente: a borda (`HOSTING_AI_TRUSTED_PROXY`). */
  trustedProxy: string[];
  /** Cifra das chaves de provedor; o gateway precisa abri-las para chamar. */
  llmEncryptionKey: string;
  servedApps: string[];
  pairRatePerMinute: number;
  ipRatePerMinute: number;
  issueRatePerHour: number;
}

/** IPs, CIDRs ou os nomes que o Fastify entende (`loopback`, `linklocal`, `uniquelocal`). */
const TRUSTED_PROXY_ENTRY = /^(loopback|linklocal|uniquelocal|[0-9a-fA-F.:]+(\/\d{1,3})?)$/;

const publicAiEnvSchema = z.object({
  DATABASE_URL: hostingEnvSchema.shape.DATABASE_URL,
  HOSTING_AI_PUBLIC_ORIGIN: z
    .string()
    .trim()
    .transform((value) => normalizeProofAudience(value) ?? '')
    .refine((value) => value !== '', {
      message: 'must be the https:// origin of the gateway, without a path — e.g. https://ia.aioson.com',
    }),
  HOSTING_AI_CREDENTIAL_KEY: z.string().trim().min(MIN_VPS_CREDENTIAL_KEY_LENGTH, {
    message: `must be at least ${MIN_VPS_CREDENTIAL_KEY_LENGTH} characters — it signs every VPS credential`,
  }),
  HOSTING_AI_PROOF_PUBLIC_KEYS_JSON: z.string().transform((value, context) => {
    try {
      return parseProofKeyset(value);
    } catch (error) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: (error as Error).message });
      return z.NEVER;
    }
  }),
  HOSTING_AI_TRUSTED_PROXY: z
    .string()
    .trim()
    .transform((value) => value.split(',').map((entry) => entry.trim()).filter(Boolean))
    .refine((entries) => entries.length > 0 && entries.every((entry) => TRUSTED_PROXY_ENTRY.test(entry)), {
      message: 'must list the edge as IPs, CIDRs or uniquelocal — without it every client shares one IP limit',
    }),
  HOSTING_LLM_ENCRYPTION_KEY: nonEmpty('is required — the gateway cannot open the provider key without it'),
  HOSTING_AI_SERVED_APPS: hostingEnvSchema.shape.HOSTING_AI_SERVED_APPS,
  HOSTING_AI_PAIR_RATE_PER_MINUTE: hostingEnvSchema.shape.HOSTING_AI_PAIR_RATE_PER_MINUTE,
  HOSTING_AI_IP_RATE_PER_MINUTE: hostingEnvSchema.shape.HOSTING_AI_IP_RATE_PER_MINUTE,
  HOSTING_AI_ISSUE_RATE_PER_HOUR: hostingEnvSchema.shape.HOSTING_AI_ISSUE_RATE_PER_HOUR,
});

/** @throws HostingConfigError with one issue per offending variable. */
export function loadPublicAiConfig(env: HostingEnv): PublicAiConfig {
  const values = parseOrThrow(publicAiEnvSchema, env);
  return {
    databaseUrl: values.DATABASE_URL,
    audience: values.HOSTING_AI_PUBLIC_ORIGIN,
    credentialKey: values.HOSTING_AI_CREDENTIAL_KEY,
    proofKeyset: values.HOSTING_AI_PROOF_PUBLIC_KEYS_JSON,
    trustedProxy: values.HOSTING_AI_TRUSTED_PROXY,
    llmEncryptionKey: values.HOSTING_LLM_ENCRYPTION_KEY,
    servedApps: values.HOSTING_AI_SERVED_APPS,
    pairRatePerMinute: values.HOSTING_AI_PAIR_RATE_PER_MINUTE,
    ipRatePerMinute: values.HOSTING_AI_IP_RATE_PER_MINUTE,
    issueRatePerHour: values.HOSTING_AI_ISSUE_RATE_PER_HOUR,
  };
}

/**
 * Load a configuration from an `.env` file, with `process.env` (or any override
 * record) winning over the file — the merge order `play-hosting --env-file` and
 * the API boot both need, so an operator can run two editions side by side from
 * two files without exporting anything.
 */
export function loadHostingConfigFromFile(
  envFile: string,
  overrides: HostingEnv = process.env,
): HostingConfig {
  return loadHostingConfig({ ...readEnvFile(envFile), ...withoutBlanks(overrides) });
}

/**
 * Minimal `.env` reader — same format `apps/core/src/cli/config.ts` writes and
 * reads, no dotenv dependency. A missing file throws: whoever passed
 * `--env-file` meant that file.
 */
export function readEnvFile(path: string): Record<string, string> {
  const raw = readFileSync(path, 'utf8');
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value
        .slice(1, -1)
        .replace(/\\n/g, '\n')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
    }
    out[key] = value;
  }
  return out;
}

function withoutBlanks(env: HostingEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string' && value.trim() !== '') out[key] = value;
  }
  return out;
}
