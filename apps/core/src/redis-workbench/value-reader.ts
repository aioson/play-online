import type { RedisCommandClient } from '../db-servers/redis-client.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32) — a key's value by
// type, like the desktop (`redis_bench.rs:193-240`): text up to 256 KB,
// collections up to 500 items (HSCAN/SSCAN by cursor, LRANGE, ZRANGE, XRANGE),
// each field up to 4 KB, and the full size beside what is shown.

export const TEXT_LIMIT = 256 * 1024;
export const ITEM_LIMIT = 500;
const FIELD_LIMIT = 4096;
const MAX_SCAN_ROUNDS = 25;

export type KeyValue =
  | { kind: 'string'; text: string; size: number; truncated: boolean }
  | { kind: 'hash'; entries: Array<[string, string]>; total: number }
  | { kind: 'list'; items: string[]; total: number }
  | { kind: 'set'; members: string[]; total: number }
  | { kind: 'zset'; entries: Array<[string, number]>; total: number }
  | { kind: 'stream'; entries: Array<{ id: string; fields: Array<[string, string]> }>; total: number }
  | { kind: 'missing' };

export interface KeyDetail {
  key: string;
  type: string;
  ttlMs: number;
  value: KeyValue;
}

function field(value: unknown): string {
  const text = Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
  return text.length > FIELD_LIMIT ? `${text.slice(0, FIELD_LIMIT)}…` : text;
}

function pairs(flat: unknown[]): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([field(flat[i]), field(flat[i + 1])]);
  return out;
}

async function scanMembers(client: RedisCommandClient, command: 'HSCAN' | 'SSCAN', key: string): Promise<unknown[]> {
  const wanted = command === 'HSCAN' ? ITEM_LIMIT * 2 : ITEM_LIMIT;
  let cursor = '0';
  const items: unknown[] = [];
  for (let round = 0; round < MAX_SCAN_ROUNDS; round += 1) {
    const [next, found] = (await client.call(command, key, cursor, 'COUNT', ITEM_LIMIT)) as [unknown, unknown[]];
    items.push(...found);
    cursor = String(next);
    if (cursor === '0' || items.length >= wanted) break;
  }
  return items.slice(0, wanted);
}

export async function readValue(client: RedisCommandClient, key: string): Promise<KeyDetail> {
  const type = String(await client.call('TYPE', key));
  const ttlMs = Number(await client.call('PTTL', key));
  let value: KeyValue;
  switch (type) {
    case 'string': {
      const size = Number(await client.call('STRLEN', key));
      const bytes = (await client.callBuffer('GETRANGE', key, 0, TEXT_LIMIT - 1)) as Buffer;
      value = { kind: 'string', text: bytes.toString('utf8'), size, truncated: size > TEXT_LIMIT };
      break;
    }
    case 'hash': {
      const total = Number(await client.call('HLEN', key));
      value = { kind: 'hash', entries: pairs(await scanMembers(client, 'HSCAN', key)).slice(0, ITEM_LIMIT), total };
      break;
    }
    case 'list': {
      const total = Number(await client.call('LLEN', key));
      const items = (await client.call('LRANGE', key, 0, ITEM_LIMIT - 1)) as unknown[];
      value = { kind: 'list', items: items.map(field), total };
      break;
    }
    case 'set': {
      const total = Number(await client.call('SCARD', key));
      value = { kind: 'set', members: (await scanMembers(client, 'SSCAN', key)).map(field).slice(0, ITEM_LIMIT), total };
      break;
    }
    case 'zset': {
      const total = Number(await client.call('ZCARD', key));
      const flat = (await client.call('ZRANGE', key, 0, ITEM_LIMIT - 1, 'WITHSCORES')) as unknown[];
      value = { kind: 'zset', entries: pairs(flat).map(([member, score]) => [member, Number(score)]), total };
      break;
    }
    case 'stream': {
      const total = Number(await client.call('XLEN', key));
      const raw = (await client.call('XRANGE', key, '-', '+', 'COUNT', ITEM_LIMIT)) as Array<[unknown, unknown[]]>;
      value = { kind: 'stream', entries: raw.map(([id, flat]) => ({ id: field(id), fields: pairs(flat) })), total };
      break;
    }
    default:
      value = { kind: 'missing' };
  }
  return { key, type, ttlMs, value };
}
