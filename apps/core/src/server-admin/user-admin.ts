import { randomBytes } from 'node:crypto';

import type { AuditLogger } from '../audit/logger.js';
import type { ServerAdminClient } from '../db-servers/admin-client.js';
import { quoteMysql, quotePostgres } from '../sql-workbench/write-preview.js';
import type { SystemObjects } from '../sql-workbench/system-objects.js';
import { DatabaseAdmin, errorClass, ServerAdminError } from './database-admin.js';
import { userNameProblem } from './reserved-names.js';
import { hiddenDatabase, hiddenUser, type AdminServer, type AppIndex } from './server-directory.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, RULE-bgr-19, RULE-bgr-24,
// RULE-bgr-25, AC-bgr-16, AC-bgr-38) — the "Usuários" tab of the server view.
//
// One row per user, with the hosts it enters by, its access (read or full)
// and its database. "Criar usuário" makes it for the hosts of RULE-bgr-25 and
// for the chosen database only, and hands the generated password back once.
// "Trocar senha" does the same for a standalone user. An app's user is the
// app's: it is never deleted here, never gets a new password here, and never
// becomes read-only (RULE-bgr-19). Passwords are generated in base64url, so
// the literal that enters a statement holds no quote.

export type UserAccess = 'read' | 'full';

export interface ServerUserView {
  name: string;
  hosts: string[];
  access: UserAccess | 'other' | null;
  database: string | null;
  appSlug: string | null;
}

export interface UserAdminDeps {
  audit: AuditLogger;
  system: SystemObjects;
  databases: Pick<DatabaseAdmin, 'exists'>;
  /** Test seam; production draws 24 random bytes. */
  generatePassword?: () => string;
}

const EXISTING_NAME = /^[A-Za-z0-9_.$-]{1,80}$/;
const HOST = /^[A-Za-z0-9_.:%-]+$/;
const MYSQL_READ = 'SELECT, SHOW VIEW';

export class UserAdmin {
  private readonly generatePassword: () => string;

  constructor(private readonly deps: UserAdminDeps) {
    this.generatePassword = deps.generatePassword ?? (() => randomBytes(24).toString('base64url'));
  }

  async list(server: AdminServer, apps: AppIndex): Promise<ServerUserView[]> {
    const rows = server.engine === 'postgresql' ? await this.listPostgres(server) : await this.listMysql(server);
    return rows.filter((row) => !hiddenUser(this.deps.system, row.name)).map((row) => ({ ...row, appSlug: apps.users.get(row.name) ?? null }));
  }

  async create(server: AdminServer, apps: AppIndex, input: { name: string; database: string; access: UserAccess; actorUserId: string }): Promise<{ user: ServerUserView; password: string }> {
    const name = input.name.trim();
    const problem = userNameProblem(name);
    if (problem) throw new ServerAdminError('name_invalid', `the user name is not accepted (${problem})`, { problem });
    if (apps.users.has(name) || (await this.find(server, name))) throw new ServerAdminError('name_taken', `a user named '${name}' already exists on this server`);
    await this.requireDatabase(server, input.database);
    const password = this.generatePassword();
    const metadata = { server: server.key, user: name, database: input.database, access: input.access };
    try {
      if (server.engine === 'postgresql') await this.createPostgres(server, name, password, input.database, input.access);
      else await this.createMysql(server, name, password, input.database, input.access);
    } catch (err) {
      this.audit('db_user_create', input.actorUserId, 'fail', metadata, errorClass(err));
      throw err;
    }
    this.audit('db_user_create', input.actorUserId, 'success', { ...metadata, hosts: server.userHosts });
    return { user: { name, hosts: server.userHosts, access: input.access, database: input.database, appSlug: null }, password };
  }

