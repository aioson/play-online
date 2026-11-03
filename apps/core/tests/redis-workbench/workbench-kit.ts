import { vi } from 'vitest';

import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { DumpError } from '../../src/dumps/sql-dump.js';
import { RedisWorkbench } from '../../src/redis-workbench/redis-workbench-service.js';
import { UndoStore } from '../../src/redis-workbench/key-mutations.js';
import type { GrantKind, GrantTarget } from '../../src/sql-workbench/write-grants.js';
import { FakeRedis } from './fake-redis.js';

// bancos-gerenciados (CAP-bgr-bancada-redis) — the Redis workbench over two
// FakeRedis servers: two apps with a managed Redis (queue-probe, loja), seals
// in memory, the dumps recorded, the credentials each connection opened with.

export const OWNER = { sessionKey: 'session-owner', actorUserId: 'usr_owner' };
export const OTHER_SESSION = { sessionKey: 'session-other', actorUserId: 'usr_coadmin' };
export const APP_PASSWORD = 'AppRedis_pw_0123456789abcdefghijklmnop';

export class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

export class MemoryGrants {
  readonly open = new Map<string, Date>();
  now = () => new Date('2026-10-13T10:00:00Z');
  private id(sessionKey: string, target: GrantTarget): string {
    return `${sessionKey}|${target.kind}|${target.key}`;
  }
  async grant(sessionKey: string, target: GrantTarget): Promise<{ until: Date }> {
    const until = new Date(this.now().getTime() + 600_000);
    this.open.set(this.id(sessionKey, target), until);
    return { until };
  }
  async revoke(sessionKey: string, target: GrantTarget): Promise<void> {
    this.open.delete(this.id(sessionKey, target));
  }
  async active(sessionKey: string, target: GrantTarget): Promise<{ until: Date } | null> {
    const until = this.open.get(this.id(sessionKey, target));
    return until && until > this.now() ? { until } : null;
  }
  async activeByKey(sessionKey: string, kind: GrantKind): Promise<Map<string, Date>> {
    const out = new Map<string, Date>();
    for (const [id, until] of this.open) {
      const [session, k, key] = id.split('|');
      if (session === sessionKey && k === kind && key) out.set(key, until);
    }
    return out;
  }
}

export function workbenchKit(opts: { dumpFails?: boolean; form?: 'vps' | 'image' | 'legacy_vps'; installed?: boolean } = {}) {
  const cache = new FakeRedis();
  const queue = new FakeRedis();
  const adapter = new CapturingAudit();
  const audit = new AuditLogger({ adapter });
  const grants = new MemoryGrants();
  const opened: Array<{ port: number; user: string; password: string }> = [];
  const dumped: Array<{ serverKey: string; match: string; target: string; targetKind: string }> = [];
  let clock = 1_000_000;
  const undo = new UndoStore(() => clock);
  const prisma = {
    appRedis: {
      findMany: vi.fn(async () => [
        { prefix: 'loja:', username: 'loja', app: { id: 4n, slug: 'loja', installDir: '/opt/apps/loja' } },
        { prefix: 'queue-probe:', username: 'queue-probe', app: { id: 9n, slug: 'queue-probe', installDir: '/opt/apps/queue-probe' } },
      ]),
    },
    app: {},
  };
  const installed = opts.installed ?? true;
  const workbench = new RedisWorkbench({
    prisma: prisma as never,
    audit,
    grants,
    servers: {
      installForm: () => opts.form ?? 'vps',
      installed: async (key) => (installed ? { port: key === 'redis-cache' ? 6379 : 6380 } : null),
      adminCredential: async (key) => ({ port: key === 'redis-cache' ? 6379 : 6380, user: 'aioson_admin', password: 'admin-pw' }),
    },
    dumps: {
      dumpRedis: vi.fn(async (input) => {
        if (opts.dumpFails) throw new DumpError('disk_full', 'No space left on device');
        dumped.push({ serverKey: input.serverKey, match: input.source.match, target: input.target, targetKind: input.targetKind });
        return { id: '1', file: `${input.target}-20261013-100000Z.jsonl`, path: '/x', bytes: 1 };
      }),
    },
    open: async (credential) => {
      opened.push(credential);
      return (credential.port === 6379 ? cache : queue).client();
    },
    readEnv: async (path) =>
      path.includes('queue-probe')
        ? {
            PROJECT_CACHE_REDIS_URL: `redis://queue-probe:${APP_PASSWORD}@127.0.0.1:6379`,
            PROJECT_QUEUE_REDIS_URL: `redis://queue-probe:${APP_PASSWORD}@127.0.0.1:6380`,
          }
        : {},
    undo,
  });
  const unlock = (server: 'cache' | 'queue' = 'queue', who = OWNER) => workbench.grantWrite({ server, prefix: 'queue-probe:', typedName: 'queue-probe:' }, who);
  return {
    workbench,
    cache,
    queue,
    adapter,
    audit,
    grants,
    opened,
    dumped,
    unlock,
    advance: (ms: number) => {
      clock += ms;
      cache.now += ms;
      queue.now += ms;
    },
  };
}
