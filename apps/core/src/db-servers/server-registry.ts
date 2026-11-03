import type { PrismaClient } from '@prisma/client';

import { decryptDatabaseSecret, encryptDatabaseSecret } from '../database-services/secret-crypto.js';
import type { HelperAdmin, HelperServer } from './helper-client.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-10, AC-bgr-20, AC-bgr-22,
// AC-bgr-24) — the database servers the panel knows, in `database_servers`:
//
// - `panel`: the panel's own MariaDB or PostgreSQL, registered at every boot
//   with its engine and version; never stopped, removed or purged from here.
// - the servers the root helper installed, with the administrator credential
//   it generated, encrypted with the core's secret (it never leaves the core
//   in clear), the Redis cap, the data folder and the unit.
//
// A removed server keeps its row (`state = removed`) and its data on disk:
// installing it again uses them. A purged one loses the row.

export type ServerKey = 'panel' | HelperServer;
export type RegisteredEngine = 'mariadb' | 'mysql' | 'postgresql' | 'redis';

export const SERVER_PORTS: Record<HelperServer, number> = { postgresql: 5432, mysql: 3306, 'redis-cache': 6379, 'redis-queue': 6380 };

export interface ServerRecord {
  key: string;
  engine: RegisteredEngine;
  packageName: string | null;
  state: 'panel' | 'installed' | 'removed';
  version: string | null;
  port: number;
  unit: string | null;
  dataDir: string | null;
  adminUser: string | null;
  hasAdminCredential: boolean;
  maxmemoryMb: number | null;
  installedAt: Date | null;
  removedAt: Date | null;
}

export interface AdminCredential {
  user: string;
  password: string;
  port: number;
}

type Row = Awaited<ReturnType<PrismaClient['databaseServer']['findUnique']>> & object;

function toRecord(row: Row): ServerRecord {
  return {
    key: row.serverKey,
    engine: row.engine as RegisteredEngine,
    packageName: row.packageName,
    state: row.state as ServerRecord['state'],
    version: row.version,
    port: row.port,
    unit: row.unit,
    dataDir: row.dataDir,
    adminUser: row.adminUser,
    hasAdminCredential: Boolean(row.adminSecretEncrypted),
    maxmemoryMb: row.maxmemoryMb,
    installedAt: row.installedAt,
    removedAt: row.removedAt,
  };
}

export interface ServerRegistryDeps {
  prisma: Pick<PrismaClient, 'databaseServer'>;
  now?: () => Date;
}

export class ServerRegistry {
  private readonly now: () => Date;

  constructor(private readonly deps: ServerRegistryDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** At boot: the panel's own server, its engine and the version it reports. */
  async registerPanel(input: { engine: 'mariadb' | 'mysql' | 'postgresql'; version: string | null; port: number; unit: string }): Promise<void> {
    const data = { engine: input.engine, state: 'panel', version: input.version, port: input.port, unit: input.unit };
    await this.deps.prisma.databaseServer.upsert({ where: { serverKey: 'panel' }, create: { serverKey: 'panel', ...data }, update: data });
  }

  async list(): Promise<ServerRecord[]> {
    return (await this.deps.prisma.databaseServer.findMany({ orderBy: { id: 'asc' } })).map(toRecord);
  }

  async get(key: string): Promise<ServerRecord | null> {
    const row = await this.deps.prisma.databaseServer.findUnique({ where: { serverKey: key } });
    return row ? toRecord(row) : null;
  }

  /** After the helper's install: the credential encrypted, the server up again or for the first time. */
  async recordInstalled(input: { key: HelperServer; engine: RegisteredEngine; packageName: string | null; version: string | null; admin: HelperAdmin; maxmemoryMb: number | null }): Promise<ServerRecord> {
    const secret = encryptDatabaseSecret(input.admin.password);
    const data = {
      engine: input.engine,
      packageName: input.packageName,
      state: 'installed',
      version: input.version,
      port: input.admin.port,
      unit: input.admin.unit || null,
      dataDir: input.admin.dataDir || null,
      adminUser: input.admin.user,
      adminSecretEncrypted: secret.secretEncrypted,
      adminSecretIv: secret.secretIv,
      adminSecretAuthTag: secret.secretAuthTag,
      maxmemoryMb: input.maxmemoryMb,
      installedAt: this.now(),
      removedAt: null,
    };
    const row = await this.deps.prisma.databaseServer.upsert({ where: { serverKey: input.key }, create: { serverKey: input.key, ...data }, update: data });
    return toRecord(row);
  }

  /** "Desinstalar" kept the data: the row stays, so installing again uses it. */
  async recordRemoved(key: HelperServer): Promise<void> {
    await this.deps.prisma.databaseServer.updateMany({ where: { serverKey: key }, data: { state: 'removed', removedAt: this.now() } });
  }

  /** "Desinstalar" with the data purged: nothing of the server is left. */
  async forget(key: HelperServer): Promise<void> {
    await this.deps.prisma.databaseServer.deleteMany({ where: { serverKey: key } });
  }

  async adminCredential(key: string): Promise<AdminCredential | null> {
    const row = await this.deps.prisma.databaseServer.findUnique({ where: { serverKey: key } });
    if (!row?.adminUser || !row.adminSecretEncrypted || !row.adminSecretIv || !row.adminSecretAuthTag) return null;
    const password = decryptDatabaseSecret({ secretEncrypted: row.adminSecretEncrypted, secretIv: row.adminSecretIv, secretAuthTag: row.adminSecretAuthTag });
    return { user: row.adminUser, password, port: row.port };
  }

  async setAdminPassword(key: string, password: string): Promise<void> {
    const secret = encryptDatabaseSecret(password);
    await this.deps.prisma.databaseServer.update({
      where: { serverKey: key },
      data: { adminSecretEncrypted: secret.secretEncrypted, adminSecretIv: secret.secretIv, adminSecretAuthTag: secret.secretAuthTag },
    });
  }

  async setMaxmemory(key: string, maxmemoryMb: number): Promise<void> {
    await this.deps.prisma.databaseServer.update({ where: { serverKey: key }, data: { maxmemoryMb } });
  }

  async setVersion(key: string, version: string | null): Promise<void> {
    await this.deps.prisma.databaseServer.updateMany({ where: { serverKey: key }, data: { version } });
  }
}
