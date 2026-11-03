import { describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import type { CatalogDatabase } from '../../src/sql-workbench/database-catalog.js';
import type { DriverSession, SqlDriver } from '../../src/sql-workbench/drivers/session.js';
import { QueryRunner } from '../../src/sql-workbench/query-runner.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';

// bancos-gerenciados (IF-bgr-01, IF-bgr-02, RULE-bgr-05, AC-bgr-04, AC-bgr-37)
// — `sqlWorkbench.*` through the real router (`createCaller`): nothing without
// the internal secret, the tab owned by the session of the `x-actor-user`
// header, the catalog without an internal id, and the CSV export audited.

const ENTRY: CatalogDatabase = {
  key: 'app:db-probe',
  name: 'aioson_app_db_probe',
  origin: 'play_server',
  engine: 'mariadb',
  appSlug: 'db-probe',
  appId: 1n,
  ref: {
    kind: 'app_record',
    appId: 1n,
    slug: 'db-probe',
    installDir: '/apps/db-probe',
    record: { kind: 'play_server', databaseName: 'aioson_app_db_probe', username: 'app', host: '127.0.0.1', port: 3306 },
  },
};

class CapturingAudit implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function setup() {
  const sent: string[] = [];
  const driver: SqlDriver = {
    open: vi.fn(async (): Promise<DriverSession> => ({
      backendId: 7,
      read: async (sql) => {
        sent.push(sql);
        return { columns: [{ name: 'n', type: 'number' }], rows: [['1']], oversizedCells: 0 };
      },
      meta: async () => [],
      close: async () => undefined,
    })),
    cancel: vi.fn(async () => undefined),
  };
  const audit = new CapturingAudit();
  const catalog = {
    list: vi.fn(async () => ({
      origins: [{ kind: 'play_server' as const, engine: 'mariadb' as const, version: '10.11.6', host: '127.0.0.1', port: 3306, databases: [ENTRY] }],
      hiddenSystem: ['aioson_play_online', 'aioson_auth'],
    })),
    find: vi.fn(async (key: string) => (key === ENTRY.key ? ENTRY : null)),
  };
  const runner = new QueryRunner({
    catalog,
    resolver: { resolve: async () => ({ engine: 'mariadb', host: '127.0.0.1', port: 3306, database: ENTRY.name, user: 'app', password: 'pw' }) },
    drivers: { mysql: driver, postgresql: driver },
    system: systemObjectsFor(),
    audit: new AuditLogger({ adapter: audit }),
    grants: { active: async () => null, grant: async () => ({ until: new Date() }), revoke: async () => undefined },
    tokens: { issue: () => 'token', verify: () => false },
  });
  const grants = { activeByKey: vi.fn(async () => new Map<string, Date>()) };
  const services = { sqlWorkbench: { catalog, runner, grants } } as unknown as AppServices;
  const ctx = (authenticated: boolean, userId: string | null = 'session:owner-1'): Context => ({
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(userId ? { userId } : {}) },
  });
  return { ctx, sent, audit, driver };
}

describe('sqlWorkbench router', () => {
  it('AC-bgr-37: every procedure refuses a call without the internal secret, before anything runs', async () => {
    const { ctx, sent } = setup();
    const caller = appRouter.createCaller(ctx(false));
    await expect(caller.sqlWorkbench.catalog()).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.sqlWorkbench.inspect({ databaseKey: ENTRY.key })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller.sqlWorkbench.execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'SELECT 1' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller.sqlWorkbench.cancel({ tabId: 't1' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller.sqlWorkbench.recordExport({ databaseKey: ENTRY.key, table: 't', rows: 1 })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(sent).toEqual([]);
  });

  it('a command needs the session header: no actor, no tab, nothing sent', async () => {
    const { ctx, sent } = setup();
    const caller = appRouter.createCaller(ctx(true, null));
    await expect(caller.sqlWorkbench.execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'SELECT 1' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(sent).toEqual([]);
  });

  it('IF-bgr-01: the catalog carries keys, names, apps and the lock — never an internal id or a credential', async () => {
    const { ctx } = setup();
    const catalog = await appRouter.createCaller(ctx(true)).sqlWorkbench.catalog();
    expect(catalog.hiddenSystem).toEqual(['aioson_play_online', 'aioson_auth']);
    expect(catalog.origins[0]).toMatchObject({ kind: 'play_server', engine: 'mariadb', version: '10.11.6' });
    expect(catalog.origins[0]!.databases).toEqual([
      { key: 'app:db-probe', name: 'aioson_app_db_probe', origin: 'play_server', engine: 'mariadb', appSlug: 'db-probe', write: { state: 'protected' } },
    ]);
    expect(JSON.stringify(catalog)).not.toMatch(/installDir|username|ref|appId/);
  });

  it('IF-bgr-02: a read answers rows; a write is refused as a result with the unlock hint', async () => {
    const { ctx, sent } = setup();
    const caller = appRouter.createCaller(ctx(true));
    expect(await caller.sqlWorkbench.execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'SELECT 1' })).toMatchObject({ kind: 'rows', rows: [['1']] });
    expect(await caller.sqlWorkbench.execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'DELETE FROM contatos' })).toMatchObject({
      kind: 'refused',
      class: 'write',
      word: 'DELETE',
      hint: 'unlock',
    });
    expect(sent).toEqual(['SELECT 1']);
  });

  it('unknown database keys, malformed keys and tab ids are refused at the edge', async () => {
    const { ctx } = setup();
    const caller = appRouter.createCaller(ctx(true));
    await expect(caller.sqlWorkbench.execute({ databaseKey: 'app:ghost', tabId: 't1', sql: 'SELECT 1' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(caller.sqlWorkbench.execute({ databaseKey: 'mysql', tabId: 't1', sql: 'SELECT 1' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(caller.sqlWorkbench.execute({ databaseKey: ENTRY.key, tabId: '../x', sql: 'SELECT 1' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('AC-bgr-04: "Exportar CSV" is audited as db_export, by the session, without SQL or values', async () => {
    const { ctx, audit } = setup();
    expect(await appRouter.createCaller(ctx(true)).sqlWorkbench.recordExport({ databaseKey: ENTRY.key, table: 'contatos', rows: 3 })).toEqual({ ok: true });
    await vi.waitFor(() => expect(audit.events).toHaveLength(1));
    expect(audit.events[0]).toMatchObject({ action: 'db_export', actorUserId: 'session:owner-1', appSlug: 'db-probe', metadata: { table: 'contatos', rows: 3 } });
  });
});
