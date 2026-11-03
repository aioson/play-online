import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mysql from 'mysql2/promise';
import pg from 'pg';

import { AuditLogger } from '../../src/audit/logger.js';
import type { WorkbenchTarget } from '../../src/sql-workbench/connection-resolver.js';
import type { CatalogDatabase } from '../../src/sql-workbench/database-catalog.js';
import { mysqlDriver } from '../../src/sql-workbench/drivers/mysql-session.js';
import { postgresDriver } from '../../src/sql-workbench/drivers/postgres-session.js';
import type { SqlDriver } from '../../src/sql-workbench/drivers/session.js';
import { QueryRunner, sessionKeyOf } from '../../src/sql-workbench/query-runner.js';
import { ResultCollector } from '../../src/sql-workbench/result-limits.js';
import { describeTable, listTables } from '../../src/sql-workbench/schema-inspector.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';

// bancos-gerenciados (AC-bgr-02, AC-bgr-03, AC-bgr-07, AC-bgr-43, RULE-bgr-03,
// RULE-bgr-06) — the workbench against real MariaDB and PostgreSQL servers,
// with a user limited to one database, as the workbench always connects.
//
// Skipped unless E2E_DB=1. CI runs it in the `e2e-smoke` job with MariaDB 10.11
// and postgres:16 services. Locally:
//   E2E_DB=1 DATABASE_URL='mysql://root:pw@127.0.0.1:13306/mysql' \
//   E2E_POSTGRES_URL='postgresql://postgres:pw@127.0.0.1:15432/postgres' \
//   pnpm --filter @aioson-play-online/core exec vitest run tests/e2e/sql-workbench-engines.test.ts
//
// The two URLs are administrator connections used only to create the test
// database, its limited user and the seed; the workbench never sees them.

const ENABLED = process.env['E2E_DB'] === '1';
const MYSQL_ADMIN_URL = process.env['DATABASE_URL'] ?? '';
const POSTGRES_ADMIN_URL = process.env['E2E_POSTGRES_URL'] ?? '';
const SUFFIX = `${Date.now().toString(36)}`;
const DATABASE = `wb_e2e_${SUFFIX}`;
const USER = `wb_e2e_${SUFFIX}`;
const PASSWORD = `Wb-e2e-${SUFFIX}-password`;
const BIG_ROWS = 100_000;
const SESSION = sessionKeyOf('session:e2e');

