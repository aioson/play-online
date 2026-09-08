import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// AC-cloud-04 (RULE-cloud-02) — o Catálogo cobra por app, não por plano: a
// lista completa elegível a VPS chega para qualquer conta com FREE/PAID e o
// direito por app por linha; o antigo estado (d) de AC-refound-09 (403 de
// catálogo) deixa de existir e vira estado por linha (`entitlement: missing`).
// Os demais estados de AC-refound-09 permanecem, e lista vazia nunca é erro.
//
// AC-cloud-01 / AC-cloud-02 (RULE-cloud-01, RULE-cloud-09) — o download viaja
// sob a identidade do dono (`ownerBearer` em `installWizard.prepare`,
// IF-cloud-01 simulado) e a recusa volta como um dos quatro estados tipados,
// nunca como falha genérica; o Bearer não aparece em nenhuma mensagem.
//
// Os testes dirigem a função real de consulta com o fetch stubado por status
// (IF-cloud-03 simulado), o card real via renderizador de produção do React e
// as actions reais com o core stubado — não uma cópia da lógica.

const PANEL_ROOT = join(__dirname, '..', '..');
const BASE_URL = 'https://aioson.test';
const OWNER_BEARER = 'header.payload-do-dono.assinatura';

const FREE_ROW = {
  slug: 'demo-app',
  name: 'Demo App',
  version: '1.2.0',
  vps_partial: true,
  vps_partial_notes: 'Sem envio de e-mail no VPS.',
};

const PAID_ROW = {
  slug: 'pro-app',
  name: 'Pro App',
  version: '3.0.0',
  pricing: 'paid',
  entitlement: 'missing',
  subscribe_url: 'https://aioson.com/apps/pro-app#subscribe',
};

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

// O card real renderiza com o dicionário pt-BR real — as asserções de copy do
// card provam a chave publicada, não uma tradução paralela do teste.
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

import {
  fetchMarketplaceCatalog,
  redactBearer,
  type MarketplaceCatalogEntry,
} from '../../lib/aioson-com-client.js';
import { resolveUpdateAvailability } from '../../lib/update-availability.js';
import { createWizardSession, prepareWizardSession } from '../../lib/wizard-actions.js';
import { CatalogAppCard } from '../../components/features/CatalogAppCard.js';

function respondWith(status: number, body: unknown) {
  return async () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

function messages(locale: 'pt-BR' | 'en'): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'),
  ) as Record<string, unknown>;
}

function lookup(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (typeof acc !== 'object' || acc === null) return undefined;
    return (acc as Record<string, unknown>)[key];
  }, source);
}

