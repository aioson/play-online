import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import { PrismaClient } from '@prisma/client';
import pg from 'pg';

import type { AppDatabaseEngine } from './database-requirement.js';
import { isPlayDatabaseTarget } from './migration-runner.js';
import type { PlayDatabaseTarget } from './server-provisioner.js';

// banco-do-app (CAP-bda-external, RULE-bda-05, AC-bda-05, AC-bda-06,
// SEC-SBD-01, SEC-SBD-06) — "Testar conexão" for a database the owner brings
// when the Play cannot serve the app.
//
// The core connects, from the server, to a host the owner typed: a surface for
// SSRF. It is narrowed to what a database test needs — database schemes only,
// a 5 s deadline, 10 tests a minute per session, no link-local address (cloud
// metadata lives there) and never the Play's own database — and the answer
// carries only a category, never what the server said. Both drivers run in this
// process, so the URL (and its password) never lands on a command line.

export type ConnectionTestFailure =
  | 'invalid_format'
  | 'unreachable'
  | 'auth_failed'
  | 'database_missing'
  | 'engine_mismatch'
  | 'forbidden_target'
  | 'rate_limited';

export type TestedEngine = 'mysql' | 'mariadb' | 'postgresql';

export type ConnectionTestResult =
  | { ok: true; engine: TestedEngine; host: string; version: string | null }
  | { ok: false; reason: ConnectionTestFailure };

export const MAX_DATABASE_URL = 2048;
const DEFAULT_TIMEOUT_MS = 5_000;
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;

/** A URL that passed the format check, split into what the test needs. */
export interface ExternalDatabaseUrl {
  url: string;
  scheme: 'mysql' | 'postgresql';
  host: string;
  port: number;
  database: string;
  username: string;
}

/** The in-process connection each engine makes; a seam for tests. */
export interface ConnectionProbe {
  mysql(url: string, timeoutMs: number): Promise<{ version: string }>;
  postgresql(url: string, timeoutMs: number): Promise<{ version: string }>;
}

/** 10 tests per minute per key (the wizard session, or the app on its page). */
export class ConnectionTestLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit = RATE_LIMIT,
    private readonly windowMs = RATE_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {}

  take(key: string): boolean {
    const since = this.now() - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((at) => at > since);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(this.now());
    this.hits.set(key, recent);
    return true;
  }
}

export interface TestDatabaseConnectionOptions {
  /**
   * The engine the app declares (or the one a previous test found — `mariadb`
   * is the MySQL family); a different one is refused before connecting.
   */
  appEngine: AppDatabaseEngine | TestedEngine | 'unknown' | string | null;
  playTarget: PlayDatabaseTarget | null;
  /** The key the rate limit counts under. */
  rateKey: string;
  limiter: ConnectionTestLimiter;
  probe?: ConnectionProbe;
  /** Resolves a host name to its addresses; tests replace DNS. */
  resolveHost?: (host: string) => Promise<string[]>;
  timeoutMs?: number;
}

export async function testDatabaseConnection(
  rawUrl: unknown,
  opts: TestDatabaseConnectionOptions,
): Promise<ConnectionTestResult> {
  const parsed = parseExternalDatabaseUrl(rawUrl);
  if (!parsed) return { ok: false, reason: 'invalid_format' };

  const appFamily = opts.appEngine === 'mariadb' ? 'mysql' : opts.appEngine;
  if ((appFamily === 'mysql' || appFamily === 'postgresql') && appFamily !== parsed.scheme) {
    return { ok: false, reason: 'engine_mismatch' };
  }
  if (isPlayDatabaseTarget(parsed.url, opts.playTarget)) return { ok: false, reason: 'forbidden_target' };
  if (!opts.limiter.take(opts.rateKey)) return { ok: false, reason: 'rate_limited' };

  const addresses = await (opts.resolveHost ?? resolveAll)(parsed.host).catch(() => null);
  if (!addresses || addresses.length === 0) return { ok: false, reason: 'unreachable' };
  if (addresses.some(isLinkLocal)) return { ok: false, reason: 'forbidden_target' };

  const probe = opts.probe ?? defaultProbe;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  try {
    if (parsed.scheme === 'postgresql') {
      const { version } = await probe.postgresql(parsed.url, timeoutMs);
      return { ok: true, engine: 'postgresql', host: parsed.host, version: postgresVersion(version) };
    }
    const { version } = await probe.mysql(parsed.url, timeoutMs);
    return {
      ok: true,
      engine: /mariadb/i.test(version) ? 'mariadb' : 'mysql',
      host: parsed.host,
      version: mysqlVersion(version),
    };
  } catch (err) {
    return { ok: false, reason: failureOf(err) };
  }
}

/**
 * The format check, on the server (SEC-SBD-01): a string of at most 2 048
 * characters, a database scheme, a host, a user and a database name — the
 * `mysql://usuário:senha@host:porta/banco` the field asks for.
 */
