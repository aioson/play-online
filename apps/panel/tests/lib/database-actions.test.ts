import { beforeEach, describe, expect, it, vi } from 'vitest';

// AC-refound-06 (CAP-refound-managed-db) — banco gerenciado no detalhe do app:
// a credencial volta uma única vez na criação, a listagem nunca a devolve, a
// remoção exige a confirmação digitada exata (RULE-refound-06) e nenhuma action
// roda sem sessão de owner.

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
  getSession: vi.fn(async () =>
    mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {},
  ),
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
  createDatabaseForAppAction,
  injectDatabaseEnvAction,
  listDatabasesForAppAction,
  removeDatabaseForAppAction,
} from '../../lib/database-actions.js';
import { expectedDeleteConfirmation } from '../../lib/database-confirmation.js';

const CREATED = {
  database: { databaseName: 'app_demo_app', username: 'app_demo_app' },
  password: 'sup3r-s3cret-pass',
  connectionString: 'postgresql://app_demo_app:sup3r-s3cret-pass@127.0.0.1:3500/app_demo_app',
  envVarName: 'DATABASE_URL',
};

describe('managed database server actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.result = { ok: true, data: {} };
    mocks.state.resultsByProcedure = {};
    mocks.state.calls = [];
  });

  it('AC-refound-06: no action reaches the internal API without an owner session', async () => {
    mocks.state.sessionId = undefined;

    await expect(listDatabasesForAppAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(
      createDatabaseForAppAction({
        appSlug: 'demo-app',
        engine: 'postgres',
        databaseName: 'app_demo',
        username: 'app_demo',
      }),
    ).rejects.toMatchObject({ path: '/login' });
    await expect(
      injectDatabaseEnvAction({
        appSlug: 'demo-app',
        envVarName: 'DATABASE_URL',
        connectionString: 'postgresql://x',
        restart: true,
      }),
    ).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.queryCall).not.toHaveBeenCalled();
  });

  it('AC-refound-06: creating returns the credential exactly once', async () => {
    mocks.state.result = { ok: true, data: CREATED };

    const result = await createDatabaseForAppAction({
      appSlug: 'demo-app',
      engine: 'postgres',
      databaseName: 'app_demo_app',
      username: 'app_demo_app',
    });

    expect(result.ok).toBe(true);
    expect(result.credentials).toEqual({
      databaseName: 'app_demo_app',
      username: 'app_demo_app',
      password: 'sup3r-s3cret-pass',
      connectionString: CREATED.connectionString,
      envVarName: 'DATABASE_URL',
    });
    expect(mocks.state.calls).toEqual([
      {
        procedure: 'databases.createForApp',
        input: {
          appSlug: 'demo-app',
          engine: 'postgres',
          databaseName: 'app_demo_app',
          username: 'app_demo_app',
        },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('RULE-refound-05: the connection string handed to the app is loopback, never public', async () => {
    mocks.state.result = { ok: true, data: CREATED };

    const result = await createDatabaseForAppAction({
      appSlug: 'demo-app',
      engine: 'postgres',
      databaseName: 'app_demo_app',
      username: 'app_demo_app',
    });

    expect(result.credentials?.connectionString).toContain('@127.0.0.1:');
    expect(result.credentials?.connectionString).not.toContain('0.0.0.0');
  });

  it('AC-refound-06: the listing carries metadata but never a password', async () => {
    mocks.state.result = {
      ok: true,
      data: [
        {
          id: '30',
          engine: 'postgres',
          databaseName: 'app_demo_app',
          username: 'app_demo_app',
          internalHostname: 'demo-app-db.db.internal',
          publicPort: 3500,
          createdAt: '2026-09-01T00:00:00.000Z',
        },
      ],
    };

    const result = await listDatabasesForAppAction('demo-app');

    expect(result.ok).toBe(true);
    expect(result.databases).toHaveLength(1);
    expect(result.databases?.[0]).toMatchObject({ engine: 'postgres', publicPort: 3500 });
    expect(JSON.stringify(result)).not.toContain('password');
  });

  it('RULE-refound-06: removal refuses a mismatched confirmation before any backend call', async () => {
    const result = await removeDatabaseForAppAction({
      appSlug: 'demo-app',
      databaseServiceId: '30',
      typedConfirmation: 'delete it',
    });

    expect(result).toMatchObject({ ok: false });
    expect(result.errorMessage).toContain('confirmation mismatch');
    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('RULE-refound-06: the exact confirmation deletes through the destructive procedure', async () => {
    const confirmation = expectedDeleteConfirmation('demo-app');
    expect(confirmation).toBe('DELETE demo-app-db');

    const result = await removeDatabaseForAppAction({
      appSlug: 'demo-app',
      databaseServiceId: '30',
      typedConfirmation: `  ${confirmation}  `,
    });

    expect(result).toEqual({ ok: true });
    expect(mocks.state.calls).toEqual([
      {
        procedure: 'databases.destructiveAction',
        input: { databaseServiceId: '30', action: 'delete', confirmation },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('AC-refound-06: injecting preserves the other env keys and restarts the app', async () => {
    mocks.state.resultsByProcedure['apps.env.get'] = {
      ok: true,
      data: {
        fields: [
          { key: 'APP_KEY', value: 'keep-me' },
          { key: 'SMTP_TOKEN', value: '' },
        ],
      },
    };
    mocks.state.resultsByProcedure['apps.env.set'] = { ok: true, data: { restarted: 'restarted' } };

    const result = await injectDatabaseEnvAction({
      appSlug: 'demo-app',
      envVarName: 'DATABASE_URL',
      connectionString: CREATED.connectionString,
      restart: true,
    });

    expect(result).toMatchObject({ ok: true, restarted: 'restarted' });
    const setCall = mocks.state.calls.find((c) => c.procedure === 'apps.env.set')!;
    expect(setCall.input).toEqual({
      slug: 'demo-app',
      actorUserId: 'usr_owner',
      values: {
        APP_KEY: 'keep-me',
        SMTP_TOKEN: '',
        DATABASE_URL: CREATED.connectionString,
      },
      restart: true,
    });
  });

  it('surfaces a backend failure instead of claiming the database exists', async () => {
    mocks.state.result = { ok: false, errorMessage: "app 'ghost' not found" };

    await expect(
      createDatabaseForAppAction({
        appSlug: 'ghost',
        engine: 'postgres',
        databaseName: 'app_ghost',
        username: 'app_ghost',
      }),
    ).resolves.toEqual({ ok: false, errorMessage: "app 'ghost' not found" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
