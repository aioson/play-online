import { describe, expect, it, vi } from 'vitest';

import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import type { WorkbenchTarget } from '../../src/sql-workbench/connection-resolver.js';
import type { CatalogDatabase } from '../../src/sql-workbench/database-catalog.js';
import {
  StatementCancelledError,
  WorkbenchUnreachableError,
  type DriverSession,
  type ReadOutcome,
  type SqlDriver,
} from '../../src/sql-workbench/drivers/session.js';
import { QueryRunner, sessionKeyOf, WorkbenchRequestError } from '../../src/sql-workbench/query-runner.js';
import type { ResultCollector } from '../../src/sql-workbench/result-limits.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';

// bancos-gerenciados (AC-bgr-02, AC-bgr-03, AC-bgr-07, AC-bgr-12, AC-bgr-46,
// RULE-bgr-03) — the runner over a spy driver. The spy is the proof the
// acceptance criteria ask for: on a refusal, no credential is resolved, no
// connection opens and nothing is sent.

const TARGET: WorkbenchTarget = { engine: 'mariadb', host: '127.0.0.1', port: 3306, database: 'aioson_app_db_probe', user: 'app', password: 'pw' };
const ENTRY: CatalogDatabase = {
  key: 'app:db-probe',
  name: 'aioson_app_db_probe',
  origin: 'play_server',
  engine: 'mariadb',
  appSlug: 'db-probe',
  appId: 1n,
  ref: { kind: 'app_record', appId: 1n, slug: 'db-probe', installDir: '/apps/db-probe', record: { kind: 'play_server', databaseName: 'aioson_app_db_probe', username: 'app', host: '127.0.0.1', port: 3306 } },
};
const ROWS: ReadOutcome = {
  columns: [{ name: 'id', type: 'number' }, { name: 'nome', type: 'text' }],
  rows: [['1', 'Ana']],
  oversizedCells: 0,
  source: { table: 'contatos', primaryKey: 'id' },
};

class SpyDriver implements SqlDriver {
  opened: WorkbenchTarget[] = [];
  sent: string[] = [];
  cancelled: Array<{ backendId: number }> = [];
  /** What the next read does; default answers ROWS. */
  read: (sql: string, collector: ResultCollector) => Promise<ReadOutcome> = async () => ROWS;
  private releaseRead: (() => void) | null = null;

  async open(target: WorkbenchTarget): Promise<DriverSession> {
    this.opened.push(target);
    const session: DriverSession = {
      backendId: 42,
      read: (sql, collector) => {
        this.sent.push(sql);
        return this.read(sql, collector);
      },
      meta: async () => [],
      close: vi.fn(async () => undefined),
    };
    return session;
  }

  async cancel(_target: WorkbenchTarget, backendId: number): Promise<void> {
    this.cancelled.push({ backendId });
    this.releaseRead?.();
  }

  /** The next read hangs until a cancel arrives, then fails as the server would. */
  hangUntilCancelled(): void {
    this.read = () =>
      new Promise((_, reject) => {
        this.releaseRead = () => reject(new StatementCancelledError());
      });
  }
}

class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function setup(opts: { entry?: CatalogDatabase; timeoutMs?: number; resolve?: () => Promise<WorkbenchTarget> } = {}) {
  const driver = new SpyDriver();
  const resolve = vi.fn(opts.resolve ?? (async () => TARGET));
  const audit = new CapturingAudit();
  const runner = new QueryRunner({
    catalog: { find: async (key) => (key === ENTRY.key ? (opts.entry ?? ENTRY) : null) },
    resolver: { resolve },
    drivers: { mysql: driver, postgresql: driver },
    system: systemObjectsFor({ playDatabaseUrl: 'mysql://aioson:pw@127.0.0.1:3306/aioson_play_online' }),
    audit: new AuditLogger({ adapter: audit }),
    grants: { active: async () => null, grant: async () => ({ until: new Date() }), revoke: async () => undefined },
    tokens: { issue: () => 'token', verify: () => false },
    ...(opts.timeoutMs ? { limits: { maxRows: 500, maxResultBytes: 1024 * 1024, maxCellBytes: 64 * 1024, maxSqlBytes: 1024 * 1024, timeoutMs: opts.timeoutMs } } : {}),
  });
  return { runner, driver, resolve, audit };
}

