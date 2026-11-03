import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { appAclRules } from '../../src/app-redis/acl-rules.js';
import type { RedisServerKey } from '../../src/app-redis/app-redis-service.js';
import { AuditLogger } from '../../src/audit/logger.js';
import type { AuditAdapter, AuditEvent } from '../../src/audit/types.js';
import { runRedisDump, type RedisDumpLine } from '../../src/dumps/redis-dump.js';
import { RedisWorkbench } from '../../src/redis-workbench/redis-workbench-service.js';
import { MemoryGrants } from '../redis-workbench/workbench-kit.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32, AC-bgr-33, AC-bgr-34)
// — the Redis workbench against real servers: the cache on Redis 7 and the
// queue on Redis 6.0. Keys by SCAN inside the prefix only, values by type,
// metrics with the prefix's BullMQ jobs, TTL, delete and undo by RESTORE,
// emptying the prefix with its JSONL first and another app's keys untouched,
// and the console with the app's own ACL user.
//
// Skipped unless E2E_DB=1 and E2E_REDIS_URL (see app-redis-acl.test.ts).

const ENABLED = process.env['E2E_DB'] === '1' && Boolean(process.env['E2E_REDIS_URL']);
const URLS: Record<RedisServerKey, string> = {
  'redis-cache': process.env['E2E_REDIS_URL'] ?? '',
  'redis-queue': process.env['E2E_REDIS6_URL'] || (process.env['E2E_REDIS_URL'] ?? ''),
};
const SUFFIX = Date.now().toString(36);
const SLUG = `bgr-wb-${SUFFIX}`;
const PREFIX = `${SLUG}:`;
const OTHER = `bgr-wbo-${SUFFIX}:`;
const APP_PASSWORD = `WbApp_${SUFFIX}_0123456789abcdefghijk`;
const WHO = { sessionKey: 'e2e-session', actorUserId: 'e2e' };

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

