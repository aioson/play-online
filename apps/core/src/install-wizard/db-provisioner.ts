import { randomBytes } from 'node:crypto';

export interface ProvisionResult {
  ok: true;
  databaseName: string;
  username: string;
  password: string;
  databaseUrl: string;
}

export interface ProvisionError {
  ok: false;
  errorMessage: string;
}

export type DbProvisionResult = ProvisionResult | ProvisionError;

export interface DbProvisionerLike {
  provision(slug: string): Promise<DbProvisionResult>;
  deprovision(slug: string): Promise<{ ok: boolean; errorMessage?: string }>;
}

export interface SqlRunnerLike {
  execute(sql: string): Promise<void>;
}

export class DbProvisioner implements DbProvisionerLike {
  constructor(
    private readonly runner: SqlRunnerLike,
    private readonly provider: 'mysql' | 'postgresql',
    private readonly host: string,
  ) {}

  async provision(slug: string): Promise<DbProvisionResult> {
    const dbName = toDbIdent(slug);
    const username = dbName;
    const password = randomBytes(18).toString('base64url');

    try {
      if (this.provider === 'mysql') {
        await this.runner.execute(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        await this.runner.execute(`CREATE USER IF NOT EXISTS '${username}'@'localhost' IDENTIFIED BY '${escapeSql(password)}'`);
        await this.runner.execute(`GRANT ALL PRIVILEGES ON \`${dbName}\`.* TO '${username}'@'localhost'`);
        await this.runner.execute(`FLUSH PRIVILEGES`);
      } else {
        await this.runner.execute(`CREATE DATABASE "${dbName}"`);
        await this.runner.execute(`CREATE USER "${username}" WITH PASSWORD '${escapeSql(password)}'`);
        await this.runner.execute(`GRANT ALL PRIVILEGES ON DATABASE "${dbName}" TO "${username}"`);
      }
    } catch (err) {
      return {
        ok: false,
        errorMessage: `db provision failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    const scheme = this.provider === 'mysql' ? 'mysql' : 'postgresql';
    const databaseUrl = `${scheme}://${username}:${encodeURIComponent(password)}@${this.host}/${dbName}`;

    return { ok: true, databaseName: dbName, username, password, databaseUrl };
  }

  async deprovision(slug: string): Promise<{ ok: boolean; errorMessage?: string }> {
    const dbName = toDbIdent(slug);
    const username = dbName;

    try {
      if (this.provider === 'mysql') {
        await this.runner.execute(`DROP DATABASE IF EXISTS \`${dbName}\``);
        await this.runner.execute(`DROP USER IF EXISTS '${username}'@'localhost'`);
      } else {
        await this.runner.execute(`DROP DATABASE IF EXISTS "${dbName}"`);
        await this.runner.execute(`DROP USER IF EXISTS "${username}"`);
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        errorMessage: `db deprovision failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

function toDbIdent(slug: string): string {
  const ident = `aioson_app_${slug.replace(/-/g, '_')}`;
  if (!/^[a-z_][a-z0-9_]*$/.test(ident)) {
    throw new Error(`unsafe db identifier: ${ident}`);
  }
  return ident;
}

function escapeSql(s: string): string {
  return s.replace(/'/g, "''");
}

export { toDbIdent };
