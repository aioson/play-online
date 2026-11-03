import { createWriteStream } from 'node:fs';
import { once } from 'node:events';

import { Redis } from 'ioredis';

import { DumpError } from './sql-dump.js';

// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08) — the dump of Redis keys
// before they are deleted: one JSON line per key with its name, its remaining
// time to live in milliseconds (-1 for none) and the `DUMP` payload in
// base64, so each line goes back with
// `RESTORE <key> <ttl or 0> <payload> REPLACE` (docs/installation.md).
// Keys are read with SCAN (never KEYS), 200 at a time, over the
// administrator connection.

export interface RedisDumpSource {
  port: number;
  user: string;
  password: string;
  /** `SCAN MATCH` — `*` for the whole instance, `<prefix>:*` for one app. */
  match: string;
}

export type RedisDumpLine = { key: string; ttl: number; value: string };

export async function runRedisDump(source: RedisDumpSource, outPath: string): Promise<{ bytes: number; keys: number }> {
  const client = new Redis({
    host: '127.0.0.1',
    port: source.port,
    username: source.user,
    password: source.password,
    lazyConnect: true,
    connectTimeout: 3_000,
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false,
    retryStrategy: () => null,
  });
  client.on('error', () => undefined);
  const out = createWriteStream(outPath, { mode: 0o600, flags: 'wx' });
  let bytes = 0;
  let keys = 0;
  try {
    await client.connect().catch((err: unknown) => {
      throw new DumpError('server_unreachable', err instanceof Error ? err.message : String(err));
    });
    let cursor = '0';
    do {
      const [next, batch] = await client.scan(cursor, 'MATCH', source.match, 'COUNT', 200);
      cursor = next;
      for (const key of batch) {
        const [value, ttl] = await Promise.all([client.dumpBuffer(key), client.pttl(key)]);
        if (value === null) continue;
        const line = `${JSON.stringify({ key, ttl, value: value.toString('base64') } satisfies RedisDumpLine)}\n`;
        bytes += Buffer.byteLength(line);
        keys += 1;
        if (!out.write(line)) await once(out, 'drain');
      }
    } while (cursor !== '0');
    out.end();
    await once(out, 'finish');
    return { bytes, keys };
  } catch (err) {
    out.destroy();
    if (err instanceof DumpError) throw err;
    const code = (err as { code?: string }).code;
    throw new DumpError(code === 'ENOSPC' ? 'disk_full' : 'failed', err instanceof Error ? err.message : String(err));
  } finally {
    client.disconnect();
  }
}
