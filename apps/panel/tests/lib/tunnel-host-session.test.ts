import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/db.js', () => ({
  prisma: {
    installation: { findFirst: async () => ({ panelHost: 'online.example.com' }) },
  },
}));

import { githubAuthorizeUrl, githubCallbackUrl } from '../../lib/github-oauth.js';
import { getSessionOptions } from '../../lib/session.js';

afterEach(() => vi.unstubAllEnvs());

describe('AC-pdvb-38 credentials are scoped to the panel origin', () => {
  it('sets a host-only Secure session cookie in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('INTERNAL_API_SECRET', 'test-secret-for-tunnel-session-coverage');
    const options = getSessionOptions();
    expect(options.cookieName).toBe('__Host-aioson_panel_session');
    expect(options.cookieOptions).toMatchObject({ secure: true, httpOnly: true, path: '/' });
    expect(options.cookieOptions).not.toHaveProperty('domain');
  });

  it('uses the individual tunnel or the configured HTTPS host for the GitHub callback', async () => {
    vi.stubEnv('AIOSON_RUNTIME_ENGINE', 'docker');
    expect(await githubCallbackUrl('vps1.localhost:13003')).toBe('http://vps1.localhost:13003/api/github/callback');
    expect(await githubCallbackUrl('vps2.localhost:13004')).toBe('http://vps2.localhost:13004/api/github/callback');
    const callback = await githubCallbackUrl('online.example.com');
    expect(callback).toBe('https://online.example.com/api/github/callback');
    const authorize = new URL(githubAuthorizeUrl('client-id', 'state', callback!));
    expect(authorize.searchParams.get('redirect_uri')).toBe(callback);
    expect(await githubCallbackUrl('foreign.example.com')).toBeNull();
    expect(await githubCallbackUrl('vps1.localhost:80@foreign.example.com')).toBeNull();
  });
});
