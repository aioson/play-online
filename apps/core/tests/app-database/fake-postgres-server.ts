import type { SqlClientLike } from '../../src/app-database/server-provisioner.js';

// bancos-gerenciados (CAP-bgr-assistente-instala) — an in-memory PostgreSQL
// that understands the statements the provisioner sends: roles, databases,
// the membership the administrator takes, `PUBLIC` revoked and `CONNECT`
// granted, and the `pg_roles` row of the current role. Every statement is
// recorded so a test can read exactly what reached the server.

export class FakePostgresServer implements SqlClientLike {
  readonly statements: string[] = [];
  readonly roles = new Map<string, { login: boolean; password?: string }>();
  readonly databases = new Map<string, { owner: string; publicRevoked: boolean; connect: Set<string> }>();
  readonly memberships: Array<{ role: string; member: string }> = [];
  currentRole = 'aioson';
  self = { rolsuper: false, rolcreatedb: true, rolcreaterole: true };
  /** A statement that matches throws, like a server error halfway. */
  failOn: RegExp | null = null;

  async $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T> {
    this.statements.push(query);
    if (/FROM pg_roles WHERE rolname = current_user/.test(query)) return [{ ...this.self }] as T;
    if (/FROM pg_database WHERE datname = \$1/.test(query)) return [{ n: this.databases.has(String(values[0])) ? 1 : 0 }] as T;
    if (/FROM pg_roles WHERE rolname = \$1/.test(query)) return [{ n: this.roles.has(String(values[0])) ? 1 : 0 }] as T;
    throw new Error(`fake postgres: unexpected query ${query}`);
  }

  async $executeRawUnsafe(query: string): Promise<number> {
    this.statements.push(query);
    if (this.failOn?.test(query)) throw new Error(`server error near ${query}`);
    let m: RegExpExecArray | null;
    if ((m = /^CREATE ROLE "([a-z0-9_]+)" LOGIN PASSWORD '([^']+)'$/.exec(query))) {
      if (this.roles.has(m[1]!)) throw new Error(`role "${m[1]}" already exists`);
      this.roles.set(m[1]!, { login: true, password: m[2]! });
      return 0;
    }
    if ((m = /^GRANT "([a-z0-9_]+)" TO CURRENT_USER$/.exec(query))) {
      this.memberships.push({ role: m[1]!, member: this.currentRole });
      return 0;
    }
    if ((m = /^CREATE DATABASE "([a-z0-9_]+)" OWNER "([a-z0-9_]+)"$/.exec(query))) {
      if (!this.memberships.some((g) => g.role === m![2] && g.member === this.currentRole) && !this.self.rolsuper) {
        throw new Error(`must be able to SET ROLE "${m[2]}"`);
      }
      this.databases.set(m[1]!, { owner: m[2]!, publicRevoked: false, connect: new Set() });
      return 0;
    }
    if ((m = /^REVOKE ALL ON DATABASE "([a-z0-9_]+)" FROM PUBLIC$/.exec(query))) {
      this.databases.get(m[1]!)!.publicRevoked = true;
      return 0;
    }
    if ((m = /^GRANT CONNECT ON DATABASE "([a-z0-9_]+)" TO CURRENT_USER$/.exec(query))) {
      this.databases.get(m[1]!)!.connect.add(this.currentRole);
      return 0;
    }
    if ((m = /^DROP DATABASE IF EXISTS "([a-z0-9_]+)"( WITH \(FORCE\))?$/.exec(query))) {
      this.databases.delete(m[1]!);
      return 0;
    }
    if ((m = /^DROP ROLE IF EXISTS "([a-z0-9_]+)"$/.exec(query))) {
      this.roles.delete(m[1]!);
      return 0;
    }
    throw new Error(`fake postgres: unexpected statement ${query}`);
  }
}
