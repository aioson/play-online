import type { ServerAdminClient } from '../../src/db-servers/admin-client.js';
import type { AdminServer } from '../../src/server-admin/server-directory.js';

/**
 * A MySQL/MariaDB server that knows the statements of the server view — enough
 * state (databases, users per host, grants per database) to prove what a
 * statement did to the server, not only that it was sent. Modelled on
 * `tests/app-database/fake-mysql-server.ts`.
 */
export class FakeAdminServer {
  databases = new Map<string, { size: number; tables: number }>([
    ['aioson_play_online', { size: 1_048_576, tables: 40 }],
    ['aioson_auth', { size: 65_536, tables: 6 }],
    ['mysql', { size: 0, tables: 30 }],
    ['information_schema', { size: 0, tables: 70 }],
    ['performance_schema', { size: 0, tables: 80 }],
    ['sys', { size: 0, tables: 1 }],
    ['aioson_app_crm', { size: 131_072, tables: 5 }],
    ['legado', { size: 4096, tables: 2 }],
  ]);
  users = new Map<string, string>([
    ['aioson@localhost', 'x'],
    ['root@localhost', 'x'],
    ['mariadb.sys@localhost', 'x'],
    ['mysql@localhost', 'x'],
    ['aioson_crm_1a2b3c4d@localhost', 'x'],
    ['aioson_crm_1a2b3c4d@127.0.0.1', 'x'],
    ['aioson_wb_9f8e7d6c@localhost', 'x'],
    ['bi_antigo@localhost', 'x'],
  ]);
  grants: Array<{ user: string; host: string; db: string; access: 'read' | 'full' }> = [
    { user: 'aioson_crm_1a2b3c4d', host: 'localhost', db: 'aioson_app_crm', access: 'full' },
    { user: 'aioson_crm_1a2b3c4d', host: '127.0.0.1', db: 'aioson_app_crm', access: 'full' },
    { user: 'bi_antigo', host: 'localhost', db: 'legado', access: 'read' },
  ];
  statements: string[] = [];
  failOn: RegExp | null = null;
  /** Sees each statement as it runs, to order it against other side effects. */
  onExecute: (sql: string) => void = () => undefined;

  server(): AdminServer {
    return {
      key: 'play',
      engine: 'mariadb',
      version: '10.6.23',
      userHosts: ['localhost', '127.0.0.1'],
      admin: async () => this.client(),
      dumpSource: (database) => ({ via: 'tcp', engine: 'mariadb', host: '127.0.0.1', port: 3306, user: 'aioson', password: 'admin-pw', database }),
    };
  }

  client(): ServerAdminClient {
    return {
      engine: 'mariadb',
      query: async <T extends Record<string, unknown>>(sql: string, params: unknown[] = []) => this.query(sql, params) as T[],
      execute: async (sql: string) => this.execute(sql),
      close: async () => undefined,
    };
  }

  private query(sql: string, params: unknown[]): Array<Record<string, unknown>> {
    this.statements.push(sql);
    if (/FROM information_schema\.SCHEMATA s LEFT JOIN/.test(sql)) {
      return [...this.databases.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, info]) => ({ name, size: BigInt(info.size), tables: BigInt(info.tables) }));
    }
    if (/^SELECT COUNT\(\*\) AS n FROM information_schema\.SCHEMATA WHERE SCHEMA_NAME = \?/.test(sql)) return [{ n: BigInt(this.databases.has(String(params[0])) ? 1 : 0) }];
    if (/^SELECT User AS name, Host AS host FROM mysql\.user/.test(sql)) {
      return [...this.users.keys()].sort().map((key) => ({ name: key.split('@')[0], host: key.split('@')[1] }));
    }
    if (/^SELECT User AS name, Db AS db/.test(sql)) {
      return this.grants.map((grant) => ({
        name: grant.user,
        db: grant.db.replace(/_/g, '\\_'),
        s: 'Y',
        i: grant.access === 'full' ? 'Y' : 'N',
        u: grant.access === 'full' ? 'Y' : 'N',
        d: grant.access === 'full' ? 'Y' : 'N',
      }));
    }
    throw new Error(`unexpected query ${sql}`);
  }

  private execute(sql: string): void {
    this.statements.push(sql);
    this.onExecute(sql);
    if (this.failOn?.test(sql)) throw Object.assign(new Error(`Access denied running \`${sql}\``), { code: 'ER_DBACCESS_DENIED_ERROR' });
    let match: RegExpExecArray | null;
    if ((match = /^CREATE DATABASE `([^`]+)`/.exec(sql))) {
      if (this.databases.has(match[1]!)) throw new Error('database exists');
      this.databases.set(match[1]!, { size: 0, tables: 0 });
    } else if ((match = /^DROP DATABASE `([^`]+)`$/.exec(sql))) {
      if (!this.databases.delete(match[1]!)) throw new Error('database does not exist');
    } else if ((match = /^CREATE USER '([^']+)'@'([^']+)' IDENTIFIED BY '([^']+)'$/.exec(sql))) {
      const key = `${match[1]}@${match[2]}`;
      if (this.users.has(key)) throw new Error('user exists');
      this.users.set(key, match[3]!);
    } else if ((match = /^ALTER USER '([^']+)'@'([^']+)' IDENTIFIED BY '([^']+)'$/.exec(sql))) {
      this.users.set(`${match[1]}@${match[2]}`, match[3]!);
    } else if ((match = /^GRANT (ALL PRIVILEGES|SELECT, SHOW VIEW) ON `([^`]+)`\.\* TO '([^']+)'@'([^']+)'$/.exec(sql))) {
      this.grants.push({ user: match[3]!, host: match[4]!, db: match[2]!, access: match[1] === 'ALL PRIVILEGES' ? 'full' : 'read' });
    } else if ((match = /^REVOKE ALL PRIVILEGES ON `([^`]+)`\.\* FROM '([^']+)'@'([^']+)'$/.exec(sql))) {
      this.grants = this.grants.filter((grant) => !(grant.db === match![1] && grant.user === match![2] && grant.host === match![3]));
    } else if ((match = /^DROP USER IF EXISTS '([^']+)'@'([^']+)'$/.exec(sql))) {
      this.users.delete(`${match[1]}@${match[2]}`);
      this.grants = this.grants.filter((grant) => !(grant.user === match![1] && grant.host === match![2]));
    } else {
      throw new Error(`unexpected statement ${sql}`);
    }
  }
}
