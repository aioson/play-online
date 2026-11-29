import { createHash, randomBytes } from 'node:crypto';

import { prismaAdminClient, type ServerAdminClient } from '../db-servers/admin-client.js';

// banco-do-app (CAP-bda-provision, RULE-bda-02, RULE-bda-03, BR-bda-11,
// AC-bda-03, AC-bda-04, AC-bda-13) — the app's own database and user on the
// database server the Play already runs on.
//
// The administration connection is the core's own Prisma connection: the Play
// can serve an app only when that connection may create databases and users
// and grant on them (decision 6 of the owner; `scripts/install.sh` grants it on
// a VPS, the hosting provisioner and the release entrypoint grant it on the
// other two shapes). Nothing new holds an administrator credential.
//
// bancos-gerenciados (CAP-bgr-assistente-instala, AC-bgr-26, AC-bgr-29,
// BR-bgr-21) — the same statements on PostgreSQL, and on the servers the Play
// installs: every operation runs on a `ServerAdminClient`, the core's Prisma
// connection for the panel's own server, `pg` or `mysql2` with the encrypted
// administrator credential for the others (`db-servers/server-access.ts`).
// On PostgreSQL the app gets a role and a database it owns, with `PUBLIC`
// revoked; the administrator keeps `CONNECT`, so the server view can count
// its tables. A PostgreSQL panel serves apps once `install.sh` gave its role
// `CREATEDB CREATEROLE` (read from `pg_roles`).
//
// MySQL/MariaDB cannot bind identifiers or `IDENTIFIED BY` literals as query
// parameters, and PostgreSQL cannot bind them either, so the statements are
// built as text — and only ever from values that passed a whitelist first:
// names derived from the slug (`^[a-z0-9_]+$`, capped), a host from a fixed
// set, and a password this module generated in base64url. Every lookup that
// takes a value uses a bound parameter.

export interface SqlClientLike {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}

/** The engine of a database server that holds app databases. */
export type PlayServerEngine = 'mariadb' | 'mysql' | 'postgresql';

/**
 * Why the Play cannot create the app's database on its own server (BR-bda-04,
 * BR-bgr-21): no global grant on MariaDB/MySQL, or a PostgreSQL role from
 * before this version, without `CREATEDB CREATEROLE`.
 */
export type PlayServerUnavailableReason = 'no_privilege' | 'legacy_postgres_role';

export interface PlayServerCapability {
  available: boolean;
  engine: PlayServerEngine;
  reason?: PlayServerUnavailableReason;
}

export interface AppDatabaseNames {
  database: string;
  username: string;
}

/** Where the Play's own database lives — the target no app may ever touch (RULE-bda-01). */
export interface PlayDatabaseTarget {
  provider: 'mysql' | 'postgresql';
  host: string;
  port: number;
  database: string;
}

/** The server an app's database is created on, as the app's URL names it. */
export interface ProvisionTarget {
  engine: PlayServerEngine;
  host: string;
  port: number;
}

export interface CreatedAppDatabase {
  names: AppDatabaseNames;
  engine: PlayServerEngine;
  host: string;
  port: number;
  /** Goes to the app's `.env` and nowhere else (RULE-bda-04). */
  password: string;
  databaseUrl: string;
}

/** Creates, finds and drops an app's database and user on one server. */
export interface AppDatabaseProvisioner {
  detectConflict(names: AppDatabaseNames): Promise<string | null>;
  createDatabaseAndUser(names: AppDatabaseNames): Promise<CreatedAppDatabase>;
  dropDatabaseAndUser(names: AppDatabaseNames): Promise<void>;
  /** Replaces a grant whose `_` works as a wildcard. `false` when there was none. */
  narrowGrant(names: AppDatabaseNames): Promise<boolean>;
}

/** A database or user with the name the Play would give the app already exists (BR-bda-11). */
export class NameConflictError extends Error {
  constructor(readonly conflictingName: string) {
    super(`a database or user named '${conflictingName}' already exists on the Play's database server; nothing was created, reused or dropped`);
    this.name = 'NameConflictError';
  }
}

