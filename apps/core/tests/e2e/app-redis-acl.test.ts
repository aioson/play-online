import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppRedisService, type RedisServerKey, type RedisServers } from '../../src/app-redis/app-redis-service.js';
import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import { openRedisAdmin } from '../../src/db-servers/redis-client.js';
import { runRedisDump, type RedisDumpLine } from '../../src/dumps/redis-dump.js';

// bancos-gerenciados (CAP-bgr-redis-app, RULE-bgr-13, RULE-bgr-08,
// AC-bgr-30, AC-bgr-31) — the app's Redis user against real servers: the
// cache on Redis 7 and the queue on Redis 6.0 (Ubuntu 22.04's). The user
// reads and writes its own prefix and names its connection (ioredis, BullMQ);
// it never reads another app's keys nor runs FLUSHALL, CONFIG, SCAN, KEYS,
// ACL or CLIENT LIST; on 7 it cannot publish on another app's channel. The
// user survives ACL LOAD (ACL SAVE ran). Uninstalling dumps the prefix of each
// server as JSONL, deletes the keys and the user, and every line goes back
// with RESTORE.
//
// Skipped unless E2E_DB=1 and E2E_REDIS_URL (`redis://default:<pw>@127.0.0.1:<port>`,
// a server started with an ACL file — ACL SAVE needs one). E2E_REDIS6_URL is
// the 6.0 server; without it both roles use E2E_REDIS_URL.

const ENABLED = process.env['E2E_DB'] === '1' && Boolean(process.env['E2E_REDIS_URL']);
const URLS: Record<RedisServerKey, string> = {
  'redis-cache': process.env['E2E_REDIS_URL'] ?? '',
  'redis-queue': process.env['E2E_REDIS6_URL'] || (process.env['E2E_REDIS_URL'] ?? ''),
};
const SUFFIX = Date.now().toString(36);
const SLUG = `bgr-acl-${SUFFIX}`;
const OTHER = `bgr-other-${SUFFIX}`;
const APP_ID = 41n;

function credentialOf(key: RedisServerKey) {
  const url = new URL(URLS[key]);
  return { port: Number(url.port || 6379), user: decodeURIComponent(url.username) || 'default', password: decodeURIComponent(url.password) };
}

class Quiet implements AuditAdapter {
  async write(_event: AuditEvent): Promise<void> {}
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

/** `app_redis` and `apps` in memory: the service's only Prisma calls. */
function memoryPrisma() {
  const rows: Array<{ id: bigint; appId: bigint; kind: string; prefix: string; username: string; host: string | null }> = [];
  return {
    appRedis: {
      create: async ({ data }: { data: { appId: bigint; kind: string; prefix: string; username: string; host?: string } }) => {
        const row = { id: BigInt(rows.length + 1), host: null, ...data };
        rows.push(row);
        return { id: row.id };
      },
      delete: async ({ where }: { where: { id: bigint } }) => void rows.splice(rows.findIndex((row) => row.id === where.id), 1),
      deleteMany: async ({ where }: { where: { appId: bigint } }) => {
        const before = rows.length;
        for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i]!.appId === where.appId) rows.splice(i, 1);
        return { count: before - rows.length };
      },
      findUnique: async ({ where }: { where: { appId: bigint } }) => rows.find((row) => row.appId === where.appId) ?? null,
    },
    app: { findUnique: async ({ where }: { where: { slug: string } }) => (where.slug === SLUG ? { id: APP_ID } : null) },
  };
}

const servers: RedisServers = {
  installForm: () => 'vps',
  installed: async (key) => ({ port: credentialOf(key).port }),
  admin: async (key) => openRedisAdmin(credentialOf(key)),
  adminCredential: async (key) => credentialOf(key),
  install: async () => {
    throw new Error('the e2e servers are already up');
  },
};

function client(url: string, connectionName?: string): Redis {
  const redis = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false,
    retryStrategy: () => null,
    ...(connectionName ? { connectionName } : {}),
  });
  redis.on('error', () => undefined);
  return redis;
}

