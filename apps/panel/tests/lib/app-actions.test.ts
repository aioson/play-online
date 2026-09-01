import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    mutationResult: { ok: true; data: unknown } | { ok: false; errorMessage: string };
    mutations: Array<{ procedure: string; input: unknown }>;
    rawQueries: string[];
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    mutationResult: { ok: true, data: {} },
    mutations: [],
    rawQueries: [],
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      return state.mutationResult;
    }),
  };
});

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

vi.mock('../../lib/db.js', () => ({
  prisma: {
    $executeRawUnsafe: vi.fn(async (query: string) => {
      mocks.state.rawQueries.push(query);
      return 0;
    }),
  },
}));

vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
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
  restartAppAction,
  startAppAction,
  stopAppAction,
  uninstallAppAction,
  updateAppAction,
} from '../../lib/app-actions.js';

describe('panel app server actions', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.stubEnv('DATABASE_URL', 'mysql://root:secret@localhost/play_online');
    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.mutationResult = { ok: true, data: {} };
    mocks.state.mutations = [];
    mocks.state.rawQueries = [];
  });

  it('startAppAction re-checks the owner session before delegating to the internal API', async () => {
    await expect(startAppAction('demo-app')).resolves.toEqual({ ok: true });

    expect(mocks.mutationCall).toHaveBeenCalledWith('apps.start', {
      slug: 'demo-app',
      actorUserId: 'usr_owner',
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('stopAppAction and restartAppAction use their dedicated internal procedures', async () => {
    await expect(stopAppAction('demo-app')).resolves.toEqual({ ok: true });
    await expect(restartAppAction('demo-app')).resolves.toEqual({ ok: true });

    expect(mocks.state.mutations).toEqual([
      {
        procedure: 'apps.stop',
        input: { slug: 'demo-app', actorUserId: 'usr_owner' },
      },
      {
        procedure: 'apps.restart',
        input: { slug: 'demo-app', actorUserId: 'usr_owner' },
      },
    ]);
  });

  it('returns backend errors without revalidating stale app pages', async () => {
    mocks.state.mutationResult = {
      ok: false,
      errorMessage: 'invalid transition from installing',
    };

    await expect(startAppAction('demo-app')).resolves.toEqual({
      ok: false,
      errorMessage: 'invalid transition from installing',
    });

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated non-destructive actions before touching the internal API', async () => {
    mocks.state.sessionId = undefined;

    await expect(startAppAction('demo-app')).rejects.toMatchObject({
      path: '/login',
    });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('rejects uninstall confirmation mismatches before backend calls or database cleanup', async () => {
    await expect(uninstallAppAction('demo-app', 'wrong-app')).resolves.toMatchObject({
      ok: false,
      errorMessage: expect.stringContaining('confirmation mismatch'),
    });

    expect(mocks.state.rawQueries).toEqual([]);
    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  // AC-refound-02 — "Atualizar" do canal Catálogo. O painel só conhece slug +
  // versão publicada; o core busca o build (checksum verificado), preserva a
  // porta e, em falha, restaura a versão anterior (BR-refound-03).
  it('AC-refound-02: updateAppAction targets the published version through the marketplace procedure', async () => {
    await expect(updateAppAction('demo-app', '1.3.0')).resolves.toEqual({ ok: true });

    expect(mocks.state.mutations).toEqual([
      {
        procedure: 'apps.updateFromMarketplace',
        input: { slug: 'demo-app', version: '1.3.0', actorUserId: 'usr_owner' },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('AC-refound-02: a failed update surfaces the restored previous version and keeps pages stale-free', async () => {
    mocks.state.mutationResult = {
      ok: false,
      errorMessage: 'update failed at npm_build: exit 1 (versão anterior restaurada)',
    };

    await expect(updateAppAction('demo-app', '1.3.0')).resolves.toMatchObject({
      ok: false,
      restored: true,
    });

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('AC-refound-02: a checksum failure reports the error without claiming a restore', async () => {
    mocks.state.mutationResult = {
      ok: false,
      errorMessage: 'marketplace download failed (checksum_mismatch): expected abc, got def',
    };

    await expect(updateAppAction('demo-app', '1.3.0')).resolves.toMatchObject({
      ok: false,
      restored: false,
    });
  });

  it('AC-refound-02: update requires an owner session before reaching the internal API', async () => {
    mocks.state.sessionId = undefined;

    await expect(updateAppAction('demo-app', '1.3.0')).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });

  it.fails(
    'AC-PUC-07-regression: unauthenticated uninstall must not drop the app database before session re-check',
    async () => {
      mocks.state.sessionId = undefined;

      await expect(uninstallAppAction('demo-app', 'demo-app')).rejects.toMatchObject({
        path: '/login',
      });

      expect(mocks.state.rawQueries).toEqual([]);
      expect(mocks.mutationCall).not.toHaveBeenCalled();
    },
  );
});