const DATABASE_PREFIX = 'aioson_app_';
const USER_PREFIX = 'aioson_';
const MAX_DATABASE_NAME = 64;
/** PostgreSQL identifiers stop at 63 bytes. */
const MAX_POSTGRES_NAME = 63;
/** MySQL 8 caps user names at 32 characters. */
const MAX_USER_NAME = 32;
const USER_SLUG_CHARS = 15;
const IDENTIFIER = /^[a-z0-9_]+$/;
const PASSWORD = /^[A-Za-z0-9_-]{32,}$/;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * The database and user names the Play gives an app. The database name keeps
 * the slug readable and gets a hash of it only past the engine's limit (64 on
 * MySQL, 63 on PostgreSQL); the user name always carries the hash, because 15
 * characters of a slug are not enough to tell two apps apart.
 */
export function planNames(slug: string, engine: PlayServerEngine = 'mysql'): AppDatabaseNames {
  const ident = slug.replace(/-/g, '_');
  const hash = createHash('sha256').update(slug).digest('hex').slice(0, 8);
  const max = engine === 'postgresql' ? MAX_POSTGRES_NAME : MAX_DATABASE_NAME;
  const full = `${DATABASE_PREFIX}${ident}`;
  const database = full.length <= max ? full : `${full.slice(0, max - 9)}_${hash}`;
  const username = `${USER_PREFIX}${ident.slice(0, USER_SLUG_CHARS)}_${hash}`;
  assertIdentifier(database, max);
  assertIdentifier(username, MAX_USER_NAME);
  return { database, username };
}

function assertIdentifier(name: string, max: number): void {
  if (!IDENTIFIER.test(name) || name.length > max) {
    throw new Error(`refusing unsafe database identifier '${name}'`);
  }
}

const ENGINE_LABELS: Record<string, string> = { mariadb: 'MariaDB', mysql: 'MySQL', postgresql: 'PostgreSQL' };

/** The engine as the owner reads it in the install log. */
export function engineLabel(engine: string): string {
  return ENGINE_LABELS[engine] ?? engine;
}

/** Parses a MySQL/PostgreSQL connection URL into its target; `null` when it is not one. */
export function parseDatabaseTarget(url: string | undefined | null): PlayDatabaseTarget | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
  const provider =
    scheme === 'mysql' || scheme === 'mysql2' || scheme === 'mariadb'
      ? 'mysql'
      : scheme === 'postgres' || scheme === 'postgresql'
        ? 'postgresql'
        : null;
  if (!provider || !parsed.hostname) return null;
  const port = parsed.port ? Number(parsed.port) : provider === 'mysql' ? 3306 : 5432;
  return {
    provider,
    host: parsed.hostname,
    port,
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
  };
}

/**
 * The hosts the app's user is created for. From the Play's own connection: an
 * app runs on the same machine as the core, so it reaches the database the way
 * the core does. On loopback the user exists for `localhost` and `127.0.0.1`
 * (a TCP connection from 127.0.0.1 matches either, depending on
 * `skip-name-resolve`, and an anonymous `''@'localhost'` would shadow `%`);
 * anywhere else — the database in a sibling container — `%`.
 */
export function userHostsFor(host: string): string[] {
  if (!LOOPBACK.has(host)) return ['%'];
  return host === '::1' || host === '[::1]' ? ['localhost', '127.0.0.1', '::1'] : ['localhost', '127.0.0.1'];
}

/**
 * Whether a set of `SHOW GRANTS` lines lets the connection create databases
 * and users and grant on them: a global grant `WITH GRANT OPTION` that is `ALL
 * PRIVILEGES` (MariaDB, and the VPS of `install.sh`) or lists `CREATE`, `DROP`
 * and `CREATE USER` (MySQL 8 spells `ALL` out as the list of static
 * privileges).
 */
export function canAdministerServer(grants: string[]): boolean {
  for (const raw of grants) {
    const grant = raw.toUpperCase().replace(/\s+/g, ' ').trim();
    const on = grant.indexOf(' ON *.* TO ');
    if (!grant.startsWith('GRANT ') || on === -1 || !grant.includes('WITH GRANT OPTION')) continue;
    const privileges = grant.slice('GRANT '.length, on).split(',').map((p) => p.trim());
    if (privileges.includes('ALL PRIVILEGES') || privileges.includes('ALL')) return true;
    if (['CREATE', 'DROP', 'CREATE USER'].every((p) => privileges.includes(p))) return true;
  }
  return false;
}

/**
 * Whether a PostgreSQL role (its `pg_roles` row) may create an app's role and
 * database: a superuser, or `CREATEDB` with `CREATEROLE` (BR-bgr-21).
 */