  async changePassword(server: AdminServer, apps: AppIndex, input: { name: string; actorUserId: string }): Promise<{ password: string }> {
    const user = await this.requireStandalone(server, apps, input.name);
    const password = this.generatePassword();
    const admin = await server.admin();
    try {
      if (server.engine === 'postgresql') await admin.execute(`ALTER ROLE ${quotePostgres(user.name)} PASSWORD '${password}'`);
      else for (const host of user.hosts) await admin.execute(`ALTER USER '${user.name}'@'${host}' IDENTIFIED BY '${password}'`);
    } catch (err) {
      this.audit('db_user_change', input.actorUserId, 'fail', { server: server.key, user: user.name, change: 'password' }, errorClass(err));
      throw err;
    } finally {
      await admin.close();
    }
    this.audit('db_user_change', input.actorUserId, 'success', { server: server.key, user: user.name, change: 'password' });
    return { password };
  }

  /** "Alterar acesso": an app's user always keeps full access to its own database. */
  async changeAccess(server: AdminServer, apps: AppIndex, input: { name: string; database: string; access: UserAccess; actorUserId: string }): Promise<ServerUserView> {
    const user = await this.requireVisible(server, input.name);
    const appSlug = apps.users.get(user.name);
    if (appSlug && (input.access !== 'full' || input.database !== user.database)) {
      throw new ServerAdminError('app_user_access', `'${user.name}' is the user of the app ${appSlug}; it keeps full access to the app's database`, { appSlug });
    }
    if (appSlug) return { ...user, appSlug };
    await this.requireDatabase(server, input.database);
    const metadata = { server: server.key, user: user.name, database: input.database, access: input.access, change: 'access' };
    try {
      if (server.engine === 'postgresql') {
        if (user.database) await this.revokePostgres(server, user.name, user.database);
        await this.grantPostgres(server, user.name, input.database, input.access);
      } else {
        await this.regrantMysql(server, user, input.database, input.access);
      }
    } catch (err) {
      this.audit('db_user_change', input.actorUserId, 'fail', metadata, errorClass(err));
      throw err;
    }
    this.audit('db_user_change', input.actorUserId, 'success', metadata);
    return { ...user, access: input.access, database: input.database, appSlug: null };
  }

  async drop(server: AdminServer, apps: AppIndex, input: { name: string; actorUserId: string }): Promise<void> {
    const user = await this.requireStandalone(server, apps, input.name);
    const metadata = { server: server.key, user: user.name, database: user.database };
    try {
      if (server.engine === 'postgresql') {
        if (user.database) await this.dropOwnedPostgres(server, user.name, user.database);
        await this.onAdmin(server, (admin) => admin.execute(`DROP ROLE ${quotePostgres(user.name)}`));
      } else {
        await this.onAdmin(server, async (admin) => {
          for (const host of user.hosts) await admin.execute(`DROP USER IF EXISTS '${user.name}'@'${host}'`);
        });
      }
    } catch (err) {
      this.audit('db_user_drop', input.actorUserId, 'fail', metadata, errorClass(err));
      throw err;
    }
    this.audit('db_user_drop', input.actorUserId, 'success', metadata);
  }

  // ─── lookups ───────────────────────────────────────────────────────────────

  private async find(server: AdminServer, name: string): Promise<ServerUserView | null> {
    const rows = server.engine === 'postgresql' ? await this.listPostgres(server) : await this.listMysql(server);
    const found = rows.find((row) => row.name === name);
    return found ? { ...found, appSlug: null } : null;
  }

  private async requireVisible(server: AdminServer, name: string): Promise<ServerUserView> {
    const user = EXISTING_NAME.test(name) && !hiddenUser(this.deps.system, name) ? await this.find(server, name) : null;
    if (!user) throw new ServerAdminError('not_found', `no user named '${name}' on this server`);
    return user;
  }

  private async requireStandalone(server: AdminServer, apps: AppIndex, name: string): Promise<ServerUserView> {
    const appSlug = apps.users.get(name);
    if (appSlug) throw new ServerAdminError('app_user', `'${name}' is the user of the app ${appSlug}; it leaves when the app is uninstalled, from the app's page`, { appSlug });
    return this.requireVisible(server, name);
  }

