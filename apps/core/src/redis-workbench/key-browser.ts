import type { RedisCommandClient } from '../db-servers/redis-client.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32) — the keys of one
// app's prefix on one server, like the desktop's bench (`redis_bench.rs`):
// SCAN MATCH <prefix>… COUNT 200 over the administrator connection, a page at
// a time, with the cursor as text (it does not fit a JavaScript number), never
// KEYS. The pattern always starts with the prefix; a filter without glob
// characters matches anywhere in the rest of the key.

export const PAGE = 200;
const MAX_SCAN_ROUNDS = 25;
export const KEY_TYPES = ['string', 'hash', 'list', 'set', 'zset', 'stream'] as const;
export type KeyType = (typeof KEY_TYPES)[number];

export type RedisWorkbenchErrorCode =
  | 'not_found'
  | 'pattern_invalid'
  | 'type_invalid'
  | 'cursor_invalid'
  | 'key_outside_prefix'
  | 'key_missing'
  | 'ttl_invalid'
  | 'undo_expired'
  | 'key_expired'
  | 'key_exists'
  | 'write_locked'
  | 'typed_name_mismatch'
  | 'credential_unavailable'
  | 'server_unreachable'
  | 'dump_failed';

/** A refusal of the workbench; never carries a value nor a password. */
export class RedisWorkbenchError extends Error {
  constructor(
    readonly code: RedisWorkbenchErrorCode,
    message: string,
    readonly cause_?: string,
  ) {
    super(message);
    this.name = 'RedisWorkbenchError';
  }
}

export interface KeyRow {
  key: string;
  type: string;
  /** Milliseconds until it expires; -1 without expiry. */
  ttlMs: number;
}

export interface KeyPage {
  /** `"0"` when the scan is over. */
  cursor: string;
  keys: KeyRow[];
}

const GLOB = /[*?[\]]/;

/** The SCAN pattern inside the prefix: a plain filter matches anywhere after it. */
export function prefixPattern(prefix: string, filter = ''): string {
  const text = filter.trim();
  if (text.length > 200 || /[\u0000-\u001f\u007f]/.test(text)) throw new RedisWorkbenchError('pattern_invalid', 'the key filter is too long or has control characters');
  if (!text) return `${prefix}*`;
  if (GLOB.test(text)) return text.startsWith(prefix) ? text : `${prefix}${text}`;
  const rest = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  return `${prefix}*${rest.replace(/\\/g, '\\\\')}*`;
}

/** The key asked for belongs to the prefix (beyond the app user's ACL, the administrator's connection is held to it here). */
export function requireInPrefix(prefix: string, key: string): void {
  if (!key || key.length > 4096 || !key.startsWith(prefix)) {
    throw new RedisWorkbenchError('key_outside_prefix', `the key is outside the prefix ${prefix}`);
  }
}

function text(value: unknown): string {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

/** Type and remaining time of each key; a key gone meanwhile is left out. */
export async function describeKeys(client: RedisCommandClient, keys: string[]): Promise<KeyRow[]> {
  const rows = await Promise.all(
    keys.map(async (key) => {
      const [type, ttl] = await Promise.all([client.call('TYPE', key), client.call('PTTL', key)]);
      return { key, type: text(type), ttlMs: Number(ttl) };
    }),
  );
  return rows.filter((row) => row.type !== 'none' && row.ttlMs !== -2);
}

/** One page of the prefix's keys: a few SCAN rounds until 200 keys or the end. */
export async function scanKeys(
  client: RedisCommandClient,
  input: { prefix: string; filter?: string; type?: string | null; cursor?: string },
): Promise<KeyPage> {
  const pattern = prefixPattern(input.prefix, input.filter);
  if (input.type && !(KEY_TYPES as readonly string[]).includes(input.type)) throw new RedisWorkbenchError('type_invalid', 'unknown key type');
  const start = input.cursor ?? '0';
  if (!/^\d{1,20}$/.test(start)) throw new RedisWorkbenchError('cursor_invalid', 'the cursor is not a SCAN cursor');
  let cursor = start;
  const found = new Set<string>();
  for (let round = 0; round < MAX_SCAN_ROUNDS; round += 1) {
    const args: Array<string | number> = [cursor, 'MATCH', pattern, 'COUNT', PAGE];
    if (input.type) args.push('TYPE', input.type);
    const [next, keys] = (await client.call('SCAN', ...args)) as [unknown, unknown[]];
    for (const key of keys) found.add(text(key));
    cursor = text(next);
    if (cursor === '0' || found.size >= PAGE) break;
  }
  const keys = [...found].sort();
  return { cursor, keys: await describeKeys(client, keys) };
}

/** How many keys match, counted in rounds up to `cap`. */
export async function countKeys(client: RedisCommandClient, pattern: string, cap = 100_000): Promise<{ count: number; capped: boolean }> {
  let cursor = '0';
  let count = 0;
  do {
    const [next, keys] = (await client.call('SCAN', cursor, 'MATCH', pattern, 'COUNT', 1000)) as [unknown, unknown[]];
    count += keys.length;
    if (count >= cap) return { count: cap, capped: true };
    cursor = text(next);
  } while (cursor !== '0');
  return { count, capped: false };
}
