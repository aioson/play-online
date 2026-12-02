import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import middleware from '../../middleware.js';

// SF-canal-repositorio-19 — the cookie this panel used to write with Domain=.<apex>
// reached every installed app. It stays in the browser until something deletes it,
// on the same domain it was written with.
describe('the legacy session cookie', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const visit = (cookie: string) =>
    middleware(new NextRequest('https://play.example.com/apps', { headers: { cookie } })).headers.getSetCookie();

  it('is deleted on the domain it was written with', () => {
    vi.stubEnv('PLAY_ONLINE_DOMAIN', 'example.com');

    const deleted = visit('aioson_session=old-value; aioson_locale=pt-BR').find((c) => c.startsWith('aioson_session='));

    expect(deleted).toContain('Domain=.example.com');
    expect(deleted).toContain('Max-Age=0');
    expect(deleted).not.toContain('old-value');
  });

  it('is deleted on the host when the install has no domain', () => {
    vi.stubEnv('PLAY_ONLINE_DOMAIN', '');

    const deleted = visit('aioson_session=old-value; aioson_locale=pt-BR').find((c) => c.startsWith('aioson_session='));

    expect(deleted).toContain('Max-Age=0');
    expect(deleted).not.toContain('Domain=');
  });

  it('leaves the new session alone, and sends nothing when there is no legacy cookie', () => {
    vi.stubEnv('PLAY_ONLINE_DOMAIN', 'example.com');

    expect(visit('__Host-aioson_panel_session=new-value; aioson_locale=pt-BR')).toEqual([]);
  });

  it('AC-pdvb-38 limits the language cookie to the panel host', () => {
    vi.stubEnv('PLAY_ONLINE_DOMAIN', 'example.com');
    vi.stubEnv('AIOSON_RUNTIME_ENGINE', 'docker');
    const cookie = visit('').find((header) => header.startsWith('aioson_locale='));
    expect(cookie).toContain('aioson_locale=pt-BR');
    expect(cookie).not.toContain('Domain=');
  });
});
