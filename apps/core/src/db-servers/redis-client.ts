import { Redis } from 'ioredis';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-09, RULE-bgr-12,
// AC-bgr-22) — the administrator connection of a Redis instance the Play
// installed (127.0.0.1, `user default off`): INFO for the version and the
// memory, the cap through CONFIG SET + CONFIG REWRITE (so it survives a
// restart), and the administrator's password through ACL SETUSER + ACL SAVE.
// These never go through the root helper (RULE-bgr-12).
//
// CAP-bgr-redis-app (RULE-bgr-13): the app's own user (ACL SETUSER with the
// rules of `app-redis/acl-rules.ts`, ACL DELUSER, ACL SAVE so it survives a
// restart), and the keys of the app's prefix, counted and deleted by SCAN
// MATCH — the app's user has no SCAN; the administrator does it for it.

export interface RedisAdminCredential {
  port: number;
  user: string;
  password: string;
}

export interface RedisMemory {
  usedBytes: number;
  maxBytes: number;
}

export interface RedisAdmin {
  version(): Promise<string | null>;
  memory(): Promise<RedisMemory>;
  setMaxmemoryMb(mb: number): Promise<void>;
  setPassword(user: string, password: string): Promise<void>;
  /** Creates or resets a user: `reset on >password` and the rules, then ACL SAVE. */
  setUser(user: string, password: string, rules: string[]): Promise<void>;
  /** Removes a user (no-op when missing), then ACL SAVE. */
  deleteUser(user: string): Promise<void>;
  /** Whether a user exists. */
  hasUser(user: string): Promise<boolean>;
  /** How many keys match (SCAN MATCH, never KEYS). */
  countKeys(match: string): Promise<number>;
  /** Deletes the keys that match (SCAN MATCH + UNLINK), returning how many. */
  deleteKeys(match: string): Promise<number>;
  close(): Promise<void>;
}

/** `key:value` lines of an INFO section. */
export function parseInfo(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf(':');
    if (at > 0 && !line.startsWith('#')) values.set(line.slice(0, at), line.slice(at + 1).trim());
  }
  return values;
}

export type RedisAdminOpener = (credential: RedisAdminCredential) => Promise<RedisAdmin>;

export const openRedisAdmin: RedisAdminOpener = async (credential) => {
  const client = new Redis({
    host: '127.0.0.1',
    port: credential.port,
    username: credential.user,
    password: credential.password,
    lazyConnect: true,
    connectTimeout: 3_000,
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false,
    retryStrategy: () => null,
  });
  client.on('error', () => undefined);
  await client.connect();
  return {
    async version() {
      return parseInfo(await client.info('server')).get('redis_version') ?? null;
    },
    async memory() {
      const info = parseInfo(await client.info('memory'));
      return { usedBytes: Number(info.get('used_memory') ?? 0), maxBytes: Number(info.get('maxmemory') ?? 0) };
    },
    async setMaxmemoryMb(mb: number) {
      await client.config('SET', 'maxmemory', `${mb}mb`);
      await client.config('REWRITE');
    },
    async setPassword(user: string, password: string) {
      await client.call('ACL', 'SETUSER', user, 'resetpass', `>${password}`);
      await client.call('ACL', 'SAVE');
    },
    async setUser(user: string, password: string, rules: string[]) {
      await client.call('ACL', 'SETUSER', user, 'reset', 'on', `>${password}`, ...rules);
      await client.call('ACL', 'SAVE');
    },
    async deleteUser(user: string) {
      await client.call('ACL', 'DELUSER', user);
      await client.call('ACL', 'SAVE');
    },
    async hasUser(user: string) {
      const users = (await client.call('ACL', 'USERS')) as string[];
      return users.includes(user);
    },
    async countKeys(match: string) {
      let cursor = '0';
      let count = 0;
      do {
        const [next, batch] = await client.scan(cursor, 'MATCH', match, 'COUNT', 500);
        count += batch.length;
        cursor = next;
      } while (cursor !== '0');
      return count;
    },
    async deleteKeys(match: string) {
      let cursor = '0';
      let deleted = 0;
      do {
        const [next, batch] = await client.scan(cursor, 'MATCH', match, 'COUNT', 500);
        if (batch.length > 0) deleted += await client.unlink(...batch);
        cursor = next;
      } while (cursor !== '0');
      return deleted;
    },
    async close() {
      client.disconnect();
    },
  };
};

/**
 * CAP-bgr-bancada-redis — a raw command connection for the Redis workbench:
 * the administrator's (keys, values, TTL, dumps, metrics, always held to one
 * prefix by `redis-workbench/*`) or the app's own user (the console, where the
 * server's ACL is the last word). `callBuffer` keeps DUMP payloads binary.
 */
export interface RedisCommandClient {
  call(command: string, ...args: Array<string | number | Buffer>): Promise<unknown>;
  callBuffer(command: string, ...args: Array<string | number | Buffer>): Promise<unknown>;
  close(): Promise<void>;
}

export type RedisCommandOpener = (credential: RedisAdminCredential) => Promise<RedisCommandClient>;

export const openRedisCommands: RedisCommandOpener = async (credential) => {
  const client = new Redis({
    host: '127.0.0.1',
    port: credential.port,
    username: credential.user,
    password: credential.password,
    lazyConnect: true,
    connectTimeout: 3_000,
    commandTimeout: 10_000,
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false,
    retryStrategy: () => null,
  });
  client.on('error', () => undefined);
  await client.connect();
  return {
    call: (command, ...args) => client.call(command, ...args),
    callBuffer: (command, ...args) => client.callBuffer(command, ...args),
    async close() {
      client.disconnect();
    },
  };
};
