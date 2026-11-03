// bancos-gerenciados (CAP-bgr-visao-servidor, RULE-bgr-24, AC-bgr-15,
// AC-bgr-16) — the names the server view accepts for a database or a user it
// creates. Lowercase letters, digits and `_`, starting with a letter; a
// database up to 64 characters, a user from 3 to 32 (MySQL 8 caps user names
// at 32). Reserved: whatever starts with `aioson`, `app_` or `play` — the
// Play's own names and the ones it gives apps (`server-provisioner.ts`, the
// Repository channel's `app_<slug>`) — and the servers' own databases and
// superusers. A name that passes here is safe to enter a statement as an
// identifier, quoted.

export const DATABASE_NAME_MAX = 64;
export const USER_NAME_MIN = 3;
export const USER_NAME_MAX = 32;

const PATTERN = /^[a-z][a-z0-9_]*$/;
const RESERVED_PREFIXES = ['aioson', 'app_', 'play'];
const RESERVED_NAMES = new Set(['mysql', 'information_schema', 'performance_schema', 'sys', 'postgres', 'template0', 'template1', 'root']);

export type NameProblem = 'required' | 'pattern' | 'too_long' | 'too_short' | 'reserved';

export function isReservedName(name: string): boolean {
  const value = name.toLowerCase();
  return RESERVED_NAMES.has(value) || RESERVED_PREFIXES.some((prefix) => value.startsWith(prefix));
}

/** The problem with a database name, or `null` when the server view may create it. */
export function databaseNameProblem(name: string): NameProblem | null {
  if (!name) return 'required';
  if (name.length > DATABASE_NAME_MAX) return 'too_long';
  if (!PATTERN.test(name)) return 'pattern';
  if (isReservedName(name)) return 'reserved';
  return null;
}

/** The problem with a user name, or `null` when the server view may create it. */
export function userNameProblem(name: string): NameProblem | null {
  if (!name) return 'required';
  if (name.length > USER_NAME_MAX) return 'too_long';
  if (!PATTERN.test(name)) return 'pattern';
  if (name.length < USER_NAME_MIN) return 'too_short';
  if (isReservedName(name)) return 'reserved';
  return null;
}
