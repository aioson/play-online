import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

import { decryptDatabaseSecret, encryptDatabaseSecret, generateDatabasePassword } from '../database-services/secret-crypto.js';
import type { DockerCommandRunner } from '../docker/types.js';
import { WorkbenchUsers } from '../sql-workbench/workbench-users.js';
import { quotePostgres } from '../sql-workbench/write-preview.js';
import type { ContainerDatabaseRef } from './container-database.js';

interface Credential { user: string; password: string }

export class ContainerWorkbenchUsers {
  private readonly pending = new Map<string, Promise<Credential>>();
  private readonly ready = new Map<bigint, string>();

  constructor(
    private readonly prisma: Pick<PrismaClient, 'workbenchCredential'>,
    private readonly docker: DockerCommandRunner,
  ) {}

  async credentialFor(database: ContainerDatabaseRef, containerId: string): Promise<Credential> {
    if (database.engine === 'mysql') return this.legacyMysqlCredential(database, containerId);
    const key = `${database.appId}:${containerId}`;
    const existing = this.pending.get(key);
    if (existing) return existing;
    const request = this.postgresCredential(database, containerId);
    this.pending.set(key, request);
    try {
      return await request;
    } finally {
      this.pending.delete(key);
    }
  }

  private async legacyMysqlCredential(database: ContainerDatabaseRef, containerId: string): Promise<Credential> {
    const { stdout } = await this.docker.run(['exec', containerId, 'printenv', 'MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD']);
    const [name, user, password] = stdout.trimEnd().split(/\r?\n/);
    if (name !== database.databaseName || user !== database.username || !password || user.toLowerCase() === 'root') {
      throw new Error('The container does not have the expected MySQL app credential');
    }
    return { user, password };
  }

  private async postgresCredential(database: ContainerDatabaseRef, containerId: string): Promise<Credential> {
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
    const password = decryptDatabaseSecret(row);
    if (this.ready.get(database.appId) !== containerId) {
      // Provisioning is transactional and can be retried with the same encrypted
      // reservation after an interrupted first open or a core restart.
      await this.docker.run(['exec', '-i', containerId, 'sh', '-c',
        'exec psql -X -q --no-password --set=ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
      { input: grantsFor(database, user, scramVerifier(password)), timeoutMs: 10_000 });
      this.ready.set(database.appId, containerId);
    }
    return { user, password };
  }
}

function scramVerifier(password: string): string {
  const iterations = 4096;
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest('base64');
  const serverKey = createHmac('sha256', salted).update('Server Key').digest('base64');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey}:${serverKey}`;
}

function grantsFor(database: ContainerDatabaseRef, user: string, verifier: string): string {
  // Names are produced by the app container engine; the verifier and derived
  // role have fixed alphabets. Validate the app identifiers before composing SQL.
  const identifier = /^[a-z0-9_]{1,63}$/;
  if (!identifier.test(database.databaseName) || !identifier.test(database.username)) throw new Error('Invalid PostgreSQL app identifier');
  const role = quotePostgres(user);
  const appRole = quotePostgres(database.username);
  return `BEGIN;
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
