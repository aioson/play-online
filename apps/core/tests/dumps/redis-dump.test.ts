import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-redis-app, RULE-bgr-08) — the JSONL of a Redis
// dump: one `{ key, ttl, value }` line per key, read with SCAN MATCH page by
// page, a key that vanished between SCAN and DUMP skipped, the causes the
// uninstall shows. The RESTORE of each line runs against real Redis 6.0 and 7
// in `tests/e2e/app-redis-acl.test.ts`.

const server = vi.hoisted(() => ({
  pages: [] as Array<[string, string[]]>,
  values: new Map<string, { value: Buffer | null; ttl: number }>(),
  scans: [] as unknown[][],
  refuse: false,
}));

vi.mock('ioredis', () => ({
  Redis: class {
    on() {
      return this;
    }
    async connect() {
      if (server.refuse) throw new Error('connect ECONNREFUSED 127.0.0.1:6380');
    }
    async scan(...args: unknown[]) {
      server.scans.push(args);
      return server.pages.shift() ?? ['0', []];
    }
    async dumpBuffer(key: string) {
      return server.values.get(key)?.value ?? null;
    }
    async pttl(key: string) {
      return server.values.get(key)?.ttl ?? -2;
    }
    disconnect() {}
  },
}));

const { runRedisDump } = await import('../../src/dumps/redis-dump.js');
const SOURCE = { port: 6380, user: 'aioson_admin', password: 'pw', match: 'queue-probe:*' };

describe('runRedisDump — the JSONL (RULE-bgr-08)', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'redis-dump-'));
    server.pages = [];
    server.values.clear();
    server.scans = [];
    server.refuse = false;
  });

  it('AC-bgr-31: one line per key with its TTL and its DUMP payload in base64, across SCAN pages of 200', async () => {
    server.pages = [
      ['17', ['queue-probe:jobs:1', 'queue-probe:gone']],
      ['0', ['queue-probe:cache:a']],
    ];
    server.values.set('queue-probe:jobs:1', { value: Buffer.from([0x0e, 0x01, 0xff]), ttl: -1 });
    server.values.set('queue-probe:cache:a', { value: Buffer.from('payload'), ttl: 59_000 });

    const result = await runRedisDump(SOURCE, join(dir, 'queue-probe-queue.jsonl'));

    expect(result).toEqual({ keys: 2, bytes: readFileSync(join(dir, 'queue-probe-queue.jsonl')).length });
    expect(readFileSync(join(dir, 'queue-probe-queue.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))).toEqual([
      { key: 'queue-probe:jobs:1', ttl: -1, value: Buffer.from([0x0e, 0x01, 0xff]).toString('base64') },
      { key: 'queue-probe:cache:a', ttl: 59_000, value: Buffer.from('payload').toString('base64') },
    ]);
    expect(server.scans).toEqual([
      ['0', 'MATCH', 'queue-probe:*', 'COUNT', 200],
      ['17', 'MATCH', 'queue-probe:*', 'COUNT', 200],
    ]);
  });

  it('an unreachable server is server_unreachable; an existing file is never overwritten', async () => {
    server.refuse = true;
    await expect(runRedisDump(SOURCE, join(dir, 'a.jsonl'))).rejects.toMatchObject({ dumpCause: 'server_unreachable' });

    server.refuse = false;
    writeFileSync(join(dir, 'b.jsonl'), 'kept');
    await expect(runRedisDump(SOURCE, join(dir, 'b.jsonl'))).rejects.toMatchObject({ dumpCause: 'failed' });
    expect(readFileSync(join(dir, 'b.jsonl'), 'utf8')).toBe('kept');
  });
});
