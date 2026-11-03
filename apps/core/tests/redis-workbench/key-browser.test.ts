import { describe, expect, it } from 'vitest';

import { countKeys, prefixPattern, requireInPrefix, scanKeys } from '../../src/redis-workbench/key-browser.js';
import { readValue } from '../../src/redis-workbench/value-reader.js';
import { FakeRedis } from './fake-redis.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32) — the keys of one
// prefix: MATCH always inside the prefix, pages of 200 by the SCAN cursor,
// filters by text and type, never KEYS; the value by type with its cuts.

function seeded(): FakeRedis {
  const redis = new FakeRedis();
  redis.set('queue-probe:cache:last-visit', 'agora', 60_000);
  redis.hash('queue-probe:bull:jobs:1', { name: 'boot', attemptsMade: '1' });
  redis.list('queue-probe:bull:jobs:wait', ['2', '3']);
  redis.zset('queue-probe:bull:jobs:failed', { '4': 1 });
  redis.set('outro-app:x', 'não é seu');
  return redis;
}

describe('the key browser — AC-bgr-32', () => {
  it('the pattern always starts with the prefix; a plain filter matches anywhere after it', () => {
    expect(prefixPattern('queue-probe:')).toBe('queue-probe:*');
    expect(prefixPattern('queue-probe:', 'bull:*')).toBe('queue-probe:bull:*');
    expect(prefixPattern('queue-probe:', 'queue-probe:cache:*')).toBe('queue-probe:cache:*');
    expect(prefixPattern('queue-probe:', 'wait')).toBe('queue-probe:*wait*');
    expect(prefixPattern('queue-probe:', '*')).toBe('queue-probe:*');
    expect(() => prefixPattern('queue-probe:', 'a\u0001')).toThrow(expect.objectContaining({ code: 'pattern_invalid' }));
    expect(() => requireInPrefix('queue-probe:', 'outro-app:x')).toThrow(expect.objectContaining({ code: 'key_outside_prefix' }));
    expect(() => requireInPrefix('queue-probe:', 'queue-probe:x')).not.toThrow();
  });

  it('AC-bgr-32: SCAN MATCH <prefix>* COUNT 200 — never KEYS, never another app\'s key — with type and TTL', async () => {
    const redis = seeded();
    const page = await scanKeys(redis.client(), { prefix: 'queue-probe:' });
    expect(page.cursor).toBe('0');
    expect(page.keys).toEqual([
      { key: 'queue-probe:bull:jobs:1', type: 'hash', ttlMs: -1 },
      { key: 'queue-probe:bull:jobs:failed', type: 'zset', ttlMs: -1 },
      { key: 'queue-probe:bull:jobs:wait', type: 'list', ttlMs: -1 },
      { key: 'queue-probe:cache:last-visit', type: 'string', ttlMs: 60_000 },
    ]);
    expect(redis.commands.filter(([name]) => name === 'SCAN')).toEqual([['SCAN', '0', 'MATCH', 'queue-probe:*', 'COUNT', '200']]);
    expect(redis.commands.some(([name]) => name === 'KEYS')).toBe(false);
  });

  it('filters by text and by type; pages of 200 follow the cursor as text', async () => {
    const redis = seeded();
    expect((await scanKeys(redis.client(), { prefix: 'queue-probe:', filter: 'wait' })).keys.map((row) => row.key)).toEqual(['queue-probe:bull:jobs:wait']);
    expect((await scanKeys(redis.client(), { prefix: 'queue-probe:', type: 'hash' })).keys.map((row) => row.key)).toEqual(['queue-probe:bull:jobs:1']);
    await expect(scanKeys(redis.client(), { prefix: 'queue-probe:', type: 'graph' })).rejects.toMatchObject({ code: 'type_invalid' });
    await expect(scanKeys(redis.client(), { prefix: 'queue-probe:', cursor: '12abc' })).rejects.toMatchObject({ code: 'cursor_invalid' });

    const many = new FakeRedis();
    for (let i = 0; i < 450; i += 1) many.set(`queue-probe:k:${String(i).padStart(3, '0')}`, 'v');
    many.scanBatch = 150;
    const first = await scanKeys(many.client(), { prefix: 'queue-probe:' });
    expect(first.keys).toHaveLength(300);
    expect(first.cursor).toBe('300');
    const second = await scanKeys(many.client(), { prefix: 'queue-probe:', cursor: first.cursor });
    expect(second.keys).toHaveLength(150);
    expect(second.cursor).toBe('0');
    expect(await countKeys(many.client(), 'queue-probe:*', 200)).toEqual({ count: 200, capped: true });
  });

  it('AC-bgr-32: the value by type — text, hash, list, sorted set — with the full size', async () => {
    const redis = seeded();
    redis.set('queue-probe:big', 'x'.repeat(300 * 1024));
    redis.sset('queue-probe:tags', ['a', 'b']);
    const client = redis.client();
    expect(await readValue(client, 'queue-probe:cache:last-visit')).toEqual({ key: 'queue-probe:cache:last-visit', type: 'string', ttlMs: 60_000, value: { kind: 'string', text: 'agora', size: 5, truncated: false } });
    const big = await readValue(client, 'queue-probe:big');
    expect(big.value).toMatchObject({ kind: 'string', size: 300 * 1024, truncated: true });
    expect((big.value as { text: string }).text).toHaveLength(256 * 1024);
    expect((await readValue(client, 'queue-probe:bull:jobs:1')).value).toEqual({ kind: 'hash', entries: [['name', 'boot'], ['attemptsMade', '1']], total: 2 });
    expect((await readValue(client, 'queue-probe:bull:jobs:wait')).value).toEqual({ kind: 'list', items: ['2', '3'], total: 2 });
    expect((await readValue(client, 'queue-probe:tags')).value).toEqual({ kind: 'set', members: ['a', 'b'], total: 2 });
    expect((await readValue(client, 'queue-probe:bull:jobs:failed')).value).toEqual({ kind: 'zset', entries: [['4', 1]], total: 1 });
    expect((await readValue(client, 'queue-probe:gone')).value).toEqual({ kind: 'missing' });
  });
});
