import type { ServerAccess } from '../../src/db-servers/server-access.js';
import type { AdminCredential, ServerRecord } from '../../src/db-servers/server-registry.js';
import type { RedisAdmin } from '../../src/db-servers/redis-client.js';
import type { ServerAdminClient } from '../../src/db-servers/admin-client.js';

/** An in-memory registry with the methods the status and the actions use. */
export class FakeRegistry {
  records = new Map<string, ServerRecord>();
  credentials = new Map<string, AdminCredential>();

  add(record: Partial<ServerRecord> & Pick<ServerRecord, 'key' | 'engine'>, credential?: AdminCredential): void {
    this.records.set(record.key, {
      packageName: null,
      state: 'installed',
      version: null,
      port: 0,
      unit: null,
      dataDir: null,
      adminUser: credential?.user ?? null,
      hasAdminCredential: Boolean(credential),
      maxmemoryMb: null,
      installedAt: null,
      removedAt: null,
      ...record,
    });
    if (credential) this.credentials.set(record.key, credential);
  }
  async list() {
    return [...this.records.values()];
  }
  async get(key: string) {
    return this.records.get(key) ?? null;
  }
  async adminCredential(key: string) {
    return this.credentials.get(key) ?? null;
  }
  async setAdminPassword(key: string, password: string) {
    this.credentials.set(key, { ...this.credentials.get(key)!, password });
  }
  async setMaxmemory(key: string, maxmemoryMb: number) {
    this.records.get(key)!.maxmemoryMb = maxmemoryMb;
  }
  async recordInstalled() {
    throw new Error('not used');
  }
  async recordRemoved(key: string) {
    this.records.get(key)!.state = 'removed';
  }
  async forget(key: string) {
    this.records.delete(key);
  }
}

/** Servers that answer with fixed numbers and remember what was run on them. */
export class FakeAccess implements ServerAccess {
  statements: string[] = [];
  redisCalls: string[] = [];
  memory = { usedBytes: 100 * 1024 * 1024, maxBytes: 256 * 1024 * 1024 };
  sqlDatabases = ['crm', 'relatorios'];

  async sql(record: ServerRecord): Promise<ServerAdminClient> {
    return {
      engine: record.engine === 'postgresql' ? 'postgresql' : 'mysql',
      query: async <T extends Record<string, unknown>>(sql: string) => {
        this.statements.push(sql);
        if (/count\(\*\) AS n|COUNT\(DISTINCT/i.test(sql)) return [{ n: this.sqlDatabases.length, bytes: 8_388_608 }] as unknown as T[];
        if (/AS name/.test(sql)) return this.sqlDatabases.map((name) => ({ name })) as unknown as T[];
        return [{ version: '14.13' }] as unknown as T[];
      },
      execute: async (sql: string) => {
        this.statements.push(sql);
      },
      close: async () => undefined,
    };
  }

  async redis(): Promise<RedisAdmin> {
    return {
      version: async () => '6.0.16',
      memory: async () => this.memory,
      setMaxmemoryMb: async (mb) => {
        this.redisCalls.push(`maxmemory ${mb}`);
      },
      setPassword: async (user) => {
        this.redisCalls.push(`password ${user}`);
      },
      close: async () => undefined,
    };
  }
}