  private async requireDatabase(server: AdminServer, database: string): Promise<void> {
    if (!EXISTING_NAME.test(database) || hiddenDatabase(this.deps.system, database) || !(await this.deps.databases.exists(server, database))) {
      throw new ServerAdminError('not_found', `no database named '${database}' on this server`);
    }
  }

  private async onAdmin<T>(server: AdminServer, run: (admin: ServerAdminClient) => Promise<T>, database?: string): Promise<T> {
    const admin = await server.admin(database);
    try {
      return await run(admin);
    } finally {
      await admin.close();
    }
  }

  // ─── MySQL / MariaDB ───────────────────────────────────────────────────────

  private async listMysql(server: AdminServer): Promise<Array<Omit<ServerUserView, 'appSlug'>>> {
    return this.onAdmin(server, async (admin) => {
      const users = await admin.query<{ name: unknown; host: unknown }>('SELECT User AS name, Host AS host FROM mysql.user ORDER BY User, Host');
      const grants = await admin.query<{ name: unknown; db: unknown; s: unknown; i: unknown; u: unknown; d: unknown }>(
        'SELECT User AS name, Db AS db, Select_priv AS s, Insert_priv AS i, Update_priv AS u, Delete_priv AS d FROM mysql.db ORDER BY User, Db',
      );
      const byName = new Map<string, Omit<ServerUserView, 'appSlug'>>();
      for (const row of users) {
        const name = String(row.name ?? '');
        const host = String(row.host ?? '');
        const entry = byName.get(name) ?? { name, hosts: [], access: null, database: null };
        if (HOST.test(host)) entry.hosts.push(host);
        byName.set(name, entry);
      }
      for (const row of grants) {
        const entry = byName.get(String(row.name ?? ''));
        if (!entry || entry.database) continue;
        entry.database = String(row.db ?? '').replace(/\\_/g, '_');
        const yes = (value: unknown) => String(value) === 'Y';
        entry.access = yes(row.i) && yes(row.u) && yes(row.d) ? 'full' : yes(row.s) && !yes(row.i) && !yes(row.u) && !yes(row.d) ? 'read' : 'other';
      }
      return [...byName.values()];
    });
  }

  private async createMysql(server: AdminServer, name: string, password: string, database: string, access: UserAccess): Promise<void> {
    const created: string[] = [];
    await this.onAdmin(server, async (admin) => {
      try {
        for (const host of server.userHosts) {
          await admin.execute(`CREATE USER '${name}'@'${host}' IDENTIFIED BY '${password}'`);
          created.push(host);
          await admin.execute(`GRANT ${access === 'full' ? 'ALL PRIVILEGES' : MYSQL_READ} ON ${quoteMysql(database)}.* TO '${name}'@'${host}'`);
        }
      } catch (err) {
        for (const host of created) await admin.execute(`DROP USER IF EXISTS '${name}'@'${host}'`).catch(() => undefined);
        throw err;
      }
    });
  }

  private async regrantMysql(server: AdminServer, user: Omit<ServerUserView, 'appSlug'>, database: string, access: UserAccess): Promise<void> {
    await this.onAdmin(server, async (admin) => {
      for (const host of user.hosts) {
        if (user.database) await admin.execute(`REVOKE ALL PRIVILEGES ON ${quoteMysql(user.database)}.* FROM '${user.name}'@'${host}'`).catch(() => undefined);
        await admin.execute(`GRANT ${access === 'full' ? 'ALL PRIVILEGES' : MYSQL_READ} ON ${quoteMysql(database)}.* TO '${user.name}'@'${host}'`);
      }
    });
  }

  // ─── PostgreSQL ────────────────────────────────────────────────────────────