const SESSION = sessionKeyOf('session:owner-1');
const run = (runner: QueryRunner, sql: string, tabId = 'tab-1', sessionKey = SESSION) =>
  runner.execute({ databaseKey: ENTRY.key, tabId, sql, sessionKey, actorUserId: 'session:owner-1' });

it('AC-vad-08: an app container uses the same read path and requires a write seal', async () => {
  const { runner, driver } = setup({
    entry: {
      ...ENTRY, origin: 'app_container', engine: 'mysql',
      ref: { kind: 'app_container', appId: 1n, slug: 'db-probe', engine: 'mysql', databaseName: 'db_probe', username: 'db_probe' },
    },
  });
  expect(await run(runner, 'SELECT * FROM contatos')).toMatchObject({ kind: 'rows', rows: [['1', 'Ana']] });
  expect(await run(runner, 'UPDATE contatos SET nome = 1')).toMatchObject({ kind: 'refused', class: 'write', hint: 'unlock' });
  expect(driver.sent).toEqual(['SELECT * FROM contatos']);
});

describe('refusals never reach a server (AC-bgr-07, AC-bgr-12, AC-bgr-46)', () => {
  it.each([
    ["UPDATE contatos SET telefone = '1' WHERE id = 3", 'write', 'unlock'],
    ['DELETE FROM contatos', 'write', 'unlock'],
    ['DROP TABLE contatos', 'ddl', 'unlock'],
    ['TRUNCATE contatos', 'ddl', 'unlock'],
    ['DROP DATABASE aioson_app_db_probe', 'database', 'server_view'],
    ["CREATE USER 'x'@'%' IDENTIFIED BY 'y'", 'user', 'server_view'],
    ['GRANT ALL ON *.* TO app', 'privilege', 'server_view'],
    ["SELECT * FROM t INTO OUTFILE '/tmp/x'", 'file', undefined],
    ['CALL p()', 'procedure', undefined],
    ['SELECT * FROM mysql.user', 'system', undefined],
    ['SELECT * FROM aioson_auth.users', 'system', undefined],
    ['SELECT 1; SELECT 2', 'multiple', undefined],
  ])('%s → refused as %s, with no credential, no connection and nothing sent', async (sql, expected, hint) => {
    const { runner, driver, resolve } = setup();
    const result = await run(runner, sql);
    expect(result).toMatchObject({ kind: 'refused', class: expected });
    if (hint) expect(result).toMatchObject({ hint });
    else expect(result).not.toHaveProperty('hint');
    expect(resolve).not.toHaveBeenCalled();
    expect(driver.opened).toEqual([]);
    expect(driver.sent).toEqual([]);
  });

  it('AC-bgr-07: the refusal names the command for the "<comando> recusado" text', async () => {
    const { runner } = setup();
    expect(await run(runner, "UPDATE contatos SET a = 1 WHERE id = 3")).toMatchObject({ word: 'UPDATE' });
    expect(await run(runner, 'SELECT * FROM mysql.user')).toMatchObject({ systemReference: 'mysql' });
  });
});

