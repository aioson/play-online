import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from '../lifecycle/runners/env-reader.js';

// CLI config loader. Reads /opt/aioson/play-online/.env (or override) using a
// minimal parser — we control the file format end-to-end (lifecycle/runners/
// env-writer serializes it; this reads it back). No dotenv dep needed.

export interface CliConfig {
  installRoot: string;
  internalApiSecret: string;
  databaseUrl: string;
  databaseProvider: 'mysql' | 'postgresql';
  /**
   * Local Caddy admin Unix socket, or an explicitly configured remote edge.
   * An empty address disables route management; it never weakens app isolation.
   */
  caddyAdminUrl: string;
  /**
   * Caddy persisted state directory. Default empty (CertWatcher + probe
   * executor fall back to admin API, which only returns config-shape).
   * Setting this to `/var/lib/caddy/.local/share/caddy` makes CertWatcher
   * detect live issuance/renewal by reading the .crt files Caddy writes
   * after every ACME success. C-02 slice 26 — see docs/installation.md.
   */
  caddyStateDir: string;
  /**
   * Internal API bind port. Default 5181 (AC-RC-11). INTERNAL_API_PORT no
   * .env/process.env permite desviar em dev local (ex.: 5182 quando o Play
   * desktop ocupa 5181).
   */
  internalApiPort: number;
  /**
   * play-desktop-vps-bridge (D2, F18): which engine runs the apps. `pm2` is
   * the default and what the hosting image keeps; the VPS installer writes
   * `docker` (RULE-pdvb-18).
   */
  runtimeEngine: RuntimeEngine;
}

export const RUNTIME_ENGINES = ['pm2', 'docker'] as const;
export type RuntimeEngine = (typeof RUNTIME_ENGINES)[number];

const DEFAULT_ROOT = '/opt/aioson/play-online';
const DEFAULT_CADDY_ADMIN_URL = 'unix:///run/aioson/caddy/admin.sock';
const DEFAULT_INTERNAL_API_PORT = 5181;

export function loadCliConfig(opts: {
  root?: string;
  envFile?: string;
} = {}): CliConfig {
  const installRoot = opts.root ?? process.env.AIOSON_PLAY_ONLINE_ROOT ?? DEFAULT_ROOT;
  const envPath = opts.envFile ?? join(installRoot, '.env');

  const fileEnv = parseEnvFile(envPath);
  const merged = { ...fileEnv, ...processEnvNonEmpty() };

  const internalApiSecret = required(merged, 'INTERNAL_API_SECRET');
  const databaseUrl = required(merged, 'DATABASE_URL');
  const databaseProvider = pickProvider(databaseUrl, merged.DATABASE_PROVIDER);
  const configuredCaddy = merged.CADDY_ADMIN_URL ?? DEFAULT_CADDY_ADMIN_URL;
  const caddyAdminUrl = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):2019\/?$/.test(configuredCaddy)
    ? DEFAULT_CADDY_ADMIN_URL : configuredCaddy;
  const caddyStateDir = merged.CADDY_STATE_DIR ?? '';
  const internalApiPort = Number(merged.INTERNAL_API_PORT ?? '') || DEFAULT_INTERNAL_API_PORT;
  const runtimeEngine = pickRuntimeEngine(merged.AIOSON_RUNTIME_ENGINE);

  return {
    installRoot,
    internalApiSecret,
    databaseUrl,
    databaseProvider,
    caddyAdminUrl,
    caddyStateDir,
    internalApiPort,
    runtimeEngine,
  };
}

/** An unknown engine is a typo in the .env, never a reason to fall back to PM2. */
function pickRuntimeEngine(value: string | undefined): RuntimeEngine {
  if (value === undefined || value === '') return 'pm2';
  if ((RUNTIME_ENGINES as readonly string[]).includes(value)) return value as RuntimeEngine;
  throw new Error(`AIOSON_RUNTIME_ENGINE must be one of ${RUNTIME_ENGINES.join(', ')} (got '${value}').`);
}

function parseEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  return parseEnv(readFileSync(path, 'utf8')).values;
}

function processEnvNonEmpty(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string' && v.length > 0) out[k] = v;
  }
  return out;
}

function required(env: Record<string, string>, key: string): string {
  const v = env[key];
  if (!v) {
    throw new Error(
      `Missing required env var '${key}'. Check the .env file in the install root, or pass --env-file.`,
    );
  }
  return v;
}

function pickProvider(url: string, explicit?: string): 'mysql' | 'postgresql' {
  if (explicit === 'mysql' || explicit === 'postgresql') return explicit;
  if (url.startsWith('mysql://') || url.startsWith('mysql2://')) return 'mysql';
  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) return 'postgresql';
  throw new Error(
    'Cannot infer DATABASE_PROVIDER. Set DATABASE_PROVIDER=mysql|postgresql explicitly.',
  );
}