  private async listPostgres(server: AdminServer): Promise<Array<Omit<ServerUserView, 'appSlug'>>> {
    const rows = await this.onAdmin(server, (admin) =>
      admin.query<{ name: unknown; db: unknown }>(
        "SELECT r.rolname AS name, (SELECT d.datname FROM pg_database d, aclexplode(d.datacl) a WHERE a.grantee = r.oid AND a.privilege_type = 'CONNECT' ORDER BY d.datname LIMIT 1) AS db FROM pg_roles r WHERE r.rolcanlogin ORDER BY r.rolname",
      ),
    );
    return Promise.all(
      rows.map(async (row) => {
        const name = String(row.name ?? '');
        const database = row.db === null || row.db === undefined ? null : String(row.db);
        const access = database && !hiddenUser(this.deps.system, name) ? await this.postgresAccess(server, name, database) : null;
        return { name, hosts: server.userHosts, access, database };
      }),
    );
  }

  private async postgresAccess(server: AdminServer, name: string, database: string): Promise<UserAccess | null> {
    try {
      return await this.onAdmin(
        server,
        async (admin) => {
          const rows = await admin.query<{ full: unknown }>("SELECT has_schema_privilege($1, 'public', 'CREATE') AS full", [name]);
          return rows[0]?.full === true ? 'full' : 'read';
        },
        database,
      );
    } catch {
      return null;
    }
  }

  private async createPostgres(server: AdminServer, name: string, password: string, database: string, access: UserAccess): Promise<void> {
    await this.onAdmin(server, (admin) => admin.execute(`CREATE ROLE ${quotePostgres(name)} LOGIN PASSWORD '${password}'`));
    try {
      await this.grantPostgres(server, name, database, access);
    } catch (err) {
      await this.dropOwnedPostgres(server, name, database).catch(() => undefined);
      await this.onAdmin(server, (admin) => admin.execute(`DROP ROLE IF EXISTS ${quotePostgres(name)}`)).catch(() => undefined);
      throw err;
    }
  }

  private async grantPostgres(server: AdminServer, name: string, database: string, access: UserAccess): Promise<void> {
    const role = quotePostgres(name);
    await this.onAdmin(server, (admin) => admin.execute(`GRANT CONNECT ON DATABASE ${quotePostgres(database)} TO ${role}`));
    const statements =
      access === 'full'
        ? [
            `GRANT USAGE, CREATE ON SCHEMA public TO ${role}`,
            `GRANT ALL ON ALL TABLES IN SCHEMA public TO ${role}`,
            `GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ${role}`,
            `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO ${role}`,
            `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO ${role}`,
          ]
        : [
            `GRANT USAGE ON SCHEMA public TO ${role}`,
            `GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${role}`,
            `GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role}`,
            `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ${role}`,
          ];
    await this.onAdmin(
      server,
      async (admin) => {
        for (const statement of statements) await admin.execute(statement);
      },
      database,
    );
  }

  private async revokePostgres(server: AdminServer, name: string, database: string): Promise<void> {
    const role = quotePostgres(name);
    await this.onAdmin(
      server,
      async (admin) => {
        for (const statement of [
          `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ${role}`,
          `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM ${role}`,
          `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role}`,
          `REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${role}`,
          `REVOKE ALL ON SCHEMA public FROM ${role}`,
        ]) {
          await admin.execute(statement);
        }
      },
      database,
    );
    await this.onAdmin(server, (admin) => admin.execute(`REVOKE CONNECT ON DATABASE ${quotePostgres(database)} FROM ${role}`));
  }

  private async dropOwnedPostgres(server: AdminServer, name: string, database: string): Promise<void> {
    await this.onAdmin(server, (admin) => admin.execute(`DROP OWNED BY ${quotePostgres(name)}`), database);
    await this.onAdmin(server, (admin) => admin.execute(`REVOKE CONNECT ON DATABASE ${quotePostgres(database)} FROM ${quotePostgres(name)}`));
  }

  private audit(action: 'db_user_create' | 'db_user_change' | 'db_user_drop', actorUserId: string, result: 'success' | 'fail', metadata: Record<string, unknown>, errorMessage?: string): void {
    this.deps.audit.log({ appSlug: '__server__', action, actorUserId, result, ...(errorMessage ? { errorMessage } : {}), metadata });
  }
}
