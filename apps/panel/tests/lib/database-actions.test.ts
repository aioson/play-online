import { beforeEach, describe, expect, it, vi } from 'vitest';

// banco-do-app (CAP-bda-settings, AC-bda-09 to AC-bda-11, AC-bda-17,
// RULE-bda-09) — the server actions of the card "Banco do app": each one needs
// an active panel session and, without it, sends the owner to the login
// without touching the core; with it, the core decides and the action hands
// its answer back. The container removal (AC-refound-06, RULE-refound-06)
// keeps demanding the typed confirmation before any call.

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    result: { ok: true; data: unknown } | { ok: false; errorMessage: string };
    resultsByProcedure: Record<string, { ok: true; data: unknown } | { ok: false; errorMessage: string }>;
    calls: Array<{ procedure: string; input: unknown }>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    result: { ok: true, data: {} },
    resultsByProcedure: {},
    calls: [],
  };

  const record = async (procedure: string, input: unknown) => {
    state.calls.push({ procedure, input });
    return state.resultsByProcedure[procedure] ?? state.result;
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(record),
    queryCall: vi.fn(record),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => (mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {})),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      if (sessionId !== mocks.state.sessionId) return null;
      return mocks.state.activeSession;
    }
  },
}));

import {
  applyAppMigrationsAction,
  connectExternalDatabaseAction,
  createAppDatabaseAction,
  getAppDatabaseStatusAction,
  removeDatabaseForAppAction,
  testAppDatabaseConnectionAction,
} from '../../lib/database-actions.js';
import { expectedDeleteConfirmation } from '../../lib/database-confirmation.js';

const STATUS = {
  kind: 'play_server',
  name: 'aioson_app_demo_app',
  engine: 'mariadb',
  hostLabel: '127.0.0.1',
  canCreate: false,
  canConnectExternal: false,
  playServer: { available: false },
  hasMigrations: true,
};

describe('banco-do-app card actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.result = { ok: true, data: {} };
    mocks.state.resultsByProcedure = {};
    mocks.state.calls = [];
  });

  it('AC-bda-17: without a panel session every action goes to the login and the core is never called', async () => {
    mocks.state.sessionId = undefined;

    await expect(getAppDatabaseStatusAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(createAppDatabaseAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(applyAppMigrationsAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(testAppDatabaseConnectionAction('demo-app', 'mysql://a:b@h/d')).rejects.toMatchObject({ path: '/login' });
    await expect(connectExternalDatabaseAction('demo-app', 'mysql://a:b@h/d')).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.queryCall).not.toHaveBeenCalled();
  });

  it('AC-bda-17: an expired session is no session either', async () => {
    mocks.state.activeSession = null;
    await expect(createAppDatabaseAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });

  it('AC-bda-09: the status comes from the core, without any password', async () => {
    mocks.state.result = { ok: true, data: STATUS };

    const result = await getAppDatabaseStatusAction('demo-app');

    expect(result).toEqual({ ok: true, status: STATUS });
    expect(mocks.state.calls).toEqual([{ procedure: 'appDatabases.status', input: { slug: 'demo-app' } }]);
    expect(JSON.stringify(result)).not.toMatch(/password|mysql:\/\//i);
  });

  it('AC-bda-10: "Criar banco" asks the core with the owner as actor and refreshes the page', async () => {
    mocks.state.result = { ok: true, data: { ok: true, applied: 1, restarted: true } };

    const result = await createAppDatabaseAction('demo-app');

    expect(result).toEqual({ ok: true, applied: 1, restarted: true });
    expect(mocks.state.calls).toEqual([{ procedure: 'appDatabases.create', input: { slug: 'demo-app', actorUserId: 'usr_owner' } }]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('AC-bda-11: "Aplicar migrations" hands back the count, and a failure with the migration that failed', async () => {
    mocks.state.result = { ok: true, data: { ok: true, applied: 0, restarted: false } };
    expect(await applyAppMigrationsAction('demo-app')).toEqual({ ok: true, applied: 0, restarted: false });

    mocks.state.result = {
      ok: true,
      data: { ok: false, reason: 'migration_failed', failedMigration: '20260911000003_broken', message: 'syntax error' },
    };
    expect(await applyAppMigrationsAction('demo-app')).toEqual({
      ok: false,
      reason: 'migration_failed',
      failedMigration: '20260911000003_broken',
      message: 'syntax error',
    });
    expect(mocks.state.calls.at(-1)).toEqual({ procedure: 'appDatabases.applyMigrations', input: { slug: 'demo-app', actorUserId: 'usr_owner' } });
  });

  it('the external connection: test then connect, both through the core', async () => {
    mocks.state.resultsByProcedure['appDatabases.testConnection'] = {
      ok: true,
      data: { ok: true, engine: 'mariadb', host: 'db.exemplo.com', version: '10.11' },
    };
    mocks.state.resultsByProcedure['appDatabases.connectExternal'] = { ok: true, data: { ok: true, applied: 1, restarted: true } };

    expect(await testAppDatabaseConnectionAction('demo-app', 'mysql://o:p@db.exemplo.com/loja')).toMatchObject({ ok: true, host: 'db.exemplo.com' });
    expect(await connectExternalDatabaseAction('demo-app', 'mysql://o:p@db.exemplo.com/loja')).toEqual({ ok: true, applied: 1, restarted: true });
    expect(mocks.state.calls.map((c) => c.procedure)).toEqual(['appDatabases.testConnection', 'appDatabases.connectExternal']);
  });

  it('a core that refused the call is a failed state, not a crash', async () => {
    mocks.state.result = { ok: false, errorMessage: "app 'ghost' not found" };
    expect(await createAppDatabaseAction('ghost')).toEqual({ ok: false, reason: 'failed', message: "app 'ghost' not found" });
    expect(await testAppDatabaseConnectionAction('ghost', 'mysql://a:b@h/d')).toEqual({ ok: false, reason: 'failed' });
    expect(await getAppDatabaseStatusAction('ghost')).toEqual({ ok: false, errorMessage: "app 'ghost' not found" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('RULE-refound-06: removing a container refuses a mismatched confirmation before any backend call', async () => {
    const result = await removeDatabaseForAppAction({ appSlug: 'demo-app', databaseServiceId: '30', typedConfirmation: 'delete it' });

    expect(result).toMatchObject({ ok: false });
    expect(result.errorMessage).toContain('confirmation mismatch');
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });

  it('RULE-refound-06: the exact confirmation removes the container through the destructive procedure', async () => {
    const confirmation = expectedDeleteConfirmation('demo-app');
    expect(confirmation).toBe('DELETE demo-app-db');

    const result = await removeDatabaseForAppAction({ appSlug: 'demo-app', databaseServiceId: '30', typedConfirmation: `  ${confirmation}  ` });

    expect(result).toEqual({ ok: true });
    expect(mocks.state.calls).toEqual([
      { procedure: 'databases.destructiveAction', input: { databaseServiceId: '30', action: 'delete', confirmation } },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });
});
