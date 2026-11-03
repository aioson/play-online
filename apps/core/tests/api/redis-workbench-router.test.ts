import { describe, expect, it } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { sessionKeyOf } from '../../src/sql-workbench/write-grants.js';
import { APP_PASSWORD, workbenchKit } from '../redis-workbench/workbench-kit.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, IF-bgr-13, AC-bgr-34, AC-bgr-38)
// — `redisWorkbench.*` through the real router: the session of the seal is the
// hashed `x-actor-user`; FORBIDDEN without the seal; the console answers the
// refusals and the confirmation of FLUSHALL, and runs with the app's own user;
// the audit names who, the prefix and the server for the unlock, the TTL, the
// deleted key, the console write and the flush — never a value nor a password.

function caller(kit: ReturnType<typeof workbenchKit>, userId = 'usr_owner') {
  const services = { redisWorkbench: kit.workbench } as unknown as AppServices;
  const ctx: Context = { services, auth: { authenticated: true }, actor: { kind: 'panel', userId } } as Context;
  return appRouter.createCaller(ctx).redisWorkbench;
}

const Q = { server: 'queue' as const, prefix: 'queue-probe:' };

describe('redisWorkbench router — IF-bgr-13', () => {
  it('servers: the servers, the apps\' prefixes and this session\'s seals', async () => {
    const kit = workbenchKit();
    const api = caller(kit);
    await api.grantWrite({ ...Q, typedName: 'queue-probe:' });
    expect(await api.servers()).toEqual({
      form: 'vps',
      servers: [
        { server: 'cache', installed: true, port: 6379 },
        { server: 'queue', installed: true, port: 6380 },
      ],
      prefixes: [
        { prefix: 'loja:', slug: 'loja' },
        { prefix: 'queue-probe:', slug: 'queue-probe' },
      ],
      seals: { 'queue:queue-probe:': '2026-10-13T10:10:00.000Z' },
    });
    expect(kit.grants.open.has(`${sessionKeyOf('usr_owner')}|redis_prefix|queue:queue-probe:`)).toBe(true);
    expect((await caller(kit, 'usr_coadmin').servers()).seals).toEqual({});
  });

  it('FORBIDDEN without the seal; an unknown prefix is NOT_FOUND; a bad TTL never reaches the service', async () => {
    const kit = workbenchKit();
    kit.queue.set('queue-probe:x', '1');
    const api = caller(kit);
    await expect(api.deleteKey({ ...Q, key: 'queue-probe:x' })).rejects.toMatchObject({ code: 'FORBIDDEN', message: expect.stringMatching(/^write_locked:/) });
    await expect(api.keys({ server: 'queue', prefix: 'ninguem:' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(api.setTtl({ ...Q, key: 'queue-probe:x', ttlSeconds: 2_592_001 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('AC-bgr-34: the console refuses, suggests SCAN, routes FLUSHALL to the confirmation, and runs as the app', async () => {
    const kit = workbenchKit();
    kit.queue.set('queue-probe:x', 'valor');
    kit.queue.set('loja:x', 'da loja');
    const api = caller(kit);
    expect(await api.console({ ...Q, command: 'CONFIG GET maxmemory' })).toEqual({ outcome: 'refused', code: 'reserved', command: 'CONFIG' });
    expect(await api.console({ ...Q, command: 'KEYS *' })).toEqual({ outcome: 'refused', code: 'keys', command: 'KEYS', hint: 'scan' });
    expect(await api.console({ ...Q, command: 'FLUSHALL' })).toEqual({ outcome: 'confirm_flush' });
    expect(await api.console({ ...Q, command: 'GET loja:x' })).toEqual({ outcome: 'refused', code: 'outside_prefix', command: 'GET' });
    expect(await api.console({ ...Q, command: 'DEL x' })).toEqual({ outcome: 'refused', code: 'write_locked', command: 'DEL' });
    expect(await api.console({ ...Q, command: 'TTL queue-probe:x' })).toEqual({ outcome: 'output', text: '(integer) -1', error: false });
    expect(await api.console({ ...Q, command: 'GET x' })).toEqual({ outcome: 'output', text: '"valor"', error: false });
    expect(await api.console({ ...Q, command: 'SCAN 0' })).toEqual({ outcome: 'output', text: '1) "0"\n2) 1) "queue-probe:x"', error: false });
    expect(await api.console({ ...Q, command: 'DBSIZE' })).toEqual({ outcome: 'output', text: '(integer) 1', error: false });
    expect(await api.console({ ...Q, command: 'LRANGE x 0 -1' })).toMatchObject({ outcome: 'output', error: true, text: expect.stringMatching(/^\(error\) /) });
    // GET and TTL ran with the app's own user, read from its .env; SCAN and DBSIZE with the administrator
    expect(kit.opened.filter((c) => c.user === 'queue-probe')).toEqual([
      { port: 6380, user: 'queue-probe', password: APP_PASSWORD },
      { port: 6380, user: 'queue-probe', password: APP_PASSWORD },
      { port: 6380, user: 'queue-probe', password: APP_PASSWORD },
    ]);
  });

  it('AC-bgr-38: unlock, TTL, deleted key, undo, console write and flush in the audit — never a value nor a password', async () => {
    const kit = workbenchKit();
    kit.queue.set('queue-probe:segredo', 'valor-secreto-123');
    kit.queue.set('queue-probe:b', 'outro');
    const api = caller(kit);
    await api.grantWrite({ ...Q, typedName: 'queue-probe' });
    await api.setTtl({ ...Q, key: 'queue-probe:segredo', ttlSeconds: 120 });
    const deleted = await api.deleteKey({ ...Q, key: 'queue-probe:segredo' });
    await api.undoDelete({ undoToken: deleted.undoToken });
    expect(await api.console({ ...Q, command: 'SET novo "valor-do-console"' })).toEqual({ outcome: 'output', text: 'OK', error: false });
    await api.flushPrefix({ ...Q, typedName: 'queue-probe:' });
    await kit.audit.flush();

    expect(kit.adapter.events.map((e) => [e.action, e.appSlug, e.actorUserId, e.result])).toEqual([
      ['db_write_unlock', 'queue-probe', 'usr_owner', 'success'],
      ['redis_ttl_change', 'queue-probe', 'usr_owner', 'success'],
      ['redis_key_delete', 'queue-probe', 'usr_owner', 'success'],
      ['redis_key_delete', 'queue-probe', 'usr_owner', 'success'],
      ['redis_console_write', 'queue-probe', 'usr_owner', 'success'],
      ['redis_flush', 'queue-probe', 'usr_owner', 'success'],
    ]);
    expect(kit.adapter.events[0]!.metadata).toMatchObject({ kind: 'redis_prefix', server: 'queue', prefix: 'queue-probe:' });
    expect(kit.adapter.events[3]!.metadata).toMatchObject({ undone: true });
    expect(kit.adapter.events[4]!.metadata).toEqual({ server: 'queue', prefix: 'queue-probe:', command: 'SET' });
    expect(kit.adapter.events[5]!.metadata).toMatchObject({ scope: 'prefix', deleted: 3, dump_file: 'queue-probe-queue-20261013-100000Z.jsonl' });
    const serialized = JSON.stringify(kit.adapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
    for (const secret of ['valor-secreto-123', 'valor-do-console', APP_PASSWORD, 'admin-pw']) expect(serialized).not.toContain(secret);
  });
});
