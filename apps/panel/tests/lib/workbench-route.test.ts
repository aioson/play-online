import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (AC-bgr-02, AC-bgr-37) — the route handlers of a command
// and its "Cancelar". They exist so a cancel is not queued behind the command
// it stops (Next.js runs a client's Server Actions one at a time); they keep
// the actions' guarantees: no session, no call; another origin, no call; a
// malformed body, no call.

const mocks = vi.hoisted(() => ({
  sessionId: 'sess-owner' as string | undefined,
  active: { ownerUserId: 'usr_owner' } as null | { ownerUserId: string },
  calls: [] as Array<{ procedure: string; input: unknown }>,
}));

vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/session.js', () => ({ getSession: vi.fn(async () => (mocks.sessionId ? { sessionId: mocks.sessionId } : {})) }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === mocks.sessionId ? mocks.active : null;
    }
  },
}));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: vi.fn(async (procedure: string, input: unknown) => {
    mocks.calls.push({ procedure, input });
    return { ok: true, data: { kind: 'rows', rows: [] } };
  }),
}));

import { handleWorkbenchPost, parseWorkbenchCall, sameOrigin } from '../../lib/workbench-route.js';

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://play.example.test/api/workbench/execute', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'play.example.test', ...headers },
    body: JSON.stringify(body),
  });
}

const EXECUTE = { databaseKey: 'app:crm', tabId: 't-1', sql: 'SELECT 1' };

beforeEach(() => {
  mocks.sessionId = 'sess-owner';
  mocks.active = { ownerUserId: 'usr_owner' };
  mocks.calls = [];
});

describe('workbench route handlers (AC-bgr-37)', () => {
  it('without a session, 401 and the core is never called', async () => {
    mocks.sessionId = undefined;
    expect((await handleWorkbenchPost(post(EXECUTE), 'execute')).status).toBe(401);
    mocks.sessionId = 'sess-owner';
    mocks.active = null;
    expect((await handleWorkbenchPost(post({ tabId: 't-1' }), 'cancel')).status).toBe(401);
    expect(mocks.calls).toEqual([]);
  });

  it('a request from another origin is refused before the session is even read', async () => {
    const response = await handleWorkbenchPost(post(EXECUTE, { origin: 'https://evil.example' }), 'execute');
    expect(response.status).toBe(403);
    expect(mocks.calls).toEqual([]);
  });

  it('a malformed body is refused: unknown key, bad tab id, missing SQL', async () => {
    for (const body of [{ ...EXECUTE, databaseKey: 'mysql' }, { ...EXECUTE, tabId: '../x' }, { databaseKey: 'app:crm', tabId: 't-1' }]) {
      expect((await handleWorkbenchPost(post(body), 'execute')).status).toBe(400);
    }
    expect(mocks.calls).toEqual([]);
  });

  it('AC-bgr-02: with a session, execute and cancel reach their own procedures', async () => {
    const executed = await handleWorkbenchPost(post({ ...EXECUTE, confirmToken: '1760000000000.abc' }, { origin: 'https://play.example.test' }), 'execute');
    expect(executed.status).toBe(200);
    expect(await executed.json()).toEqual({ kind: 'rows', rows: [] });
    await handleWorkbenchPost(post({ tabId: 't-1' }), 'cancel');
    expect(mocks.calls).toEqual([
      { procedure: 'sqlWorkbench.execute', input: { databaseKey: 'app:crm', tabId: 't-1', sql: 'SELECT 1', confirmToken: '1760000000000.abc' } },
      { procedure: 'sqlWorkbench.cancel', input: { tabId: 't-1' } },
    ]);
  });

  it('parses only what each call needs', () => {
    expect(parseWorkbenchCall('cancel', { tabId: 't-1', sql: 'DROP TABLE x' })).toEqual({ procedure: 'sqlWorkbench.cancel', input: { tabId: 't-1' } });
    expect(sameOrigin(null, 'play.example.test')).toBe(true);
    expect(sameOrigin('not a url', 'play.example.test')).toBe(false);
  });
});
