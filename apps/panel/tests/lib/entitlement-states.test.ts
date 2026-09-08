import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// AC-cloud-02 (RULE-cloud-09) — os quatro estados textualmente distintos da
// recusa de direito, NAS DUAS actions que baixam build: a instalação
// (`prepareWizardSession`) e a atualização (`updateAppAction`). Nenhum estado
// aparece como falha genérica, nenhum como catálogo vazio, e o Bearer do dono
// não vaza em mensagem nenhuma (AC-cloud-01, RULE-cloud-01).
//
// Também aqui: `subscription_expired` em `update-availability` (o card do
// detalhe não oferece "Atualizar" nem "Reinstalar" com o direito vencido ou
// cancelado) e a paridade de chaves pt-BR/en dos dicionários que nomeiam os
// estados. As actions são as reais com o core stubado; o card é o componente
// real no renderizador de produção do React.

const OWNER_BEARER = 'header.payload-do-dono.assinatura';
const PANEL_ROOT = join(__dirname, '..', '..');

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    bearer:
      | { ok: true; bearer: string; ownerUserId: string }
      | { ok: false; reason: 'no_session' | 'expired' | 'misconfigured' };
    mutationResult: { ok: true; data: unknown } | { ok: false; errorMessage: string };
    mutations: Array<{ procedure: string; input: unknown }>;
  } = {
    sessionId: 'sess-owner',
    bearer: { ok: true, bearer: 'header.payload-do-dono.assinatura', ownerUserId: 'usr_owner' },
    mutationResult: { ok: true, data: {} },
    mutations: [],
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
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      return state.mutationResult;
    }),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => ({
    ...(mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {}),
    save: async () => {},
  })),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      if (sessionId !== mocks.state.sessionId) return null;
      return { ownerUserId: 'usr_owner' };
    }
  },
}));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: vi.fn(async () => mocks.state.bearer),
  aiosonComBaseUrl: () => 'https://aioson.test',
}));

// O card real renderiza com o dicionário pt-BR real — as asserções de copy
// provam a chave publicada, não uma tradução paralela do teste.
vi.mock('next-intl', async () => {
  const { readFileSync: read } = await import('node:fs');
  const { join: joinPath } = await import('node:path');
  const dict = JSON.parse(
    read(joinPath(__dirname, '..', '..', 'i18n', 'messages', 'pt-BR.json'), 'utf8'),
  ) as Record<string, unknown>;
  const resolve = (path: string): unknown =>
    path.split('.').reduce<unknown>((acc, key) => {
      if (typeof acc !== 'object' || acc === null) return undefined;
      return (acc as Record<string, unknown>)[key];
    }, dict);
  return {
    useTranslations: (namespace?: string) => (key: string) => {
      const value = resolve(namespace ? `${namespace}.${key}` : key);
      return typeof value === 'string' ? value : key;
    },
  };
});

import { updateAppAction } from '../../lib/app-actions.js';
import { prepareWizardSession } from '../../lib/wizard-actions.js';
import { resolveUpdateAvailability } from '../../lib/update-availability.js';
import { UpdateAppButton } from '../../components/features/UpdateAppButton.js';

// Os quatro estados de AC-cloud-02, na razão tipada que o core devolve
// (IF-cloud-01) e no estado que o painel nomeia.
const DENIAL_CASES = [
  {
    denial: { reason: 'entitlement_required', code: 'app_subscription_required' },
    state: 'no_subscription',
  },
  {
    denial: { reason: 'entitlement_required', code: 'app_subscription_expired' },
    state: 'subscription_expired',
  },
  { denial: { reason: 'unauthenticated' }, state: 'identity_rejected' },
  { denial: { reason: 'unavailable' }, state: 'aioson_unavailable' },
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.sessionId = 'sess-owner';
  mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
  mocks.state.mutationResult = { ok: true, data: {} };
  mocks.state.mutations = [];
});

describe('AC-cloud-02: the four entitlement states in BOTH download actions', () => {
  it('install (prepareWizardSession): each typed refusal becomes its own state, all four distinct', async () => {
    const seen: string[] = [];
    for (const { denial, state } of DENIAL_CASES) {
      mocks.state.mutationResult = {
        ok: true,
        data: { ok: false, message: `download refused (${denial.reason})`, ...denial },
      };

      const result = await prepareWizardSession('sess-1');

      expect(result.ok).toBe(false);
      expect(result.entitlement).toBe(state);
      seen.push(result.entitlement!);
    }
    expect(new Set(seen).size).toBe(4);
  });

  it('update (updateAppAction): each typed refusal becomes its own state, all four distinct', async () => {
    const seen: string[] = [];
    for (const { denial, state } of DENIAL_CASES) {
      mocks.state.mutationResult = {
        ok: true,
        data: { ok: false, message: `download refused (${denial.reason})`, ...denial },
      };

      const result = await updateAppAction('demo-app', '1.3.0');

      expect(result.ok).toBe(false);
      expect(result.entitlement).toBe(state);
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
      seen.push(result.entitlement!);
    }
    expect(new Set(seen).size).toBe(4);
  });

  it('AC-cloud-01 (RULE-cloud-01): both actions send the owner Bearer with the download request', async () => {
    mocks.state.mutationResult = { ok: true, data: { ok: true, slug: 'demo-app' } };

    await updateAppAction('demo-app', '1.3.0');
    await prepareWizardSession('sess-1').catch(() => undefined);

    const [update, prepare] = mocks.state.mutations;
    expect(update).toMatchObject({
      procedure: 'apps.updateFromMarketplace',
      input: { slug: 'demo-app', version: '1.3.0', ownerBearer: OWNER_BEARER },
    });
    expect(prepare).toMatchObject({
      procedure: 'installWizard.prepare',
      input: { sessionId: 'sess-1', ownerBearer: OWNER_BEARER },
    });
  });

  it('never echoes the Bearer in any denial message of either action', async () => {
    for (const { denial } of DENIAL_CASES) {
      mocks.state.mutationResult = {
        ok: true,
        data: { ok: false, message: `refused while sending ${OWNER_BEARER}`, ...denial },
      };

      const fromUpdate = await updateAppAction('demo-app', '1.3.0');
      const fromPrepare = await prepareWizardSession('sess-1');

      expect(JSON.stringify(fromUpdate)).not.toContain(OWNER_BEARER);
      expect(JSON.stringify(fromPrepare)).not.toContain(OWNER_BEARER);
    }
  });

  it('a refused owner identity maps to identity_rejected in both actions without touching the core', async () => {
    mocks.state.bearer = { ok: false, reason: 'expired' };

    const fromUpdate = await updateAppAction('demo-app', '1.3.0');
    const fromPrepare = await prepareWizardSession('sess-1');

    expect(fromUpdate).toMatchObject({ ok: false, entitlement: 'identity_rejected' });
    expect(fromPrepare).toMatchObject({ ok: false, entitlement: 'identity_rejected' });
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });
});

