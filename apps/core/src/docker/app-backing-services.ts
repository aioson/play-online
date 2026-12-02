import { randomBytes } from 'node:crypto';

import { appResourceNames, ensureAppNetwork, isNoSuchObject } from './app-engine.js';
import { ImageLock } from './image-lock.js';
import type { DockerCommandRunner } from './types.js';
import { externalRedisVariables } from '../app-redis/app-redis-service.js';

// play-desktop-vps-bridge (CAP-pdvb-engine, RULE-pdvb-16) — on a VPS installed
// by the Play desktop, the database and the Redis of an app are containers on
// the app's own network: reachable by the app (and its migrations) by name,
// never published on a port, never shared with another app. The version is the
// one the Play's link asked for, from the image lock (RULE-pdvb-14).
//
// The passwords are made here, handed to the container as environment (only
// root reads `docker inspect`) and written to the app's `.env` alone — the
// records keep the names, never the password.

export type AppDatabaseEngine = 'postgresql' | 'mysql';

export interface EnsuredDatabase {
  created: boolean;
  engine: AppDatabaseEngine;
  version: string;
  host: string;
  port: number;
  databaseName: string;
  username: string;
  /**
   * The URL the app gets in `DATABASE_URL`: the new one when `created`, the
   * one rebuilt from the running container otherwise (an earlier publication
   * that stopped before writing the app's `.env` loses no database).
   */
  databaseUrl: string | null;
  secrets: string[];
}

export interface EnsuredRedis {
  created: boolean;
  host: string;
  /** Only when `created`: the variables the app gets. */
  variables: Record<string, string> | null;
  secrets: string[];
}

export interface BackingServicesOptions {
  lock?: ImageLock;
  /** How long a new database gets to accept connections. */
  readyTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  password?: () => string;
}

const DATABASE_PORT: Record<AppDatabaseEngine, number> = { postgresql: 5432, mysql: 3306 };

export class DockerBackingServices {
  private readonly lock: ImageLock;
  private readonly readyTimeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly password: () => string;

  constructor(private readonly docker: DockerCommandRunner, opts: BackingServicesOptions = {}) {
    this.lock = opts.lock ?? ImageLock.load();
    this.readyTimeoutMs = opts.readyTimeoutMs ?? 120_000;
    this.sleep = opts.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.password = opts.password ?? (() => randomBytes(24).toString('hex'));
  }

  async exists(container: string): Promise<boolean> {
    try {
      await this.docker.run(['inspect', '--format', '{{.Id}}', container], { timeoutMs: 10_000 });
      return true;
    } catch (err) {
      if (isNoSuchObject(err)) return false;
      throw err;
    }
  }

  /** The app's database: created on the first publication, kept on every one after. */
  async ensureDatabase(input: { slug: string; engine: AppDatabaseEngine; version: string }): Promise<EnsuredDatabase> {
    const names = appResourceNames(input.slug);
    const databaseName = identifier(input.slug);
    const username = identifier(input.slug);
    const base = {
      engine: input.engine,
      version: input.version,
      host: names.database,
      port: DATABASE_PORT[input.engine],
      databaseName,
      username,
    };
    const scheme = input.engine === 'postgresql' ? 'postgresql' : 'mysql';
    const urlOf = (password: string) => `${scheme}://${username}:${encodeURIComponent(password)}@${names.database}:${DATABASE_PORT[input.engine]}/${databaseName}`;
    await ensureAppNetwork(this.docker, input.slug);
    if (await this.exists(names.database)) {
      await this.docker.run(['start', names.database], { timeoutMs: 60_000 }).catch(() => undefined);
      const password = await this.containerEnv(names.database, input.engine === 'postgresql' ? 'POSTGRES_PASSWORD' : 'MYSQL_PASSWORD');
      const databaseUrl = password ? urlOf(password) : null;
      return { ...base, created: false, databaseUrl, secrets: password && databaseUrl ? [password, databaseUrl] : [] };
    }

    const password = this.password();
    const env: Record<string, string> = input.engine === 'postgresql'
      ? { POSTGRES_DB: databaseName, POSTGRES_USER: username, POSTGRES_PASSWORD: password }
      : { MYSQL_DATABASE: databaseName, MYSQL_USER: username, MYSQL_PASSWORD: password, MYSQL_RANDOM_ROOT_PASSWORD: 'yes' };
    const dataPath = input.engine === 'postgresql' ? '/var/lib/postgresql/data' : '/var/lib/mysql';
    const image = this.lock.resolve(input.engine, input.version);
    await this.docker.run(['pull', '--quiet', image], { timeoutMs: 15 * 60_000 });
    await this.docker.run(['volume', 'create', '--label', `aioson.app=${input.slug}`, '--label', 'aioson.role=database', names.databaseVolume], { timeoutMs: 30_000 });
    await this.runOrRemove(names.database, [
      'run', '--detach',
      '--name', names.database,
      '--network', names.network,
      '--restart', 'unless-stopped',
      '--log-driver', 'journald',
      '--log-opt', `tag=${names.database}`,
      '--label', `aioson.app=${input.slug}`,
      '--label', 'aioson.role=database',
      '--label', `aioson.database=${input.engine}`,
      '--mount', `type=volume,source=${names.databaseVolume},target=${dataPath}`,
      ...Object.keys(env).flatMap((name) => ['--env', name]),
      image,
    ], env);
    await this.waitDatabase(names.database, input.engine, username, password);
    const databaseUrl = urlOf(password);
    return { ...base, created: true, databaseUrl, secrets: [password, databaseUrl] };
  }