interface Engine {
  name: 'mariadb' | 'postgresql';
  driver: SqlDriver;
  target: WorkbenchTarget;
  sleep: (seconds: number) => string;
  count: (table: string) => Promise<number>;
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
  await admin.query('CREATE TABLE empresas (id INT PRIMARY KEY, nome VARCHAR(80) NOT NULL)');
  await admin.query(
    `CREATE TABLE contatos (id INT PRIMARY KEY AUTO_INCREMENT, nome VARCHAR(80) NOT NULL, email VARCHAR(120) NULL DEFAULT NULL,
       empresa_id INT NULL, criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX contatos_email_idx (email),
       CONSTRAINT contatos_empresa_fk FOREIGN KEY (empresa_id) REFERENCES empresas(id))`,
  );
  await admin.query("INSERT INTO empresas VALUES (1, 'Prisma Digital')");
  await admin.query("INSERT INTO contatos (nome, email, empresa_id) VALUES ('Ana Ribeiro', 'ana@example.com', 1), ('Bruno Carvalho', NULL, NULL), ('Carla, \"Cacá\"', 'carla@example.com', 1)");
  await admin.query('CREATE TABLE big (id INT PRIMARY KEY, payload VARCHAR(200) NOT NULL)');
  const version = String(((await admin.query('SELECT VERSION() AS v')) as unknown as [Array<{ v: string }>])[0][0]!.v);
  if (version.toLowerCase().includes('mariadb')) {
    await admin.query(`INSERT INTO big SELECT seq, REPEAT('x', 100) FROM seq_1_to_${BIG_ROWS}`);
  } else {
    await admin.query('SET SESSION cte_max_recursion_depth = 200000');
    await admin.query(`INSERT INTO big WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${BIG_ROWS}) SELECT i, REPEAT('x', 100) FROM n`);
  }
  return {
    name: 'mariadb',
    driver: mysqlDriver,
    target: { engine: 'mariadb', host: url.hostname, port: Number(url.port || 3306), database: DATABASE, user: USER, password: PASSWORD },
    sleep: (seconds) => `SELECT SLEEP(${seconds})`,
    count: async (table) => Number(((await admin.query(`SELECT COUNT(*) AS n FROM \`${DATABASE}\`.\`${table}\``)) as unknown as [Array<{ n: number }>])[0][0]!.n),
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
  await owner.query('CREATE SCHEMA crm');
  await owner.query('CREATE TABLE crm.empresas (id INT PRIMARY KEY, nome VARCHAR(80) NOT NULL)');
  await owner.query(
    `CREATE TABLE public.contatos (id SERIAL PRIMARY KEY, nome VARCHAR(80) NOT NULL, email VARCHAR(120), empresa_id INT REFERENCES crm.empresas(id),
       criado_em TIMESTAMP NOT NULL DEFAULT now())`,
  );
  await owner.query('CREATE INDEX contatos_email_idx ON public.contatos (email)');
  await owner.query("INSERT INTO crm.empresas VALUES (1, 'Prisma Digital')");
  await owner.query("INSERT INTO public.contatos (nome, email, empresa_id) VALUES ('Ana Ribeiro', 'ana@example.com', 1), ('Bruno Carvalho', NULL, NULL), ('Carla, \"Cacá\"', 'carla@example.com', 1)");
  await owner.query('CREATE TABLE public.big (id INT PRIMARY KEY, payload VARCHAR(200) NOT NULL)');
  await owner.query(`INSERT INTO public.big SELECT g, repeat('x', 100) FROM generate_series(1, ${BIG_ROWS}) g`);
  await owner.end();
  return {
    name: 'postgresql',
    driver: postgresDriver,
    target: { engine: 'postgresql', host: url.hostname, port: Number(url.port || 5432), database: DATABASE, user: USER, password: PASSWORD },
    sleep: (seconds) => `SELECT pg_sleep(${seconds})`,
    count: async (table) => {
      const counter = new pg.Client({ connectionString: url.toString() });
      await counter.connect();
      try {
        return Number((await counter.query(`SELECT COUNT(*)::int AS n FROM ${table}`)).rows[0].n);
      } finally {
        await counter.end();
      }
    },
    teardown: async () => {
      await admin.query(`DROP DATABASE IF EXISTS "${DATABASE}" WITH (FORCE)`).catch(() => undefined);
      await admin.query(`DROP ROLE IF EXISTS "${USER}"`).catch(() => undefined);
      await admin.end();
    },
  };
}

function runnerFor(engine: Engine, timeoutMs = 30_000): QueryRunner {
  const entry: CatalogDatabase = {
    key: 'app:e2e',
    name: DATABASE,
    origin: 'play_server',
    engine: engine.target.engine,
    appSlug: 'e2e',
    appId: null,
    ref: { kind: 'repository', appId: 1n, slug: 'e2e', databaseName: DATABASE },
  };
  return new QueryRunner({
    catalog: { find: async () => entry },
    resolver: { resolve: async () => engine.target },
    drivers: { mysql: mysqlDriver, postgresql: postgresDriver },
    system: systemObjectsFor({ playDatabaseUrl: 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online' }),
    audit: new AuditLogger({ adapter: { write: async () => undefined, deleteOlderThan: async () => 0 } }),
    grants: { active: async () => null, grant: async () => ({ until: new Date() }), revoke: async () => undefined },
    tokens: { issue: () => 'token', verify: () => false },
    limits: { maxRows: 500, maxResultBytes: 1024 * 1024, maxCellBytes: 64 * 1024, maxSqlBytes: 1024 * 1024, timeoutMs },
  });
}

const run = (runner: QueryRunner, sql: string, tabId = 'tab') =>
  runner.execute({ databaseKey: 'app:e2e', tabId, sql, sessionKey: SESSION, actorUserId: 'session:e2e' });

describe.skipIf(!ENABLED)('E2E — the SQL workbench against real engines', () => {
  beforeAll(async () => {
    if (MYSQL_ADMIN_URL) engines.push(await setUpMysql());
    if (POSTGRES_ADMIN_URL) engines.push(await setUpPostgres());
    expect(engines.length, 'set DATABASE_URL (MariaDB) and/or E2E_POSTGRES_URL').toBeGreaterThan(0);
  }, 120_000);

  afterAll(async () => {
    for (const engine of engines) await engine.teardown();
  }, 120_000);

  it('AC-bgr-03: a SELECT answers rows, the source table with its primary key, NULL as null', async () => {
    for (const engine of engines) {
      const table = engine.name === 'postgresql' ? 'public.contatos' : 'contatos';
      const result = await run(runnerFor(engine), `SELECT id, nome, email FROM ${table} ORDER BY id`);
      expect(result, engine.name).toMatchObject({ kind: 'rows', source: { table: 'contatos', primaryKey: 'id' } });
      if (result.kind !== 'rows') continue;
      expect(result.rows).toEqual([
        ['1', 'Ana Ribeiro', 'ana@example.com'],
        ['2', 'Bruno Carvalho', null],
        ['3', 'Carla, "Cacá"', 'carla@example.com'],
      ]);
      expect(result.columns.map((column) => [column.name, column.type])).toEqual([
        ['id', 'number'],
        ['nome', 'text'],
        ['email', 'text'],
      ]);
    }
  });

  it('AC-bgr-03: 100 000 rows are cut at 500 by rows, and the core does not hold them', async () => {
    for (const engine of engines) {
      const before = process.memoryUsage().heapUsed;
      const result = await run(runnerFor(engine), 'SELECT * FROM big ORDER BY id');
      expect(result, engine.name).toMatchObject({ kind: 'rows', truncatedBy: 'rows' });
      if (result.kind === 'rows') expect(result.rows).toHaveLength(500);
      expect(process.memoryUsage().heapUsed - before, engine.name).toBeLessThan(64 * 1024 * 1024);
    }
  });

  it('AC-bgr-03: wide rows are cut by bytes, and a cell above 64 KB comes back as its size', async () => {
    for (const engine of engines) {
      const wide = engine.name === 'postgresql' ? "SELECT id, repeat('y', 60000) AS wide FROM big ORDER BY id" : "SELECT id, REPEAT('y', 60000) AS wide FROM big ORDER BY id";
      expect(await run(runnerFor(engine), wide), engine.name).toMatchObject({ kind: 'rows', truncatedBy: 'bytes' });
      const huge = engine.name === 'postgresql' ? "SELECT repeat('z', 70000) AS huge" : "SELECT REPEAT('z', 70000) AS huge";
      const result = await run(runnerFor(engine), huge);
      expect(result, engine.name).toMatchObject({ kind: 'rows', oversizedCells: 1, rows: [[{ oversized: true, bytes: 70000 }]] });
    }
  });

  it('AC-bgr-03: an empty result is rows: []', async () => {
    for (const engine of engines) {
      expect(await run(runnerFor(engine), 'SELECT * FROM contatos WHERE id < 0'), engine.name).toMatchObject({ kind: 'rows', rows: [] });
    }
  });

  it('AC-bgr-02: "Cancelar" interrupts a running statement on the server', async () => {
    for (const engine of engines) {
      const runner = runnerFor(engine);
      const started = Date.now();
      const pending = run(runner, engine.sleep(60), 'cancel-tab');
      await new Promise((resolve) => setTimeout(resolve, 700));
      expect(await runner.cancel({ tabId: 'cancel-tab', sessionKey: SESSION }), engine.name).toEqual({ cancelled: true });
      expect(await pending, engine.name).toMatchObject({ kind: 'cancelled' });
      expect(Date.now() - started, engine.name).toBeLessThan(15_000);
    }
  }, 60_000);

  it('AC-bgr-03: past the time limit the statement is interrupted and reported as a timeout', async () => {
    for (const engine of engines) {
      const result = await run(runnerFor(engine, 1_500), engine.sleep(20), 'slow-tab');
      expect(result, engine.name).toMatchObject({ kind: 'timeout' });
    }
  }, 60_000);

  it('AC-bgr-07: a write in protected mode is refused, and counting before and after proves nothing changed', async () => {
    for (const engine of engines) {
      const before = await engine.count('contatos');
      const result = await run(runnerFor(engine), "DELETE FROM contatos WHERE nome LIKE 'A%'");
      expect(result, engine.name).toMatchObject({ kind: 'refused', class: 'write', word: 'DELETE' });
      expect(await engine.count('contatos'), engine.name).toBe(before);
    }
  });

  it('RULE-bgr-03: even past the classifier, the read-only transaction refuses a write and rolls back', async () => {
    for (const engine of engines) {
      const before = await engine.count('contatos');
      const session = await engine.driver.open(engine.target);
      try {
        await expect(session.read("UPDATE contatos SET nome = 'x'", new ResultCollector()), engine.name).rejects.toThrow();
      } finally {
        await session.close();
      }
      expect(await engine.count('contatos'), engine.name).toBe(before);
    }
  });

  it('the driver itself refuses two statements in one round trip', async () => {
    for (const engine of engines) {
      const session = await engine.driver.open(engine.target);
      try {
        await expect(session.read('SELECT 1; SELECT 2', new ResultCollector()), engine.name).rejects.toThrow();
      } finally {
        await session.close();
      }
    }
  });

  it('AC-bgr-43: the tree lists the tables (by schema on Postgres) and one table has columns, keys and indexes', async () => {
    for (const engine of engines) {
      const dialect = engine.name === 'postgresql' ? 'postgresql' : 'mysql';
      const session = await engine.driver.open(engine.target);
      try {
        const tables = await listTables(session, dialect);
        const names = tables.map((table) => (table.schema ? `${table.schema}.${table.name}` : table.name));
        expect(names, engine.name).toEqual(
          dialect === 'postgresql' ? ['crm.empresas', 'public.big', 'public.contatos'] : ['big', 'contatos', 'empresas'],
        );
        const detail = await describeTable(session, dialect, { ...(dialect === 'postgresql' ? { schema: 'public' } : {}), name: 'contatos' });
        expect(detail?.columns.map((column) => [column.name, column.nullable]), engine.name).toEqual([
          ['id', false],
          ['nome', false],
          ['email', true],
          ['empresa_id', true],
          ['criado_em', false],
        ]);
        expect(detail?.primaryKey, engine.name).toEqual(['id']);
        expect(detail?.foreignKeys, engine.name).toEqual([
          expect.objectContaining({ columns: ['empresa_id'], references: expect.stringMatching(/empresas\(id\)$/) }),
        ]);
        expect(detail?.indexes.map((index) => index.name), engine.name).toContain('contatos_email_idx');
      } finally {
        await session.close();
      }
    }
  });
});
