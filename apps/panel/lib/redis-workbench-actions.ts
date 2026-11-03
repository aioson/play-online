'use server';

import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { resolveOwnerBearer } from './owner-bearer.js';
import { reauthenticate } from './reauth.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, IF-bgr-13, RULE-bgr-04,
// RULE-bgr-05, AC-bgr-37) — "Dados › Redis". Every action needs an active
// panel session (owner or co-administrator) before it touches the internal
// API; without one the panel goes to the login and nothing runs. "Liberar
// escrita" checks the typed prefix first, then reauthenticates the person of
// this session, then asks the core for the seal of that prefix on that server.

async function requireOwner(): Promise<void> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');
  const active = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');
}

export type RedisServer = 'cache' | 'queue';

export interface RedisOverviewView {
  form: 'vps' | 'image' | 'legacy_vps';
  servers: Array<{ server: RedisServer; installed: boolean; port?: number }>;
  prefixes: Array<{ prefix: string; slug: string }>;
  seals: Record<string, string>;
}

export interface RedisKeyRowView {
  key: string;
  type: string;
  ttlMs: number;
}

export interface RedisKeyPageView {
  cursor: string;
  keys: RedisKeyRowView[];
}

export type RedisValueView =
  | { kind: 'string'; text: string; size: number; truncated: boolean }
  | { kind: 'hash'; entries: Array<[string, string]>; total: number }
  | { kind: 'list'; items: string[]; total: number }
  | { kind: 'set'; members: string[]; total: number }
  | { kind: 'zset'; entries: Array<[string, number]>; total: number }
  | { kind: 'stream'; entries: Array<{ id: string; fields: Array<[string, string]> }>; total: number }
  | { kind: 'missing' };

export interface RedisKeyDetailView {
  key: string;
  type: string;
  ttlMs: number;
  value: RedisValueView;
}

export interface RedisMetricsView {
  keysTotal: number;
  keysPrefix: number;
  keysCapped: boolean;
  memoryUsed: number;
  memoryMax: number;
  policy: 'evicts_lru' | 'never_evicts' | 'other';
  persistence: 'aof' | 'none';
  hits?: number;
  misses?: number;
  jobsWaiting?: number;
  jobsFailed?: number;
  queues?: string[];
}

export type RedisConsoleRefusal = 'empty' | 'too_long' | 'unbalanced_quotes' | 'reserved' | 'keys' | 'not_allowed' | 'outside_prefix' | 'write_locked' | 'arguments';

export type RedisConsoleReplyView =
  | { outcome: 'output'; text: string; error: boolean }
  | { outcome: 'refused'; code: RedisConsoleRefusal; command?: string; hint?: 'scan' }
  | { outcome: 'confirm_flush' };

/** A refusal of the core, by its code (`<code>: <message>`); a dump failure carries its cause. */
export type RedisFailure = { ok: false; code: string; cause?: string };
export type RedisResult<T> = { ok: true; data: T } | RedisFailure;

function failure(errorMessage: string | undefined): RedisFailure {
  const head = (errorMessage ?? '').split(': ')[0] ?? '';
  const [code, cause] = head.split(':');
  return /^[a-z_]+$/.test(code ?? '') ? { ok: false, code: code!, ...(cause ? { cause } : {}) } : { ok: false, code: 'failed' };
}

function result<T>(answer: { ok: true; data: T } | { ok: false; errorMessage: string }): RedisResult<T> {
  return answer.ok ? { ok: true, data: answer.data } : failure(answer.errorMessage);
}

export async function getRedisOverviewAction(): Promise<RedisResult<RedisOverviewView>> {
  await requireOwner();
  return result(await queryCall<RedisOverviewView>('redisWorkbench.servers', undefined));
}

export async function listRedisKeysAction(input: { server: RedisServer; prefix: string; cursor?: string; match?: string; type?: string | null }): Promise<RedisResult<RedisKeyPageView>> {
  await requireOwner();
  return result(await queryCall<RedisKeyPageView>('redisWorkbench.keys', input));
}

