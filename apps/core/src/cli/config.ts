import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// CLI config loader. Reads /opt/aioson/play-online/.env (or override) using a
// minimal parser — we control the file format end-to-end (lifecycle/runners/
// env-writer serializes it; this reads it back). No dotenv dep needed.

export interface CliConfig {
  installRoot: string;
  internalApiSecret: string;
  databaseUrl: string;
  databaseProvider: 'mysql' | 'postgresql';
  /**
   * Caddy admin API URL. Default http://127.0.0.1:2019 (the install.sh
   * boots Caddy with admin bound there). Set to an empty string to
   * disable Caddy wiring — useful for `play-online list/status/install`
   * on hosts that haven't installed Caddy yet.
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
}

const DEFAULT_ROOT = '/opt/aioson/play-online';
const DEFAULT_CADDY_ADMIN_URL = 'http://127.0.0.1:2019';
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
  const caddyAdminUrl = merged.CADDY_ADMIN_URL ?? DEFAULT_CADDY_ADMIN_URL;
  const caddyStateDir = merged.CADDY_STATE_DIR ?? '';
  const internalApiPort = Number(merged.INTERNAL_API_PORT ?? '') || DEFAULT_INTERNAL_API_PORT;

  return {
    installRoot,
    internalApiSecret,
    databaseUrl,
    databaseProvider,
    caddyAdminUrl,
    caddyStateDir,
    internalApiPort,
  };
}

function parseEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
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
      value = unescape(value.slice(1, -1));
    }
    out[key] = value;
  }
  return out;
}

function unescape(s: string): string {
  return s.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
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
    `Cannot infer DATABASE_PROVIDER from DATABASE_URL='${url.slice(0, 20)}…'. Set DATABASE_PROVIDER=mysql|postgresql explicitly.`,
  );
}