export function canAdministerPostgres(role: { rolsuper?: unknown; rolcreatedb?: unknown; rolcreaterole?: unknown } | undefined): boolean {
  if (!role) return false;
  return role.rolsuper === true || (role.rolcreatedb === true && role.rolcreaterole === true);
}

/**
 * An app's database and user through an administrator connection. Opens the
 * connection for each operation and closes it after (a no-op for the core's
 * own Prisma connection).
 */
export class AdminProvisioner implements AppDatabaseProvisioner {
  constructor(
    private readonly open: () => Promise<ServerAdminClient>,
    private readonly target: ProvisionTarget,
    private readonly generatePassword: () => string = () => randomBytes(32).toString('base64url'),
  ) {}

  async detectConflict(names: AppDatabaseNames): Promise<string | null> {
    return this.with((client) => (client.engine === 'postgresql' ? postgresConflict(client, names) : mysqlConflict(client, names)));
  }

  /**
   * Creates the database and a user that may only touch it (RULE-bda-03).
   * Stops before creating anything when a name is taken; a failure halfway
   * removes exactly what this call created and nothing that existed before.
   */
  async createDatabaseAndUser(names: AppDatabaseNames): Promise<CreatedAppDatabase> {
    const postgres = this.target.engine === 'postgresql';
    assertIdentifier(names.database, postgres ? MAX_POSTGRES_NAME : MAX_DATABASE_NAME);
    assertIdentifier(names.username, MAX_USER_NAME);
    const password = this.generatePassword();
    if (!PASSWORD.test(password)) throw new Error('refusing a generated password outside base64url');

    return this.with(async (client) => {
      const conflict = postgres ? await postgresConflict(client, names) : await mysqlConflict(client, names);
      if (conflict) throw new NameConflictError(conflict);
      try {
        if (postgres) await postgresCreate(client, names, password);
        else await mysqlCreate(client, names, password, userHostsFor(this.target.host));
      } catch (err) {
        throw new Error(`could not create the app database: ${redact(errorMessage(err), password)}`);
      }
      const scheme = postgres ? 'postgresql' : 'mysql';
      return {
        names,
        engine: this.target.engine,
        host: this.target.host,
        port: this.target.port,
        password,
        databaseUrl: `${scheme}://${names.username}:${password}@${this.target.host}:${this.target.port}/${names.database}`,
      };
    });
  }

  /**
   * A user that may only touch a database that already exists (SF-canal-repositorio-07).
   * MySQL and MariaDB only. Stops when the user name is taken.
   */
  async createUserForDatabase(names: AppDatabaseNames): Promise<CreatedAppDatabase> {
    if (this.target.engine === 'postgresql') throw new Error('createUserForDatabase is for MySQL and MariaDB');
    assertIdentifier(names.database, MAX_DATABASE_NAME);
    assertIdentifier(names.username, MAX_USER_NAME);
    const password = this.generatePassword();
    if (!PASSWORD.test(password)) throw new Error('refusing a generated password outside base64url');

    return this.with(async (client) => {
      const users = await client.query('SELECT COUNT(*) AS n FROM mysql.user WHERE User = ?', [names.username]);
      if (countOf(users) > 0) throw new NameConflictError(names.username);
      const hosts = userHostsFor(this.target.host);
      const created: string[] = [];
      const granted = await grantName(client, names.database);
      try {
        for (const host of hosts) {
          await client.execute(`CREATE USER '${names.username}'@'${host}' IDENTIFIED BY '${password}'`);
          created.push(host);
        }
        for (const host of hosts) {
          await client.execute(`GRANT ALL PRIVILEGES ON \`${granted}\`.* TO '${names.username}'@'${host}'`);
        }
      } catch (err) {
        for (const host of created) {
          await client.execute(`DROP USER IF EXISTS '${names.username}'@'${host}'`).catch(() => undefined);
        }
        throw new Error(`could not create the app's database user: ${redact(errorMessage(err), password)}`);
      }
      return {
        names,
        engine: this.target.engine,
        host: this.target.host,
        port: this.target.port,
        password,
        databaseUrl: `mysql://${names.username}:${password}@${this.target.host}:${this.target.port}/${names.database}`,
      };
    });
  }

