import { describe, expect, it, vi } from 'vitest';

import {
  AppRedisDumpFailedError,
  AppRedisService,
  externalRedisVariables,
  managedRedisVariables,
  parseExternalRedisUrl,
} from '../../src/app-redis/app-redis-service.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { DumpError } from '../../src/dumps/sql-dump.js';
import { FakeRedisServers } from './fake-redis-servers.js';

// bancos-gerenciados (CAP-bgr-redis-app, CAP-bgr-card-app, RULE-bgr-13,
// RULE-bgr-08, AC-bgr-30, AC-bgr-31, AC-bgr-44, AC-bgr-45) — the app's Redis:
// the plan, the user on both servers with the four variables, the rollback,
// the external URL, the uninstall with its dumps, and the card.

const PASSWORD = 'RedisCanary_pw_0123456789abcdefghijklm';
const APP = { appId: 9n, slug: 'queue-probe', actorUserId: 'usr_owner' };

interface Row {
  id: bigint;
  appId: bigint;
  kind: string;
  prefix: string;
  username: string;
  host: string | null;
}

class FakePrisma {
  rows = new Map<bigint, Row>();
  apps = new Map<string, bigint>([['queue-probe', 9n]]);
  private nextId = 1n;
  appRedis = {
    create: vi.fn(async ({ data }: { data: Omit<Row, 'id' | 'host'> & { host?: string } }) => {
      if ([...this.rows.values()].some((row) => row.appId === data.appId)) throw Object.assign(new Error('Unique constraint'), { code: 'P2002' });
      const row = { id: this.nextId++, host: null, ...data } as Row;
      this.rows.set(row.id, row);
      return { id: row.id };
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => void this.rows.delete(where.id)),
    deleteMany: vi.fn(async ({ where }: { where: { appId: bigint } }) => {
      for (const [id, row] of this.rows) if (row.appId === where.appId) this.rows.delete(id);
      return { count: 1 };
    }),
    findUnique: vi.fn(async ({ where }: { where: { appId: bigint } }) => [...this.rows.values()].find((row) => row.appId === where.appId) ?? null),
  };
  app = {
    findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => (this.apps.has(where.slug) ? { id: this.apps.get(where.slug)! } : null)),
  };
}

class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function setup(opts: { dumpFails?: boolean } = {}) {
  const prisma = new FakePrisma();
  const adapter = new CapturingAudit();
  const audit = new AuditLogger({ adapter });
  const servers = new FakeRedisServers();
  const dumped: Array<{ serverKey: string; match: string; target: string }> = [];
  const dumps = {
    dumpRedis: vi.fn(async (input: { source: { match: string }; serverKey: string; target: string }) => {
      if (opts.dumpFails) throw new DumpError('disk_full', 'No space left on device');
      dumped.push({ serverKey: input.serverKey, match: input.source.match, target: input.target });
      return { id: String(dumped.length), file: `${input.target}-20261013-090000Z.jsonl`, path: '/x', bytes: 10 };
    }),
  };
  const service = new AppRedisService({ prisma: prisma as never, audit, servers, dumps, generatePassword: () => PASSWORD });
  return { service, prisma, servers, adapter, audit, dumps, dumped };
}

