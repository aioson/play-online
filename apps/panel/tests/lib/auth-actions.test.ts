import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  type Exchange =
    | {
        ok: true;
        bearer: string;
        payload: { exp: number; user_id: string; email: string };
      }
    | { ok: false; reason: string; errorMessage: string };

  const state: {
    installation: null | {
      aiosonPlayId: string;
      ownerUserId: string;
      ownerEmail: string;
    };
    exchange: Exchange;
    session: { sessionId?: string; save: () => Promise<void>; destroy: () => void };
    createdSessions: Array<Record<string, unknown>>;
    auditEvents: Array<Record<string, unknown>>;
    fetchResponse: Response;
  } = {
    installation: null,
    exchange: {
      ok: true,
      bearer: 'jwt-owner',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_owner',
        email: 'owner@example.com',
      },
    },
    session: {
      save: vi.fn(async () => undefined),
      destroy: vi.fn(),
    },
    createdSessions: [],
    auditEvents: [],
    fetchResponse: new Response(JSON.stringify({ members: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    headers: vi.fn(async () => ({
      get: (key: string) => {
        if (key === 'user-agent') return 'Vitest Agent';
        if (key === 'x-forwarded-for') return '198.51.100.25, 10.0.0.2';
        return null;
      },
    })),
    cookies: vi.fn(async () => ({ get: vi.fn() })),
    exchangeCredentials: vi.fn(async () => state.exchange),
    fetch: vi.fn(async () => state.fetchResponse),
  };
});

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

vi.mock('next/headers', () => ({
  headers: mocks.headers,
  cookies: mocks.cookies,
}));

vi.mock('iron-session', () => ({
  getIronSession: vi.fn(async () => mocks.state.session),
}));

vi.mock('../../lib/db.js', () => ({
  prisma: {
    installation: {
      update: vi.fn(),
    },
  },
}));

vi.mock('../../lib/aioson-com-client.js', () => ({
  HttpAiosonComClient: class {
    exchangeCredentials = mocks.exchangeCredentials;
  },
  registerPlayInstallation: vi.fn(),
  linkPlayToWorkspace: vi.fn(),
}));

vi.mock('../../lib/installation-store.js', () => ({
  PrismaInstallationStore: class {
    async get() {
      return mocks.state.installation;
    }

    async firstRun() {
      throw new Error('firstRun should not be called by loginAction');
    }
  },
}));

vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async create(input: Record<string, unknown>) {
      mocks.state.createdSessions.push(input);
      return {
        id: 1n,
        sessionId: input.sessionId,
        ownerUserId: input.ownerUserId,
        expiresAt: input.expiresAt,
      };
    }

    async findActiveBySessionId() {
      return null;
    }

    async revoke() {
      return undefined;
    }
  },
}));

vi.mock('../../lib/audit-emit.js', () => ({
  PrismaPanelAuditEmitter: class {
    async emit(event: Record<string, unknown>) {
      mocks.state.auditEvents.push(event);
    }
  },
}));

import { loginAction } from '../../lib/auth-actions.js';

const STRONG_SECRET = '12345678901234567890123456789012';

function credentialsForm(next?: string): FormData {
  const form = new FormData();
  form.set('email', 'owner@example.com');
  form.set('password', 'correct horse battery staple');
  if (next !== undefined) form.set('next', next);
  return form;
}

describe('loginAction ownership flow', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.state.installation = {
      aiosonPlayId: 'play_1',
      ownerUserId: 'usr_owner',
      ownerEmail: 'owner@example.com',
    };
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-owner',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_owner',
        email: 'owner@example.com',
      },
    };
    mocks.state.session = {
      save: vi.fn(async () => undefined),
      destroy: vi.fn(),
    };
    mocks.state.createdSessions = [];
    mocks.state.auditEvents = [];
    mocks.state.fetchResponse = new Response(JSON.stringify({ members: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  it('returns validation error before any remote auth call when credentials are invalid', async () => {
    const form = new FormData();
    form.set('email', 'not-an-email');
    form.set('password', '');

    const result = await loginAction(null, form);

    expect(result).toMatchObject({ ok: false, reason: 'invalid_input' });
    expect(mocks.exchangeCredentials).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('redirects to FirstRun when the installation has not been claimed', async () => {
    mocks.state.installation = null;

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/firstrun',
    });

    expect(mocks.exchangeCredentials).not.toHaveBeenCalled();
    expect(mocks.redirect).toHaveBeenCalledWith('/firstrun');
  });

  it('creates an owner session and redirects to a safe next path', async () => {
    await expect(loginAction(null, credentialsForm('/apps/demo'))).rejects.toMatchObject({
      path: '/apps/demo',
    });

    expect(mocks.exchangeCredentials).toHaveBeenCalledWith(
      'owner@example.com',
      'correct horse battery staple',
    );
    expect(mocks.state.createdSessions).toHaveLength(1);
    expect(mocks.state.createdSessions[0]).toMatchObject({
      ownerUserId: 'usr_owner',
      userAgent: 'Vitest Agent',
      ipAddress: '198.51.100.25',
    });
    expect(mocks.state.session.sessionId).toEqual(
      mocks.state.createdSessions[0]?.sessionId,
    );
    expect(mocks.state.session.save).toHaveBeenCalledTimes(1);
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login',
        actorUserId: 'usr_owner',
        result: 'success',
      }),
    );
  });

  it('falls back to /apps when next path is unsafe', async () => {
    await expect(loginAction(null, credentialsForm('https://evil.example'))).rejects.toMatchObject({
      path: '/apps',
    });

    expect(mocks.redirect).toHaveBeenCalledWith('/apps');
  });

  it('redirects non-owner non-member users to ownership rejection and does not create a session', async () => {
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-stranger',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_stranger',
        email: 'stranger@example.com',
      },
    };

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/login/ownership-rejection',
    });

    expect(mocks.fetch).toHaveBeenCalledWith(
      'https://aioson.com/api/aioson-play/installations/by-id/play_1/members',
      expect.objectContaining({
        headers: { Authorization: 'Bearer jwt-stranger' },
      }),
    );
    expect(mocks.state.createdSessions).toHaveLength(0);
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login_rejected',
        actorUserId: 'usr_stranger',
        result: 'fail',
        metadata: expect.objectContaining({
          reason: 'ownership_mismatch',
          attempted_user: 'usr_stranger',
          expected_user: 'usr_owner',
        }),
      }),
    );
  });

  it('allows a workspace ADMIN member even when they are not the installation owner', async () => {
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-admin',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_admin',
        email: 'admin@example.com',
      },
    };
    mocks.state.fetchResponse = new Response(
      JSON.stringify({ members: [{ user_id: 'usr_admin', role: 'ADMIN' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/apps',
    });

    expect(mocks.state.createdSessions).toHaveLength(1);
    expect(mocks.state.createdSessions[0]).toMatchObject({
      ownerUserId: 'usr_admin',
    });
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login',
        actorUserId: 'usr_admin',
        result: 'success',
      }),
    );
  });
});
