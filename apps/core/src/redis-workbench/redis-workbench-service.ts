import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';

import type { RedisServerKey } from '../app-redis/app-redis-service.js';
import type { AuditLogger } from '../audit/logger.js';
import { openRedisCommands, type RedisCommandClient, type RedisCommandOpener } from '../db-servers/redis-client.js';
import type { DumpService } from '../dumps/dump-service.js';
import { DumpError } from '../dumps/sql-dump.js';
import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import type { WriteGrants } from '../sql-workbench/write-grants.js';
import { formatError, formatReply, planConsole, type ConsoleRefusal } from './console-policy.js';
import { countKeys, RedisWorkbenchError, requireInPrefix, scanKeys, type KeyPage } from './key-browser.js';
import { deleteKey, deleteMatching, restoreKey, setTtl, UndoStore } from './key-mutations.js';
import { readMetrics, type RedisMetrics } from './redis-metrics.js';
import { readValue, type KeyDetail } from './value-reader.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32 to AC-bgr-35,
// AC-bgr-38, RULE-bgr-04, RULE-bgr-07, RULE-bgr-08, RULE-bgr-14, RULE-bgr-15)
// — "Dados › Redis". The servers the Play installed (cache and queue), the
// prefixes of the apps with a managed Redis, and on one prefix of one server:
// keys, values and metrics through the administrator's connection, held to
// the prefix; writes (TTL, delete with undo, empty the prefix or the whole
// server) only with this session's seal open on that prefix and server, each
// in the audit without values; the console with the app's own user, read from
// the app's `.env` like the SQL workbench (RULE-bgr-26).

export type WorkbenchServer = 'cache' | 'queue';
const SERVER_KEY: Record<WorkbenchServer, RedisServerKey> = { cache: 'redis-cache', queue: 'redis-queue' };
const URL_VARIABLE: Record<WorkbenchServer, string> = { cache: 'PROJECT_CACHE_REDIS_URL', queue: 'PROJECT_QUEUE_REDIS_URL' };

export interface RedisWorkbenchServers {
  installForm(): 'vps' | 'image' | 'legacy_vps';
  installed(key: RedisServerKey): Promise<{ port: number } | null>;
  adminCredential(key: RedisServerKey): Promise<{ port: number; user: string; password: string }>;
}

export interface RedisWorkbenchDeps {
  prisma: Pick<PrismaClient, 'app' | 'appRedis'>;
  audit: AuditLogger;
  grants: Pick<WriteGrants, 'grant' | 'revoke' | 'active' | 'activeByKey'>;
  servers?: RedisWorkbenchServers;
  dumps?: Pick<DumpService, 'dumpRedis'>;
  /** Test seams. */
  open?: RedisCommandOpener;
  readEnv?: (path: string) => Promise<Record<string, string>>;
  undo?: UndoStore;
}

export interface Who {
  sessionKey: string;
  actorUserId: string;
}

export interface RedisWorkbenchOverview {
  form: 'vps' | 'image' | 'legacy_vps';
  servers: Array<{ server: WorkbenchServer; installed: boolean; port?: number }>;
  prefixes: Array<{ prefix: string; slug: string }>;
  /** This session's open seals, by `<server>:<prefix>`. */
  seals: Record<string, string>;
}

export type ConsoleReply =
  | { outcome: 'output'; text: string; error: boolean }
  | { outcome: 'refused'; code: ConsoleRefusal; command?: string; hint?: 'scan' }
  | { outcome: 'confirm_flush' };

/** The seal's key: one prefix on one server. */
export function sealKey(server: WorkbenchServer, prefix: string): string {
  return `${server}:${prefix}`;
}

function sameName(typed: string, name: string): boolean {
  const value = typed.trim();
  return value === name || value === name.replace(/:$/, '');
}

export class RedisWorkbench {
  private readonly undo: UndoStore;

  constructor(private readonly deps: RedisWorkbenchDeps) {
    this.undo = deps.undo ?? new UndoStore();
  }

  async overview(sessionKey: string): Promise<RedisWorkbenchOverview> {
    const servers = this.deps.servers;
    const form = servers?.installForm() ?? 'image';
    const rows: RedisWorkbenchOverview['servers'] = [];
    for (const server of ['cache', 'queue'] as const) {
      const up = servers ? await servers.installed(SERVER_KEY[server]) : null;
      rows.push({ server, installed: Boolean(up), ...(up ? { port: up.port } : {}) });
    }
    const prefixes = (await this.prefixes()).map(({ prefix, slug }) => ({ prefix, slug }));
    const open = await this.deps.grants.activeByKey(sessionKey, 'redis_prefix');
    const seals = Object.fromEntries([...open].map(([key, until]) => [key, until.toISOString()]));
    return { form, servers: rows, prefixes, seals };
  }

