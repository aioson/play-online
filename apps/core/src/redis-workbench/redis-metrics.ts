import type { RedisCommandClient } from '../db-servers/redis-client.js';
import { parseInfo } from '../db-servers/redis-client.js';
import { countKeys } from './key-browser.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32) — the metrics of one
// server for one prefix, like the desktop (`redis_bench.rs:321-370`): the
// server's keys and the prefix's, memory used and cap, what happens at the cap
// (the policy, for the owner to read in plain words), and on the cache the
// hits and misses since the server started; on the queue the BullMQ jobs of
// the prefix waiting and failed (`<prefix>…bull:<queue>:meta`).

export type CapPolicy = 'evicts_lru' | 'never_evicts' | 'other';

export interface RedisMetrics {
  keysTotal: number;
  keysPrefix: number;
  keysCapped: boolean;
  memoryUsed: number;
  memoryMax: number;
  policy: CapPolicy;
  /** The server writes to disk: AOF every second (the queue) or not at all (the cache). */
  persistence: 'aof' | 'none';
  /** Cache: keyspace hits and misses of the whole server (Redis does not split them by app). */
  hits?: number;
  misses?: number;
  /** Queue: the prefix's BullMQ jobs. */
  jobsWaiting?: number;
  jobsFailed?: number;
  queues?: string[];
}

export function capPolicy(policy: string | undefined): CapPolicy {
  if (policy === 'allkeys-lru' || policy === 'volatile-lru' || policy === 'allkeys-lfu' || policy === 'volatile-lfu') return 'evicts_lru';
  if (policy === 'noeviction') return 'never_evicts';
  return 'other';
}

/** The prefix's BullMQ queues with their waiting and failed jobs (first 50 queues). */
export async function bullCounts(client: RedisCommandClient, prefix: string): Promise<{ waiting: number; failed: number; queues: string[] }> {
  const metas = new Set<string>();
  let cursor = '0';
  for (let round = 0; round < 100; round += 1) {
    const [next, keys] = (await client.call('SCAN', cursor, 'MATCH', `${prefix}*bull:*:meta`, 'COUNT', 1000)) as [unknown, unknown[]];
    for (const key of keys) metas.add(String(key));
    cursor = String(next);
    if (cursor === '0') break;
  }
  let waiting = 0;
  let failed = 0;
  const queues: string[] = [];
  for (const meta of [...metas].sort().slice(0, 50)) {
    const base = meta.slice(0, -':meta'.length);
    waiting += Number(await client.call('LLEN', `${base}:wait`).catch(() => 0));
    failed += Number(await client.call('ZCARD', `${base}:failed`).catch(() => 0));
    queues.push(base.slice(base.lastIndexOf(':') + 1));
  }
  return { waiting, failed, queues };
}

export async function readMetrics(client: RedisCommandClient, input: { server: 'cache' | 'queue'; prefix: string }): Promise<RedisMetrics> {
  const prefixKeys = await countKeys(client, `${input.prefix}*`);
  const memory = parseInfo(String(await client.call('INFO', 'memory')));
  const persistence = parseInfo(String(await client.call('INFO', 'persistence')));
  const metrics: RedisMetrics = {
    keysTotal: Number(await client.call('DBSIZE')),
    keysPrefix: prefixKeys.count,
    keysCapped: prefixKeys.capped,
    memoryUsed: Number(memory.get('used_memory') ?? 0),
    memoryMax: Number(memory.get('maxmemory') ?? 0),
    policy: capPolicy(memory.get('maxmemory_policy')),
    persistence: persistence.get('aof_enabled') === '1' ? 'aof' : 'none',
  };
  if (input.server === 'queue') {
    const bull = await bullCounts(client, input.prefix);
    return { ...metrics, jobsWaiting: bull.waiting, jobsFailed: bull.failed, queues: bull.queues };
  }
  const stats = parseInfo(String(await client.call('INFO', 'stats')));
  return { ...metrics, hits: Number(stats.get('keyspace_hits') ?? 0), misses: Number(stats.get('keyspace_misses') ?? 0) };
}