  /**
   * The new grant first, then the old one goes: the app never loses its own database.
   * Idempotent: an escaped grant no longer reads as the plain name.
   */
  async narrowGrant(names: AppDatabaseNames): Promise<boolean> {
    if (this.target.engine === 'postgresql') return false;
    assertIdentifier(names.database, MAX_DATABASE_NAME);
    assertIdentifier(names.username, MAX_USER_NAME);
    return this.with(async (client) => {
      const granted = await grantName(client, names.database);
      if (granted === names.database) return false;
      const rows = await client.query('SELECT Host AS host, Db AS db FROM mysql.db WHERE User = ?', [names.username]);
      let narrowed = false;
      for (const row of rows) {
        const host = String(row.host ?? '');
        if (String(row.db ?? '') !== names.database || !/^[A-Za-z0-9_.:%-]+$/.test(host)) continue;
        await client.execute(`GRANT ALL PRIVILEGES ON \`${granted}\`.* TO '${names.username}'@'${host}'`);
        await client.execute(`REVOKE ALL PRIVILEGES ON \`${names.database}\`.* FROM '${names.username}'@'${host}'`);
        narrowed = true;
      }
      return narrowed;
    });
  }

  /** Drops only the user, on MySQL and MariaDB, leaving its database and data. Idempotent. */
  async dropUser(username: string): Promise<void> {
    if (this.target.engine === 'postgresql') throw new Error('dropUser is for MySQL and MariaDB');
    assertIdentifier(username, MAX_USER_NAME);
    await this.with((client) => mysqlDropUser(client, username));
  }

  /** Drops the database and its user (every host of it on MySQL). Idempotent. */
  async dropDatabaseAndUser(names: AppDatabaseNames): Promise<void> {
    assertIdentifier(names.database, this.target.engine === 'postgresql' ? MAX_POSTGRES_NAME : MAX_DATABASE_NAME);
    assertIdentifier(names.username, MAX_USER_NAME);
    await this.with((client) => (client.engine === 'postgresql' ? postgresDrop(client, names) : mysqlDrop(client, names)));
  }

  private async with<T>(run: (client: ServerAdminClient) => Promise<T>): Promise<T> {
    const client = await this.open();
    try {
      return await run(client);
    } finally {
      await client.close();
    }
  }
}

// ─── MySQL / MariaDB ─────────────────────────────────────────────────────────

async function mysqlConflict(client: ServerAdminClient, names: AppDatabaseNames): Promise<string | null> {
  const databases = await client.query('SELECT COUNT(*) AS n FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [names.database]);
  if (countOf(databases) > 0) return names.database;
  const users = await client.query('SELECT COUNT(*) AS n FROM mysql.user WHERE User = ?', [names.username]);
  if (countOf(users) > 0) return names.username;
  return null;
}

/**
 * The name as a database-level grant must spell it. `_` and `%` are wildcards there,
 * and names here always carry `_`: unescaped, the user of `aioson_app_foo_bar` also
 * reaches `aioson_app_fooxbar`. MySQL 8 with `partial_revokes` reads the name literally,
 * and a backslash would then name nothing.
 */
async function grantName(client: ServerAdminClient, database: string): Promise<string> {
  const rows = await client.query('SELECT @@global.partial_revokes AS literal').catch(() => [] as Array<Record<string, unknown>>);
  return Number(rows[0]?.literal) === 1 ? database : database.replace(/_/g, '\\_');
}

async function mysqlCreate(client: ServerAdminClient, names: AppDatabaseNames, password: string, hosts: string[]): Promise<void> {
  const created = { database: false, hosts: [] as string[] };
  const granted = await grantName(client, names.database);
  try {
    await client.execute(`CREATE DATABASE \`${names.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    created.database = true;
    for (const host of hosts) {
      await client.execute(`CREATE USER '${names.username}'@'${host}' IDENTIFIED BY '${password}'`);
      created.hosts.push(host);
    }
    for (const host of hosts) {
      await client.execute(`GRANT ALL PRIVILEGES ON \`${granted}\`.* TO '${names.username}'@'${host}'`);
    }
  } catch (err) {
    for (const host of created.hosts) {
      await client.execute(`DROP USER IF EXISTS '${names.username}'@'${host}'`).catch(() => undefined);
    }
    if (created.database) await client.execute(`DROP DATABASE IF EXISTS \`${names.database}\``).catch(() => undefined);
    throw err;
  }
}