describe.skipIf(!ENABLED)('the app Redis user on real Redis 7 and 6.0', () => {
  const dumpDir = mkdtempSync(join(tmpdir(), 'bgr-redis-dump-'));
  const service = new AppRedisService({
    prisma: memoryPrisma() as never,
    audit: new AuditLogger({ adapter: new Quiet() }),
    servers,
    dumps: {
      dumpRedis: async (input) => {
        const file = `${input.target}.jsonl`;
        const { bytes } = await runRedisDump(input.source, join(dumpDir, file));
        return { id: file, file, path: join(dumpDir, file), bytes } as never;
      },
    },
  });
  const admins = {} as Record<RedisServerKey, Redis>;
  let variables: Record<string, string> = {};

  beforeAll(async () => {
    for (const key of ['redis-cache', 'redis-queue'] as const) {
      admins[key] = client(URLS[key]);
      await admins[key].connect();
      await admins[key].set(`${OTHER}:x`, 'not yours');
    }
    variables = (await service.provisionForInstall({ appId: APP_ID, slug: SLUG, actorUserId: 'e2e' })).variables;
  });

  afterAll(async () => {
    for (const key of ['redis-cache', 'redis-queue'] as const) {
      const admin = admins[key];
      if (!admin) continue;
      await admin.del(`${OTHER}:x`).catch(() => undefined);
      await admin.call('ACL', 'DELUSER', SLUG).catch(() => undefined);
      await admin.call('ACL', 'SAVE').catch(() => undefined);
      admin.disconnect();
    }
  });

  it('AC-bgr-30: the four variables point at each server with the app user; the user survives ACL LOAD', async () => {
    expect(variables['PROJECT_REDIS_KEY_PREFIX']).toBe(`${SLUG}:`);
    expect(variables['REDIS_URL']).toBe(variables['PROJECT_CACHE_REDIS_URL']);
    for (const [key, name] of [['redis-cache', 'PROJECT_CACHE_REDIS_URL'], ['redis-queue', 'PROJECT_QUEUE_REDIS_URL']] as const) {
      const url = new URL(variables[name]!);
      expect(url.username).toBe(SLUG);
      expect(Number(url.port)).toBe(credentialOf(key).port);
      await admins[key].call('ACL', 'LOAD');
      expect((await admins[key].call('ACL', 'USERS')) as string[]).toContain(SLUG);
    }
  });

  for (const [key, name] of [['redis-cache', 'PROJECT_CACHE_REDIS_URL'], ['redis-queue', 'PROJECT_QUEUE_REDIS_URL']] as const) {
    it(`RULE-bgr-13 on ${key}: its own prefix and connection name, never another app's keys nor the admin commands`, async () => {
      const app = client(variables[name]!, `bull:${SLUG}`);
      await app.connect();
      try {
        const version = /redis_version:(\S+)/.exec(await app.info('server'))?.[1] ?? '';
        expect(version).not.toBe('');
        expect(await app.client('GETNAME')).toBe(`bull:${SLUG}`);

        await app.set(`${SLUG}:k`, 'v');
        expect(await app.get(`${SLUG}:k`)).toBe('v');
        expect(await app.eval("return redis.call('GET', KEYS[1])", 1, `${SLUG}:k`)).toBe('v');

        await expect(app.get(`${OTHER}:x`)).rejects.toThrow(/NOPERM/);
        await expect(app.eval("return redis.call('GET', KEYS[1])", 1, `${OTHER}:x`)).rejects.toThrow(/NOPERM|permission/i);
        await expect(app.flushall()).rejects.toThrow(/NOPERM/);
        await expect(app.config('GET', 'maxmemory')).rejects.toThrow(/NOPERM/);
        await expect(app.scan('0')).rejects.toThrow(/NOPERM/);
        await expect(app.keys('*')).rejects.toThrow(/NOPERM/);
        await expect(app.call('ACL', 'LIST')).rejects.toThrow(/NOPERM/);
        await expect(app.client('LIST')).rejects.toThrow(/NOPERM/);

        // Channel rules exist from 6.2: on 6.0 the channels stay open (acl-rules.ts).
        if (Number(version.split('.')[0]) >= 7) {
          await expect(app.publish(`${OTHER}:ch`, 'x')).rejects.toThrow(/NOPERM/);
          expect(await app.publish(`${SLUG}:ch`, 'x')).toBe(0);
        }
        await app.del(`${SLUG}:k`);
      } finally {
        app.disconnect();
      }
    });
  }

  it('AC-bgr-31: uninstalling dumps each prefix as JSONL, deletes its keys and the user, and every line goes back with RESTORE', async () => {
    await admins['redis-cache'].set(`${SLUG}:cache:a`, 'cached', 'PX', 600_000);
    await admins['redis-queue'].hset(`${SLUG}:jobs:1`, { name: 'send-mail', attempts: '1' });
    await admins['redis-queue'].rpush(`${SLUG}:wait`, '1', '2');

    const removal = await service.removeForUninstall({ appId: APP_ID, slug: SLUG, actorUserId: 'e2e' });

    expect(removal).toEqual({ kind: 'managed', prefix: `${SLUG}:`, dumpFiles: [`${SLUG}-cache.jsonl`, `${SLUG}-queue.jsonl`] });
    const lines = (file: string) =>
      readFileSync(join(dumpDir, file), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as RedisDumpLine);
    const cache = lines(`${SLUG}-cache.jsonl`);
    const queue = lines(`${SLUG}-queue.jsonl`);
    expect(cache.map((line) => line.key)).toEqual([`${SLUG}:cache:a`]);
    expect(cache[0]!.ttl).toBeGreaterThan(0);
    expect(queue.map((line) => line.key).sort()).toEqual([`${SLUG}:jobs:1`, `${SLUG}:wait`]);
    expect(queue.every((line) => line.ttl === -1)).toBe(true);

    for (const key of ['redis-cache', 'redis-queue'] as const) {
      const admin = admins[key];
      expect(await admin.exists(`${SLUG}:cache:a`, `${SLUG}:jobs:1`, `${SLUG}:wait`)).toBe(0);
      expect(await admin.get(`${OTHER}:x`)).toBe('not yours');
      await admin.call('ACL', 'LOAD');
      expect((await admin.call('ACL', 'USERS')) as string[]).not.toContain(SLUG);
    }

    // The restore of docs/installation.md: RESTORE <key> <ttl or 0> <payload> REPLACE.
    for (const [key, dumped] of [['redis-cache', cache], ['redis-queue', queue]] as const) {
      for (const line of dumped) {
        await admins[key].call('RESTORE', line.key, line.ttl > 0 ? line.ttl : 0, Buffer.from(line.value, 'base64'), 'REPLACE');
      }
    }
    expect(await admins['redis-cache'].get(`${SLUG}:cache:a`)).toBe('cached');
    expect(await admins['redis-cache'].pttl(`${SLUG}:cache:a`)).toBeGreaterThan(0);
    expect(await admins['redis-queue'].hgetall(`${SLUG}:jobs:1`)).toEqual({ name: 'send-mail', attempts: '1' });
    expect(await admins['redis-queue'].lrange(`${SLUG}:wait`, 0, -1)).toEqual(['1', '2']);
    await admins['redis-cache'].del(`${SLUG}:cache:a`);
    await admins['redis-queue'].del(`${SLUG}:jobs:1`, `${SLUG}:wait`);
  });
});