  async keys(input: { server: WorkbenchServer; prefix: string; filter?: string; type?: string | null; cursor?: string }): Promise<KeyPage> {
    await this.requirePrefix(input.prefix);
    return this.withAdmin(input.server, (client) => scanKeys(client, input));
  }

  async value(input: { server: WorkbenchServer; prefix: string; key: string }): Promise<KeyDetail> {
    await this.requirePrefix(input.prefix);
    requireInPrefix(input.prefix, input.key);
    return this.withAdmin(input.server, (client) => readValue(client, input.key));
  }

  async metrics(input: { server: WorkbenchServer; prefix: string }): Promise<RedisMetrics> {
    await this.requirePrefix(input.prefix);
    return this.withAdmin(input.server, (client) => readMetrics(client, input));
  }

  /** "Liberar escrita" for this prefix on this server, after the panel reauthenticated (RULE-bgr-04). */
  async grantWrite(input: { server: WorkbenchServer; prefix: string; typedName: string }, who: Who): Promise<{ until: Date }> {
    const app = await this.requirePrefix(input.prefix);
    if (!sameName(input.typedName, input.prefix)) throw new RedisWorkbenchError('typed_name_mismatch', 'the typed name is not the prefix');
    const granted = await this.deps.grants.grant(who.sessionKey, { kind: 'redis_prefix', key: sealKey(input.server, input.prefix) }, who.actorUserId);
    this.audit(app.slug, 'db_write_unlock', who.actorUserId, 'success', { kind: 'redis_prefix', server: input.server, prefix: input.prefix, until: granted.until.toISOString() });
    return granted;
  }

  async revokeWrite(input: { server: WorkbenchServer; prefix: string }, who: Pick<Who, 'sessionKey'>): Promise<void> {
    await this.deps.grants.revoke(who.sessionKey, { kind: 'redis_prefix', key: sealKey(input.server, input.prefix) });
  }

  async setTtl(input: { server: WorkbenchServer; prefix: string; key: string; ttlSeconds: number | null }, who: Who): Promise<{ ttlMs: number }> {
    const app = await this.requireWrite(input.server, input.prefix, who.sessionKey);
    requireInPrefix(input.prefix, input.key);
    const ttlMs = await this.withAdmin(input.server, (client) => setTtl(client, input.key, input.ttlSeconds));
    this.audit(app.slug, 'redis_ttl_change', who.actorUserId, 'success', { server: input.server, prefix: input.prefix, ttl_seconds: input.ttlSeconds });
    return { ttlMs };
  }

  /** Deletes a key and keeps it 10 seconds for "Desfazer" (AC-bgr-33). */
  async deleteKey(input: { server: WorkbenchServer; prefix: string; key: string }, who: Who): Promise<{ undoToken: string; until: Date }> {
    const app = await this.requireWrite(input.server, input.prefix, who.sessionKey);
    requireInPrefix(input.prefix, input.key);
    const deleted = await this.withAdmin(input.server, (client) => deleteKey(client, input.key));
    const kept = this.undo.keep({ server: input.server, prefix: input.prefix, sessionKey: who.sessionKey, deleted });
    this.audit(app.slug, 'redis_key_delete', who.actorUserId, 'success', { server: input.server, prefix: input.prefix });
    return { undoToken: kept.token, until: kept.until };
  }

  /** "Desfazer": the same session, within the 10 seconds; a new key of the same name is never overwritten. */
  async undoDelete(input: { undoToken: string }, who: Who): Promise<{ key: string }> {
    const entry = this.undo.take(input.undoToken, who.sessionKey);
    const app = await this.requirePrefix(entry.prefix);
    await this.withAdmin(entry.server as WorkbenchServer, (client) => restoreKey(client, entry.deleted, entry.elapsedMs));
    this.audit(app.slug, 'redis_key_delete', who.actorUserId, 'success', { server: entry.server, prefix: entry.prefix, undone: true });
    return { key: entry.deleted.key };
  }