describe('catalog states (AC-cloud-04, remnants of AC-refound-09)', () => {
  it('(a) lists the full VPS-eligible catalog with pricing and per-row entitlement', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      BASE_URL,
      respondWith(200, { apps: [FREE_ROW, PAID_ROW] }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.apps).toEqual([
      {
        slug: 'demo-app',
        name: 'Demo App',
        version: '1.2.0',
        description: null,
        vpsPartial: true,
        vpsPartialNotes: 'Sem envio de e-mail no VPS.',
        requiresAuthEmbedded: false,
        pricing: 'free',
        entitlement: 'not_required',
        subscribeUrl: null,
      },
      {
        slug: 'pro-app',
        name: 'Pro App',
        version: '3.0.0',
        description: null,
        vpsPartial: false,
        vpsPartialNotes: null,
        requiresAuthEmbedded: false,
        pricing: 'paid',
        entitlement: 'missing',
        subscribeUrl: 'https://aioson.com/apps/pro-app#subscribe',
      },
    ]);
  });

  it('(b) reports an empty catalog only when nothing is published', async () => {
    const result = await fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, respondWith(200, []));

    expect(result).toEqual({ ok: true, apps: [] });
  });

  it('(c) maps 401 to unauthenticated, never to an empty catalog (BR-refound-09)', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      BASE_URL,
      respondWith(401, { error: 'invalid bearer' }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'unauthenticated' });
  });

  it('(d) AC-cloud-04: the old account-level forbidden state is now per row — a PAID app without a subscription still lists, marked missing', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      BASE_URL,
      respondWith(200, { apps: [PAID_ROW] }),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.apps[0]).toMatchObject({ pricing: 'paid', entitlement: 'missing' });
  });

  it('(d) RULE-cloud-02: a residual 403 maps to unavailable — forbidden is no longer a reason', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      BASE_URL,
      respondWith(403, { error: 'plan gate should not exist anymore' }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('(e) maps any other non-2xx status to unavailable', async () => {
    const result = await fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, respondWith(503, 'nope'));

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('(e) maps a network failure to unavailable', async () => {
    const result = await fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, async () => {
      throw new Error('ECONNREFUSED');
    });

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('(e) maps an unexpected payload shape to invalid_response', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      BASE_URL,
      respondWith(200, { unexpected: true }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'invalid_response' });
  });

  it('RULE-refound-07: sends the owner Bearer on the catalog route', async () => {
    const seen: Array<{ url: string; headers: Record<string, string> }> = [];

    await fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, async (input, init) => {
      seen.push({
        url: String(input),
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      return new Response(JSON.stringify([]), { status: 200 });
    });

    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('https://aioson.test/api/aioson-play/apps?targets=vps');
    expect(seen[0]!.headers.authorization).toBe(`Bearer ${OWNER_BEARER}`);
  });

  it('never echoes the Bearer in any failure message', async () => {
    const failures = await Promise.all([
      fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, respondWith(401, OWNER_BEARER)),
      fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, respondWith(403, OWNER_BEARER)),
      fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, respondWith(503, OWNER_BEARER)),
      fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, respondWith(200, { unexpected: true })),
      // QA-FINDING-09: esta era a asserção vazia. Ela montava a mensagem com o
      // Bearer e o trocava por 'x' ANTES de lançar, então o que chegava ao
      // produto já vinha limpo e o `not.toContain` passava sem exercitar nada.
      // Agora a exceção carrega o segredo de verdade — que é a única forma de
      // provar que `fetchMarketplaceCatalog` não o repassa.
      fetchMarketplaceCatalog(OWNER_BEARER, BASE_URL, async () => {
        throw new Error(`connect failed while sending ${OWNER_BEARER}`);
      }),
    ]);

    for (const failure of failures) {
      expect(failure.ok).toBe(false);
      expect(JSON.stringify(failure)).not.toContain(OWNER_BEARER);
    }
  });

  it('QA-FINDING-09: mantém o diagnóstico do erro de rede, sem o segredo', () => {
    // Redigir não pode virar apagar: o operador precisa do texto para saber se
    // foi DNS, timeout ou recusa de conexão.
    const redacted = redactBearer(
      `connect ECONNREFUSED while sending ${OWNER_BEARER}`,
      OWNER_BEARER,
    );
    expect(redacted).toContain('ECONNREFUSED');
    expect(redacted).not.toContain(OWNER_BEARER);
  });
});

// AC-cloud-04 — o estado por linha no card real: FREE e PAID `active`
// instalam; PAID sem direito troca "Instalar" por "Assine para instalar" com a
// saída externa da própria linha. Renderizado pelo renderizador de produção do
// React — nenhum demo paralelo.
describe('CatalogAppCard per-row entitlement (AC-cloud-04)', () => {
  const noopInstall = async () => ({ ok: true });

  function entry(overrides: Partial<MarketplaceCatalogEntry>): MarketplaceCatalogEntry {
    return {
      slug: 'demo-app',
      name: 'Demo App',
      version: '1.2.0',
      description: null,
      vpsPartial: false,
      vpsPartialNotes: null,
      requiresAuthEmbedded: false,
      pricing: 'free',
      entitlement: 'not_required',
      subscribeUrl: null,
      ...overrides,
    };
  }

  function render(app: MarketplaceCatalogEntry): string {
    return renderToStaticMarkup(
      createElement(CatalogAppCard, { app, installAction: noopInstall }),
    );
  }

  it('a FREE app offers Instalar with the FREE badge — no subscription involved', () => {
    const html = render(entry({}));

    expect(html).toContain('Grátis');
    expect(html).toContain('>Instalar<');
    expect(html).not.toContain('Assine para instalar');
  });

  it('a PAID app with an active subscription installs and names its per-row entitlement', () => {
    const html = render(entry({ pricing: 'paid', entitlement: 'active' }));

    expect(html).toContain('Pago');
    expect(html).toContain('Assinatura deste app ativa');
    expect(html).toContain('>Instalar<');
    expect(html).not.toContain('Assine para instalar');
  });

  it('a PAID app without a subscription shows Assine para instalar instead of Instalar, linking out', () => {
    const html = render(
      entry({
        pricing: 'paid',
        entitlement: 'missing',
        subscribeUrl: 'https://aioson.com/apps/demo-app#subscribe',
      }),
    );

    expect(html).toContain('Assine para instalar');
    expect(html).toContain('href="https://aioson.com/apps/demo-app#subscribe"');
    expect(html).toContain('target="_blank"');
    expect(html).not.toContain('>Instalar<');
  });

  it('a PAID app with an expired subscription also routes to subscribing, never to install', () => {
    const html = render(entry({ pricing: 'paid', entitlement: 'expired' }));

    expect(html).toContain('Assinatura deste app vencida');
    expect(html).toContain('Assine para instalar');
    expect(html).not.toContain('>Instalar<');
  });
});

