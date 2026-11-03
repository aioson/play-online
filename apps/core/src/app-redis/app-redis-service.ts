import { randomBytes } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import type { RedisAdmin } from '../db-servers/redis-client.js';
import type { JobView } from '../db-servers/server-jobs.js';
import type { DumpService } from '../dumps/dump-service.js';
import { DumpError, type DumpCause } from '../dumps/sql-dump.js';
import { appAclRules } from './acl-rules.js';
import { APP_REDIS_VARIABLES, type RedisRequirement } from './redis-requirement.js';

// bancos-gerenciados (CAP-bgr-redis-app, CAP-bgr-card-app, RULE-bgr-13,
// RULE-bgr-08, BR-bgr-08, BR-bgr-22, AC-bgr-30, AC-bgr-31, AC-bgr-44,
// AC-bgr-45) — the app's own Redis.
//
// - Managed: on a VPS, the two Redis servers the Play installs (cache 6379,
//   queue 6380) each get a user named after the slug, reaching only
//   `{slug}:*`, without administrative commands; ACL SAVE keeps it across
//   restarts. A missing server is installed first, by the same job as Serviços.
// - External: where the Play installs no servers (the image, the hosted
//   instance, a VPS from before the helper), the owner gives one Redis URL;
//   only its host is kept.
// - Either way the app gets the four variables of the desktop:
//   `PROJECT_CACHE_REDIS_URL`, `PROJECT_QUEUE_REDIS_URL`, `REDIS_URL` (the
//   cache) and `PROJECT_REDIS_KEY_PREFIX` (`{slug}:`). The password goes to
//   the app's `.env` and nowhere else.
// - Uninstall: the prefix of each server is dumped first (JSONL); a dump that
//   fails removes nothing. Then the keys go, and the user on both servers.

export type RedisServerKey = 'redis-cache' | 'redis-queue';
export const REDIS_SERVERS: readonly RedisServerKey[] = ['redis-cache', 'redis-queue'];

export type AppRedisPlan = 'managed' | 'install' | 'external';

/** Why the external Redis: the install form installs no servers (BR-bgr-22). */
export type AppRedisExternalReason = 'image' | 'helper_missing';

export interface AppRedisDecision {
  needed: boolean;
  plan: AppRedisPlan | null;
  /** The app's user on the managed servers, and its key prefix. */
  username?: string;
  prefix?: string;
  /** The servers to install first (`install`). */
  missing?: RedisServerKey[];
  reason?: AppRedisExternalReason;
  /** How full the queue server is, 0–100, when it is up (BR-bgr-08: the step warns at 85). */
  queueUsage?: number;
  /** `install`: the install of a missing server already running, which the step follows again after a reload (AC-bgr-21). */
  installJob?: JobView;
}

/** What the app Redis needs from the servers the Play installs (`db-servers/db-servers.ts`). */
export interface RedisServers {
  installForm(): 'vps' | 'image' | 'legacy_vps';
  installed(key: RedisServerKey): Promise<{ port: number } | null>;
  /** The administrator connection; the caller closes it. */
  admin(key: RedisServerKey): Promise<RedisAdmin>;
  /** The administrator credential, for the dump. */
  adminCredential(key: RedisServerKey): Promise<{ port: number; user: string; password: string }>;
  install(key: RedisServerKey, actorUserId: string): Promise<JobView>;
  /** The install of that server running now, if any. */
  runningInstall?(key: RedisServerKey): Promise<JobView | null>;
}

export interface AppRedisServiceDeps {
  prisma: Pick<PrismaClient, 'appRedis' | 'app'>;
  audit: AuditLogger;
  servers?: RedisServers;
  dumps?: Pick<DumpService, 'dumpRedis'>;
  /** Test seam; production draws 32 random bytes in base64url. */
  generatePassword?: () => string;
}

export interface ProvisionedAppRedis {
  /** The four variables for the app's `.env`. */
  variables: Record<string, string>;
  /** Values that must never reach a log, an audit row or a response. */
  secrets: string[];
  /** Removes the user from both servers and forgets the row — the rollback. */
  remove(): Promise<void>;
}