  /** The app's Redis, with a password and append-only persistence on its volume. */
  async ensureRedis(input: { slug: string }): Promise<EnsuredRedis> {
    const names = appResourceNames(input.slug);
    await ensureAppNetwork(this.docker, input.slug);
    if (await this.exists(names.redis)) {
      await this.docker.run(['start', names.redis], { timeoutMs: 60_000 }).catch(() => undefined);
      const password = await this.containerEnv(names.redis, 'REDIS_PASSWORD');
      const variables = password ? this.redisVariables(input.slug, names.redis, password) : null;
      return { created: false, host: names.redis, variables, secrets: password && variables ? [password, variables['REDIS_URL']!] : [] };
    }
    const password = this.password();
    await this.docker.run(['volume', 'create', '--label', `aioson.app=${input.slug}`, '--label', 'aioson.role=redis', names.redisVolume], { timeoutMs: 30_000 });
    await this.runOrRemove(names.redis, [
      'run', '--detach',
      '--name', names.redis,
      '--network', names.network,
      '--restart', 'unless-stopped',
      '--log-driver', 'journald',
      '--log-opt', `tag=${names.redis}`,
      '--label', `aioson.app=${input.slug}`,
      '--label', 'aioson.role=redis',
      '--mount', `type=volume,source=${names.redisVolume},target=/data`,
      '--env', 'REDIS_PASSWORD',
      '--entrypoint', 'sh',
      this.lock.resolve('redis', '7'),
      // The password goes to a config file, never to the server's arguments.
      '-c', 'printf "requirepass %s\\nappendonly yes\\ndir /data\\n" "$REDIS_PASSWORD" > /tmp/redis.conf && exec redis-server /tmp/redis.conf',
    ], { REDIS_PASSWORD: password });
    const variables = this.redisVariables(input.slug, names.redis, password);
    return { created: true, host: names.redis, variables, secrets: [password, variables['REDIS_URL']!] };
  }

  private redisVariables(slug: string, host: string, password: string): Record<string, string> {
    return { ...externalRedisVariables(slug, `redis://:${encodeURIComponent(password)}@${host}:6379`), REDIS_HOST: host, REDIS_PORT: '6379', REDIS_PASSWORD: password };
  }

  /** One variable of a container's environment (only root reads `docker inspect`). */
  private async containerEnv(container: string, name: string): Promise<string | null> {
    const out = await this.docker.run(['inspect', '--format', '{{range .Config.Env}}{{println .}}{{end}}', container], { timeoutMs: 10_000 }).catch(() => ({ stdout: '' }));
    const line = out.stdout.split('\n').find((entry) => entry.startsWith(`${name}=`));
    return line ? line.slice(name.length + 1) : null;
  }

  /** A `docker run` that failed after creating the container leaves nothing half made. */
  private async runOrRemove(container: string, args: string[], env: Record<string, string>): Promise<void> {
    try {
      await this.docker.run(args, { env, timeoutMs: 10 * 60_000 });
    } catch (err) {
      await this.docker.run(['rm', '--force', container], { timeoutMs: 60_000 }).catch(() => undefined);
      throw err;
    }
  }

  private async waitDatabase(container: string, engine: AppDatabaseEngine, username: string, password: string): Promise<void> {
    const probe = engine === 'postgresql'
      ? ['exec', container, 'pg_isready', '--quiet', '--host', '127.0.0.1', '--username', username]
      : ['exec', '--env', 'MYSQL_PWD', container, 'mysqladmin', 'ping', '--silent', '--protocol', 'tcp', '--host', '127.0.0.1', '--user', username];
    // Over TCP: the server an image runs while it initializes listens on its socket only.
    const deadline = Date.now() + this.readyTimeoutMs;
    for (;;) {
      try {
        await this.docker.run(probe, { env: { MYSQL_PWD: password }, timeoutMs: 10_000 });
        return;
      } catch {
        if (Date.now() > deadline) throw new Error(`the ${engine} database of the app did not start in ${Math.round(this.readyTimeoutMs / 1000)} s`);
        await this.sleep(2_000);
      }
    }
  }
}

/** A database and user name from the slug: lower case, digits and `_`, at most 32. */
export function identifier(slug: string): string {
  const clean = slug.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z]+/, '');
  return (clean || 'app').slice(0, 32);
}