export function parseExternalDatabaseUrl(raw: unknown): ExternalDatabaseUrl | null {
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  if (url.length === 0 || url.length > MAX_DATABASE_URL) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const protocol = parsed.protocol.replace(/:$/, '').toLowerCase();
  const scheme =
    protocol === 'mysql' || protocol === 'mariadb'
      ? 'mysql'
      : protocol === 'postgres' || protocol === 'postgresql'
        ? 'postgresql'
        : null;
  const database = safeDecode(parsed.pathname.replace(/^\//, ''));
  if (!scheme || !parsed.hostname || !parsed.username || !database || database.includes('/')) return null;
  const port = parsed.port ? Number(parsed.port) : scheme === 'mysql' ? 3306 : 5432;
  return { url, scheme, host: parsed.hostname, port, database, username: safeDecode(parsed.username) };
}

/** 169.254.0.0/16 and fe80::/10, also as an IPv4-mapped IPv6 address. */
export function isLinkLocal(address: string): boolean {
  const plain = address.replace(/^\[|\]$/g, '').toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(plain)?.[1];
  const ipv4 = mapped ?? (isIP(plain) === 4 ? plain : null);
  if (ipv4) return ipv4.startsWith('169.254.');
  if (isIP(plain) === 6) return /^fe[89ab][0-9a-f]:/.test(plain);
  return false;
}

async function resolveAll(host: string): Promise<string[]> {
  const bare = host.replace(/^\[|\]$/g, '');
  if (isIP(bare)) return [bare];
  const found = await lookup(bare, { all: true, verbatim: true });
  return found.map((entry) => entry.address);
}

function failureOf(err: unknown): ConnectionTestFailure {
  const code = String((err as { errorCode?: unknown; code?: unknown })?.errorCode ?? (err as { code?: unknown })?.code ?? '');
  if (code === 'P1000' || code === '28P01' || code === '28000') return 'auth_failed';
  // P1010 and 42501: the server took the user and the password but refused the
  // database. MySQL answers that for a database that does not exist as much as
  // for one the user may not open — it will not say which — so both are the
  // missing database, and the text on the field names both.
  if (code === 'P1003' || code === 'P1010' || code === '3D000' || code === '42501') return 'database_missing';
  const message = err instanceof Error ? err.message : '';
  // The engine said it in words only — the core's Prisma client leaves the code
  // out of an initialization error ("User `x` was denied access on the database
  // `y`", "Authentication failed against database server", "Database `y` does
  // not exist"), and MySQL's own text says "Access denied … to database".
  if (/denied access on the database|access denied for user .+ to database|permission denied for database/i.test(message)) {
    return 'database_missing';
  }
  if (/access denied|authentication failed/i.test(message)) return 'auth_failed';
  if (/unknown database|does not exist/i.test(message)) return 'database_missing';
  return 'unreachable';
}

function postgresVersion(version: string): string | null {
  return /PostgreSQL (\d+)/.exec(version)?.[1] ?? null;
}

function mysqlVersion(version: string): string | null {
  return /^(\d+\.\d+)/.exec(version)?.[1] ?? null;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function withDeadline<T>(work: Promise<T>, timeoutMs: number, onTimeout: () => void): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(Object.assign(new Error('connection test timed out'), { code: 'ETIMEDOUT' }));
    }, timeoutMs);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/**
 * MySQL/MariaDB through the core's own Prisma client (generated for MySQL) and
 * PostgreSQL through `pg` — each with its own deadline on top of the driver's.
 */
export const defaultProbe: ConnectionProbe = {
  async mysql(url, timeoutMs) {
    const target = new URL(url.replace(/^mariadb:/i, 'mysql:'));
    const seconds = String(Math.max(1, Math.ceil(timeoutMs / 1000)));
    target.searchParams.set('connect_timeout', seconds);
    target.searchParams.set('pool_timeout', seconds);
    target.searchParams.set('connection_limit', '1');
    const client = new PrismaClient({ datasourceUrl: target.toString() });
    try {
      const rows = await withDeadline(
        client.$queryRawUnsafe<Array<{ version: string }>>('SELECT VERSION() AS version'),
        timeoutMs,
        () => void client.$disconnect().catch(() => undefined),
      );
      return { version: String(rows[0]?.version ?? '') };
    } finally {
      await client.$disconnect().catch(() => undefined);
    }
  },

  async postgresql(url, timeoutMs) {
    const client = new pg.Client({
      connectionString: url,
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs,
      statement_timeout: timeoutMs,
    });
    // A socket error after the test must not reach the process as unhandled.
    client.on('error', () => undefined);
    try {
      await withDeadline(client.connect(), timeoutMs, () => void client.end().catch(() => undefined));
      const result = await withDeadline(client.query<{ version: string }>('SELECT version()'), timeoutMs, () => undefined);
      return { version: String(result.rows[0]?.version ?? '') };
    } finally {
      await client.end().catch(() => undefined);
    }
  },
};
