import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (RULE-bgr-05, AC-bgr-37) — the workbench's Server Actions:
// without an active panel session every one sends the owner to the login and
// nothing reaches the core; with one, each calls its own procedure.

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    calls: Array<{ procedure: string; input: unknown; method: 'query' | 'mutation' }>;
  } = { sessionId: 'sess-owner', activeSession: { ownerUserId: 'usr_owner' }, calls: [] };
  return {
    state,
    redirect: vi.fn((path: string) => {
      throw Object.assign(new Error('NEXT_REDIRECT'), { path });
    }),
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input, method: 'query' });
      return { ok: true, data: { origins: [], hiddenSystem: [] } };
    }),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input, method: 'mutation' });
      return { ok: true, data: { kind: 'rows' } };
    }),
  };
});

vi.mock('../../lib/owner-bearer.js', () => ({ resolveOwnerBearer: vi.fn() }));
vi.mock('../../lib/reauth.js', () => ({ reauthenticate: vi.fn(), reauthMode: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({ queryCall: mocks.queryCall, mutationCall: mocks.mutationCall }));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => (mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {})),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === mocks.state.sessionId ? mocks.state.activeSession : null;
    }
  },
}));

import {
  getWorkbenchCatalogAction,
  inspectDatabaseAction,
  recordExportAction,
} from '../../lib/workbench-actions.js';

const ALL = [
  () => getWorkbenchCatalogAction(),
  () => inspectDatabaseAction('app:crm'),
  () => recordExportAction({ databaseKey: 'app:crm', table: 'contatos', rows: 3 }),
];

beforeEach(() => {
  mocks.state.sessionId = 'sess-owner';
  mocks.state.activeSession = { ownerUserId: 'usr_owner' };
  mocks.state.calls = [];
  mocks.redirect.mockClear();
});

describe('workbench actions (AC-bgr-37)', () => {
  it('without a session cookie, every action goes to the login and the core is never called', async () => {
    mocks.state.sessionId = undefined;
    for (const call of ALL) await expect(call()).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.calls).toEqual([]);
  });

  it('with an expired or revoked session, every action goes to the login and the core is never called', async () => {
    mocks.state.activeSession = null;
    for (const call of ALL) await expect(call()).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.calls).toEqual([]);
  });

  it('with an active owner or co-administrator session, each action calls its own procedure', async () => {
    for (const call of ALL) await call();
    expect(mocks.state.calls.map((item) => [item.method, item.procedure])).toEqual([
      ['query', 'sqlWorkbench.catalog'],
      ['query', 'sqlWorkbench.inspect'],
      ['mutation', 'sqlWorkbench.recordExport'],
    ]);
    expect(mocks.state.calls[1]!.input).toEqual({ databaseKey: 'app:crm' });
  });

  it('hands back what the core answered, and a failure as a message', async () => {
    expect(await getWorkbenchCatalogAction()).toEqual({ ok: true, data: { origins: [], hiddenSystem: [] } });
    mocks.queryCall.mockResolvedValueOnce({ ok: false, status: 0, errorMessage: 'internal API unreachable' } as never);
    expect(await getWorkbenchCatalogAction()).toEqual({ ok: false, errorMessage: 'internal API unreachable' });
  });
});

it('AC-vad-10 AC-vad-33: an incorrect credential only records the attempt while success reveals for the active person', async () => {
  const actions = await import('../../lib/app-container-db-actions.js');
  const { reauthenticate } = await import('../../lib/reauth.js');
  const { resolveOwnerBearer } = await import('../../lib/owner-bearer.js');
  vi.mocked(resolveOwnerBearer).mockResolvedValue({ ok: true, ownerUserId: 'co-admin', bearer: 'account-token' });
  vi.mocked(reauthenticate).mockResolvedValueOnce({ ok: false, reason: 'invalid', mode: 'password' });
  await expect(actions.revealAppCredentialAction('app:shop', 'incorrect')).resolves.toEqual({ ok: false, reason: 'invalid' });
  expect(mocks.state.calls).toEqual([{ procedure: 'appContainerDatabases.recordDenied', input: { databaseKey: 'app:shop', operation: 'reveal' }, method: 'mutation' }]);
  vi.mocked(reauthenticate).mockResolvedValueOnce({ ok: true, mode: 'password' });
  await actions.revealAppCredentialAction('app:shop', 'correct');
  expect(reauthenticate).toHaveBeenCalledWith({ ownerUserId: 'co-admin', bearer: 'account-token', secret: 'correct', sixDigitCode: true });
  expect(mocks.state.calls.at(-1)).toMatchObject({ procedure: 'appContainerDatabases.revealAppCredential', input: { databaseKey: 'app:shop' } });
  vi.mocked(resolveOwnerBearer).mockResolvedValue({ ok: false, reason: 'expired' });
  await expect(actions.rotateWorkbenchPasswordAction('app:shop', 'correct')).rejects.toMatchObject({ path: '/login' });
  expect(mocks.state.calls).toHaveLength(2);
});
