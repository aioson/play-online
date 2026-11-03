import { createHash, randomBytes } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

import { userHostsFor, type PlayDatabaseTarget } from '../app-database/server-provisioner.js';
import type { ServerAdminClient } from '../db-servers/admin-client.js';
import { decryptDatabaseSecret, encryptDatabaseSecret } from '../database-services/secret-crypto.js';

// bancos-gerenciados (RULE-bgr-26, RULE-bgr-25, RULE-bgr-24) — the workbench's
// own user on a database that has no user limited to it: the `app_<slug>` the
// Repository channel created with the Play's credential.
//
// `aioson_wb_<hash8>` (a reserved prefix) is created on first use through the
// server's administrator connection, for the hosts app users get on this
// install, and granted on that one database only. The row is reserved before
// the server is touched, so two first uses never create two users. Statements
// are text — MySQL cannot bind identifiers or `IDENTIFIED BY` — and only ever
// from values that passed a whitelist: the database name, a derived user name
// and a password this module generated.

const IDENTIFIER = /^[a-z0-9_]{1,64}$/;
const PASSWORD = /^[A-Za-z0-9_-]{32,}$/;
const PLAY_SERVER_KEY = 'play';

/** Why the workbench cannot get a user limited to a database. */
export class WorkbenchCredentialError extends Error {
  constructor(
    readonly reason: 'needs_install_rerun' | 'invalid_database' | 'create_failed',
    message: string,
  ) {
    super(message);
    this.name = 'WorkbenchCredentialError';
  }
}

export interface WorkbenchUsersDeps {
  prisma: Pick<PrismaClient, 'workbenchCredential'>;
  /** The Play's own server, administrator connection. */
  admin: () => ServerAdminClient;
  /** The same administrator credential inside one database (Postgres grants live there). */
  adminForDatabase: (database: string) => Promise<ServerAdminClient>;
  playTarget: () => PlayDatabaseTarget | null;
  /** Test seam; production draws 24 random bytes. */
  generatePassword?: () => string;
}

export class WorkbenchUsers {
  private readonly generatePassword: () => string;

  constructor(private readonly deps: WorkbenchUsersDeps) {
    this.generatePassword = deps.generatePassword ?? (() => randomBytes(24).toString('base64url'));
  }

  /** The user's name for a database: derived, never typed, never another feature's. */
  static usernameFor(serverKey: string, database: string): string {
    return `aioson_wb_${createHash('sha256').update(`${serverKey}:${database}`).digest('hex').slice(0, 8)}`;
  }

  /** The credential for one database on the Play's own server, created on first use. */
  async credentialFor(database: string): Promise<{ user: string; password: string }> {
    if (!IDENTIFIER.test(database)) throw new WorkbenchCredentialError('invalid_database', `refusing database name '${database}'`);
    const where = { serverKey_databaseName: { serverKey: PLAY_SERVER_KEY, databaseName: database } };
    const existing = await this.deps.prisma.workbenchCredential.findUnique({ where });
    if (existing) return { user: existing.username, password: decryptDatabaseSecret(existing) };

    const user = WorkbenchUsers.usernameFor(PLAY_SERVER_KEY, database);
    const password = this.generatePassword();
    if (!PASSWORD.test(password)) throw new WorkbenchCredentialError('create_failed', 'refusing a generated password outside base64url');

    let rowId: bigint;
    try {
      const row = await this.deps.prisma.workbenchCredential.create({
        data: { serverKey: PLAY_SERVER_KEY, databaseName: database, username: user, ...encryptDatabaseSecret(password) },
        select: { id: true },
      });
      rowId = row.id;
    } catch (err) {
      if ((err as { code?: unknown }).code !== 'P2002') throw err;
      const raced = await this.deps.prisma.workbenchCredential.findUnique({ where });
      if (!raced) throw err;
      return { user: raced.username, password: decryptDatabaseSecret(raced) };
    }

    try {
      await this.createOnServer(database, user, password);
    } catch (err) {
      await this.deps.prisma.workbenchCredential.delete({ where: { id: rowId } }).catch(() => undefined);
      if (err instanceof WorkbenchCredentialError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new WorkbenchCredentialError('create_failed', `could not create the workbench user: ${message.split(password).join('***')}`);
    }
    return { user, password };
  }

  /** Drops the workbench user of a database, on the server and its row. Idempotent. */
  async remove(database: string): Promise<void> {
    if (!IDENTIFIER.test(database)) return;
    const user = WorkbenchUsers.usernameFor(PLAY_SERVER_KEY, database);
    const admin = this.deps.admin();
    if (admin.engine === 'postgresql') {
      await admin.execute(`DROP ROLE IF EXISTS "${user}"`);
    } else {
      for (const host of this.hosts()) await admin.execute(`DROP USER IF EXISTS '${user}'@'${host}'`);
    }
    await this.deps.prisma.workbenchCredential.deleteMany({ where: { serverKey: PLAY_SERVER_KEY, databaseName: database } });
  }

  private async createOnServer(database: string, user: string, password: string): Promise<void> {
    const admin = this.deps.admin();
    if (admin.engine !== 'postgresql') {
      for (const host of this.hosts()) {
        await admin.execute(`CREATE USER IF NOT EXISTS '${user}'@'${host}' IDENTIFIED BY '${password}'`);
        await admin.execute(`ALTER USER '${user}'@'${host}' IDENTIFIED BY '${password}'`);
        await admin.execute(`GRANT ALL PRIVILEGES ON \`${database}\`.* TO '${user}'@'${host}'`);
      }
      return;
    }

    const capability = await admin.query<{ createrole: boolean }>(
      'SELECT rolcreaterole AS createrole FROM pg_roles WHERE rolname = current_user',
    );
    if (!capability[0]?.createrole) {
      throw new WorkbenchCredentialError('needs_install_rerun', "the Play's Postgres role cannot create roles; run install.sh again");
    }
    const exists = await admin.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM pg_roles WHERE rolname = $1', [user]);
    const verb = Number(exists[0]?.n ?? 0) > 0 ? 'ALTER' : 'CREATE';
    await admin.execute(`${verb} ROLE "${user}" WITH LOGIN PASSWORD '${password}'`);
    await admin.execute(`GRANT CONNECT, TEMPORARY ON DATABASE "${database}" TO "${user}"`);
    const inside = await this.deps.adminForDatabase(database);
    try {
      const schemas = await inside.query<{ name: string }>(
        `SELECT nspname AS name FROM pg_namespace WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema'`,
      );
      for (const { name } of schemas) {
        const schema = `"${String(name).replace(/"/g, '""')}"`;
        await inside.execute(`GRANT USAGE, CREATE ON SCHEMA ${schema} TO "${user}"`);
        await inside.execute(`GRANT ALL ON ALL TABLES IN SCHEMA ${schema} TO "${user}"`);
        await inside.execute(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${schema} TO "${user}"`);
        await inside.execute(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT ALL ON TABLES TO "${user}"`);
        await inside.execute(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT ALL ON SEQUENCES TO "${user}"`);
      }
    } finally {
      await inside.close();
    }
  }

  private hosts(): string[] {
    const target = this.deps.playTarget();
    return userHostsFor(target?.host ?? '127.0.0.1');
  }
}
