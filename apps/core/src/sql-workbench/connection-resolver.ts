import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';

import type { ContainerDatabase, ContainerDatabaseRef } from '../app-database/container-database.js';
import type { ContainerWorkbenchUsers } from '../app-database/container-workbench-users.js';
import { isPlayDatabaseTarget } from '../app-database/migration-runner.js';
import type { PlayDatabaseTarget } from '../app-database/server-provisioner.js';
import { decryptDatabaseSecret } from '../database-services/secret-crypto.js';
import { readEnvFile } from '../lifecycle/runners/env-reader.js';
import type { CatalogDatabase, WorkbenchEngine } from './database-catalog.js';
import type { SqlDialect } from './statement-classifier.js';
import { isSystemUser, type SystemObjects } from './system-objects.js';
import type { WorkbenchUsers } from './workbench-users.js';

// bancos-gerenciados (RULE-bgr-26, AC-bgr-46) — the credential the workbench
// opens each database with, always one limited to that database:
//
// - a database the Play created for an app: the app's own user, from the
//   app's `.env`, and only when it still names that database and that user;
// - an external connection: the credential the owner registered, from the
//   same `.env`, and never one that points at the Play's own database;
// - a container database created before the database servers: its own
//   credential, decrypted, on the loopback port the container publishes;
// - the Repository channel's `app_<slug>`: the workbench's own user.
//
// The panel's credential and an administrator's never come out of here.

export interface WorkbenchTarget {
  engine: WorkbenchEngine;
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

/** Why a known database cannot be opened right now. Never carries a credential. */
export class CredentialUnavailableError extends Error {
  constructor(
    readonly reason: 'credential_missing' | 'credential_mismatch' | 'system_credential' | 'container_unpublished' | 'needs_install_rerun'
      | 'database_stopped' | 'database_unreachable' | 'access_failed',
    message: string,
  ) {
    super(message);
    this.name = 'CredentialUnavailableError';
  }
}

export interface ConnectionResolverDeps {
  prisma: Pick<PrismaClient, 'databaseCredential' | 'databaseService'>;
  playTarget: () => PlayDatabaseTarget | null;
  /** The user of the core's own `DATABASE_URL`. */
  playUser: string | null;
  system: SystemObjects;
  workbenchUsers: Pick<WorkbenchUsers, 'credentialFor'>;
  appContainers?: { databases: Pick<ContainerDatabase, 'locate'>; users: Pick<ContainerWorkbenchUsers, 'credentialFor'> };
  /** Test seam for the app's `.env`. */
  readEnv?: (path: string) => Promise<Record<string, string>>;
  /** Test seam for the container credential. */
  decrypt?: typeof decryptDatabaseSecret;
}

export function dialectOf(engine: WorkbenchEngine): SqlDialect {
  return engine === 'postgresql' ? 'postgresql' : 'mysql';
}

export class ConnectionResolver {
  private readonly readEnv: (path: string) => Promise<Record<string, string>>;
  private readonly decrypt: typeof decryptDatabaseSecret;

  constructor(private readonly deps: ConnectionResolverDeps) {
    this.readEnv = deps.readEnv ?? (async (path) => (await readEnvFile(path))?.values ?? {});
    this.decrypt = deps.decrypt ?? decryptDatabaseSecret;
  }

  async resolve(entry: CatalogDatabase): Promise<WorkbenchTarget> {
    const target = await this.resolveRef(entry);
    this.assertNotPlayCredential(target);
    return target;
  }

  async resolveAppContainer(ref: ContainerDatabaseRef) {
    const containers = this.deps.appContainers;
    if (!containers) throw new CredentialUnavailableError('access_failed', 'App database access is unavailable');
    const location = await containers.databases.locate(ref);
    if (location.state === 'stopped') throw new CredentialUnavailableError('database_stopped', 'The app database is stopped');
    if (location.state !== 'running') throw new CredentialUnavailableError('database_unreachable', 'The app database cannot be reached');
    try {
      const credential = await containers.users.credentialFor(ref, location.id);
      const target = { engine: ref.engine, host: location.address, port: location.port, database: ref.databaseName, user: credential.user, password: credential.password };
      this.assertNotPlayCredential(target);
      return { target, credentialId: credential.credentialId };
    } catch {
      throw new CredentialUnavailableError('access_failed', 'The app database access could not be prepared');
    }
  }

