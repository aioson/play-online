import type { PrismaClient } from '@prisma/client';

import { decryptDatabaseSecret, encryptDatabaseSecret, generateDatabasePassword } from '../database-services/secret-crypto.js';
import type { DockerCommandRunner } from '../docker/types.js';
import { WorkbenchUsers } from '../sql-workbench/workbench-users.js';
import { quotePostgres } from '../sql-workbench/write-preview.js';
import { scramVerifier } from './postgres-password.js';
import type { ContainerDatabaseRef } from './container-database.js';

interface Credential { user: string; password: string; credentialId: string }

export class ContainerWorkbenchUsers {
  private readonly pending = new Map<bigint, Promise<Credential>>();
  private readonly ready = new Map<bigint, string>();

  constructor(
    private readonly prisma: Pick<PrismaClient, 'workbenchCredential' | 'appDatabase'>,
    private readonly docker: DockerCommandRunner,
  ) {}

  async credentialFor(database: ContainerDatabaseRef, containerId: string): Promise<Credential> {
    return this.access(database, containerId, false);
  }

  async rotate(database: ContainerDatabaseRef, containerId: string): Promise<string> {
    if (database.engine === 'mysql' && !database.adminUsername) throw new Error('legacy_mysql');
    return (await this.access(database, containerId, true)).credentialId;
  }

  async refresh(database: ContainerDatabaseRef, containerId: string): Promise<void> {
    this.ready.delete(database.appId);
    await this.credentialFor(database, containerId);
  }

  private async access(database: ContainerDatabaseRef, containerId: string, rotate: boolean): Promise<Credential> {
    if (database.engine === 'mysql' && !database.adminUsername) return this.legacyMysqlCredential(database, containerId);
    const key = database.appId;
    const previous = this.pending.get(key);
    const provision = () => this.provision(database, containerId, rotate);
    const request = previous ? previous.then(provision, provision) : provision();
    this.pending.set(key, request);
    try {
      return await request;
    } finally {
      if (this.pending.get(key) === request) this.pending.delete(key);
    }
  }

  private async legacyMysqlCredential(database: ContainerDatabaseRef, containerId: string): Promise<Credential> {
    const { stdout } = await this.docker.run(['exec', containerId, 'printenv', 'MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD']);
    const [name, user, password] = stdout.trimEnd().split(/\r?\n/);
    if (name !== database.databaseName || user !== database.username || !password || user.toLowerCase() === 'root') {
      throw new Error('The container does not have the expected MySQL app credential');
    }
    return { user, password, credentialId: `legacy-${database.appId}` };
  }