  /** Empties the prefix on this server, after its dump (RULE-bgr-08); a failed dump deletes nothing. */
  async flushPrefix(input: { server: WorkbenchServer; prefix: string; typedName: string }, who: Who): Promise<{ dumpFile: string | null; deleted: number }> {
    const app = await this.requireWrite(input.server, input.prefix, who.sessionKey);
    if (!sameName(input.typedName, input.prefix)) throw new RedisWorkbenchError('typed_name_mismatch', 'the typed name is not the prefix');
    const dumpFile = await this.dump(input.server, `${input.prefix}*`, `${app.slug}-${input.server}`, 'redis_prefix', app.slug, who.actorUserId);
    const deleted = await this.withAdmin(input.server, (client) => deleteMatching(client, `${input.prefix}*`));
    this.audit(app.slug, 'redis_flush', who.actorUserId, 'success', { server: input.server, prefix: input.prefix, scope: 'prefix', deleted, ...(dumpFile ? { dump_file: dumpFile } : {}) });
    return { dumpFile, deleted };
  }

  /** Empties the whole server — every app's keys — after its dump; the typed name is the server's (`redis-queue`). */
  async flushServer(input: { server: WorkbenchServer; prefix: string; typedName: string }, who: Who): Promise<{ dumpFile: string | null }> {
    await this.requireWrite(input.server, input.prefix, who.sessionKey);
    const key = SERVER_KEY[input.server];
    if (input.typedName.trim() !== key) throw new RedisWorkbenchError('typed_name_mismatch', 'the typed name is not the server');
    const dumpFile = await this.dump(input.server, '*', key, 'redis_server', null, who.actorUserId);
    await this.withAdmin(input.server, (client) => client.call('FLUSHALL'));
    this.audit('__server__', 'redis_flush', who.actorUserId, 'success', { server: input.server, scope: 'server', ...(dumpFile ? { dump_file: dumpFile } : {}) });
    return { dumpFile };
  }

  /** The console (AC-bgr-34): the policy first, then the app's own user; SCAN and DBSIZE stay inside the prefix. */
  async console(input: { server: WorkbenchServer; prefix: string; command: string }, who: Who): Promise<ConsoleReply> {
    const app = await this.requirePrefix(input.prefix);
    const writeOpen = Boolean(await this.deps.grants.active(who.sessionKey, { kind: 'redis_prefix', key: sealKey(input.server, input.prefix) }));
    const otherPrefixes = (await this.prefixes()).map((row) => row.prefix);
    const plan = planConsole(input.command, { prefix: input.prefix, otherPrefixes, writeOpen });
    switch (plan.kind) {
      case 'refused':
        return { outcome: 'refused', code: plan.code, ...(plan.command ? { command: plan.command } : {}), ...(plan.hint ? { hint: plan.hint } : {}) };
      case 'confirm_flush':
        return { outcome: 'confirm_flush' };
      case 'dbsize': {
        const { count } = await this.withAdmin(input.server, (client) => countKeys(client, `${input.prefix}*`));
        return { outcome: 'output', text: formatReply(count, 'DBSIZE'), error: false };
      }
      case 'scan': {
        const page = await this.withAdmin(input.server, (client) => scanKeys(client, { prefix: input.prefix, filter: plan.pattern }));
        return { outcome: 'output', text: formatReply([page.cursor, page.keys.map((row) => row.key)], 'SCAN'), error: false };
      }
      case 'run': {
        const credential = await this.appCredential(input.server, app);
        const client = await this.connect(credential);
        try {
          const value = await client.call(plan.command, ...plan.args);
          if (plan.write) this.audit(app.slug, 'redis_console_write', who.actorUserId, 'success', { server: input.server, prefix: input.prefix, command: plan.command });
          return { outcome: 'output', text: formatReply(value, plan.command), error: false };
        } catch (err) {
          if (plan.write) this.audit(app.slug, 'redis_console_write', who.actorUserId, 'fail', { server: input.server, prefix: input.prefix, command: plan.command, error_class: errorClass(err) });
          return { outcome: 'output', text: formatError(err), error: true };
        } finally {
          await client.close();
        }
      }
    }
  }

  // ─── internals ────────────────────────────────────────────────────────────

  private async prefixes(): Promise<Array<{ prefix: string; slug: string; appId: bigint; username: string; installDir: string }>> {
    const rows = await this.deps.prisma.appRedis.findMany({
      where: { kind: 'managed' },
      select: { prefix: true, username: true, app: { select: { id: true, slug: true, installDir: true } } },
      orderBy: { prefix: 'asc' },
    });
    return rows.map((row) => ({ prefix: row.prefix, slug: row.app.slug, appId: row.app.id, username: row.username, installDir: row.app.installDir }));
  }

