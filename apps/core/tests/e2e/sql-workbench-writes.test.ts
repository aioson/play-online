import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mysql from 'mysql2/promise';
import pg from 'pg';

import { AuditLogger } from '../../src/audit/logger.js';
import type { WorkbenchTarget } from '../../src/sql-workbench/connection-resolver.js';
import type { CatalogDatabase } from '../../src/sql-workbench/database-catalog.js';
import { mysqlDriver } from '../../src/sql-workbench/drivers/mysql-session.js';
import { postgresDriver } from '../../src/sql-workbench/drivers/postgres-session.js';
import { QueryRunner, sessionKeyOf, type ExecuteResult } from '../../src/sql-workbench/query-runner.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';
import { ConfirmTokens } from '../../src/sql-workbench/write-preview.js';

// bancos-gerenciados (AC-bgr-08, AC-bgr-09, AC-bgr-10, BR-bgr-23, BR-bgr-26)
// — writes against real MariaDB and PostgreSQL, with a user limited to one
// database: a write runs only with the seal open and its own token, in a
// transaction of its own; the grid's edits roll back on a conflict; a write
// already running when the seal closes finishes; a cancelled write is undone.
//
// Skipped unless E2E_DB=1, like `sql-workbench-engines.test.ts` (same URLs).

const ENABLED = process.env['E2E_DB'] === '1';
const MYSQL_ADMIN_URL = process.env['DATABASE_URL'] ?? '';
const POSTGRES_ADMIN_URL = process.env['E2E_POSTGRES_URL'] ?? '';
const SUFFIX = `${Date.now().toString(36)}w`;
const DATABASE = `wb_e2e_${SUFFIX}`;
const USER = `wb_e2e_${SUFFIX}`;
const PASSWORD = `Wb-e2e-${SUFFIX}-password`;
const ACTOR = 'session:e2e-writer';
const SESSION = sessionKeyOf(ACTOR);

interface Engine {
  name: 'mariadb' | 'postgresql';
  target: WorkbenchTarget;
  admin: (sql: string) => Promise<unknown[]>;
  names: () => Promise<string[]>;
  teardown: () => Promise<void>;
}

const engines: Engine[] = [];

async function setUpMysql(): Promise<Engine> {
  const admin = await mysql.createConnection(MYSQL_ADMIN_URL);
  const url = new URL(MYSQL_ADMIN_URL);
  await admin.query(`CREATE DATABASE \`${DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.query(`CREATE USER '${USER}'@'%' IDENTIFIED BY '${PASSWORD}'`);
  await admin.query(`GRANT ALL PRIVILEGES ON \`${DATABASE}\`.* TO '${USER}'@'%'`);
  await admin.query(`USE \`${DATABASE}\``);
  await admin.query('CREATE TABLE contatos (id INT PRIMARY KEY, nome VARCHAR(80) NOT NULL, telefone VARCHAR(20) NULL)');
  await admin.query("INSERT INTO contatos VALUES (1, 'Ana', NULL), (2, 'Bruno', '(11) 9000-0000'), (3, 'Carla', NULL)");
  await admin.query('CREATE TABLE descartavel (id INT PRIMARY KEY)');
  await admin.query('INSERT INTO descartavel VALUES (1), (2)');
  const run = async (sql: string) => ((await admin.query(sql)) as unknown as [unknown[]])[0];
  return {
    name: 'mariadb',
    target: { engine: 'mariadb', host: url.hostname, port: Number(url.port || 3306), database: DATABASE, user: USER, password: PASSWORD },
    admin: run,
    names: async () => ((await run(`SELECT nome FROM \`${DATABASE}\`.contatos ORDER BY id`)) as Array<{ nome: string }>).map((row) => row.nome),
    teardown: async () => {
      await admin.query(`DROP DATABASE IF EXISTS \`${DATABASE}\``).catch(() => undefined);
      await admin.query(`DROP USER IF EXISTS '${USER}'@'%'`).catch(() => undefined);
      await admin.end();
    },
  };
}