export async function readRedisValueAction(input: { server: RedisServer; prefix: string; key: string }): Promise<RedisResult<RedisKeyDetailView>> {
  await requireOwner();
  return result(await queryCall<RedisKeyDetailView>('redisWorkbench.value', input));
}

export async function readRedisMetricsAction(input: { server: RedisServer; prefix: string }): Promise<RedisResult<RedisMetricsView>> {
  await requireOwner();
  return result(await queryCall<RedisMetricsView>('redisWorkbench.metrics', input));
}

export type RedisUnlockState =
  | { ok: true; until: string }
  | { ok: false; reason: 'typed_name' | 'invalid' | 'aioson_com_unavailable' | 'failed'; message?: string }
  | { ok: false; reason: 'limited'; until: string };

/** "Liberar escrita" for one prefix on one server (RULE-bgr-04, AC-bgr-33). */
export async function unlockRedisWriteAction(input: { server: RedisServer; prefix: string; typedName: string; secret: string }): Promise<RedisUnlockState> {
  await requireOwner();
  const typed = input.typedName.trim();
  if (typed !== input.prefix && typed !== input.prefix.replace(/:$/, '')) return { ok: false, reason: 'typed_name' };

  const owner = await resolveOwnerBearer();
  if (!owner.ok) redirect('/login');
  const reauth = await reauthenticate({ ownerUserId: owner.ownerUserId, bearer: owner.bearer, secret: input.secret });
  if (!reauth.ok) return reauth.reason === 'limited' ? { ok: false, reason: 'limited', until: reauth.until } : { ok: false, reason: reauth.reason };

  const granted = await mutationCall<{ until: string }>('redisWorkbench.grantWrite', { server: input.server, prefix: input.prefix, typedName: typed });
  return granted.ok ? { ok: true, until: granted.data.until } : { ok: false, reason: 'failed', message: granted.errorMessage };
}

/** "Voltar ao protegido". */
export async function lockRedisWriteAction(input: { server: RedisServer; prefix: string }): Promise<RedisResult<{ state: 'protected' }>> {
  await requireOwner();
  return result(await mutationCall<{ state: 'protected' }>('redisWorkbench.revokeWrite', input));
}

export async function setRedisTtlAction(input: { server: RedisServer; prefix: string; key: string; ttlSeconds: number | null }): Promise<RedisResult<{ ttlMs: number }>> {
  await requireOwner();
  return result(await mutationCall<{ ttlMs: number }>('redisWorkbench.setTtl', input));
}

export async function deleteRedisKeyAction(input: { server: RedisServer; prefix: string; key: string }): Promise<RedisResult<{ undoToken: string; until: string }>> {
  await requireOwner();
  return result(await mutationCall<{ undoToken: string; until: string }>('redisWorkbench.deleteKey', input));
}

export async function undoRedisDeleteAction(undoToken: string): Promise<RedisResult<{ key: string }>> {
  await requireOwner();
  return result(await mutationCall<{ key: string }>('redisWorkbench.undoDelete', { undoToken }));
}

export async function flushRedisPrefixAction(input: { server: RedisServer; prefix: string; typedName: string }): Promise<RedisResult<{ dumpFile: string | null; deleted: number }>> {
  await requireOwner();
  return result(await mutationCall<{ dumpFile: string | null; deleted: number }>('redisWorkbench.flushPrefix', input));
}

export async function flushRedisServerAction(input: { server: RedisServer; prefix: string; typedName: string }): Promise<RedisResult<{ dumpFile: string | null }>> {
  await requireOwner();
  return result(await mutationCall<{ dumpFile: string | null }>('redisWorkbench.flushServer', input));
}

export async function runRedisConsoleAction(input: { server: RedisServer; prefix: string; command: string }): Promise<RedisResult<RedisConsoleReplyView>> {
  await requireOwner();
  return result(await mutationCall<RedisConsoleReplyView>('redisWorkbench.console', input));
}
