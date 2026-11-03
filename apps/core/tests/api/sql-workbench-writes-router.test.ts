import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import type { CatalogDatabase } from '../../src/sql-workbench/database-catalog.js';
import type { DriverSession, SqlDriver } from '../../src/sql-workbench/drivers/session.js';
import { QueryRunner } from '../../src/sql-workbench/query-runner.js';
import { systemObjectsFor } from '../../src/sql-workbench/system-objects.js';
import { WriteGrants } from '../../src/sql-workbench/write-grants.js';
import { ConfirmTokens } from '../../src/sql-workbench/write-preview.js';

// bancos-gerenciados (AC-bgr-08, AC-bgr-09, AC-bgr-11, RULE-bgr-04,
// RULE-bgr-07, RULE-bgr-22) — the write path through the real router: no
// seal, nothing sent; a seal but no token, the preview; the token of this SQL,
// the write in its own transaction; the audit without SQL, values or the
// server's message; another session stays protected.

const ENTRY: CatalogDatabase = {
  key: 'app:crm',
  name: 'aioson_app_crm',
  origin: 'play_server',
  engine: 'mariadb',
  appSlug: 'crm',
  appId: 3n,
  ref: { kind: 'app_record', appId: 3n, slug: 'crm', installDir: '/apps/crm', record: { kind: 'play_server', databaseName: 'aioson_app_crm', username: 'app', host: '127.0.0.1', port: 3306 } },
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

function memoryGrants() {
  const rows: Array<{ sessionHash: string; targetKind: string; targetKey: string; expiresAt: Date; revokedAt: Date | null; actorUserId: string; grantedAt: Date }> = [];
  const live = (where: { sessionHash: string; targetKind: string; targetKey?: string }) => (row: (typeof rows)[number]) =>
    row.sessionHash === where.sessionHash && row.targetKind === where.targetKind && (where.targetKey === undefined || row.targetKey === where.targetKey) && !row.revokedAt && row.expiresAt > new Date();
  return new WriteGrants({
    prisma: {
      workbenchWriteGrant: {
        create: async ({ data }: { data: (typeof rows)[number] }) => (rows.push({ ...data, revokedAt: null }), { id: 1n }),
        updateMany: async ({ where }: { where: { sessionHash: string; targetKind: string; targetKey: string } }) => {
          rows.filter(live(where)).forEach((row) => (row.revokedAt = new Date()));
          return { count: 1 };
        },
        findFirst: async ({ where }: { where: { sessionHash: string; targetKind: string; targetKey: string } }) => rows.find(live(where)) ?? null,
        findMany: async ({ where }: { where: { sessionHash: string; targetKind: string } }) => rows.filter(live(where)),
      },
    } as never,
  });
}

function setup(writeOutcome: () => Promise<{ affected: number }> = async () => ({ affected: 42 })) {
  const sent: string[] = [];
  const session: DriverSession = {
    backendId: 9,
    read: async () => ({ columns: [], rows: [], oversizedCells: 0 }),
    meta: async (sql: string) => {
      if (/information_schema\.TABLES/.test(sql)) return [{ name: 'contatos', type: 'BASE TABLE', estimate: 42 }];
      if (/COUNT\(\*\)/.test(sql)) return [{ n: 42 }];
      return [];
    },
    write: async (sql: string) => {
      sent.push(sql);
      return writeOutcome();
    },
    transaction: async () => {
      throw new Error('not used');
    },
    close: async () => undefined,
  };
  const driver: SqlDriver = { open: vi.fn(async () => session), cancel: vi.fn(async () => undefined) };
  const audit = new CapturingAudit();
  const grants = memoryGrants();
  const runner = new QueryRunner({
    catalog: { find: async (key) => (key === ENTRY.key ? ENTRY : null) },
    resolver: { resolve: async () => ({ engine: 'mariadb', host: '127.0.0.1', port: 3306, database: ENTRY.name, user: 'app', password: 'pw' }) },
    drivers: { mysql: driver, postgresql: driver },
    system: systemObjectsFor(),
    audit: new AuditLogger({ adapter: audit }),
    grants,
    tokens: new ConfirmTokens(),
  });
  const services = { sqlWorkbench: { catalog: { list: vi.fn(), find: vi.fn() }, runner, grants } } as unknown as AppServices;
  const caller = (actor: string) =>
    appRouter.createCaller({ services, auth: { authenticated: true }, actor: { kind: 'panel', userId: actor } } satisfies Context).sqlWorkbench;
  return { caller, sent, audit };
}

const OWNER = 'session:owner-1';
const UPDATE_ALL = "UPDATE contatos SET telefone = '(11) 98812-4410'";

describe('the write path (AC-bgr-08, AC-bgr-09)', () => {
  it('without the seal, a write is refused and nothing is sent; preview is FORBIDDEN', async () => {
    const { caller, sent } = setup();
    expect(await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL })).toMatchObject({ kind: 'refused', class: 'write', hint: 'unlock' });
    await expect(caller(OWNER).preview({ databaseKey: ENTRY.key, sql: UPDATE_ALL })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(sent).toEqual([]);
  });

  it('AC-bgr-08: "Liberar escrita" needs the database name typed; a wrong name opens nothing', async () => {
    const { caller } = setup();
    await expect(caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_cr' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(await caller(OWNER).writeStatus({ databaseKey: ENTRY.key })).toEqual({ state: 'protected' });
    const { until } = await caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_crm' });
    expect(new Date(until).getTime() - Date.now()).toBeGreaterThan(9 * 60 * 1000);
    expect(await caller(OWNER).writeStatus({ databaseKey: ENTRY.key })).toMatchObject({ state: 'unlocked' });
  });

  it('AC-bgr-08: another session, even of another administrator, stays protected', async () => {
    const { caller, sent } = setup();
    await caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_crm' });
    expect(await caller('session:coadmin-7').writeStatus({ databaseKey: ENTRY.key })).toEqual({ state: 'protected' });
    expect(await caller('session:coadmin-7').execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL })).toMatchObject({ kind: 'refused' });
    expect(sent).toEqual([]);
  });

  it('AC-bgr-09: unlocked, a write first answers its preview — the rows it reaches — and runs only with that token', async () => {
    const { caller, sent } = setup();
    await caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_crm' });
    const preview = await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL });
    expect(preview).toMatchObject({ kind: 'confirm', statement: 'UPDATE', table: 'contatos', effect: { kind: 'rows_affected', count: 42 } });
    expect(sent).toEqual([]);
    if (preview.kind !== 'confirm') throw new Error('expected a preview');

    await expect(
      caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: `${UPDATE_ALL} WHERE id = 3`, confirmToken: preview.confirmToken }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    await expect(
      caller('session:coadmin-7').execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL, confirmToken: preview.confirmToken }),
    ).resolves.toMatchObject({ kind: 'refused' });
    expect(sent).toEqual([]);

    const written = await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL, confirmToken: preview.confirmToken });
    expect(written).toMatchObject({ kind: 'write', statement: 'UPDATE', table: 'contatos', affected: 42, audited: true });
    expect(sent).toEqual([UPDATE_ALL]);
  });

  it('a class that is always refused stays refused with the seal open (RULE-bgr-21)', async () => {
    const { caller, sent } = setup();
    await caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_crm' });
    expect(await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'DROP DATABASE aioson_app_crm' })).toMatchObject({ kind: 'refused', class: 'database' });
    expect(await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'GRANT ALL ON *.* TO x' })).toMatchObject({ kind: 'refused', class: 'privilege' });
    expect(sent).toEqual([]);
  });

  it('"Voltar ao protegido" closes the seal at once', async () => {
    const { caller } = setup();
    await caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_crm' });
    await caller(OWNER).revokeWrite({ databaseKey: ENTRY.key });
    expect(await caller(OWNER).writeStatus({ databaseKey: ENTRY.key })).toEqual({ state: 'protected' });
  });
});

