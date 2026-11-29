import type { SqlClientLike } from '../../src/app-database/server-provisioner.js';

/**
 * A MySQL/MariaDB server that only knows the statements the app-database
 * provisioner sends — enough state (databases, users, grants) to prove what a
 * statement did to the server, not only that it was sent.
 */
export class FakeMysqlServer implements SqlClientLike {
  databases = new Set<string>(['aioson_play_online', 'mysql', 'information_schema']);
  users = new Set<string>(['aioson@localhost']);
  grants: Array<{ user: string; database: string }> = [];
  /** The name as each grant spelled it: `_` unescaped is a wildcard on a real server. */
  grantNames: Array<{ user: string; name: string; host: string }> = [];
  statements: string[] = [];
  version = '10.11.6-MariaDB-0+deb12u1';
  ownGrants = ["GRANT ALL PRIVILEGES ON *.* TO `aioson`@`localhost` IDENTIFIED BY PASSWORD '*ABC' WITH GRANT OPTION"];
  /** The next statement matching this fails, echoing its own text as some drivers do. */
  failOn: RegExp | null = null;
  /** Sees each statement as it runs, to order it against other side effects. */
  onStatement: (sql: string) => void = () => undefined;

  async $queryRawUnsafe<T>(query: string, ...values: unknown[]): Promise<T> {
    this.statements.push(query);
    if (/^SELECT VERSION\(\)/.test(query)) return [{ version: this.version }] as T;
    if (/^SHOW GRANTS/.test(query)) return this.ownGrants.map((g) => ({ 'Grants for aioson@localhost': g })) as T;
    if (/information_schema\.SCHEMATA/.test(query)) return [{ n: BigInt(this.databases.has(String(values[0])) ? 1 : 0) }] as T;
    if (/^SELECT COUNT\(\*\) AS n FROM mysql\.user/.test(query)) {
      const count = [...this.users].filter((u) => u.split('@')[0] === values[0]).length;
      return [{ n: BigInt(count) }] as T;
    }
    if (/^SELECT Host AS host, Db AS db FROM mysql\.db/.test(query)) {
      return this.grantNames.filter((g) => g.user === values[0]).map((g) => ({ host: g.host, db: g.name })) as T;
    }
    if (/^SELECT Host AS host FROM mysql\.user/.test(query)) {
      return [...this.users].filter((u) => u.split('@')[0] === values[0]).map((u) => ({ host: u.split('@')[1] })) as T;
    }
    throw new Error(`unexpected query ${query}`);
  }

  async $executeRawUnsafe(query: string): Promise<number> {
    this.statements.push(query);
    this.onStatement(query);
    if (this.failOn?.test(query)) throw new Error(`Raw query failed. Message: \`${query}\``);
    let match: RegExpExecArray | null;
    if ((match = /^CREATE DATABASE `([^`]+)`/.exec(query))) {
      if (this.databases.has(match[1]!)) throw new Error('database exists');
      this.databases.add(match[1]!);
    } else if ((match = /^CREATE USER '([^']+)'@'([^']+)'/.exec(query))) {
      const key = `${match[1]}@${match[2]}`;
      if (this.users.has(key)) throw new Error('user exists');
      this.users.add(key);
    } else if ((match = /^GRANT ALL PRIVILEGES ON `([^`]+)`\.\* TO '([^']+)'@'([^']+)'/.exec(query))) {
      this.grants.push({ user: `${match[2]}@${match[3]}`, database: match[1]!.replace(/\\_/g, '_') });
      this.grantNames.push({ user: match[2]!, name: match[1]!, host: match[3]! });
    } else if ((match = /^REVOKE ALL PRIVILEGES ON `([^`]+)`\.\* FROM '([^']+)'@'([^']+)'/.exec(query))) {
      const revoked = match;
      this.grantNames = this.grantNames.filter((g) => !(g.user === revoked[2] && g.host === revoked[3] && g.name === revoked[1]));
    } else if ((match = /^DROP DATABASE IF EXISTS `([^`]+)`/.exec(query))) {
      this.databases.delete(match[1]!);
    } else if ((match = /^DROP USER IF EXISTS '([^']+)'@'([^']+)'/.exec(query))) {
      const user = `${match[1]}@${match[2]}`;
      this.users.delete(user);
      this.grants = this.grants.filter((g) => g.user !== user);
    } else {
      throw new Error(`unexpected statement ${query}`);
    }
    return 0;
  }

  /** Every user of an app, as `name@host`. */
  usersOf(username: string): string[] {
    return [...this.users].filter((u) => u.split('@')[0] === username);
  }
}
