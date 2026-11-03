import type { AuditLogger } from '../audit/logger.js';
import type { WriteGrants } from '../sql-workbench/write-grants.js';
import type { DatabaseAdmin, ServerDatabaseView } from './database-admin.js';
import type { AdminServer, AppIndex, ServerDirectory } from './server-directory.js';
import type { ServerUserView, UserAccess, UserAdmin } from './user-admin.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-14, IF-bgr-06) — Dados ›
// Visão do servidor. Before the reauthentication, a server only says how many
// databases and users it has; the panel checks the 2FA code or the password
// (the same gate as the write seal) and then opens the view for this session,
// on that server, for 10 minutes. Every list and change asks for that grant.

export class ServerViewLockedError extends Error {
  constructor(readonly serverKey: string) {
    super(`the server view of '${serverKey}' needs the reauthentication`);
    this.name = 'ServerViewLockedError';
  }
}

export class UnknownServerError extends Error {
  constructor(readonly serverKey: string) {
    super(`no database server '${serverKey}'`);
    this.name = 'UnknownServerError';
  }
}

export interface ServerStatus {
  key: string;
  engine: AdminServer['engine'];
  version: string | null;
  counts: { databases: number; users: number };
  unlockedUntil: Date | null;
}

export interface ServerViewDeps {
  directory: Pick<ServerDirectory, 'list' | 'find' | 'appIndex'>;
  databases: Pick<DatabaseAdmin, 'list' | 'create' | 'drop'>;
  users: Pick<UserAdmin, 'list' | 'create' | 'changePassword' | 'changeAccess' | 'drop'>;
  grants: Pick<WriteGrants, 'grant' | 'active'>;
  audit: AuditLogger;
  /** What the footer names as hidden and refused: the panel's and the Auth's database and users (RULE-bgr-01). */
  hidden: { databases: string[]; users: string[] };
}

interface Who {
  sessionKey: string;
  actorUserId: string;
}

export class ServerView {
  constructor(private readonly deps: ServerViewDeps) {}

  /** RULE-bgr-01: the system's databases and users the view never shows. */
  hidden(): { databases: string[]; users: string[] } {
    return this.deps.hidden;
  }

  /** AC-bgr-14: the servers and their counts, never their lists. */
  async status(sessionKey: string): Promise<ServerStatus[]> {
    const servers = await this.deps.directory.list();
    const apps = await this.deps.directory.appIndex();
    return Promise.all(
      servers.map(async (server) => {
        const [databases, users, grant] = await Promise.all([
          this.deps.databases.list(server, apps).catch(() => []),
          this.deps.users.list(server, apps).catch(() => []),
          this.deps.grants.active(sessionKey, { kind: 'server_view', key: server.key }),
        ]);
        return { key: server.key, engine: server.engine, version: server.version, counts: { databases: databases.length, users: users.length }, unlockedUntil: grant?.until ?? null };
      }),
    );
  }

  /** Called by the panel after the 2FA code or the password checked out (RULE-bgr-04). */
  async unlock(serverKey: string, who: Who): Promise<{ until: Date }> {
    const server = await this.server(serverKey);
    const granted = await this.deps.grants.grant(who.sessionKey, { kind: 'server_view', key: server.key }, who.actorUserId);
    this.deps.audit.log({
      appSlug: '__server__',
      action: 'db_write_unlock',
      actorUserId: who.actorUserId,
      result: 'success',
      metadata: { server: server.key, scope: 'server_view', until: granted.until.toISOString() },
    });
    return granted;
  }

  async listDatabases(serverKey: string, who: Who): Promise<ServerDatabaseView[]> {
    const { server, apps } = await this.open(serverKey, who);
    return this.deps.databases.list(server, apps);
  }

  async createDatabase(serverKey: string, name: string, who: Who): Promise<ServerDatabaseView> {
    const { server, apps } = await this.open(serverKey, who);
    return this.deps.databases.create(server, apps, { name, actorUserId: who.actorUserId });
  }

  async dropDatabase(serverKey: string, input: { name: string; typedName: string }, who: Who): Promise<{ dumpFile: string }> {
    const { server, apps } = await this.open(serverKey, who);
    return this.deps.databases.drop(server, apps, { ...input, actorUserId: who.actorUserId });
  }

  async listUsers(serverKey: string, who: Who): Promise<ServerUserView[]> {
    const { server, apps } = await this.open(serverKey, who);
    return this.deps.users.list(server, apps);
  }

  async createUser(serverKey: string, input: { name: string; database: string; access: UserAccess }, who: Who): Promise<{ user: ServerUserView; password: string }> {
    const { server, apps } = await this.open(serverKey, who);
    return this.deps.users.create(server, apps, { ...input, actorUserId: who.actorUserId });
  }

  async changePassword(serverKey: string, name: string, who: Who): Promise<{ password: string }> {
    const { server, apps } = await this.open(serverKey, who);
    return this.deps.users.changePassword(server, apps, { name, actorUserId: who.actorUserId });
  }

  async changeAccess(serverKey: string, input: { name: string; database: string; access: UserAccess }, who: Who): Promise<ServerUserView> {
    const { server, apps } = await this.open(serverKey, who);
    return this.deps.users.changeAccess(server, apps, { ...input, actorUserId: who.actorUserId });
  }

  async dropUser(serverKey: string, name: string, who: Who): Promise<void> {
    const { server, apps } = await this.open(serverKey, who);
    await this.deps.users.drop(server, apps, { name, actorUserId: who.actorUserId });
  }

  private async server(serverKey: string): Promise<AdminServer> {
    const server = await this.deps.directory.find(serverKey);
    if (!server) throw new UnknownServerError(serverKey);
    return server;
  }

  private async open(serverKey: string, who: Who): Promise<{ server: AdminServer; apps: AppIndex }> {
    const server = await this.server(serverKey);
    if (!(await this.deps.grants.active(who.sessionKey, { kind: 'server_view', key: server.key }))) throw new ServerViewLockedError(server.key);
    return { server, apps: await this.deps.directory.appIndex() };
  }
}