  private async requirePrefix(prefix: string) {
    const app = (await this.prefixes()).find((row) => row.prefix === prefix);
    if (!app) throw new RedisWorkbenchError('not_found', `no app has the Redis prefix ${prefix}`);
    return app;
  }

  private async requireWrite(server: WorkbenchServer, prefix: string, sessionKey: string) {
    const app = await this.requirePrefix(prefix);
    if (!(await this.deps.grants.active(sessionKey, { kind: 'redis_prefix', key: sealKey(server, prefix) }))) {
      throw new RedisWorkbenchError('write_locked', 'the prefix is protected on this server for this session');
    }
    return app;
  }

  private requireServers(): RedisWorkbenchServers {
    if (!this.deps.servers) throw new RedisWorkbenchError('not_found', 'this Play has no Redis servers');
    return this.deps.servers;
  }

  private async connect(credential: { port: number; user: string; password: string }): Promise<RedisCommandClient> {
    try {
      return await (this.deps.open ?? openRedisCommands)(credential);
    } catch (err) {
      throw new RedisWorkbenchError('server_unreachable', `the Redis server did not answer: ${errorClass(err)}`);
    }
  }

  private async withAdmin<T>(server: WorkbenchServer, run: (client: RedisCommandClient) => Promise<T>): Promise<T> {
    const servers = this.requireServers();
    if (!(await servers.installed(SERVER_KEY[server]))) throw new RedisWorkbenchError('not_found', `the ${SERVER_KEY[server]} server is not installed`);
    const client = await this.connect(await servers.adminCredential(SERVER_KEY[server]));
    try {
      return await run(client);
    } finally {
      await client.close();
    }
  }

  /** The app's own credential for this server, from its `.env`, only when it is the app's user on this server's port. */
  private async appCredential(server: WorkbenchServer, app: { username: string; installDir: string }): Promise<{ port: number; user: string; password: string }> {
    const up = await this.requireServers().installed(SERVER_KEY[server]);
    if (!up) throw new RedisWorkbenchError('not_found', `the ${SERVER_KEY[server]} server is not installed`);
    const read = this.deps.readEnv ?? (async (path: string) => (await readEnvFile(path))?.values ?? {});
    const env = await read(join(app.installDir, '.env')).catch(() => ({}) as Record<string, string>);
    const raw = env[URL_VARIABLE[server]] ?? (server === 'cache' ? env['REDIS_URL'] : undefined);
    let url: URL | null = null;
    try {
      url = raw ? new URL(raw) : null;
    } catch {
      url = null;
    }
    if (!url || decodeURIComponent(url.username) !== app.username || url.hostname !== '127.0.0.1' || Number(url.port) !== up.port || !url.password) {
      throw new RedisWorkbenchError('credential_unavailable', `the app's ${URL_VARIABLE[server]} does not name its own user on this server`);
    }
    return { port: up.port, user: app.username, password: decodeURIComponent(url.password) };
  }

  private async dump(server: WorkbenchServer, match: string, target: string, targetKind: 'redis_prefix' | 'redis_server', appSlug: string | null, actorUserId: string): Promise<string | null> {
    if (!this.deps.dumps) return null;
    const credential = await this.requireServers().adminCredential(SERVER_KEY[server]);
    try {
      const record = await this.deps.dumps.dumpRedis({ source: { ...credential, match }, serverKey: SERVER_KEY[server], target, targetKind, appSlug, reason: 'flush_redis', actorUserId });
      return record.file;
    } catch (err) {
      const cause = err instanceof DumpError ? err.dumpCause : 'failed';
      throw new RedisWorkbenchError('dump_failed', `the dump failed (${cause}); nothing was deleted`, cause);
    }
  }

  private audit(appSlug: string, action: 'db_write_unlock' | 'redis_ttl_change' | 'redis_key_delete' | 'redis_console_write' | 'redis_flush', actorUserId: string, result: 'success' | 'fail', metadata: Record<string, unknown>): void {
    this.deps.audit.log({ appSlug, action, actorUserId, result, metadata });
  }
}

/** The class of an error, for the audit — never its message (RULE-bgr-07). */
function errorClass(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return /^[A-Z]+/.exec(message)?.[0] ?? 'failed';
}