async function setUpPostgres(): Promise<Engine> {
  const admin = new pg.Client({ connectionString: POSTGRES_ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE ROLE "${USER}" LOGIN PASSWORD '${PASSWORD}'`);
  await admin.query(`CREATE DATABASE "${DATABASE}" OWNER "${USER}"`);
  const url = new URL(POSTGRES_ADMIN_URL);
  url.pathname = `/${DATABASE}`;
  url.username = USER;
  url.password = PASSWORD;
  const owner = new pg.Client({ connectionString: url.toString() });
  await owner.connect();
  await owner.query('CREATE TABLE contatos (id INT PRIMARY KEY, nome VARCHAR(80) NOT NULL, telefone VARCHAR(20))');
  await owner.query("INSERT INTO contatos VALUES (1, 'Ana', NULL), (2, 'Bruno', '(11) 9000-0000'), (3, 'Carla', NULL)");
  await owner.query('CREATE TABLE descartavel (id INT PRIMARY KEY)');
  await owner.query('INSERT INTO descartavel VALUES (1), (2)');
  const run = async (sql: string) => (await owner.query(sql)).rows;
  return {
    name: 'postgresql',
    target: { engine: 'postgresql', host: url.hostname, port: Number(url.port || 5432), database: DATABASE, user: USER, password: PASSWORD },
    admin: run,
    names: async () => ((await run('SELECT nome FROM contatos ORDER BY id')) as Array<{ nome: string }>).map((row) => row.nome),
    teardown: async () => {
      await owner.end().catch(() => undefined);
      await admin.query(`DROP DATABASE IF EXISTS "${DATABASE}" WITH (FORCE)`).catch(() => undefined);
      await admin.query(`DROP ROLE IF EXISTS "${USER}"`).catch(() => undefined);
      await admin.end();
    },
  };
}

/** A runner over one engine with a seal that the test opens and closes. */
function runnerFor(engine: Engine) {
  const seal = { open: true };
  const entry: CatalogDatabase = {
    key: 'app:e2e',
    name: DATABASE,
    origin: 'play_server',
    engine: engine.target.engine,
    appSlug: 'e2e',
    appId: null,
    ref: { kind: 'repository', appId: 1n, slug: 'e2e', databaseName: DATABASE },
  };
  const runner = new QueryRunner({
    catalog: { find: async () => entry },
    resolver: { resolve: async () => engine.target },
    drivers: { mysql: mysqlDriver, postgresql: postgresDriver },
    system: systemObjectsFor(),
    audit: new AuditLogger({ adapter: { write: async () => undefined, deleteOlderThan: async () => 0 } }),
    grants: {
      active: async () => (seal.open ? { until: new Date(Date.now() + 60_000) } : null),
      grant: async () => ({ until: new Date() }),
      revoke: async () => undefined,
    },
    tokens: new ConfirmTokens(),
  });
  const execute = (sql: string, confirmToken?: string, tabId = 'w') =>
    runner.execute({ databaseKey: 'app:e2e', tabId, sql, sessionKey: SESSION, actorUserId: ACTOR, ...(confirmToken ? { confirmToken } : {}) });
  /** Preview then run with the token, as the panel does after the modal. */
  const confirmAndRun = async (sql: string, tabId = 'w'): Promise<ExecuteResult> => {
    const preview = await execute(sql, undefined, tabId);
    if (preview.kind !== 'confirm') return preview;
    return execute(sql, preview.confirmToken, tabId);
  };
  return { runner, seal, execute, confirmAndRun };
}

describe.skipIf(!ENABLED)('E2E — workbench writes against real engines', () => {
  beforeAll(async () => {
    if (MYSQL_ADMIN_URL) engines.push(await setUpMysql());
    if (POSTGRES_ADMIN_URL) engines.push(await setUpPostgres());
    expect(engines.length, 'set DATABASE_URL (MariaDB) and/or E2E_POSTGRES_URL').toBeGreaterThan(0);
  }, 120_000);

  afterAll(async () => {
    for (const engine of engines) await engine.teardown();
  }, 120_000);

  it('AC-bgr-09: an UPDATE without WHERE previews the rows it reaches, then runs in its own transaction with the token', async () => {
    for (const engine of engines) {
      const { execute } = runnerFor(engine);
      const preview = await execute("UPDATE contatos SET telefone = '(11) 98812-4410'");
      expect(preview, engine.name).toMatchObject({ kind: 'confirm', statement: 'UPDATE', effect: { kind: 'rows_affected', count: 3 } });
      if (preview.kind !== 'confirm') continue;
      const written = await execute("UPDATE contatos SET telefone = '(11) 98812-4410'", preview.confirmToken);
      expect(written, engine.name).toMatchObject({ kind: 'write', affected: 3 });
      const phones = (await engine.admin('SELECT DISTINCT telefone FROM contatos')) as Array<{ telefone: string }>;
      expect(phones.map((row) => row.telefone), engine.name).toEqual(['(11) 98812-4410']);
    }
  });

  it('AC-bgr-09: a DROP TABLE previews the rows that go, and runs with the token', async () => {
    for (const engine of engines) {
      const { confirmAndRun, execute } = runnerFor(engine);
      expect(await execute('DROP TABLE descartavel'), engine.name).toMatchObject({ kind: 'confirm', effect: { kind: 'rows_removed', count: 2 } });
      expect(await confirmAndRun('DROP TABLE descartavel'), engine.name).toMatchObject({ kind: 'write' });
      expect(await execute('SELECT * FROM descartavel'), engine.name).toMatchObject({ kind: 'error' });
    }
  });

  it('AC-bgr-10 / BR-bgr-23: grid edits apply in one transaction; a row changed by someone else rolls the whole batch back', async () => {
    for (const engine of engines) {
      const { runner } = runnerFor(engine);
      const edit = (edits: Array<{ pk: string; column: string; original: string | null; value: string | null }>) =>
        runner.applyEdits({ databaseKey: 'app:e2e', table: { name: 'contatos' }, primaryKey: 'id', edits, sessionKey: SESSION, actorUserId: ACTOR });

      expect(await edit([{ pk: '1', column: 'nome', original: 'Ana', value: 'Ana Ribeiro' }]), engine.name).toEqual({ kind: 'applied', applied: 1, rows: 1 });
      await engine.admin("UPDATE contatos SET nome = 'Bruno (outro)' WHERE id = 2");
      const conflict = await edit([
        { pk: '3', column: 'nome', original: 'Carla', value: 'Carla Souza' },
        { pk: '2', column: 'nome', original: 'Bruno', value: 'Bruno Carvalho' },
      ]);
      expect(conflict, engine.name).toEqual({ kind: 'conflicts', conflicts: ['2'] });
      expect(await engine.names(), engine.name).toEqual(['Ana Ribeiro', 'Bruno (outro)', 'Carla']);
    }
  });

  it('BR-bgr-26: a write already running when the seal closes finishes; the next one is refused', async () => {
    for (const engine of engines) {
      const { execute, seal } = runnerFor(engine);
      const sql = engine.name === 'postgresql'
        ? "UPDATE contatos SET telefone = 'prazo' WHERE (SELECT true FROM pg_sleep(1.5))"
        : "UPDATE contatos SET telefone = 'prazo' WHERE SLEEP(0.5) = 0";
      const preview = await execute(sql);
      if (preview.kind !== 'confirm') throw new Error(`${engine.name}: expected a preview, got ${preview.kind}`);
      const running = execute(sql, preview.confirmToken);
      await new Promise((resolve) => setTimeout(resolve, 300));
      seal.open = false;
      expect(await running, engine.name).toMatchObject({ kind: 'write', affected: 3 });
      expect(await execute(sql, preview.confirmToken), engine.name).toMatchObject({ kind: 'refused', hint: 'unlock' });
    }
  }, 60_000);

  it('AC-bgr-02: a cancelled write is undone', async () => {
    for (const engine of engines) {
      const { runner, execute } = runnerFor(engine);
      const before = await engine.names();
      const sql = engine.name === 'postgresql'
        ? "UPDATE contatos SET nome = 'cancelado' WHERE (SELECT true FROM pg_sleep(5))"
        : "UPDATE contatos SET nome = 'cancelado' WHERE SLEEP(3) = 0";
      const preview = await execute(sql, undefined, 'cancel-tab');
      if (preview.kind !== 'confirm') throw new Error(`${engine.name}: expected a preview`);
      const running = execute(sql, preview.confirmToken, 'cancel-tab');
      await new Promise((resolve) => setTimeout(resolve, 800));
      await runner.cancel({ tabId: 'cancel-tab', sessionKey: SESSION });
      const result = await running;
      expect(['cancelled', 'write'], engine.name).toContain(result.kind);
      if (result.kind === 'write') expect(result.affected, engine.name).toBe(0);
      expect(await engine.names(), engine.name).toEqual(before);
    }
  }, 60_000);
});
