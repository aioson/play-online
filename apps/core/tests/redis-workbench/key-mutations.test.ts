import { describe, expect, it } from 'vitest';

import { MAX_TTL_SECONDS, validateTtl } from '../../src/redis-workbench/key-mutations.js';
import { OTHER_SESSION, OWNER, workbenchKit } from './workbench-kit.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-33, RULE-bgr-14,
// RULE-bgr-08) — the writes of the Redis workbench: refused without the seal
// of this session on this prefix and server; TTL from 1 s to 30 days; delete
// with "Desfazer" for 10 s, with the time left; empty the prefix or the server
// only after the dump, nothing deleted when the dump fails.

describe('the Redis workbench writes — AC-bgr-33', () => {
  it('RULE-bgr-14: without the seal every write is refused; the seal is per session, prefix and server', async () => {
    const kit = workbenchKit();
    kit.queue.set('queue-probe:x', '1');
    const input = { server: 'queue' as const, prefix: 'queue-probe:', key: 'queue-probe:x' };
    await expect(kit.workbench.setTtl({ ...input, ttlSeconds: 60 }, OWNER)).rejects.toMatchObject({ code: 'write_locked' });
    await expect(kit.workbench.deleteKey(input, OWNER)).rejects.toMatchObject({ code: 'write_locked' });
    await expect(kit.workbench.flushPrefix({ ...input, typedName: 'queue-probe:' }, OWNER)).rejects.toMatchObject({ code: 'write_locked' });

    await expect(kit.workbench.grantWrite({ server: 'queue', prefix: 'queue-probe:', typedName: 'loja:' }, OWNER)).rejects.toMatchObject({ code: 'typed_name_mismatch' });
    await kit.unlock('queue');
    await expect(kit.workbench.deleteKey(input, OTHER_SESSION)).rejects.toMatchObject({ code: 'write_locked' });
    await expect(kit.workbench.deleteKey({ ...input, server: 'cache' }, OWNER)).rejects.toMatchObject({ code: 'write_locked' });
    expect(kit.queue.data.has('queue-probe:x')).toBe(true);
    expect((await kit.workbench.overview(OWNER.sessionKey)).seals).toEqual({ 'queue:queue-probe:': '2026-10-13T10:10:00.000Z' });

    await kit.workbench.revokeWrite({ server: 'queue', prefix: 'queue-probe:' }, OWNER);
    await expect(kit.workbench.deleteKey(input, OWNER)).rejects.toMatchObject({ code: 'write_locked' });
  });

  it('AC-bgr-33: TTL from 1 second to 30 days, or none; a key outside the prefix is refused even with the seal', async () => {
    expect(() => validateTtl(0)).toThrow(expect.objectContaining({ code: 'ttl_invalid' }));
    expect(() => validateTtl(MAX_TTL_SECONDS + 1)).toThrow(expect.objectContaining({ code: 'ttl_invalid' }));
    expect(() => validateTtl(1.5)).toThrow(expect.objectContaining({ code: 'ttl_invalid' }));
    expect(() => validateTtl(null)).not.toThrow();

    const kit = workbenchKit();
    kit.queue.set('queue-probe:x', '1');
    kit.queue.set('loja:x', '1');
    await kit.unlock('queue');
    expect(await kit.workbench.setTtl({ server: 'queue', prefix: 'queue-probe:', key: 'queue-probe:x', ttlSeconds: 3600 }, OWNER)).toEqual({ ttlMs: 3_600_000 });
    expect(await kit.workbench.setTtl({ server: 'queue', prefix: 'queue-probe:', key: 'queue-probe:x', ttlSeconds: null }, OWNER)).toEqual({ ttlMs: -1 });
    await expect(kit.workbench.setTtl({ server: 'queue', prefix: 'queue-probe:', key: 'loja:x', ttlSeconds: 60 }, OWNER)).rejects.toMatchObject({ code: 'key_outside_prefix' });
    await expect(kit.workbench.setTtl({ server: 'queue', prefix: 'queue-probe:', key: 'queue-probe:gone', ttlSeconds: 60 }, OWNER)).rejects.toMatchObject({ code: 'key_missing' });
  });

  it('AC-bgr-33: delete keeps the key 10 s; "Desfazer" brings it back with the time it had left, to the same session only', async () => {
    const kit = workbenchKit();
    kit.queue.set('queue-probe:sessao', 'dados', 60_000);
    await kit.unlock('queue');
    const deleted = await kit.workbench.deleteKey({ server: 'queue', prefix: 'queue-probe:', key: 'queue-probe:sessao' }, OWNER);
    expect(deleted.until.getTime() - 1_000_000).toBe(10_000);
    expect(kit.queue.data.has('queue-probe:sessao')).toBe(false);

    await expect(kit.workbench.undoDelete({ undoToken: deleted.undoToken }, OTHER_SESSION)).rejects.toMatchObject({ code: 'undo_expired' });
    kit.advance(4_000);
    expect(await kit.workbench.undoDelete({ undoToken: deleted.undoToken }, OWNER)).toEqual({ key: 'queue-probe:sessao' });
    expect(kit.queue.data.get('queue-probe:sessao')).toMatchObject({ type: 'string', value: 'dados' });
    expect(Number(await kit.queue.client().call('PTTL', 'queue-probe:sessao'))).toBe(56_000);
    await expect(kit.workbench.undoDelete({ undoToken: deleted.undoToken }, OWNER)).rejects.toMatchObject({ code: 'undo_expired' });
  });

  it('the 10 seconds end; a new key of the same name is never overwritten', async () => {
    const kit = workbenchKit();
    kit.queue.set('queue-probe:a', '1');
    kit.queue.set('queue-probe:b', '2');
    await kit.unlock('queue');
    const late = await kit.workbench.deleteKey({ server: 'queue', prefix: 'queue-probe:', key: 'queue-probe:a' }, OWNER);
    kit.advance(10_000);
    await expect(kit.workbench.undoDelete({ undoToken: late.undoToken }, OWNER)).rejects.toMatchObject({ code: 'undo_expired' });

    const taken = await kit.workbench.deleteKey({ server: 'queue', prefix: 'queue-probe:', key: 'queue-probe:b' }, OWNER);
    kit.queue.set('queue-probe:b', 'nova');
    await expect(kit.workbench.undoDelete({ undoToken: taken.undoToken }, OWNER)).rejects.toMatchObject({ code: 'key_exists' });
    expect(kit.queue.data.get('queue-probe:b')).toMatchObject({ value: 'nova' });
  });

  it('RULE-bgr-08: emptying the prefix dumps it first and touches no other app; a failed dump deletes nothing', async () => {
    const kit = workbenchKit();
    for (const key of ['queue-probe:a', 'queue-probe:b', 'loja:a']) kit.queue.set(key, '1');
    await kit.unlock('queue');
    await expect(kit.workbench.flushPrefix({ server: 'queue', prefix: 'queue-probe:', typedName: 'queue' }, OWNER)).rejects.toMatchObject({ code: 'typed_name_mismatch' });
    expect(await kit.workbench.flushPrefix({ server: 'queue', prefix: 'queue-probe:', typedName: 'queue-probe' }, OWNER)).toEqual({ dumpFile: 'queue-probe-queue-20261013-100000Z.jsonl', deleted: 2 });
    expect(kit.dumped).toEqual([{ serverKey: 'redis-queue', match: 'queue-probe:*', target: 'queue-probe-queue', targetKind: 'redis_prefix' }]);
    expect([...kit.queue.data.keys()]).toEqual(['loja:a']);

    const failing = workbenchKit({ dumpFails: true });
    failing.queue.set('queue-probe:a', '1');
    await failing.unlock('queue');
    await expect(failing.workbench.flushPrefix({ server: 'queue', prefix: 'queue-probe:', typedName: 'queue-probe:' }, OWNER)).rejects.toMatchObject({ code: 'dump_failed', cause_: 'disk_full' });
    expect(failing.queue.data.has('queue-probe:a')).toBe(true);
  });

  it('AC-bgr-33: emptying the whole server is typed by its name and dumped first', async () => {
    const kit = workbenchKit();
    for (const key of ['queue-probe:a', 'loja:a']) kit.cache.set(key, '1');
    await kit.unlock('cache');
    await expect(kit.workbench.flushServer({ server: 'cache', prefix: 'queue-probe:', typedName: 'cache' }, OWNER)).rejects.toMatchObject({ code: 'typed_name_mismatch' });
    expect(await kit.workbench.flushServer({ server: 'cache', prefix: 'queue-probe:', typedName: 'redis-cache' }, OWNER)).toEqual({ dumpFile: 'redis-cache-20261013-100000Z.jsonl' });
    expect(kit.dumped).toEqual([{ serverKey: 'redis-cache', match: '*', target: 'redis-cache', targetKind: 'redis_server' }]);
    expect(kit.cache.data.size).toBe(0);
  });
});