describe.skipIf(!ENABLED)('the Redis workbench on real Redis 7 (cache) and 6.0 (queue)', () => {
  const dumpDir = mkdtempSync(join(tmpdir(), 'bgr-redis-wb-'));
  const admins = {} as Record<RedisServerKey, Redis>;
  const workbench = new RedisWorkbench({
    prisma: {
      appRedis: {
        findMany: async () => [
          { prefix: PREFIX, username: SLUG, app: { id: 1n, slug: SLUG, installDir: '/opt/apps/wb' } },
          { prefix: OTHER, username: OTHER.slice(0, -1), app: { id: 2n, slug: OTHER.slice(0, -1), installDir: '/opt/apps/other' } },
        ],
      },
      app: {},
    } as never,
    audit: new AuditLogger({ adapter: new Quiet() }),
    grants: new MemoryGrants(),
    servers: {
      installForm: () => 'vps',
      installed: async (key) => ({ port: credentialOf(key).port }),
      adminCredential: async (key) => credentialOf(key),
    },
    dumps: {
      dumpRedis: async (input) => {
        const file = `${input.target}.jsonl`;
        const { bytes } = await runRedisDump(input.source, join(dumpDir, file));
        return { id: file, file, path: join(dumpDir, file), bytes } as never;
      },
    },
    readEnv: async () => ({
      PROJECT_CACHE_REDIS_URL: `redis://${SLUG}:${APP_PASSWORD}@127.0.0.1:${credentialOf('redis-cache').port}`,
      PROJECT_QUEUE_REDIS_URL: `redis://${SLUG}:${APP_PASSWORD}@127.0.0.1:${credentialOf('redis-queue').port}`,
    }),
  });

  beforeAll(async () => {
    for (const key of ['redis-cache', 'redis-queue'] as const) {
      const admin = new Redis(URLS[key], { lazyConnect: true, maxRetriesPerRequest: 0, enableOfflineQueue: false, retryStrategy: () => null });
      admin.on('error', () => undefined);
      await admin.connect();
      admins[key] = admin;
      const version = /redis_version:(\S+)/.exec(await admin.info('server'))?.[1] ?? null;
      await admin.call('ACL', 'SETUSER', SLUG, 'reset', 'on', `>${APP_PASSWORD}`, ...appAclRules(SLUG, version));
      await admin.set(`${PREFIX}cache:visit`, 'agora', 'EX', 600);
      await admin.hset(`${PREFIX}bull:jobs:meta`, { opts: '{}' });
      await admin.rpush(`${PREFIX}bull:jobs:wait`, '7', '8');
      await admin.zadd(`${PREFIX}bull:jobs:failed`, 1, '3');
      await admin.set(`${OTHER}x`, 'de outro app');
    }
  });

  afterAll(async () => {
    for (const key of ['redis-cache', 'redis-queue'] as const) {
      const admin = admins[key];
      if (!admin) continue;
      for (const match of [`${PREFIX}*`, `${OTHER}*`]) {
        const keys = await admin.keys(match);
        if (keys.length > 0) await admin.unlink(...keys);
      }
      await admin.call('ACL', 'DELUSER', SLUG).catch(() => undefined);
      admin.disconnect();
    }
  });

  for (const server of ['cache', 'queue'] as const) {
    it(`AC-bgr-32 on ${server}: keys inside the prefix only, values by type, metrics`, async () => {
      const page = await workbench.keys({ server, prefix: PREFIX });
      expect(page.cursor).toBe('0');
      expect(page.keys.map((row) => [row.key, row.type])).toEqual([
        [`${PREFIX}bull:jobs:failed`, 'zset'],
        [`${PREFIX}bull:jobs:meta`, 'hash'],
        [`${PREFIX}bull:jobs:wait`, 'list'],
        [`${PREFIX}cache:visit`, 'string'],
      ]);
      expect((await workbench.keys({ server, prefix: PREFIX, type: 'list' })).keys.map((row) => row.key)).toEqual([`${PREFIX}bull:jobs:wait`]);
      expect((await workbench.keys({ server, prefix: PREFIX, filter: 'visit' })).keys.map((row) => row.key)).toEqual([`${PREFIX}cache:visit`]);
      expect((await workbench.value({ server, prefix: PREFIX, key: `${PREFIX}bull:jobs:wait` })).value).toEqual({ kind: 'list', items: ['7', '8'], total: 2 });
      expect((await workbench.value({ server, prefix: PREFIX, key: `${PREFIX}cache:visit` })).ttlMs).toBeGreaterThan(590_000);
      await expect(workbench.value({ server, prefix: PREFIX, key: `${OTHER}x` })).rejects.toMatchObject({ code: 'key_outside_prefix' });

      const metrics = await workbench.metrics({ server, prefix: PREFIX });
      expect(metrics.keysPrefix).toBe(4);
      expect(metrics.keysTotal).toBeGreaterThanOrEqual(5);
      expect(metrics.memoryUsed).toBeGreaterThan(0);
      if (server === 'queue') expect(metrics).toMatchObject({ jobsWaiting: 2, jobsFailed: 1, queues: ['jobs'] });
      else expect(metrics.hits).toBeGreaterThanOrEqual(0);
    });
  }

  it('AC-bgr-34: the console runs as the app\'s ACL user — its keys read, another app\'s refused, writes with the seal', async () => {
    const q = { server: 'queue' as const, prefix: PREFIX };
    expect(await workbench.console({ ...q, command: 'LLEN bull:jobs:wait' }, WHO)).toEqual({ outcome: 'output', text: '(integer) 2', error: false });
    expect(await workbench.console({ ...q, command: `GET ${OTHER}x` }, WHO)).toMatchObject({ outcome: 'refused', code: 'outside_prefix' });
    expect(await workbench.console({ ...q, command: 'CONFIG GET maxmemory' }, WHO)).toMatchObject({ outcome: 'refused', code: 'reserved' });
    expect(await workbench.console({ ...q, command: 'SET novo 1' }, WHO)).toMatchObject({ outcome: 'refused', code: 'write_locked' });
    await workbench.grantWrite({ ...q, typedName: PREFIX }, WHO);
    expect(await workbench.console({ ...q, command: 'SET novo 1' }, WHO)).toEqual({ outcome: 'output', text: 'OK', error: false });
    expect(await admins['redis-queue'].get(`${PREFIX}novo`)).toBe('1');
    // The ACL is the last word: LLEN on a string comes back as the server's error
    expect(await workbench.console({ ...q, command: 'LLEN novo' }, WHO)).toMatchObject({ outcome: 'output', error: true, text: expect.stringContaining('WRONGTYPE') });
    await admins['redis-queue'].del(`${PREFIX}novo`);
  });

  it('AC-bgr-33: TTL, delete and undo by RESTORE, then the prefix emptied after its JSONL — the other app untouched', async () => {
    const c = { server: 'cache' as const, prefix: PREFIX };
    await workbench.grantWrite({ ...c, typedName: PREFIX }, WHO);
    expect((await workbench.setTtl({ ...c, key: `${PREFIX}cache:visit`, ttlSeconds: 120 }, WHO)).ttlMs).toBeLessThanOrEqual(120_000);
    const deleted = await workbench.deleteKey({ ...c, key: `${PREFIX}cache:visit` }, WHO);
    expect(await admins['redis-cache'].exists(`${PREFIX}cache:visit`)).toBe(0);
    await workbench.undoDelete({ undoToken: deleted.undoToken }, WHO);
    expect(await admins['redis-cache'].get(`${PREFIX}cache:visit`)).toBe('agora');
    expect(await admins['redis-cache'].pttl(`${PREFIX}cache:visit`)).toBeGreaterThan(100_000);

    const flushed = await workbench.flushPrefix({ ...c, typedName: PREFIX }, WHO);
    expect(flushed.deleted).toBe(4);
    const lines = readFileSync(join(dumpDir, flushed.dumpFile!), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as RedisDumpLine);
    expect(lines.map((line) => line.key).sort()).toEqual([`${PREFIX}bull:jobs:failed`, `${PREFIX}bull:jobs:meta`, `${PREFIX}bull:jobs:wait`, `${PREFIX}cache:visit`]);
    expect((await workbench.keys(c)).keys).toEqual([]);
    expect(await admins['redis-cache'].get(`${OTHER}x`)).toBe('de outro app');
  });
});