describe('the audit trail of writes (AC-bgr-11, RULE-bgr-07)', () => {
  it('records the unlock, the write and a failed write — never SQL, values or the server message', async () => {
    let fail = false;
    const { caller, audit } = setup(async () => {
      if (fail) throw new Error("Data too long for column 'telefone' at row 1: (11) 98812-4410");
      return { affected: 42 };
    });
    await caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_crm' });
    const preview = await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL });
    if (preview.kind !== 'confirm') throw new Error('expected a preview');
    await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL, confirmToken: preview.confirmToken });
    fail = true;
    const failed = await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: UPDATE_ALL, confirmToken: preview.confirmToken });
    expect(failed).toMatchObject({ kind: 'error' });

    await vi.waitFor(() => expect(audit.events).toHaveLength(3));
    expect(audit.events.map((event) => [event.action, event.result])).toEqual([
      ['db_write_unlock', 'success'],
      ['db_workbench_write', 'success'],
      ['db_workbench_write', 'fail'],
    ]);
    expect(audit.events[1]).toMatchObject({ appSlug: 'crm', actorUserId: OWNER, metadata: { database: 'aioson_app_crm', statement: 'UPDATE', table: 'contatos', affected: 42 } });
    expect(audit.events[2]).toMatchObject({ metadata: { errorClass: 'error' } });
    const trail = JSON.stringify(audit.events, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
    expect(trail).not.toContain('98812');
    expect(trail).not.toContain('telefone =');
    expect(trail).not.toContain('Data too long');
    expect(audit.events.every((event) => event.errorMessage === undefined)).toBe(true);
  });

  it('a DROP TABLE is audited as DDL, with the rows that went in the preview', async () => {
    const { caller, audit } = setup(async () => ({ affected: 0 }));
    await caller(OWNER).grantWrite({ databaseKey: ENTRY.key, typedName: 'aioson_app_crm' });
    const preview = await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'DROP TABLE contatos' });
    expect(preview).toMatchObject({ kind: 'confirm', effect: { kind: 'rows_removed', count: 42 } });
    if (preview.kind !== 'confirm') throw new Error('expected a preview');
    await caller(OWNER).execute({ databaseKey: ENTRY.key, tabId: 't1', sql: 'DROP TABLE contatos', confirmToken: preview.confirmToken });
    await vi.waitFor(() => expect(audit.events.some((event) => event.action === 'db_workbench_ddl')).toBe(true));
  });
});