async function mysqlDrop(client: ServerAdminClient, names: AppDatabaseNames): Promise<void> {
  await client.execute(`DROP DATABASE IF EXISTS \`${names.database}\``);
  await mysqlDropUser(client, names.username);
}

async function mysqlDropUser(client: ServerAdminClient, username: string): Promise<void> {
  const rows = await client.query('SELECT Host AS host FROM mysql.user WHERE User = ?', [username]);
  for (const row of rows) {
    const host = String(row.host ?? '');
    // `mysql.user` is the server's own table; the value is still checked
    // before it enters a statement.
    if (!/^[A-Za-z0-9_.:%-]+$/.test(host)) continue;
    await client.execute(`DROP USER IF EXISTS '${username}'@'${host}'`);
  }
}

// ─── PostgreSQL ──────────────────────────────────────────────────────────────

async function postgresConflict(client: ServerAdminClient, names: AppDatabaseNames): Promise<string | null> {
  const databases = await client.query('SELECT COUNT(*)::int AS n FROM pg_database WHERE datname = $1', [names.database]);
  if (countOf(databases) > 0) return names.database;
  const roles = await client.query('SELECT COUNT(*)::int AS n FROM pg_roles WHERE rolname = $1', [names.username]);
  if (countOf(roles) > 0) return names.username;
  return null;
}

/**
 * The app's role and the database it owns. Creating a database owned by
 * another role needs membership in it (PostgreSQL 14 to 16), so the
 * administrator joins the role it just created — which also lets it drop the
 * database later. `PUBLIC` loses `CONNECT` (and `TEMP`); the administrator
 * keeps `CONNECT` for the server view.
 */
async function postgresCreate(client: ServerAdminClient, names: AppDatabaseNames, password: string): Promise<void> {
  const created = { role: false, database: false };
  try {
    await client.execute(`CREATE ROLE "${names.username}" LOGIN PASSWORD '${password}'`);
    created.role = true;
    await client.execute(`GRANT "${names.username}" TO CURRENT_USER`);
    await client.execute(`CREATE DATABASE "${names.database}" OWNER "${names.username}"`);
    created.database = true;
    await client.execute(`REVOKE ALL ON DATABASE "${names.database}" FROM PUBLIC`);
    await client.execute(`GRANT CONNECT ON DATABASE "${names.database}" TO CURRENT_USER`);
  } catch (err) {
    if (created.database) await client.execute(`DROP DATABASE IF EXISTS "${names.database}" WITH (FORCE)`).catch(() => undefined);
    if (created.role) await client.execute(`DROP ROLE IF EXISTS "${names.username}"`).catch(() => undefined);
    throw err;
  }
}

async function postgresDrop(client: ServerAdminClient, names: AppDatabaseNames): Promise<void> {
  await client.execute(`DROP DATABASE IF EXISTS "${names.database}" WITH (FORCE)`);
  await client.execute(`DROP ROLE IF EXISTS "${names.username}"`);
}

// ─── The Play's own server ───────────────────────────────────────────────────

export interface PlayServerProvisionerOptions {
  sql: SqlClientLike;
  /** The core's own `DATABASE_URL`. */
  playDatabaseUrl: string | undefined;
  /** Test seam; production draws 32 random bytes. */
  generatePassword?: () => string;
}

function safeParseUrl(url: string | undefined): URL | null {
  try {
    return url ? new URL(url) : null;
  } catch {
    return null;
  }
}

export class PlayServerProvisioner implements AppDatabaseProvisioner {
  private readonly playDatabaseUrl: string | undefined;
  private readonly sql: SqlClientLike;
  private readonly target: PlayDatabaseTarget | null;
  private readonly generatePassword: () => string;

  constructor(opts: PlayServerProvisionerOptions) {
    this.playDatabaseUrl = opts.playDatabaseUrl;
    this.sql = opts.sql;
    this.target = parseDatabaseTarget(opts.playDatabaseUrl);
    this.generatePassword = opts.generatePassword ?? (() => randomBytes(32).toString('base64url'));
  }

  /** The Play's own database, when its URL is known. */
  playTarget(): PlayDatabaseTarget | null {
    return this.target;
  }