describe('decidePlan — BR-bgr-08, BR-bgr-22', () => {
  it('AC-bgr-30: a VPS with both servers up gives the managed plan, user and prefix, with the queue usage', async () => {
    const { service, servers } = setup();
    servers.queue.memory = { usedBytes: 230 * 1024 * 1024, maxBytes: 256 * 1024 * 1024 };
    expect(await service.decidePlan({ needed: true, declared: ['REDIS_URL'] }, 'queue-probe')).toEqual({
      needed: true,
      plan: 'managed',
      username: 'queue-probe',
      prefix: 'queue-probe:',
      queueUsage: 90,
    });
  });

  it('AC-bgr-30: a missing server means installing it first', async () => {
    const { service, servers } = setup();
    servers.up.delete('redis-queue');
    expect(await service.decidePlan({ needed: true, declared: ['REDIS_URL'] }, 'queue-probe')).toMatchObject({ plan: 'install', missing: ['redis-queue'] });
    expect(await service.installServer('redis-queue', 'usr_owner')).toMatchObject({ serverKey: 'redis-queue', operation: 'install' });
    expect(servers.installs).toEqual([{ key: 'redis-queue', actorUserId: 'usr_owner' }]);
  });

  it('AC-bgr-21, AC-bgr-30 (QA-BGR-F2): the install of a missing server already running rides along; one of a server already up does not', async () => {
    const { service, servers } = setup();
    servers.up.delete('redis-cache');
    servers.up.delete('redis-queue');
    const job = { id: '31', serverKey: 'redis-cache', operation: 'install', state: 'running', step: 'starting', steps: [], error: null, createdAt: '', finishedAt: null } as const;
    servers.running.set('redis-cache', job);
    expect(await service.decidePlan({ needed: true, declared: ['REDIS_URL'] }, 'queue-probe')).toMatchObject({ plan: 'install', missing: ['redis-cache', 'redis-queue'], installJob: job });

    servers.up.add('redis-cache');
    const next = await service.decidePlan({ needed: true, declared: ['REDIS_URL'] }, 'queue-probe');
    expect(next).toMatchObject({ plan: 'install', missing: ['redis-queue'] });
    expect(next).not.toHaveProperty('installJob');
  });

  it('AC-bgr-45 (BR-bgr-22): the image and a VPS from before the helper get the external URL, with the reason', async () => {
    const { service, servers } = setup();
    servers.form = 'image';
    expect(await service.decidePlan({ needed: true, declared: ['REDIS_URL'] }, 'queue-probe')).toMatchObject({ plan: 'external', reason: 'image', prefix: 'queue-probe:' });
    servers.form = 'legacy_vps';
    expect(await service.decidePlan({ needed: true, declared: ['REDIS_URL'] }, 'queue-probe')).toMatchObject({ plan: 'external', reason: 'helper_missing' });
    expect(await service.decidePlan({ needed: false, declared: [] }, 'queue-probe')).toEqual({ needed: false, plan: null });
  });
});

