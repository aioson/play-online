import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-04, AC-bgr-22) — the Server
// Actions of Serviços' database servers: without an active panel session each
// one goes to the login and nothing reaches the core; "Trocar senha de admin"
// reauthenticates first and only a success reaches the core.

const mocks = vi.hoisted(() => {
  const state = {
    sessionId: 'sess-owner' as string | undefined,
    calls: [] as Array<{ procedure: string; input: unknown }>,
    reauth: { ok: true, mode: 'password' } as Record<string, unknown>,
  };
  return {
    state,
    redirect: vi.fn((path: string) => {
      throw Object.assign(new Error('NEXT_REDIRECT'), { path });
    }),
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input });
      return { ok: true, data: { installForm: 'vps', servers: [], signals: [] } };
    }),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input });
      return { ok: true, data: { id: '1', state: 'requested' } };
    }),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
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
vi.mock('../../lib/owner-bearer.js', () => ({ resolveOwnerBearer: vi.fn(async () => ({ ok: true, bearer: 'b', ownerUserId: 'usr_owner' })) }));
vi.mock('../../lib/reauth.js', () => ({ reauthMode: vi.fn(async () => 'password'), reauthenticate: vi.fn(async () => mocks.state.reauth) }));

import {
  changeDbServerAdminPasswordAction,
  dbServerAttentionAction,
  dbServerDetailAction,
  dbServerJobAction,
  dbServerLogsAction,
  installDbServerAction,
  listDbServersAction,
  restartDbServerAction,
  setDbServerMaxmemoryAction,
  uninstallDbServerAction,
} from '../../lib/db-server-actions.js';

const ALL = [
  () => listDbServersAction(),
  () => dbServerAttentionAction(),
  () => dbServerDetailAction('postgresql'),
  () => dbServerLogsAction('panel'),
  () => installDbServerAction('postgresql'),
  () => dbServerJobAction('1'),
  () => restartDbServerAction('redis-queue'),
  () => uninstallDbServerAction({ serverKey: 'postgresql', purgeData: false }),
  () => setDbServerMaxmemoryAction({ serverKey: 'redis-queue', maxmemoryMb: 512 }),
  () => changeDbServerAdminPasswordAction({ serverKey: 'postgresql', secret: 'x' }),
];

beforeEach(() => {
  mocks.state.sessionId = 'sess-owner';
  mocks.state.calls = [];
  mocks.state.reauth = { ok: true, mode: 'password' };
});

describe('db server actions', () => {
  it('without a panel session, every action goes to the login and the core is never called', async () => {
    mocks.state.sessionId = undefined;
    for (const call of ALL) await expect(call()).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.calls).toEqual([]);
  });

  it('each action calls its own procedure', async () => {
    for (const call of ALL) await call();
    expect(mocks.state.calls.map((call) => call.procedure)).toEqual([
      'dbServers.list',
      'dbServers.attention',
      'dbServers.detail',
      'dbServers.logs',
      'dbServers.install',
      'dbServers.job',
      'dbServers.restart',
      'dbServers.uninstall',
      'dbServers.setMaxmemory',
      'dbServers.changeAdminPassword',
    ]);
  });

  it('AC-bgr-22: "Trocar senha de admin": a failed reauthentication never reaches the core', async () => {
    mocks.state.reauth = { ok: false, reason: 'invalid', mode: 'totp' };
    expect(await changeDbServerAdminPasswordAction({ serverKey: 'postgresql', secret: '000000' })).toEqual({ ok: false, reason: 'invalid' });
    mocks.state.reauth = { ok: false, reason: 'limited', until: '2026-10-13T12:15:00.000Z', mode: 'password' };
    expect(await changeDbServerAdminPasswordAction({ serverKey: 'postgresql', secret: 'x' })).toEqual({ ok: false, reason: 'limited', until: '2026-10-13T12:15:00.000Z' });
    expect(mocks.state.calls).toEqual([]);
  });
});