// AC-cloud-01 / AC-cloud-02 — as actions reais contra IF-cloud-01 e
// IF-cloud-02 simulados: o Bearer viaja em `prepare`, a recusa tipada vira um
// dos quatro estados e o `pricing` da linha viaja em `create`.
describe('wizard actions under the owner identity (AC-cloud-01, AC-cloud-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.sessionId = 'sess-owner';
    mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
    mocks.state.mutationResult = { ok: true, data: {} };
    mocks.state.mutations = [];
  });

  const PREPARED = {
    ok: true,
    checksum: 'a'.repeat(64),
    envFields: [],
    envSections: [],
    vpsPartial: false,
    vpsPartialNotes: null,
    requiresAuthEmbedded: false,
  };

  it('AC-cloud-01 (RULE-cloud-01): prepare sends the owner Bearer and returns the prepared form', async () => {
    mocks.state.mutationResult = { ok: true, data: PREPARED };

    const result = await prepareWizardSession('sess-1');

    expect(mocks.state.mutations).toEqual([
      {
        procedure: 'installWizard.prepare',
        input: { sessionId: 'sess-1', ownerBearer: OWNER_BEARER },
      },
    ]);
    expect(result.ok).toBe(true);
    expect(result.data?.checksum).toBe('a'.repeat(64));
    expect(result.entitlement).toBeUndefined();
  });

  it('AC-cloud-02 (RULE-cloud-09): each typed refusal becomes its own state, never a generic failure', async () => {
    const cases = [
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

    const seen: string[] = [];
    for (const { denial, state } of cases) {
      mocks.state.mutationResult = {
        ok: true,
        data: { ok: false, message: `download refused (${denial.reason})`, ...denial },
      };
      const result = await prepareWizardSession('sess-1');
      expect(result.ok).toBe(false);
      expect(result.entitlement).toBe(state);
      seen.push(result.entitlement!);
    }

    // Os quatro estados são mutuamente distintos.
    expect(new Set(seen).size).toBe(4);
  });

  it('RULE-cloud-01: a refused owner identity never reaches the core — no download is attempted', async () => {
    mocks.state.bearer = { ok: false, reason: 'expired' };

    const result = await prepareWizardSession('sess-1');

    expect(result).toEqual({
      ok: false,
      entitlement: 'identity_rejected',
      errorMessage: 'owner bearer expired',
    });
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });

  it('checksum_mismatch keeps the existing generic failure path — no entitlement state', async () => {
    mocks.state.mutationResult = {
      ok: true,
      data: { ok: false, reason: 'checksum_mismatch', message: 'checksum mismatch' },
    };

    const result = await prepareWizardSession('sess-1');

    expect(result.ok).toBe(false);
    expect(result.entitlement).toBeUndefined();
    expect(result.errorMessage).toBe('checksum mismatch');
  });

  it('never echoes the Bearer in a prepare failure message', async () => {
    mocks.state.mutationResult = {
      ok: true,
      data: {
        ok: false,
        reason: 'unavailable',
        message: `fetch failed while sending ${OWNER_BEARER}`,
      },
    };

    const result = await prepareWizardSession('sess-1');

    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(OWNER_BEARER);
    expect(result.errorMessage).toContain('fetch failed');
  });

  it('AC-cloud-04 (IF-cloud-02): create forwards the catalog pricing to the session', async () => {
    mocks.state.mutationResult = { ok: true, data: { sessionId: 'sess-1', step: 'url' } };

    await createWizardSession('pro-app', '3.0.0', false, 'paid');

    expect(mocks.state.mutations.at(-1)).toMatchObject({
      procedure: 'installWizard.create',
      input: { appSlug: 'pro-app', pricing: 'paid' },
    });
  });

  it('IF-cloud-02: create without a known pricing omits the field instead of guessing', async () => {
    mocks.state.mutationResult = { ok: true, data: { sessionId: 'sess-1', step: 'url' } };

    await createWizardSession('demo-app', '1.2.0', false);

    const input = mocks.state.mutations.at(-1)!.input as Record<string, unknown>;
    expect('pricing' in input).toBe(false);
  });
});