  async checkPlayServerCapability(): Promise<PlayServerCapability> {
    if (this.target?.provider === 'postgresql') {
      try {
        const rows = await this.sql.$queryRawUnsafe<Array<Record<string, unknown>>>(
          'SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user',
        );
        return canAdministerPostgres(rows[0])
          ? { available: true, engine: 'postgresql' }
          : { available: false, engine: 'postgresql', reason: 'legacy_postgres_role' };
      } catch {
        return { available: false, engine: 'postgresql', reason: 'no_privilege' };
      }
    }
    let engine: PlayServerEngine = 'mysql';
    try {
      engine = await this.serverEngine();
      const grants = await this.currentGrants();
      return canAdministerServer(grants) ? { available: true, engine } : { available: false, engine, reason: 'no_privilege' };
    } catch {
      // A connection that cannot even say what it may do cannot create
      // anything either: the owner is offered the external connection.
      return { available: false, engine, reason: 'no_privilege' };
    }
  }

  /** The name that already exists on the server, or `null` (BR-bda-11). */
  async detectConflict(names: AppDatabaseNames): Promise<string | null> {
    return (await this.admin()).detectConflict(names);
  }

  /** The app's database and user on the Play's own server (RULE-bda-03). */
  async createDatabaseAndUser(names: AppDatabaseNames): Promise<CreatedAppDatabase> {
    return (await this.admin()).createDatabaseAndUser(names);
  }

  /** A user for a database that already exists on the Play's server. */
  async createUserForDatabase(names: AppDatabaseNames): Promise<CreatedAppDatabase> {
    return (await this.admin()).createUserForDatabase(names);
  }

  /** See `AdminProvisioner.narrowGrant`. */
  async narrowGrant(names: AppDatabaseNames): Promise<boolean> {
    return (await this.admin()).narrowGrant(names);
  }

  /** Whether a URL carries the same server and user as the Play's own connection. */
  usesPlayCredential(url: string): boolean {
    const own = safeParseUrl(this.playDatabaseUrl);
    const other = safeParseUrl(url);
    if (!own || !other) return false;
    return own.hostname === other.hostname && own.port === other.port && own.username === other.username;
  }

  /** Drops only the user, leaving its database and data. Idempotent. */
  async dropUser(username: string): Promise<void> {
    return (await this.admin()).dropUser(username);
  }

  /** Drops the database and its user. Idempotent. */
  async dropDatabaseAndUser(names: AppDatabaseNames): Promise<void> {
    return (await this.admin()).dropDatabaseAndUser(names);
  }

  /**
   * Drops a database that has no user of its own: the `app_<slug>` the
   * Repository channel creates through the Play's own connection. Never the
   * Play's own database. Idempotent.
   */
  async dropDatabase(name: string): Promise<void> {
    assertIdentifier(name, MAX_DATABASE_NAME);
    if (!this.target) throw new Error("the Play's own DATABASE_URL is not known to the core");
    if (name === this.target.database) throw new Error("refusing to drop the Play's own database");
    const quoted = this.target.provider === 'postgresql' ? `"${name}"` : `\`${name}\``;
    await this.sql.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${quoted}`);
  }

  /** The provisioner on the core's own connection, with the server's engine. */
  private async admin(): Promise<AdminProvisioner> {
    if (!this.target) throw new Error("the Play's own DATABASE_URL is not known to the core");
    const engine: PlayServerEngine =
      this.target.provider === 'postgresql' ? 'postgresql' : await this.serverEngine().catch((): PlayServerEngine => 'mysql');
    const client = prismaAdminClient(this.sql, engine);
    return new AdminProvisioner(async () => client, { engine, host: this.target.host, port: this.target.port }, this.generatePassword);
  }

  private async serverEngine(): Promise<Exclude<PlayServerEngine, 'postgresql'>> {
    const rows = await this.sql.$queryRawUnsafe<Array<Record<string, unknown>>>('SELECT VERSION() AS version');
    return String(rows[0]?.version ?? '').toLowerCase().includes('mariadb') ? 'mariadb' : 'mysql';
  }

  private async currentGrants(): Promise<string[]> {
    const rows = await this.sql.$queryRawUnsafe<Array<Record<string, unknown>>>('SHOW GRANTS FOR CURRENT_USER()');
    return rows.map((row) => String(Object.values(row)[0] ?? ''));
  }
}

function countOf(rows: Array<Record<string, unknown>>): number {
  const value = rows[0]?.n ?? Object.values(rows[0] ?? {})[0] ?? 0;
  return Number(value);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join('***') : text;
}