describe('reads (AC-bgr-02, AC-bgr-03, RULE-bgr-03)', () => {
  it('a SELECT opens one session with the limited credential, reads and answers the grid', async () => {
    const { runner, driver } = setup();
    const result = await run(runner, 'SELECT * FROM contatos');
    expect(result).toMatchObject({ kind: 'rows', rows: [['1', 'Ana']], source: { table: 'contatos', primaryKey: 'id' } });
    expect(driver.opened).toEqual([TARGET]);
    expect(driver.sent).toEqual(['SELECT * FROM contatos']);
  });

  it('AC-bgr-02: a tab runs one command at a time; another tab is free', async () => {
    const { runner, driver } = setup();
    driver.hangUntilCancelled();
    const first = run(runner, 'SELECT SLEEP(60)', 'tab-a');
    await vi.waitFor(() => expect(driver.sent).toHaveLength(1));
    await expect(run(runner, 'SELECT 1', 'tab-a')).rejects.toMatchObject({ code: 'tab_busy' });
    driver.read = async () => ROWS;
    await expect(run(runner, 'SELECT 1', 'tab-b')).resolves.toMatchObject({ kind: 'rows' });
    await runner.cancel({ tabId: 'tab-a', sessionKey: SESSION });
    await expect(first).resolves.toMatchObject({ kind: 'cancelled' });
  });

  it('AC-bgr-02: "Cancelar" interrupts the statement on the server and the result says it was cancelled', async () => {
    const { runner, driver } = setup();
    driver.hangUntilCancelled();
    const pending = run(runner, 'SELECT SLEEP(60)');
    await vi.waitFor(() => expect(driver.sent).toHaveLength(1));
    expect(await runner.cancel({ tabId: 'tab-1', sessionKey: SESSION })).toEqual({ cancelled: true });
    expect(await pending).toMatchObject({ kind: 'cancelled' });
    expect(driver.cancelled).toEqual([{ backendId: 42 }]);
  });

  it("another session cannot cancel a tab it does not own", async () => {
    const { runner, driver } = setup();
    driver.hangUntilCancelled();
    const pending = run(runner, 'SELECT SLEEP(60)');
    await vi.waitFor(() => expect(driver.sent).toHaveLength(1));
    expect(await runner.cancel({ tabId: 'tab-1', sessionKey: sessionKeyOf('session:intruder') })).toEqual({ cancelled: false });
    expect(driver.cancelled).toEqual([]);
    await runner.cancel({ tabId: 'tab-1', sessionKey: SESSION });
    await pending;
  });

  it('AC-bgr-03: past the limit the clock cancels on the server and the result is a timeout', async () => {
    const { runner, driver } = setup({ timeoutMs: 30 });
    driver.hangUntilCancelled();
    const result = await run(runner, 'SELECT SLEEP(60)');
    expect(result).toMatchObject({ kind: 'timeout' });
    expect(driver.cancelled).toEqual([{ backendId: 42 }]);
  });

  it("AC-bgr-03: a server error comes back with the server's message, as a result", async () => {
    const { runner, driver } = setup();
    driver.read = async () => {
      throw new Error("Table 'aioson_app_db_probe.nope' doesn't exist");
    };
    expect(await run(runner, 'SELECT * FROM nope')).toMatchObject({ kind: 'error', message: "Table 'aioson_app_db_probe.nope' doesn't exist" });
  });

  it('BR-bgr-19 / AC-bgr-05: a server that does not answer comes back with host, port and time', async () => {
    const failing = setup();
    failing.driver.open = async () => {
      throw new WorkbenchUnreachableError('127.0.0.1', 3306, 'ECONNREFUSED');
    };
    const result = await run(failing.runner, 'SELECT 1');
    expect(result).toMatchObject({ kind: 'unreachable', host: '127.0.0.1', port: 3306 });
    expect((result as { at: string }).at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('refuses a command above 1 MB and a database the Play does not know, before anything else', async () => {
    const { runner, driver } = setup();
    await expect(run(runner, `SELECT '${'x'.repeat(1024 * 1024)}'`)).rejects.toBeInstanceOf(WorkbenchRequestError);
    await expect(runner.execute({ databaseKey: 'app:ghost', tabId: 't', sql: 'SELECT 1', sessionKey: SESSION, actorUserId: 'session:owner-1' })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(driver.opened).toEqual([]);
  });
});

describe('the CSV export (AC-bgr-04, RULE-bgr-07)', () => {
  it('goes to the audit trail with who, the database and the size — never the SQL or the values', async () => {
    const { runner, audit } = setup();
    await runner.recordExport({ databaseKey: ENTRY.key, table: 'contatos', rows: 12, actorUserId: 'session:owner-1' });
    await vi.waitFor(() => expect(audit.events).toHaveLength(1));
    expect(audit.events[0]).toMatchObject({
      action: 'db_export',
      appSlug: 'db-probe',
      actorUserId: 'session:owner-1',
      result: 'success',
      metadata: { database: 'aioson_app_db_probe', origin: 'play_server', format: 'csv', table: 'contatos', rows: 12 },
    });
    expect(JSON.stringify(audit.events[0]!.metadata)).not.toMatch(/SELECT|Ana/);
  });
});
