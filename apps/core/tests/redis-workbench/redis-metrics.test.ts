import { describe, expect, it } from 'vitest';

import { capPolicy, readMetrics } from '../../src/redis-workbench/redis-metrics.js';
import { FakeRedis } from './fake-redis.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32) — the metrics of the
// cache and of the queue: keys of the server and of the prefix, memory and cap,
// what happens at the cap, hits on the cache, BullMQ jobs on the queue.

describe('the Redis metrics — AC-bgr-32', () => {
  it('the queue: the prefix\'s BullMQ jobs waiting and failed, never evicting, AOF', async () => {
    const redis = new FakeRedis();
    redis.hash('queue-probe:bull:jobs:meta', { opts: '{}' });
    redis.list('queue-probe:bull:jobs:wait', ['5', '6', '7']);
    redis.zset('queue-probe:bull:jobs:failed', { '3': 1, '4': 2 });
    redis.hash('queue-probe:bull:mails:meta', { opts: '{}' });
    redis.list('queue-probe:bull:mails:wait', ['1']);
    redis.hash('outro-app:bull:jobs:meta', { opts: '{}' });
    redis.list('outro-app:bull:jobs:wait', ['9', '9', '9', '9']);

    const metrics = await readMetrics(redis.client(), { server: 'queue', prefix: 'queue-probe:' });

    expect(metrics).toEqual({
      keysTotal: 7,
      keysPrefix: 5,
      keysCapped: false,
      memoryUsed: 2 * 1024 * 1024,
      memoryMax: 256 * 1024 * 1024,
      policy: 'never_evicts',
      persistence: 'aof',
      jobsWaiting: 4,
      jobsFailed: 2,
      queues: ['jobs', 'mails'],
    });
  });

  it('the cache: hits and misses of the server, evicting the least used, no disk', async () => {
    const redis = new FakeRedis();
    redis.info = { ...redis.info, maxmemory_policy: 'allkeys-lru', aof_enabled: '0' };
    redis.set('queue-probe:cache:a', '1');
    const metrics = await readMetrics(redis.client(), { server: 'cache', prefix: 'queue-probe:' });
    expect(metrics).toMatchObject({ keysPrefix: 1, policy: 'evicts_lru', persistence: 'none', hits: 90, misses: 10 });
    expect(metrics.jobsWaiting).toBeUndefined();
    expect(capPolicy('volatile-ttl')).toBe('other');
  });
});
