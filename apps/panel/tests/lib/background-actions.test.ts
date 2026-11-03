import { beforeEach, describe, expect, it, vi } from 'vitest';

// play-vivo Phase 1 (CAP-pv-heartbeat, CAP-pv-system-tasks) — as actions da
// tela Marca-passo contra IF-pv-02 a IF-pv-04, com a API interna simulada.
//   AC-pv-03/AC-pv-04 — o estado vem de `background.heartbeatStatus`.
//   AC-pv-05 — "Testar batida agora" é uma batida `manual` com a hora e o
//     tempo de resposta.
//   AC-pv-17 — pausar, retomar e rodar agora levam o `actorUserId` da sessão.
// Sem sessão de owner, toda action redireciona para /login e o core não é
// chamado.

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    result: { ok: true; data: unknown } | { ok: false; status: number; errorMessage: string; code?: string };
    calls: Array<{ kind: 'query' | 'mutation'; procedure: string; input: unknown }>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    result: { ok: true, data: {} },
    calls: [],
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ kind: 'query', procedure, input });
      return state.result;
    }),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ kind: 'mutation', procedure, input });
      return state.result;
    }),
  };
});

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
  getHeartbeatStatusAction,
  getStaffAction,
  listSystemTasksAction,
  pauseSystemTaskAction,
  resumeSystemTaskAction,
  runSystemTaskNowAction,
  testHeartbeatAction,
} from '../../lib/background-actions.js';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.sessionId = 'sess-owner';
  mocks.state.activeSession = { ownerUserId: 'usr_owner' };
  mocks.state.result = { ok: true, data: {} };
  mocks.state.calls = [];
});

describe('heartbeat actions (IF-pv-02, IF-pv-03)', () => {
  it('AC-pv-03: reads the heartbeat status from background.heartbeatStatus', async () => {
    const status = {
      state: 'stopped',
      mode: 'vps',
      lastBeatAt: '2026-10-01T12:00:00.000Z',
      lastBeatSource: 'system',
      minutesSinceBeat: 7,
      waitingCount: 3,
      missedBeats: [{ from: '2026-10-01T12:01:00.000Z', to: '2026-10-01T12:07:00.000Z', count: 6, reason: 'timer_stopped' }],
      repairCommand: 'sudo bash /opt/aioson/play-online-src/scripts/install.sh --repair-heartbeat',
    };
    mocks.state.result = { ok: true, data: status };

    const result = await getHeartbeatStatusAction();

    expect(result).toEqual({ ok: true, data: status });
    expect(mocks.state.calls).toEqual([
      { kind: 'query', procedure: 'background.heartbeatStatus', input: undefined },
    ]);
  });

  it('AC-pv-05: "Testar batida agora" sends a manual beat and returns time and response time', async () => {
    const beat = { beatId: 'beat_1', at: '2026-10-01T12:08:00.000Z', coreMs: 12, due: 0, recovered: 0, skipped: 0 };
    mocks.state.result = { ok: true, data: beat };

    const result = await testHeartbeatAction();

    expect(mocks.state.calls).toEqual([
      { kind: 'mutation', procedure: 'background.beat', input: { source: 'manual' } },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject(beat);
    expect(result.data.roundTripMs).toBeGreaterThanOrEqual(0);
  });

  it('AC-pv-05: passes a core failure through untouched', async () => {
    const failure = { ok: false as const, status: 502, errorMessage: 'core unreachable' };
    mocks.state.result = failure;

    await expect(testHeartbeatAction()).resolves.toEqual(failure);
  });

  it('reads the 60-minute staff, filtered by app only when one is given', async () => {
    await getStaffAction();
    await getStaffAction('flow-deck');

    expect(mocks.state.calls).toEqual([
      { kind: 'query', procedure: 'background.staff', input: { minutes: 60 } },
      { kind: 'query', procedure: 'background.staff', input: { minutes: 60, appSlug: 'flow-deck' } },
    ]);
  });
});

describe('system task actions (IF-pv-04)', () => {
  it('lists the system tasks', async () => {
    await listSystemTasksAction();
    expect(mocks.state.calls).toEqual([
      { kind: 'query', procedure: 'background.systemTasks.list', input: undefined },
    ]);
  });

  it('AC-pv-17: pause, resume and run now carry the key and the session actorUserId', async () => {
    await pauseSystemTaskAction('cert-retry');
    await resumeSystemTaskAction('cert-retry');
    await runSystemTaskNowAction('runs-retention');

    expect(mocks.state.calls).toEqual([
      { kind: 'mutation', procedure: 'background.systemTasks.pause', input: { key: 'cert-retry', actorUserId: 'usr_owner' } },
      { kind: 'mutation', procedure: 'background.systemTasks.resume', input: { key: 'cert-retry', actorUserId: 'usr_owner' } },
      { kind: 'mutation', procedure: 'background.systemTasks.runNow', input: { key: 'runs-retention', actorUserId: 'usr_owner' } },
    ]);
  });
});

describe('session gate', () => {
  const actions: Array<[string, () => Promise<unknown>]> = [
    ['getHeartbeatStatusAction', () => getHeartbeatStatusAction()],
    ['testHeartbeatAction', () => testHeartbeatAction()],
    ['getStaffAction', () => getStaffAction()],
    ['listSystemTasksAction', () => listSystemTasksAction()],
    ['pauseSystemTaskAction', () => pauseSystemTaskAction('cert-retry')],
    ['resumeSystemTaskAction', () => resumeSystemTaskAction('cert-retry')],
    ['runSystemTaskNowAction', () => runSystemTaskNowAction('cert-retry')],
  ];

  it.each(actions)('%s redirects to /login without a session and never calls the core', async (_name, run) => {
    mocks.state.sessionId = undefined;

    await expect(run()).rejects.toThrow('NEXT_REDIRECT');
    expect(mocks.redirect).toHaveBeenCalledWith('/login');
    expect(mocks.queryCall).not.toHaveBeenCalled();
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });

  it.each(actions)('%s redirects when the session is no longer active', async (_name, run) => {
    mocks.state.activeSession = null;

    await expect(run()).rejects.toThrow('NEXT_REDIRECT');
    expect(mocks.queryCall).not.toHaveBeenCalled();
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });
});
