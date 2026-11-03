import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (AC-bgr-08, AC-bgr-36, RULE-bgr-04) — "Liberar escrita"
// through its Server Action: the name typed back is checked against the
// catalog before anything else, the reauthentication comes next, and only a
// success asks the core for the grant. "Voltar ao protegido" revokes it.

const CATALOG = {
  origins: [{ kind: 'play_server', databases: [{ key: 'app:crm', name: 'aioson_app_crm', origin: 'play_server', engine: 'mariadb', write: { state: 'protected' } }] }],
  hiddenSystem: [],
};

const mocks = vi.hoisted(() => {
  const state = {
    sessionId: 'sess-owner' as string | undefined,
    calls: [] as Array<{ procedure: string; input: unknown }>,
    reauth: { ok: true, mode: 'password' } as Record<string, unknown>,
    reauthCalls: [] as unknown[],
    bearer: { ok: true, bearer: 'owner-bearer', ownerUserId: 'usr_owner' } as Record<string, unknown>,
  };
  return {
    state,
    redirect: vi.fn((path: string) => {
      throw Object.assign(new Error('NEXT_REDIRECT'), { path });
    }),
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input });
      return { ok: true, data: null as unknown };
    }),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input });
      if (procedure === 'sqlWorkbench.grantWrite') return { ok: true, data: { until: '2026-10-13T12:10:00.000Z' } };
      return { ok: true, data: { state: 'protected' } };
    }),
  };
});

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({ queryCall: mocks.queryCall, mutationCall: mocks.mutationCall }));
vi.mock('../../lib/session.js', () => ({ getSession: vi.fn(async () => (mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {})) }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === mocks.state.sessionId ? { ownerUserId: 'usr_owner' } : null;
    }
  },
}));
vi.mock('../../lib/owner-bearer.js', () => ({ resolveOwnerBearer: vi.fn(async () => mocks.state.bearer) }));
vi.mock('../../lib/reauth.js', () => ({
  reauthMode: vi.fn(async () => 'password'),
  reauthenticate: vi.fn(async (input: unknown) => {
    mocks.state.reauthCalls.push(input);
    return mocks.state.reauth;
  }),
}));

import { lockWriteAction, unlockWriteAction } from '../../lib/workbench-actions.js';

beforeEach(() => {
  mocks.state.sessionId = 'sess-owner';
  mocks.state.calls = [];
  mocks.state.reauthCalls = [];
  mocks.state.reauth = { ok: true, mode: 'password' };
  mocks.state.bearer = { ok: true, bearer: 'owner-bearer', ownerUserId: 'usr_owner' };
  mocks.queryCall.mockImplementation(async (procedure: string, input: unknown) => {
    mocks.state.calls.push({ procedure, input });
    return { ok: true, data: CATALOG };
  });
});

const procedures = () => mocks.state.calls.map((call) => call.procedure);

describe('unlockWriteAction', () => {
  it('a name that is not the database is refused before the reauthentication and the grant', async () => {
    expect(await unlockWriteAction({ databaseKey: 'app:crm', typedName: 'aioson_app_cr', secret: 's3nha' })).toEqual({ ok: false, reason: 'typed_name' });
    expect(mocks.state.reauthCalls).toEqual([]);
    expect(procedures()).toEqual(['sqlWorkbench.catalog']);
  });

  it('a database the catalog does not have is refused the same way', async () => {
    expect(await unlockWriteAction({ databaseKey: 'app:other', typedName: 'aioson_app_crm', secret: 's3nha' })).toEqual({ ok: false, reason: 'typed_name' });
    expect(mocks.state.reauthCalls).toEqual([]);
  });

  it('a failed reauthentication never asks for the grant', async () => {
    mocks.state.reauth = { ok: false, reason: 'invalid', mode: 'password' };
    expect(await unlockWriteAction({ databaseKey: 'app:crm', typedName: 'aioson_app_crm', secret: 'errada' })).toEqual({ ok: false, reason: 'invalid' });
    mocks.state.reauth = { ok: false, reason: 'limited', until: '2026-10-13T12:15:00.000Z', mode: 'password' };
    expect(await unlockWriteAction({ databaseKey: 'app:crm', typedName: 'aioson_app_crm', secret: 'errada' })).toEqual({
      ok: false,
      reason: 'limited',
      until: '2026-10-13T12:15:00.000Z',
    });
    mocks.state.reauth = { ok: false, reason: 'aioson_com_unavailable', mode: 'password' };
    expect(await unlockWriteAction({ databaseKey: 'app:crm', typedName: 'aioson_app_crm', secret: 'certa' })).toEqual({ ok: false, reason: 'aioson_com_unavailable' });
    expect(procedures()).not.toContain('sqlWorkbench.grantWrite');
  });

  it("reauthenticates the session's own user, then asks the core for the grant", async () => {
    expect(await unlockWriteAction({ databaseKey: 'app:crm', typedName: ' aioson_app_crm ', secret: 'certa' })).toEqual({ ok: true, until: '2026-10-13T12:10:00.000Z' });
    expect(mocks.state.reauthCalls).toEqual([{ ownerUserId: 'usr_owner', bearer: 'owner-bearer', secret: 'certa' }]);
    expect(mocks.state.calls.at(-1)).toEqual({ procedure: 'sqlWorkbench.grantWrite', input: { databaseKey: 'app:crm', typedName: 'aioson_app_crm' } });
  });

  it('without the aioson.com session the owner goes to the login and nothing opens', async () => {
    mocks.state.bearer = { ok: false, reason: 'expired' };
    await expect(unlockWriteAction({ databaseKey: 'app:crm', typedName: 'aioson_app_crm', secret: 'certa' })).rejects.toMatchObject({ path: '/login' });
    expect(procedures()).not.toContain('sqlWorkbench.grantWrite');
  });

  it('without a panel session nothing reaches the core', async () => {
    mocks.state.sessionId = undefined;
    await expect(unlockWriteAction({ databaseKey: 'app:crm', typedName: 'aioson_app_crm', secret: 'certa' })).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.calls).toEqual([]);
  });
});

describe('lockWriteAction', () => {
  it('"Voltar ao protegido" revokes the grant of that database', async () => {
    expect(await lockWriteAction('app:crm')).toEqual({ ok: true, data: { state: 'protected' } });
    expect(mocks.state.calls).toEqual([{ procedure: 'sqlWorkbench.revokeWrite', input: { databaseKey: 'app:crm' } }]);
  });
});