/** The card's answer (IF-bgr-12): never a URL, never a password. */
export type AppRedisStatus =
  | { used: false }
  | {
      used: true;
      kind: 'managed' | 'external';
      prefix: string;
      username: string;
      host?: string;
      /** Keys under the prefix on each server (managed), absent when a server did not answer. */
      keys: { cache?: number; queue?: number };
      variables: string[];
    };

/** The uninstall's part: the dumps written before the removal. */
export interface AppRedisRemoval {
  kind: 'managed' | 'external' | 'none';
  prefix?: string;
  dumpFiles: string[];
}

/** A dump of the app's prefix failed: nothing was removed (RULE-bgr-08). */
export class AppRedisDumpFailedError extends Error {
  constructor(
    readonly dumpCause: DumpCause,
    readonly prefix: string,
    detail: string,
  ) {
    super(`the dump of the Redis prefix ${prefix} failed (${dumpCause}), so nothing was removed: ${detail}`);
    this.name = 'AppRedisDumpFailedError';
  }
}

const EXTERNAL_URL = /^rediss?:\/\/([^:@\s/]+):([^@\s/]+)@([^:/?#\s]+)(?::(\d{1,5}))?\/?(\d{0,2})$/;

/** AC-bgr-45: `redis://usuário:senha@host:porta` — the shape only; a test of the connection is not part of the step. */
export function parseExternalRedisUrl(url: string): { host: string; port: number } | null {
  const match = EXTERNAL_URL.exec(url.trim());
  if (!match) return null;
  const port = match[4] ? Number(match[4]) : 6379;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return null;
  return { host: match[3]!, port };
}

/** The four variables of a managed Redis (IF-bgr-11). */
export function managedRedisVariables(slug: string, password: string, ports: { cache: number; queue: number }): Record<string, string> {
  const cache = `redis://${slug}:${password}@127.0.0.1:${ports.cache}`;
  return {
    PROJECT_CACHE_REDIS_URL: cache,
    PROJECT_QUEUE_REDIS_URL: `redis://${slug}:${password}@127.0.0.1:${ports.queue}`,
    REDIS_URL: cache,
    PROJECT_REDIS_KEY_PREFIX: `${slug}:`,
  };
}

/** The four variables with one external URL (BR-bgr-22). */
export function externalRedisVariables(slug: string, url: string): Record<string, string> {
  const value = url.trim();
  return { PROJECT_CACHE_REDIS_URL: value, PROJECT_QUEUE_REDIS_URL: value, REDIS_URL: value, PROJECT_REDIS_KEY_PREFIX: `${slug}:` };
}

export class AppRedisService {
  constructor(private readonly deps: AppRedisServiceDeps) {}

  /**
   * The plan for a build (BR-bgr-08, BR-bgr-22): the managed servers when the
   * install form installs them — `install` while one is missing — or the
   * external URL, with the reason. The queue's usage rides along for the step's
   * warning at 85 %.
   */
  async decidePlan(requirement: RedisRequirement, slug: string): Promise<AppRedisDecision> {
    if (!requirement.needed) return { needed: false, plan: null };
    const servers = this.deps.servers;
    const form = servers?.installForm() ?? 'image';
    const named = { username: slug, prefix: `${slug}:` };
    if (!servers || form !== 'vps') return { needed: true, plan: 'external', ...named, reason: form === 'legacy_vps' ? 'helper_missing' : 'image' };
    // QA-BGR-F2: the running installs are read before `installed`, so one
    // that ends in between reads as installed, never as missing with no progress.
    const running: JobView[] = [];
    for (const key of REDIS_SERVERS) {
      const job = (await servers.runningInstall?.(key)) ?? null;
      if (job) running.push(job);
    }
    const missing: RedisServerKey[] = [];
    for (const key of REDIS_SERVERS) if (!(await servers.installed(key))) missing.push(key);
    const queueUsage = missing.includes('redis-queue') ? undefined : await this.queueUsage();
    const installJob = running.find((job) => missing.includes(job.serverKey as RedisServerKey));
    return {
      needed: true,
      plan: missing.length > 0 ? 'install' : 'managed',
      ...named,
      ...(missing.length > 0 ? { missing } : {}),
      ...(queueUsage !== undefined ? { queueUsage } : {}),
      ...(installJob ? { installJob } : {}),
    };
  }

  /** "Instalar Redis" in the step: the job of a missing server (the one already running, if any). */
  async installServer(key: RedisServerKey, actorUserId: string): Promise<JobView> {
    return this.requireServers().install(key, actorUserId);
  }

  /**
   * The app's user on both servers, during an install (RULE-bgr-13). The row
   * is written first: `app_id` is UNIQUE, so a second request fails before any
   * user exists.
   */
  async provisionForInstall(input: { appId: bigint; slug: string; actorUserId: string }): Promise<ProvisionedAppRedis> {
    const servers = this.requireServers();
    const ports = { cache: 0, queue: 0 };
    for (const key of REDIS_SERVERS) {
      const up = await servers.installed(key);
      if (!up) throw new Error(`the ${key} server the install needs is not installed`);
      ports[key === 'redis-cache' ? 'cache' : 'queue'] = up.port;
    }
    const password = (this.deps.generatePassword ?? (() => randomBytes(32).toString('base64url')))();
    if (!/^[A-Za-z0-9_-]{32,}$/.test(password)) throw new Error('refusing a generated password outside base64url');

    const row = await this.deps.prisma.appRedis.create({
      data: { appId: input.appId, kind: 'managed', prefix: `${input.slug}:`, username: input.slug },
      select: { id: true },
    });
    const created: RedisServerKey[] = [];
    try {
      for (const key of REDIS_SERVERS) {
        const admin = await servers.admin(key);
        try {
          await admin.setUser(input.slug, password, appAclRules(input.slug, await admin.version()));
        } finally {
          await admin.close();
        }
        created.push(key);
      }
    } catch (err) {
      await this.dropUsers(input.slug, created).catch(() => undefined);
      await this.deps.prisma.appRedis.delete({ where: { id: row.id } }).catch(() => undefined);
      this.audit(input, 'app_redis_create', 'fail', { prefix: `${input.slug}:`, kind: 'managed' }, redact(errorMessage(err), password));
      throw new Error(`could not create the app's Redis user: ${redact(errorMessage(err), password)}`);
    }
    this.audit(input, 'app_redis_create', 'success', { prefix: `${input.slug}:`, kind: 'managed', servers: [...REDIS_SERVERS] });
    const variables = managedRedisVariables(input.slug, password, ports);
    return {
      variables,
      secrets: [password, variables.PROJECT_CACHE_REDIS_URL!, variables.PROJECT_QUEUE_REDIS_URL!],
      remove: async () => {
        await this.dropUsers(input.slug, [...REDIS_SERVERS]);
        await this.deps.prisma.appRedis.deleteMany({ where: { appId: input.appId } });
        this.audit(input, 'app_redis_remove', 'success', { prefix: `${input.slug}:`, kind: 'managed', trigger: 'install_rollback' });
      },
    };
  }

  /** The external URL the step validated (BR-bgr-22): the host recorded, the four variables built from it. */
  async recordExternalForInstall(input: { appId: bigint; slug: string; actorUserId: string; url: string }): Promise<{ variables: Record<string, string>; host: string }> {
    const parsed = parseExternalRedisUrl(input.url);
    if (!parsed) throw new Error('the external Redis URL of this install is not redis://user:password@host:port');
    await this.deps.prisma.appRedis.create({
      data: { appId: input.appId, kind: 'external', prefix: `${input.slug}:`, username: input.slug, host: parsed.host },
      select: { id: true },
    });
    this.audit(input, 'app_redis_create', 'success', { prefix: `${input.slug}:`, kind: 'external', host: parsed.host });
    return { variables: externalRedisVariables(input.slug, input.url), host: parsed.host };
  }

  /**
   * The uninstall's part (AC-bgr-31): each server's prefix dumped first (a
   * failure throws `AppRedisDumpFailedError` with nothing removed), then the
   * keys and the user on both servers. An external Redis is never touched.
   */
  async removeForUninstall(input: { appId: bigint; slug: string; actorUserId: string }): Promise<AppRedisRemoval> {
    const row = await this.deps.prisma.appRedis.findUnique({ where: { appId: input.appId } });
    if (!row) return { kind: 'none', dumpFiles: [] };
    if (row.kind !== 'managed') return { kind: 'external', prefix: row.prefix, dumpFiles: [] };
    const servers = this.requireServers();
    const match = `${row.prefix}*`;
    const present: RedisServerKey[] = [];
    for (const key of REDIS_SERVERS) if (await servers.installed(key)) present.push(key);

    const dumpFiles: string[] = [];
    if (this.deps.dumps) {
      for (const key of present) {
        try {
          const credential = await servers.adminCredential(key);
          const record = await this.deps.dumps.dumpRedis({
            source: { ...credential, match },
            serverKey: key,
            target: `${input.slug}-${key === 'redis-cache' ? 'cache' : 'queue'}`,
            targetKind: 'redis_prefix',
            appSlug: input.slug,
            reason: 'uninstall_app',
            actorUserId: input.actorUserId,
          });
          dumpFiles.push(record.file);
        } catch (err) {
          throw new AppRedisDumpFailedError(err instanceof DumpError ? err.dumpCause : 'failed', row.prefix, errorMessage(err));
        }
      }
    }
    try {
      for (const key of present) {
        const admin = await servers.admin(key);
        try {
          await admin.deleteKeys(match);
          await admin.deleteUser(row.username);
        } finally {
          await admin.close();
        }
      }
    } catch (err) {
      this.audit(input, 'app_redis_remove', 'fail', { prefix: row.prefix, kind: 'managed', trigger: 'uninstall' }, errorMessage(err));
      throw err;
    }
    this.audit(input, 'app_redis_remove', 'success', { prefix: row.prefix, kind: 'managed', trigger: 'uninstall', dumps: dumpFiles.length });
    return { kind: 'managed', prefix: row.prefix, dumpFiles };
  }

  /** The card (IF-bgr-12, AC-bgr-44): `null` for an unknown app. */
  async status(slug: string): Promise<AppRedisStatus | null> {
    const app = await this.deps.prisma.app.findUnique({ where: { slug }, select: { id: true } });
    if (!app) return null;
    const row = await this.deps.prisma.appRedis.findUnique({ where: { appId: app.id } });
    if (!row) return { used: false };
    const base = { used: true as const, prefix: row.prefix, username: row.username, variables: [...APP_REDIS_VARIABLES] };
    if (row.kind !== 'managed') return { ...base, kind: 'external', ...(row.host ? { host: row.host } : {}), keys: {} };
    const keys: { cache?: number; queue?: number } = {};
    for (const key of REDIS_SERVERS) {
      const count = await this.countKeys(key, `${row.prefix}*`);
      if (count !== null) keys[key === 'redis-cache' ? 'cache' : 'queue'] = count;
    }
    return { ...base, kind: 'managed', keys };
  }

  // ─── internals ────────────────────────────────────────────────────────────

  private async queueUsage(): Promise<number | undefined> {
    const servers = this.deps.servers;
    if (!servers) return undefined;
    try {
      const admin = await servers.admin('redis-queue');
      try {
        const memory = await admin.memory();
        return memory.maxBytes > 0 ? Math.min(100, Math.round((memory.usedBytes / memory.maxBytes) * 100)) : undefined;
      } finally {
        await admin.close();
      }
    } catch {
      return undefined;
    }
  }

  private async countKeys(key: RedisServerKey, match: string): Promise<number | null> {
    const servers = this.deps.servers;
    if (!servers || !(await servers.installed(key))) return null;
    try {
      const admin = await servers.admin(key);
      try {
        return await admin.countKeys(match);
      } finally {
        await admin.close();
      }
    } catch {
      return null;
    }
  }

  private async dropUsers(user: string, keys: RedisServerKey[]): Promise<void> {
    for (const key of keys) {
      const admin = await this.requireServers().admin(key);
      try {
        await admin.deleteUser(user);
      } finally {
        await admin.close();
      }
    }
  }

  private requireServers(): RedisServers {
    if (!this.deps.servers) throw new Error('the app Redis service does not know the Redis servers the Play installs');
    return this.deps.servers;
  }

  private audit(
    input: { appId: bigint; slug: string; actorUserId: string },
    action: 'app_redis_create' | 'app_redis_remove',
    result: 'success' | 'fail',
    metadata: Record<string, unknown>,
    errorMessage?: string,
  ): void {
    this.deps.audit.log({
      appId: input.appId,
      appSlug: input.slug,
      action,
      actorUserId: input.actorUserId,
      result,
      ...(errorMessage ? { errorMessage } : {}),
      metadata,
    });
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join('***') : text;
}
