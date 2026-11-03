import type { RedisServerKey, RedisServers } from '../../src/app-redis/app-redis-service.js';
import type { RedisAdmin } from '../../src/db-servers/redis-client.js';
import type { JobView } from '../../src/db-servers/server-jobs.js';

// bancos-gerenciados (CAP-bgr-redis-app) — the two Redis servers in memory:
// users with their password and rules, keys, the memory of the queue, the
// install form, and the jobs "Instalar" asked for.

export class FakeRedisServer {
  readonly users = new Map<string, { password: string; rules: string[] }>();
  readonly keys = new Set<string>();
  readonly commands: string[] = [];
  saves = 0;
  version = '7.0.15';
  memory = { usedBytes: 10 * 1024 * 1024, maxBytes: 256 * 1024 * 1024 };
  failSetUser = false;

  admin(): RedisAdmin {
    const server = this;
    const glob = (match: string) => new RegExp(`^${match.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    return {
      version: async () => server.version,
      memory: async () => ({ ...server.memory }),
      setMaxmemoryMb: async () => undefined,
      setPassword: async () => undefined,
      async setUser(user, password, rules) {
        server.commands.push(`ACL SETUSER ${user} reset on >*** ${rules.join(' ')}`);
        if (server.failSetUser) throw new Error(`ERR Error in ACL SETUSER modifier '>${password}'`);
        server.users.set(user, { password, rules });
        server.saves += 1;
      },
      async deleteUser(user) {
        server.commands.push(`ACL DELUSER ${user}`);
        server.users.delete(user);
        server.saves += 1;
      },
      hasUser: async (user) => server.users.has(user),
      countKeys: async (match) => [...server.keys].filter((key) => glob(match).test(key)).length,
      async deleteKeys(match) {
        const doomed = [...server.keys].filter((key) => glob(match).test(key));
        for (const key of doomed) server.keys.delete(key);
        server.commands.push(`UNLINK ${match} (${doomed.length})`);
        return doomed.length;
      },
      close: async () => undefined,
    };
  }
}

export class FakeRedisServers implements RedisServers {
  form: 'vps' | 'image' | 'legacy_vps' = 'vps';
  readonly cache = new FakeRedisServer();
  readonly queue = new FakeRedisServer();
  readonly up = new Set<RedisServerKey>(['redis-cache', 'redis-queue']);
  readonly installs: Array<{ key: RedisServerKey; actorUserId: string }> = [];
  /** The install of a server running now (QA-BGR-F2). */
  readonly running = new Map<RedisServerKey, JobView>();

  installForm() {
    return this.form;
  }

  async installed(key: RedisServerKey) {
    return this.up.has(key) ? { port: key === 'redis-cache' ? 6379 : 6380 } : null;
  }

  async admin(key: RedisServerKey) {
    return (key === 'redis-cache' ? this.cache : this.queue).admin();
  }

  async adminCredential(key: RedisServerKey) {
    return { port: key === 'redis-cache' ? 6379 : 6380, user: 'aioson_admin', password: 'admin-pw' };
  }

  async runningInstall(key: RedisServerKey) {
    return this.running.get(key) ?? null;
  }

  async install(key: RedisServerKey, actorUserId: string): Promise<JobView> {
    this.installs.push({ key, actorUserId });
    return { id: String(this.installs.length), serverKey: key, operation: 'install', state: 'requested', step: 'requested', steps: [], error: null, createdAt: '', finishedAt: null };
  }
}
