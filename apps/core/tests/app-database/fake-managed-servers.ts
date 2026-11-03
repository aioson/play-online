import type { ManagedServerKey, ManagedServers } from '../../src/app-database/app-database-service.js';
import { AdminProvisioner, type PlayServerEngine } from '../../src/app-database/server-provisioner.js';
import { prismaAdminClient } from '../../src/db-servers/admin-client.js';
import type { JobView } from '../../src/db-servers/server-jobs.js';
import type { DumpSource } from '../../src/dumps/sql-dump.js';
import { FakeMysqlServer } from './fake-mysql-server.js';
import { FakePostgresServer } from './fake-postgres-server.js';

// bancos-gerenciados (CAP-bgr-assistente-instala) — the servers the Play
// installs, in memory: the install form, which server is up, what installing
// brings, the app database created on a fake PostgreSQL or MySQL with an
// administrator, and the jobs "Instalar" asked for.

export class FakeManagedServers implements ManagedServers {
  form: 'vps' | 'image' | 'legacy_vps' = 'vps';
  /** MySQL installs as MariaDB on Debian 12 (BR-bgr-07). */
  mysqlEngine: PlayServerEngine = 'mysql';
  readonly up = new Map<ManagedServerKey, { engine: PlayServerEngine; port: number }>();
  readonly postgres = new FakePostgresServer();
  readonly mysql = new FakeMysqlServer();
  readonly installs: Array<{ key: ManagedServerKey; actorUserId: string }> = [];
  /** The install of a server running now (QA-BGR-F2). */
  readonly running = new Map<ManagedServerKey, JobView>();

  constructor(private readonly password: string) {
    this.postgres.currentRole = 'aioson_admin';
  }

  installForm() {
    return this.form;
  }

  async installed(key: ManagedServerKey) {
    return this.up.get(key) ?? null;
  }

  installEngine(key: ManagedServerKey): PlayServerEngine {
    return key === 'postgresql' ? 'postgresql' : this.mysqlEngine;
  }

  async provisioner(key: ManagedServerKey) {
    const server = this.up.get(key);
    if (!server) throw new Error(`the ${key} server is not installed`);
    const client = prismaAdminClient(key === 'postgresql' ? this.postgres : this.mysql, server.engine);
    return new AdminProvisioner(async () => client, { engine: server.engine, host: '127.0.0.1', port: server.port }, () => this.password);
  }

  async dumpSource(key: ManagedServerKey, database: string): Promise<DumpSource> {
    const server = this.up.get(key)!;
    return { via: 'tcp', engine: server.engine, host: '127.0.0.1', port: server.port, user: 'aioson_admin', password: 'admin-pw', database };
  }

  async runningInstall(key: ManagedServerKey) {
    return this.running.get(key) ?? null;
  }

  async install(key: ManagedServerKey, actorUserId: string): Promise<JobView> {
    this.installs.push({ key, actorUserId });
    return {
      id: String(this.installs.length),
      serverKey: key,
      operation: 'install',
      state: 'requested',
      step: 'requested',
      steps: [],
      error: null,
      createdAt: new Date(0).toISOString(),
      finishedAt: null,
    };
  }
}