describe('update availability (RULE-refound-08)', () => {
  it('offers the update when the published version is known and differs', () => {
    expect(resolveUpdateAvailability('1.0.0', { consulted: true, version: '1.2.0' })).toEqual({
      state: 'update_available',
      installedVersion: '1.0.0',
      targetVersion: '1.2.0',
    });
  });

  it('reports up_to_date when the installed version is the published one', () => {
    expect(resolveUpdateAvailability('1.2.0', { consulted: true, version: '1.2.0' })).toEqual({
      state: 'up_to_date',
      version: '1.2.0',
    });
  });

  it('BR-refound-11: reports target_unknown when the catalog could not be read', () => {
    expect(resolveUpdateAvailability('1.0.0', { consulted: false })).toEqual({
      state: 'target_unknown',
      cause: 'lookup_failed',
    });
  });

  it('BR-refound-11: separates "not in this catalog" from "could not read it"', () => {
    expect(resolveUpdateAvailability('1.0.0', { consulted: true, version: null })).toEqual({
      state: 'target_unknown',
      cause: 'not_listed',
    });
  });

  it('RULE-refound-08: no target_unknown outcome carries a target version to offer', () => {
    const unknowns = [
      resolveUpdateAvailability('1.0.0', { consulted: false }),
      resolveUpdateAvailability('1.0.0', { consulted: true, version: null }),
      resolveUpdateAvailability('1.0.0', { consulted: true, version: '' }),
    ];

    for (const outcome of unknowns) {
      expect(outcome.state).toBe('target_unknown');
      expect(outcome).not.toHaveProperty('targetVersion');
      expect(outcome).not.toHaveProperty('version');
    }
  });
});

describe('catalog state copy', () => {
  it('AC-cloud-04: names the pricing badges, the per-row entitlement and the subscribe exit in both locales', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);

      expect(lookup(dict, 'catalog.badges.free')).toBeTruthy();
      expect(lookup(dict, 'catalog.badges.paid')).toBeTruthy();
      expect(lookup(dict, 'catalog.subscribeToInstall')).toBeTruthy();
      expect(lookup(dict, 'catalog.entitlement.active')).toBeTruthy();
      expect(lookup(dict, 'catalog.entitlement.missing')).toBeTruthy();
      expect(lookup(dict, 'catalog.entitlement.expired')).toBeTruthy();
    }
  });

  it('RULE-cloud-02: the account-level forbidden state is gone from both locales', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(lookup(messages(locale), 'catalog.forbidden')).toBeUndefined();
    }
  });

  it('AC-refound-09 remnants: the surviving page states stay named and textually distinct', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);

      // (c) identidade não aceita — tem saída de reautenticação.
      expect(lookup(dict, 'catalog.unauthenticated.title')).toBeTruthy();
      expect(lookup(dict, 'catalog.unauthenticated.body')).toBeTruthy();
      expect(lookup(dict, 'catalog.unauthenticated.cta')).toBeTruthy();

      // (e) indisponível e (b) vazio seguem existindo e distintos.
      expect(lookup(dict, 'catalog.unavailable.title')).toBeTruthy();
      expect(lookup(dict, 'catalog.empty.title')).toBeTruthy();

      // Card de atualização: as duas causas de alvo indeterminado.
      expect(lookup(dict, 'apps.update.unknownTarget.lookupFailed')).toBeTruthy();
      expect(lookup(dict, 'apps.update.unknownTarget.notListed')).toBeTruthy();

      const titles = [
        lookup(dict, 'catalog.unauthenticated.title'),
        lookup(dict, 'catalog.unavailable.title'),
        lookup(dict, 'catalog.empty.title'),
      ];
      expect(new Set(titles).size).toBe(titles.length);
    }
  });

  it('AC-cloud-02: names the four entitlement states with their exits, textually distinct, plus the expired update note', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);

      for (const state of ['noSubscription', 'identityRejected', 'unavailable', 'expired']) {
        expect(lookup(dict, `wizard.entitlement.${state}.title`)).toBeTruthy();
        expect(lookup(dict, `wizard.entitlement.${state}.body`)).toBeTruthy();
        expect(lookup(dict, `wizard.entitlement.${state}.cta`)).toBeTruthy();
      }

      const titles = [
        lookup(dict, 'wizard.entitlement.noSubscription.title'),
        lookup(dict, 'wizard.entitlement.identityRejected.title'),
        lookup(dict, 'wizard.entitlement.unavailable.title'),
        lookup(dict, 'wizard.entitlement.expired.title'),
      ];
      expect(new Set(titles).size).toBe(titles.length);

      // Atualização com assinatura vencida: estado próprio, sem "Atualizar".
      expect(lookup(dict, 'apps.update.subscriptionExpired')).toBeTruthy();
    }
  });

  it('RULE-cloud-02: the catalog page no longer carries a forbidden branch', () => {
    const page = readFileSync(
      join(PANEL_ROOT, 'app', '(panel)', 'install', 'page.tsx'),
      'utf8',
    );

    expect(page).not.toContain('forbidden');
    expect(page).toContain('CatalogAppCard');
  });
});