  private async resolveRef(entry: CatalogDatabase): Promise<WorkbenchTarget> {
    const ref = entry.ref;
    if (ref.kind === 'app_container') return (await this.resolveAppContainer(ref)).target;
    if (ref.kind === 'app_record') {
      const env = await this.readEnv(join(ref.installDir, '.env')).catch(() => ({}) as Record<string, string>);
      const url = env['DATABASE_URL'];
      const parsed = url ? parseUrl(url) : null;
      if (!url || !parsed) throw new CredentialUnavailableError('credential_missing', `the app '${ref.slug}' has no DATABASE_URL`);
      if (parsed.database !== ref.record.databaseName) {
        throw new CredentialUnavailableError('credential_mismatch', `the app's DATABASE_URL no longer names ${ref.record.databaseName}`);
      }
      // A database the Play created — on its own server or on one it
      // installed — opens with the app's own user and nothing else.
      if (ref.record.kind === 'play_server' || ref.record.kind === 'installed_server') {
        if (parsed.user !== ref.record.username || isSystemUser(this.deps.system, parsed.user)) {
          throw new CredentialUnavailableError('credential_mismatch', `the app's DATABASE_URL is not its own user on ${ref.record.databaseName}`);
        }
      } else {
        if (parsed.host.toLowerCase() !== ref.record.host.toLowerCase()) {
          throw new CredentialUnavailableError('credential_mismatch', `the app's DATABASE_URL no longer points at ${ref.record.host}`);
        }
        if (isPlayDatabaseTarget(url, this.deps.playTarget())) {
          throw new CredentialUnavailableError('system_credential', "the app's DATABASE_URL points at the Play's own database");
        }
      }
      return { engine: entry.engine, ...parsed };
    }

    if (ref.kind === 'container') {
      const row = await this.deps.prisma.databaseService.findUnique({
        where: { id: ref.databaseServiceId },
        select: { databaseName: true, username: true, publicPort: true, internalHostname: true, internalPort: true, credentials: true },
      });
      const credential = row?.credentials.find((item) => item.kind === 'primary') ?? row?.credentials[0];
      if (!row || !credential) throw new CredentialUnavailableError('credential_missing', `the container database ${entry.name} has no credential`);
      if (row.publicPort === null) {
        throw new CredentialUnavailableError('container_unpublished', `the container of ${entry.name} publishes no loopback port`);
      }
      return {
        engine: entry.engine,
        host: '127.0.0.1',
        port: row.publicPort,
        database: row.databaseName,
        user: row.username,
        password: this.decrypt(credential),
      };
    }

    const play = this.deps.playTarget();
    if (!play) throw new CredentialUnavailableError('credential_missing', "the Play's own DATABASE_URL is not known to the core");
    try {
      const credential = await this.deps.workbenchUsers.credentialFor(ref.databaseName);
      return { engine: entry.engine, host: play.host, port: play.port, database: ref.databaseName, user: credential.user, password: credential.password };
    } catch (err) {
      if ((err as { reason?: unknown }).reason === 'needs_install_rerun') {
        throw new CredentialUnavailableError('needs_install_rerun', err instanceof Error ? err.message : String(err));
      }
      throw err;
    }
  }

  /** RULE-bgr-26: the panel's own credential never reaches the executor, whatever the record says. */
  private assertNotPlayCredential(target: WorkbenchTarget): void {
    const play = this.deps.playTarget();
    const playUser = this.deps.playUser;
    const sameServer = play !== null && sameHost(target.host, play.host) && target.port === play.port;
    if (sameServer && playUser !== null && target.user === playUser) {
      throw new CredentialUnavailableError('system_credential', "refusing to open a database with the Play's own credential");
    }
    if (sameServer && play !== null && target.database === play.database) {
      throw new CredentialUnavailableError('system_credential', "refusing to open the Play's own database");
    }
  }
}

export function parseUrl(url: string): Omit<WorkbenchTarget, 'engine'> | null {
  try {
    const parsed = new URL(url);
    const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
    const postgres = scheme === 'postgres' || scheme === 'postgresql';
    if (!postgres && !['mysql', 'mysql2', 'mariadb'].includes(scheme)) return null;
    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : postgres ? 5432 : 3306,
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
    };
  } catch {
    return null;
  }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function sameHost(a: string, b: string): boolean {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return left === right || (LOOPBACK.has(left) && LOOPBACK.has(right));
}