describe('provisionForInstall — RULE-bgr-13, AC-bgr-30', () => {
  it('the user on both servers with the rules of each version, ACL SAVE, the row, and the four variables', async () => {
    const { service, servers, prisma, adapter, audit } = setup();
    servers.cache.version = '6.0.16';
    const created = await service.provisionForInstall(APP);

    expect(servers.cache.users.get('queue-probe')).toEqual({ password: PASSWORD, rules: ['~queue-probe:*', '+@all', '-@admin', '-@dangerous', '-scan', '-randomkey', '+info', '+client|setname', '+client|getname'] });
    expect(servers.queue.users.get('queue-probe')!.rules).toContain('&queue-probe:*');
    expect(servers.cache.saves + servers.queue.saves).toBe(2);
    expect([...prisma.rows.values()]).toEqual([expect.objectContaining({ appId: 9n, kind: 'managed', prefix: 'queue-probe:', username: 'queue-probe' })]);
    expect(created.variables).toEqual({
      PROJECT_CACHE_REDIS_URL: `redis://queue-probe:${PASSWORD}@127.0.0.1:6379`,
      PROJECT_QUEUE_REDIS_URL: `redis://queue-probe:${PASSWORD}@127.0.0.1:6380`,
      REDIS_URL: `redis://queue-probe:${PASSWORD}@127.0.0.1:6379`,
      PROJECT_REDIS_KEY_PREFIX: 'queue-probe:',
    });
    expect(created.secrets).toContain(PASSWORD);
    await audit.flush();
    expect(JSON.stringify(adapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain(PASSWORD);
  });

  it('RULE-bgr-20: a failure on the second server removes the user from the first and the row, keeping the password out of the error', async () => {
    const { service, servers, prisma } = setup();
    servers.queue.failSetUser = true;
    const failure = await service.provisionForInstall(APP).catch((err: Error) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(PASSWORD);
    expect(servers.cache.users.has('queue-probe')).toBe(false);
    expect(prisma.rows.size).toBe(0);
  });

  it('the rollback of a failed install removes the user from both servers and the row', async () => {
    const { service, servers, prisma } = setup();
    const created = await service.provisionForInstall(APP);
    await created.remove();
    expect(servers.cache.users.has('queue-probe') || servers.queue.users.has('queue-probe')).toBe(false);
    expect(prisma.rows.size).toBe(0);
  });
});

describe('the external Redis — AC-bgr-45, BR-bgr-22', () => {
  it('redis://user:password@host:port, the shape only; the host recorded, the four variables from the one URL', async () => {
    expect(parseExternalRedisUrl('redis://app:s3cret@redis.exemplo.com:6380')).toEqual({ host: 'redis.exemplo.com', port: 6380 });
    expect(parseExternalRedisUrl('rediss://app:s3cret@redis.exemplo.com')).toEqual({ host: 'redis.exemplo.com', port: 6379 });
    for (const bad of ['redis://redis.exemplo.com:6379', 'http://a:b@c:1', 'redis://a:b@c:99999', 'redis://a:b@c:6379/x', '']) expect(parseExternalRedisUrl(bad), bad).toBeNull();

    const { service, prisma } = setup();
    const recorded = await service.recordExternalForInstall({ ...APP, url: 'redis://app:s3cret@redis.exemplo.com:6380' });
    expect(recorded.host).toBe('redis.exemplo.com');
    expect(recorded.variables).toEqual(externalRedisVariables('queue-probe', 'redis://app:s3cret@redis.exemplo.com:6380'));
    expect(recorded.variables.PROJECT_REDIS_KEY_PREFIX).toBe('queue-probe:');
    expect([...prisma.rows.values()]).toEqual([expect.objectContaining({ kind: 'external', host: 'redis.exemplo.com' })]);
    expect(JSON.stringify([...prisma.rows.values()], (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain('s3cret');
  });
});

describe('removeForUninstall — AC-bgr-31, RULE-bgr-08', () => {
  it('AC-bgr-31: dumps the prefix of each server, then deletes its keys and the user on both', async () => {
    const { service, servers, dumped } = setup();
    await service.provisionForInstall(APP);
    for (const key of ['queue-probe:jobs:1', 'queue-probe:jobs:2', 'outro-app:x']) servers.queue.keys.add(key);
    servers.cache.keys.add('queue-probe:cache:a');

    const removal = await service.removeForUninstall(APP);

    expect(dumped).toEqual([
      { serverKey: 'redis-cache', match: 'queue-probe:*', target: 'queue-probe-cache' },
      { serverKey: 'redis-queue', match: 'queue-probe:*', target: 'queue-probe-queue' },
    ]);
    expect(removal).toEqual({ kind: 'managed', prefix: 'queue-probe:', dumpFiles: ['queue-probe-cache-20261013-090000Z.jsonl', 'queue-probe-queue-20261013-090000Z.jsonl'] });
    expect([...servers.queue.keys]).toEqual(['outro-app:x']);
    expect(servers.cache.keys.size).toBe(0);
    expect(servers.cache.users.has('queue-probe') || servers.queue.users.has('queue-probe')).toBe(false);
  });

  it('BR-bgr-15: a dump that fails removes nothing', async () => {
    const { service, servers } = setup({ dumpFails: true });
    await service.provisionForInstall(APP);
    servers.queue.keys.add('queue-probe:jobs:1');
    const failure = await service.removeForUninstall(APP).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(AppRedisDumpFailedError);
    expect((failure as AppRedisDumpFailedError).dumpCause).toBe('disk_full');
    expect(servers.queue.keys.has('queue-probe:jobs:1')).toBe(true);
    expect(servers.queue.users.has('queue-probe')).toBe(true);
  });

  it('an external Redis is never touched; an app without Redis has nothing to remove', async () => {
    const { service, servers } = setup();
    await service.recordExternalForInstall({ ...APP, url: 'redis://app:s3cret@redis.exemplo.com:6380' });
    expect(await service.removeForUninstall(APP)).toEqual({ kind: 'external', prefix: 'queue-probe:', dumpFiles: [] });
    expect(servers.cache.commands).toEqual([]);
    expect(await service.removeForUninstall({ ...APP, appId: 77n })).toEqual({ kind: 'none', dumpFiles: [] });
  });
});

describe('status — the card (AC-bgr-44, IF-bgr-12)', () => {
  it('prefix, user, the keys on each server and the names of the four variables — never a URL', async () => {
    const { service, servers } = setup();
    await service.provisionForInstall(APP);
    servers.queue.keys.add('queue-probe:jobs:1');
    servers.queue.keys.add('queue-probe:jobs:2');
    const status = await service.status('queue-probe');
    expect(status).toEqual({
      used: true,
      kind: 'managed',
      prefix: 'queue-probe:',
      username: 'queue-probe',
      keys: { cache: 0, queue: 2 },
      variables: ['PROJECT_CACHE_REDIS_URL', 'PROJECT_QUEUE_REDIS_URL', 'REDIS_URL', 'PROJECT_REDIS_KEY_PREFIX'],
    });
    expect(JSON.stringify(status)).not.toContain(PASSWORD);
  });

  it('"Este app não usa Redis" — and an unknown app is null', async () => {
    const { service, prisma } = setup();
    prisma.apps.set('db-probe', 3n);
    expect(await service.status('db-probe')).toEqual({ used: false });
    expect(await service.status('ninguem')).toBeNull();
    expect(managedRedisVariables('a', 'b', { cache: 1, queue: 2 }).REDIS_URL).toBe('redis://a:b@127.0.0.1:1');
  });
});