describe('subscription_expired in update-availability (AC-cloud-02)', () => {
  const listed = { consulted: true, version: '2.0.0' } as const;

  it('an expired entitlement on a PAID app removes the whole offer', () => {
    expect(resolveUpdateAvailability('1.0.0', listed, 'expired')).toEqual({
      state: 'subscription_expired',
    });
  });

  it('BR-cloud-05: a cancelled subscription (missing) is the same no-offer state', () => {
    expect(resolveUpdateAvailability('1.0.0', listed, 'missing')).toEqual({
      state: 'subscription_expired',
    });
  });

  it('an active entitlement keeps the normal offer', () => {
    expect(resolveUpdateAvailability('1.0.0', listed, 'active')).toEqual({
      state: 'update_available',
      installedVersion: '1.0.0',
      targetVersion: '2.0.0',
    });
  });

  it('a FREE app (not_required) never enters the expired state', () => {
    expect(resolveUpdateAvailability('2.0.0', listed, 'not_required')).toEqual({
      state: 'up_to_date',
      version: '2.0.0',
    });
  });

  it('an unreadable catalog stays lookup_failed — expiry is only known from a real row', () => {
    expect(resolveUpdateAvailability('1.0.0', { consulted: false })).toEqual({
      state: 'target_unknown',
      cause: 'lookup_failed',
    });
  });

  it('the real card shows "assinatura vencida" with no Atualizar and no Reinstalar', () => {
    const html = renderToStaticMarkup(
      createElement(UpdateAppButton, {
        slug: 'pro-app',
        availability: { state: 'subscription_expired' },
      }),
    );

    expect(html).toContain('data-entitlement="subscription_expired"');
    expect(html).toContain('Assinatura deste app vencida');
    expect(html).not.toContain('>Atualizar<');
    expect(html).not.toContain('Reinstalar');
  });

  it('the same card still offers Atualizar when the entitlement is fine', () => {
    const html = renderToStaticMarkup(
      createElement(UpdateAppButton, {
        slug: 'pro-app',
        availability: {
          state: 'update_available',
          installedVersion: '1.0.0',
          targetVersion: '2.0.0',
        },
      }),
    );

    expect(html).toContain('>Atualizar<');
  });
});

describe('locale key parity for the entitlement copy (AC-cloud-02)', () => {
  function keyPaths(node: unknown, prefix = ''): string[] {
    if (typeof node !== 'object' || node === null) return [prefix];
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
      keyPaths(value, prefix ? `${prefix}.${key}` : key),
    );
  }

  function subtree(locale: 'pt-BR' | 'en', path: string): unknown {
    const dict = JSON.parse(
      readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'),
    ) as Record<string, unknown>;
    return path.split('.').reduce<unknown>((acc, key) => {
      if (typeof acc !== 'object' || acc === null) return undefined;
      return (acc as Record<string, unknown>)[key];
    }, dict);
  }

  it.each(['wizard.entitlement', 'apps.update'])(
    'pt-BR and en declare the exact same keys under %s',
    (path) => {
      const ptKeys = keyPaths(subtree('pt-BR', path)).sort();
      const enKeys = keyPaths(subtree('en', path)).sort();

      expect(ptKeys.length).toBeGreaterThan(0);
      expect(enKeys).toEqual(ptKeys);
    },
  );

  it('the four wizard states plus the expired update note exist in both locales, textually distinct', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const entitlement = subtree(locale, 'wizard.entitlement') as Record<
        string,
        { title: string; body: string; cta: string }
      >;

      const states = ['noSubscription', 'identityRejected', 'unavailable', 'expired'] as const;
      for (const state of states) {
        expect(entitlement[state]?.title).toBeTruthy();
        expect(entitlement[state]?.body).toBeTruthy();
        expect(entitlement[state]?.cta).toBeTruthy();
      }
      expect(new Set(states.map((s) => entitlement[s]!.title)).size).toBe(states.length);

      expect(subtree(locale, 'apps.update.subscriptionExpired')).toBeTruthy();
    }
  });
});