  private async provision(database: ContainerDatabaseRef, containerId: string, rotate: boolean): Promise<Credential> {
    const serverKey = `app:${database.appId}`;
    const databaseName = database.databaseName;
    const user = WorkbenchUsers.usernameFor(serverKey, databaseName);
    const where = { serverKey_databaseName: { serverKey, databaseName } };
    let row = await this.prisma.workbenchCredential.findUnique({ where });
    if (!row) {
      const password = generateDatabasePassword();
      try {
        row = await this.prisma.workbenchCredential.create({ data: { serverKey, databaseName, username: user, ...encryptDatabaseSecret(password) } });
      } catch (error) {
        if ((error as { code?: unknown }).code !== 'P2002') throw error;
        row = await this.prisma.workbenchCredential.findUnique({ where });
        if (!row) throw error;
      }
    }
    if (row.username !== user) throw new Error('The stored role does not match the workbench database');
    if (rotate) {
      row = await this.prisma.workbenchCredential.update({ where, data: encryptDatabaseSecret(generateDatabasePassword()) });
    }
    const password = decryptDatabaseSecret(row);
    const version = `${containerId}:${row.secretIv}`;
    if (this.ready.get(database.appId) !== version) {
      // An interrupted change is retried using the same encrypted reservation.
      if (database.engine === 'mysql') {
        await this.provisionMysql(database, containerId, user, password);
      } else {
        await this.docker.run(['exec', '-i', containerId, 'sh', '-c',
          'exec psql -X -q --no-password --set=ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
        { input: grantsFor(database, user, scramVerifier(password)), timeoutMs: 10_000 });
      }
      this.ready.set(database.appId, version);
    }
    return { user, password, credentialId: row.secretIv };
  }

  private async provisionMysql(database: ContainerDatabaseRef, containerId: string, user: string, password: string): Promise<void> {
    const row = await this.prisma.appDatabase.findUnique({ where: { appId: database.appId },
      select: { adminUsername: true, adminSecretEncrypted: true, adminSecretIv: true, adminSecretAuthTag: true } });
    if (row?.adminUsername !== 'root' || !row.adminSecretEncrypted || !row.adminSecretIv || !row.adminSecretAuthTag) {
      throw new Error('Missing MySQL administrator credential');
    }
    if (!/^[a-z0-9_]{1,32}$/.test(database.databaseName) || !/^[A-Za-z0-9_-]+$/.test(password) || user === database.username) {
      throw new Error('Invalid MySQL workbench credential');
    }
    const root = decryptDatabaseSecret({ secretEncrypted: row.adminSecretEncrypted, secretIv: row.adminSecretIv, secretAuthTag: row.adminSecretAuthTag });
    const account = `'${user}'@'%'`;
    const grant = database.databaseName.replaceAll('_', '\\_');
    const input = [
      `CREATE USER IF NOT EXISTS ${account} IDENTIFIED BY '${password}';`,
      `ALTER USER ${account} IDENTIFIED BY '${password}';`,
      `GRANT SELECT, INSERT, UPDATE, DELETE ON \`${grant}\`.* TO ${account};`,
    ].join('\n');
    try {
      await this.docker.run(['exec', '-i', '--env', 'MYSQL_PWD', containerId, 'mysql', '--protocol=socket', '--user=root'],
        { input, env: { MYSQL_PWD: root }, timeoutMs: 10_000 });
    } catch {
      throw new Error('Could not prepare the MySQL workbench user');
    }
  }
}

export function removeContainerWorkbenchCredential(prisma: Pick<PrismaClient, 'workbenchCredential'>, appId: bigint) {
  return prisma.workbenchCredential.deleteMany({ where: { serverKey: `app:${appId}` } });
}

function grantsFor(database: ContainerDatabaseRef, user: string, verifier: string): string {
  // Names are produced by the app container engine; the verifier and derived
  // role have fixed alphabets. Validate the app identifiers before composing SQL.
  const identifier = /^[a-z0-9_]{1,63}$/;
  if (!identifier.test(database.databaseName) || !identifier.test(database.username)) throw new Error('Invalid PostgreSQL app identifier');
  const role = quotePostgres(user);
  const appRole = quotePostgres(database.username);
  return `BEGIN;
SET LOCAL search_path = pg_catalog;
SELECT pg_advisory_xact_lock(hashtext('${user}'));
DO $workbench$
DECLARE schema_name name;
BEGIN
  IF current_database() <> '${database.databaseName}' THEN RAISE EXCEPTION 'Unexpected app database'; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${user}') THEN
    CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '${verifier}';
  ELSE
    ALTER ROLE ${role} LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '${verifier}';
  END IF;
  FOR schema_name IN SELECT nspname FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO %I', schema_name, '${user}');
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO %I', schema_name, '${user}');
    EXECUTE format('GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA %I TO %I', schema_name, '${user}');
  END LOOP;
END $workbench$;
GRANT CONNECT, TEMPORARY ON DATABASE ${quotePostgres(database.databaseName)} TO ${role};
ALTER DEFAULT PRIVILEGES FOR ROLE ${appRole} GRANT USAGE ON SCHEMAS TO ${role};
ALTER DEFAULT PRIVILEGES FOR ROLE ${appRole} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role};
ALTER DEFAULT PRIVILEGES FOR ROLE ${appRole} GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${role};
COMMIT;
`;
}
