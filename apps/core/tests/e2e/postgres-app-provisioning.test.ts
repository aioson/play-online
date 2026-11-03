import { randomBytes } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AdminProvisioner, planNames } from '../../src/app-database/server-provisioner.js';
import { postgresAdminClient, urlForDatabase } from '../../src/db-servers/admin-client.js';

// bancos-gerenciados (CAP-bgr-assistente-instala, AC-bgr-26, RULE-bgr-16) —
// an app's database on a real PostgreSQL, created by an administrator that is
// not a superuser (`CREATEDB CREATEROLE`, like the role `install.sh` gives the
// Play on `--db postgres` and like the `aioson_admin` the helper creates): the
// app's role owns its database and creates its tables there, `PUBLIC` cannot
// connect, another role is refused, the administrator still counts the
// tables, and dropping removes both.
//
// Skipped unless E2E_DB=1, with E2E_POSTGRES_URL a superuser URL (it creates
// the administrator); E2E_POSTGRES14_URL adds a PostgreSQL 14 run.

const ENABLED = process.env['E2E_DB'] === '1';
const SERVERS = [
  ['E2E_POSTGRES_URL', process.env['E2E_POSTGRES_URL'] ?? ''],
  ['E2E_POSTGRES14_URL', process.env['E2E_POSTGRES14_URL'] ?? ''],
].filter(([, url]) => url) as Array<[string, string]>;

async function sql(url: string, text: string, params: unknown[] = []): Promise<pg.QueryResult> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    return await client.query(text, params);
  } finally {
    await client.end();
  }
}

for (const [name, superUrl] of SERVERS.length > 0 ? SERVERS : [['E2E_POSTGRES_URL', '']]) {
  describe.skipIf(!ENABLED || !superUrl)(`app database on a real PostgreSQL (${name})`, () => {
    const suffix = randomBytes(3).toString('hex');
    const adminRole = `bgr_e2e_admin_${suffix}`;
    const adminPassword = randomBytes(18).toString('base64url');
    const outsider = `bgr_e2e_out_${suffix}`;
    const outsiderPassword = randomBytes(18).toString('base64url');
    const slug = `pg-probe-${suffix}`;
    const names = planNames(slug, 'postgresql');
    let adminUrl = '';
    let host = '127.0.0.1';
    let port = 5432;

    beforeAll(async () => {
      const parsed = new URL(superUrl);
      host = parsed.hostname;
      port = Number(parsed.port || 5432);
      await sql(superUrl, `CREATE ROLE "${adminRole}" LOGIN CREATEDB CREATEROLE PASSWORD '${adminPassword}'`);
      await sql(superUrl, `CREATE ROLE "${outsider}" LOGIN PASSWORD '${outsiderPassword}'`);
      parsed.username = adminRole;
      parsed.password = adminPassword;
      parsed.pathname = '/postgres';
      adminUrl = parsed.toString();
    });

    afterAll(async () => {
      if (!superUrl) return;
      await sql(superUrl, `DROP DATABASE IF EXISTS "${names.database}" WITH (FORCE)`).catch(() => undefined);
      await sql(superUrl, `DROP ROLE IF EXISTS "${names.username}"`).catch(() => undefined);
      await sql(superUrl, `DROP ROLE IF EXISTS "${outsider}"`).catch(() => undefined);
      await sql(superUrl, `DROP ROLE IF EXISTS "${adminRole}"`).catch(() => undefined);
    });

    it('AC-bgr-26: a role and a database of its own, PUBLIC without CONNECT, another role refused, the administrator still counting', async () => {
      const provisioner = new AdminProvisioner(() => postgresAdminClient(adminUrl), { engine: 'postgresql', host, port });
      expect(await provisioner.detectConflict(names)).toBeNull();
      const created = await provisioner.createDatabaseAndUser(names);
      expect(created.databaseUrl.startsWith(`postgresql://${names.username}:`)).toBe(true);

      // The app migrates: its role creates a table in its own database.
      await sql(created.databaseUrl, 'CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL)');
      await sql(created.databaseUrl, "INSERT INTO notes (body) VALUES ('nota gravada')");
      expect((await sql(created.databaseUrl, 'SELECT body FROM notes')).rows).toEqual([{ body: 'nota gravada' }]);

      // PUBLIC lost CONNECT: a role that is not the owner cannot even connect.
      const outsiderUrl = new URL(created.databaseUrl);
      outsiderUrl.username = outsider;
      outsiderUrl.password = outsiderPassword;
      await expect(sql(outsiderUrl.toString(), 'SELECT 1')).rejects.toThrow(/permission denied for database/);
      const acl = await sql(superUrl, 'SELECT datacl::text AS acl FROM pg_database WHERE datname = $1', [names.database]);
      expect(String(acl.rows[0]?.acl)).not.toMatch(/(^|[{,])=/);

      // The app's role is no administrator.
      const role = await sql(superUrl, 'SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = $1', [names.username]);
      expect(role.rows[0]).toEqual({ rolsuper: false, rolcreatedb: false, rolcreaterole: false });

      // The administrator keeps CONNECT: the server view counts the tables.
      const tables = await sql(urlForDatabase(adminUrl, names.database), "SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'");
      expect(tables.rows[0]).toEqual({ n: 1 });

      // BR-bda-11: the same names again are a conflict, nothing reused.
      expect(await provisioner.detectConflict(names)).toBe(names.database);

      // The uninstall's drop removes both, even with a connection open.
      const holder = new pg.Client({ connectionString: created.databaseUrl });
      await holder.connect();
      holder.on('error', () => undefined);
      await provisioner.dropDatabaseAndUser(names);
      await holder.end().catch(() => undefined);
      expect((await sql(superUrl, 'SELECT COUNT(*)::int AS n FROM pg_database WHERE datname = $1', [names.database])).rows[0]).toEqual({ n: 0 });
      expect((await sql(superUrl, 'SELECT COUNT(*)::int AS n FROM pg_roles WHERE rolname = $1', [names.username])).rows[0]).toEqual({ n: 0 });
    });
  });
}
