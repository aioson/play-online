import { readFile, stat } from 'node:fs/promises';

// Phase 3 slice 34 — parse the `.env` produced by FsEnvWriter (sibling file
// in this folder). Round-trip invariant: parse(serialize(values)) === values
// for any values FsEnvWriter would accept.
//
// Format we accept:
//   KEY=value
//   KEY="value with spaces"
//   KEY=""        (explicit empty)
//   # comments and blank lines are ignored
//
// Lines we tolerate but don't preserve: leading whitespace, trailing
// whitespace on the key half, `export ` prefix (operators sometimes
// hand-edit). Anything unparseable is skipped silently — the panel only
// needs the recognizable key/value pairs to populate the form; whatever the
// operator put outside the contract stays on disk via the merge in
// env-actions / the writer overwrite semantics.

export interface ParsedEnv {
  values: Record<string, string>;
  /** Original key order as it appeared in the file (deduplicated, first wins). */
  order: string[];
}

export async function readEnvFile(path: string, reader?: { read?(path: string): Promise<ParsedEnv | null> }): Promise<ParsedEnv | null> {
  if (reader?.read) return reader.read(path);
  try {
    await stat(path);
  } catch {
    return null;
  }
  const raw = await readFile(path, 'utf8');
  return parseEnv(raw);
}

export function parseEnv(raw: string): ParsedEnv {
  const values: Record<string, string> = {};
  const order: string[] = [];

  for (const rawLine of raw.split('\n')) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;

    const stripped = line.startsWith('export ') ? line.slice(7).trimStart() : line;
    const eq = stripped.indexOf('=');
    if (eq <= 0) continue;

    const key = stripped.slice(0, eq).trim();
    if (!KEY_RE.test(key)) continue;
    const valuePart = stripped.slice(eq + 1);

    const parsed = parseValue(valuePart);
    if (parsed === null) continue;

    if (!(key in values)) order.push(key);
    values[key] = parsed;
  }

  return { values, order };
}

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function parseValue(raw: string): string | null {
  const trimmed = raw.trimStart();
  if (trimmed === '') return '';

  // Strip inline `# comment` for unquoted values; quoted values keep '#'.
  if (trimmed.startsWith('"')) {
    return parseDoubleQuoted(trimmed);
  }
  if (trimmed.startsWith("'")) {
    return parseSingleQuoted(trimmed);
  }
  const hashIdx = findUnescapedHash(trimmed);
  const body = hashIdx === -1 ? trimmed : trimmed.slice(0, hashIdx);
  return body.trimEnd();
}

function parseDoubleQuoted(raw: string): string | null {
  // raw starts with '"'. Walk and unescape \\, \", \n.
  let out = '';
  let i = 1;
  while (i < raw.length) {
    const ch = raw[i]!;
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1]!;
      if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else out += next; // covers \\ and \"
      i += 2;
      continue;
    }
    if (ch === '"') return out;
    out += ch;
    i += 1;
  }
  return null; // unterminated
}

function parseSingleQuoted(raw: string): string | null {
  // raw starts with "'". Single quotes preserve everything verbatim until the
  // next single quote. (FsEnvWriter never emits these, but we accept them to
  // be friendly to hand-edited files.)
  const end = raw.indexOf("'", 1);
  if (end === -1) return null;
  return raw.slice(1, end);
}

function findUnescapedHash(s: string): number {
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === '#' && (i === 0 || s[i - 1] !== '\\')) return i;
  }
  return -1;
}

// Heuristic classification — anything matching these substrings is treated
// as sensitive and rendered masked by the panel until the operator reveals.
// Server-side, the value still travels over the loopback API; the mask is a
// shoulder-surfing affordance, not an authorization boundary.

const SECRET_SUBSTRINGS = [
  'SECRET',
  'TOKEN',
  'PASSWORD',
  'PASSWD',
  'PASS',
  'KEY',
  'API_KEY',
  'PRIVATE',
  'CREDENTIAL',
  'AUTH',
  'BEARER',
  'JWT',
  'SESSION',
  'COOKIE',
  'CERT',
  'SIGNING',
  // banco-do-app (RULE-bda-04, AC-bda-15): a database URL carries the
  // password of the app's database user. Also catches the variants apps use
  // (`SHADOW_DATABASE_URL`, `DIRECT_DATABASE_URL`, …).
  'DATABASE_URL',
  // bancos-gerenciados (CAP-bgr-redis-app, IF-bgr-11): a Redis URL carries the
  // password of the app's Redis user (`REDIS_URL`, `PROJECT_CACHE_REDIS_URL`,
  // `PROJECT_QUEUE_REDIS_URL`).
  'REDIS_URL',
];

const SECRET_ALLOWLIST = new Set<string>([
  // Cosmetic / structural variables that happen to contain SECRET-adjacent
  // substrings but are not sensitive. Operators can still hide them by
  // renaming if they prefer.
  'NODE_ENV',
  'LOG_LEVEL',
  'PORT',
  'HOST',
  'HOSTNAME',
  'PUBLIC_KEY_PATH',
  // bancos-gerenciados: the app's Redis key prefix (`{slug}:`) is no secret.
  'PROJECT_REDIS_KEY_PREFIX',
]);

export function isSecretKey(key: string): boolean {
  if (SECRET_ALLOWLIST.has(key)) return false;
  const upper = key.toUpperCase();
  return SECRET_SUBSTRINGS.some((needle) => upper.includes(needle));
}
