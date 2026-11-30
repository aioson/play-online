import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-37, RULE-pdvb-15) — the
// Auth and the portal exist only with an address chosen in Settings. The
// actions ask the core (`platformAddresses.*`) with an owner session and turn
// each refusal into the code the card puts beside the field; an installation
// without platform addresses (PM2, hosting) shows no card at all.

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    result: { ok: true; data: unknown } | { ok: false; status: number; errorMessage: string; code?: string };
    calls: Array<{ procedure: string; input: unknown }>;
  } = { sessionId: 'sess-owner', activeSession: { ownerUserId: 'usr_owner' }, result: { ok: true, data: {} }, calls: [] };
  const record = async (procedure: string, input: unknown) => {
    state.calls.push({ procedure, input });
    return state.result;
  };
  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(record),
    queryCall: vi.fn(record),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({ mutationCall: mocks.mutationCall, queryCall: mocks.queryCall }));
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
vi.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

import {
  clearPlatformAddressAction,
  getPlatformAddressesAction,
  setPlatformAddressAction,
} from '../../lib/platform-address-actions.js';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.sessionId = 'sess-owner';
  mocks.state.activeSession = { ownerUserId: 'usr_owner' };
  mocks.state.result = { ok: true, data: {} };
  mocks.state.calls = [];
});

describe('platform address actions (AC-pdvb-37)', () => {
  it('AC-pdvb-37: setting an address asks the core with the kind and the normalized host', async () => {
    mocks.state.result = { ok: true, data: { ok: true, kind: 'auth', host: 'auth.exemplo.com.br', running: true } };
    await expect(setPlatformAddressAction('auth', ' Auth.Exemplo.com.br ')).resolves.toEqual({
      ok: true,
      host: 'auth.exemplo.com.br',
      running: true,
    });
    expect(mocks.state.calls).toEqual([
      { procedure: 'platformAddresses.set', input: { kind: 'auth', host: 'auth.exemplo.com.br' } },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('AC-pdvb-37: removing an address asks the core to clear that kind only', async () => {
    mocks.state.result = { ok: true, data: { ok: true, kind: 'portal', host: null, running: false } };
    await expect(clearPlatformAddressAction('portal')).resolves.toEqual({ ok: true, host: null, running: false });
    expect(mocks.state.calls).toEqual([{ procedure: 'platformAddresses.clear', input: { kind: 'portal' } }]);
  });

  it.each([
    ['BAD_REQUEST', "host_invalid: 'x' is not a public site name", 'host_invalid'],
    ['CONFLICT', "host_in_use: 'loja.exemplo.com' is the address of an app", 'host_in_use'],
    ['PRECONDITION_FAILED', 'image_missing: this release carries no auth image', 'image_missing'],
    ['PRECONDITION_FAILED', 'start_failed: the auth did not answer on 127.0.0.1:3001', 'start_failed'],
    ['PRECONDITION_FAILED', 'unavailable: this Play Online has no platform addresses', 'unavailable'],
    ['INTERNAL_SERVER_ERROR', 'fetch failed', 'unknown'],
  ])('AC-pdvb-37: a %s refusal "%s" becomes the code %s, and nothing is revalidated', async (code, message, expected) => {
    mocks.state.result = { ok: false, status: 400, errorMessage: message, code };
    await expect(setPlatformAddressAction('auth', 'auth.exemplo.com')).resolves.toEqual({
      ok: false,
      code: expected,
      detail: message,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('AC-pdvb-37: the state passes through when the core manages platform addresses', async () => {
    const state = {
      available: true,
      auth: { host: 'auth.exemplo.com', running: true, tls: true },
      portal: { host: null, running: false, tls: false },
      panelHost: null,
    };
    mocks.state.result = { ok: true, data: state };
    await expect(getPlatformAddressesAction()).resolves.toEqual(state);
    expect(mocks.state.calls).toEqual([{ procedure: 'platformAddresses.state', input: undefined }]);
  });

  it('AC-pdvb-37: an unreadable core or a non-owner session shows no card (available: false)', async () => {
    mocks.state.result = { ok: false, status: 503, errorMessage: 'core down' };
    await expect(getPlatformAddressesAction()).resolves.toEqual({ available: false });

    mocks.state.activeSession = null;
    mocks.state.calls = [];
    await expect(getPlatformAddressesAction()).resolves.toEqual({ available: false });
    expect(mocks.state.calls).toEqual([]);
  });

  it('AC-pdvb-37: changing or removing an address needs an owner session', async () => {
    mocks.state.activeSession = null;
    await expect(setPlatformAddressAction('auth', 'auth.exemplo.com')).rejects.toMatchObject({ path: '/login' });
    await expect(clearPlatformAddressAction('auth')).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.calls).toEqual([]);
  });
});

describe('PlatformAddressesCard (AC-pdvb-37)', () => {
  let card: typeof import('../../components/features/PlatformAddressesCard.js');

  beforeAll(async () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    card = await import('../../components/features/PlatformAddressesCard.js');
  });

  const render = (state: import('../../lib/platform-address-actions.js').PlatformAddressesState) =>
    renderToStaticMarkup(createElement(card.PlatformAddressesCard, { state }));

  it('AC-pdvb-37: an installation without platform addresses renders nothing', () => {
    expect(render({ available: false })).toBe('');
  });

  it('AC-pdvb-37: with no address chosen, neither the Auth nor the portal runs and each field shows the format', () => {
    const markup = render({
      available: true,
      auth: { host: null, running: false, tls: false },
      portal: { host: null, running: false, tls: false },
      panelHost: null,
    });
    expect(markup).toContain('settings.platformAddresses.auth.explain');
    expect(markup).toContain('settings.platformAddresses.portal.explain');
    expect(markup.match(/settings\.platformAddresses\.none/g)).toHaveLength(2);
    expect(markup.match(/settings\.platformAddresses\.formatHint/g)).toHaveLength(2);
    expect(markup).toContain('inputMode="url"');
    expect(markup).toContain('maxLength="253"');
    expect(markup).not.toContain('settings.platformAddresses.remove');
  });

  it('AC-pdvb-37: a chosen Auth address shows its host, its state and a remove action', () => {
    const markup = render({
      available: true,
      auth: { host: 'auth.exemplo.com', running: true, tls: false },
      portal: { host: null, running: false, tls: false },
      panelHost: null,
    });
    expect(markup).toContain('auth.exemplo.com');
    expect(markup).toContain('settings.platformAddresses.state.running');
    expect(markup).toContain('settings.platformAddresses.state.tlsPending');
    expect(markup).toContain('settings.platformAddresses.remove');
    // The removal confirms through the design-system dialog, closed until asked.
    expect(markup).toContain('data-open="false"');
    expect(markup).toContain('settings.platformAddresses.removeConsequence.auth');
  });

  it('every key the card reads exists in pt-BR and en', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const locale of ['pt-BR', 'en']) {
      const messages = JSON.parse(readFileSync(join(here, '../../i18n/messages', `${locale}.json`), 'utf8'));
      const section = messages.settings.platformAddresses;
      for (const key of card.PLATFORM_ADDRESSES_CARD_KEYS) {
        const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], section);
        expect(typeof value, `${locale} settings.platformAddresses.${key}`).toBe('string');
      }
      expect(typeof messages.common.cancel, `${locale} common.cancel`).toBe('string');
    }
  });
});
