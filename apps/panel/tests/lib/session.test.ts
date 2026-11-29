import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const state: { session: { sessionId?: string; save?: () => Promise<void> } } = {
    session: {},
  };
  return {
    state,
    cookies: vi.fn(async () => ({ get: vi.fn() })),
    getIronSession: vi.fn(async () => state.session),
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
  };
});

vi.mock('next/headers', () => ({
  cookies: mocks.cookies,
}));

vi.mock('iron-session', () => ({
  getIronSession: mocks.getIronSession,
}));

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

import {
  getSession,
  getSessionOptions,
  requireSessionId,
  SESSION_TTL_SECONDS,
} from '../../lib/session.js';

const STRONG_SECRET = '12345678901234567890123456789012';

describe('panel session options', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    mocks.state.session = {};
  });

  it('refuses to build session options without a strong internal secret', () => {
    vi.stubEnv('INTERNAL_API_SECRET', '');
    expect(() => getSessionOptions()).toThrow(/INTERNAL_API_SECRET missing/);

    vi.stubEnv('INTERNAL_API_SECRET', 'short-secret');
    expect(() => getSessionOptions()).toThrow(/shorter than 32 chars/);
  });

  it('sets auth cookie flags for local development', () => {
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('PLAY_ONLINE_DOMAIN', '');

    const options = getSessionOptions();

    expect(options.cookieName).toBe('aioson_panel_session');
    expect(options.cookieOptions).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
    });
    expect(options.cookieOptions).not.toHaveProperty('domain');
  });

  // SF-canal-repositorio-19, plan decision 13: an installed app is served under the
  // same apex, so a cookie with Domain=.<apex> goes to every app, on every visit.
  it('stays on the panel host in production, whatever the apex domain', () => {
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PLAY_ONLINE_DOMAIN', 'example.com');

    const options = getSessionOptions();

    expect(options.cookieOptions).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
    });
    expect(options.cookieOptions).not.toHaveProperty('domain');
    // The browser refuses this prefix with a Domain, and no sibling can set it.
    expect(options.cookieName).toBe('__Host-aioson_panel_session');
  });

  it('does not seal with the internal secret, so a cookie captured before the fix opens nothing', () => {
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);

    const { password } = getSessionOptions();

    expect(password).not.toBe(STRONG_SECRET);
    expect(String(password).length).toBeGreaterThanOrEqual(32);
    vi.stubEnv('INTERNAL_API_SECRET', `${STRONG_SECRET}x`);
    expect(getSessionOptions().password).not.toBe(password);
  });
});

describe('panel session gate', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    mocks.state.session = {};
  });

  it('getSession reads the current request cookie store through iron-session', async () => {
    mocks.state.session = { sessionId: 'sess-owner' };

    const session = await getSession();

    expect(session.sessionId).toBe('sess-owner');
    expect(mocks.cookies).toHaveBeenCalledTimes(1);
    expect(mocks.getIronSession).toHaveBeenCalledTimes(1);
    expect(mocks.getIronSession).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ cookieName: 'aioson_panel_session' }),
    );
  });

  it('requireSessionId returns the active owner session id', async () => {
    mocks.state.session = { sessionId: 'sess-owner' };

    await expect(requireSessionId()).resolves.toBe('sess-owner');
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('requireSessionId redirects unauthenticated requests to login', async () => {
    mocks.state.session = {};

    await expect(requireSessionId()).rejects.toMatchObject({ path: '/login' });
    expect(mocks.redirect).toHaveBeenCalledWith('/login');
  });
});
