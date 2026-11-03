import { randomBytes } from 'node:crypto';

import type { RedisCommandClient } from '../db-servers/redis-client.js';
import { RedisWorkbenchError } from './key-browser.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-33, RULE-bgr-14) — what
// the workbench writes, always with the seal open (checked by the service):
// a TTL from 1 second to 30 days (or none); a key deleted with DUMP + PTTL
// kept for 10 seconds so "Desfazer" can RESTORE it — with the time it had left
// minus the time gone, never over a new key of the same name; and the keys of
// a prefix deleted by SCAN + UNLINK after the dump (RULE-bgr-08).

export const MAX_TTL_SECONDS = 2_592_000;
export const UNDO_WINDOW_MS = 10_000;

/** AC-bgr-33: an integer from 1 to 2592000 seconds; `null` removes the expiry. */
export function validateTtl(seconds: number | null): void {
  if (seconds === null) return;
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_TTL_SECONDS) {
    throw new RedisWorkbenchError('ttl_invalid', `the TTL must be a whole number of seconds from 1 to ${MAX_TTL_SECONDS}`);
  }
}

/** Sets or removes the expiry; answers the remaining milliseconds (-1 without expiry). */
export async function setTtl(client: RedisCommandClient, key: string, seconds: number | null): Promise<number> {
  validateTtl(seconds);
  if (seconds === null) {
    if (Number(await client.call('EXISTS', key)) === 0) throw new RedisWorkbenchError('key_missing', 'the key no longer exists');
    await client.call('PERSIST', key);
  } else if (Number(await client.call('EXPIRE', key, seconds)) === 0) {
    throw new RedisWorkbenchError('key_missing', 'the key no longer exists');
  }
  return Number(await client.call('PTTL', key));
}

export interface DeletedKey {
  key: string;
  dump: Buffer;
  ttlMs: number;
}

/** DUMP and PTTL first, then UNLINK. */
export async function deleteKey(client: RedisCommandClient, key: string): Promise<DeletedKey> {
  const dump = (await client.callBuffer('DUMP', key)) as Buffer | null;
  if (!dump) throw new RedisWorkbenchError('key_missing', 'the key no longer exists');
  const ttlMs = Number(await client.call('PTTL', key));
  await client.call('UNLINK', key);
  return { key, dump, ttlMs };
}

/** RESTORE with the time left minus the time gone; a key that would have expired meanwhile does not come back. */
export async function restoreKey(client: RedisCommandClient, deleted: DeletedKey, elapsedMs: number): Promise<void> {
  let ttl = 0;
  if (deleted.ttlMs > 0) {
    ttl = deleted.ttlMs - elapsedMs;
    if (ttl <= 0) throw new RedisWorkbenchError('key_expired', 'the key would have expired in the meantime');
  }
  try {
    await client.call('RESTORE', deleted.key, ttl, deleted.dump);
  } catch (err) {
    if (/BUSYKEY/.test(err instanceof Error ? err.message : String(err))) {
      throw new RedisWorkbenchError('key_exists', 'a new key with the same name exists; it is never overwritten');
    }
    throw err;
  }
}

/** The keys that match, deleted by SCAN + UNLINK; answers how many. */
export async function deleteMatching(client: RedisCommandClient, pattern: string): Promise<number> {
  let cursor = '0';
  let deleted = 0;
  do {
    const [next, keys] = (await client.call('SCAN', cursor, 'MATCH', pattern, 'COUNT', 500)) as [unknown, unknown[]];
    if (keys.length > 0) deleted += Number(await client.call('UNLINK', ...keys.map(String)));
    cursor = String(next);
  } while (cursor !== '0');
  return deleted;
}

interface UndoEntry {
  server: string;
  prefix: string;
  sessionKey: string;
  deleted: DeletedKey;
  at: number;
}

/**
 * The deleted keys "Desfazer" may bring back, for 10 seconds, to the session
 * that deleted them only. In memory: a core restart forgets them, like the
 * desktop's.
 */
export class UndoStore {
  private readonly entries = new Map<string, UndoEntry>();

  constructor(private readonly now: () => number = Date.now) {}

  keep(entry: Omit<UndoEntry, 'at'>): { token: string; until: Date } {
    this.sweep();
    const token = randomBytes(18).toString('base64url');
    const at = this.now();
    this.entries.set(token, { ...entry, at });
    return { token, until: new Date(at + UNDO_WINDOW_MS) };
  }

  /** The entry, once; an unknown, expired or other session's token is `undo_expired`. */
  take(token: string, sessionKey: string): UndoEntry & { elapsedMs: number } {
    this.sweep();
    const entry = this.entries.get(token);
    if (!entry || entry.sessionKey !== sessionKey) throw new RedisWorkbenchError('undo_expired', 'the 10 seconds to undo are over');
    this.entries.delete(token);
    return { ...entry, elapsedMs: this.now() - entry.at };
  }

  private sweep(): void {
    const now = this.now();
    for (const [token, entry] of this.entries) if (now - entry.at >= UNDO_WINDOW_MS) this.entries.delete(token);
  }
}
