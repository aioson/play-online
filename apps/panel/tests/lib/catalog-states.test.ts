import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { fetchMarketplaceCatalog, redactBearer } from '../../lib/aioson-com-client.js';
import { resolveUpdateAvailability } from '../../lib/update-availability.js';

// AC-refound-09 — os cinco estados do Catálogo são textualmente distintos e
// mutuamente inambíguos, e a lista vazia nunca é consequência de erro
// (RULE-refound-07). O card de atualização nunca oferece uma ação cuja
// versão-alvo o painel não sabe nomear (RULE-refound-08 / BR-refound-11).
//
// Os testes dirigem a função real de consulta com o fetch stubado por status,
// como o contrato de integração descreve — não uma cópia da lógica.

const PANEL_ROOT = join(__dirname, '..', '..');
const BASE_URL = 'https://aioson.test';
const OWNER_BEARER = 'header.payload-do-dono.assinatura';

const CATALOG_ROW = {
  slug: 'demo-app',
  name: 'Demo App',
  version: '1.2.0',
  vps_partial: true,
  vps_partial_notes: 'Sem envio de e-mail no VPS.',
};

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

describe('catalog states (AC-refound-09)', () => {
  it('(a) lists the eligible apps the subscription covers', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      BASE_URL,
      respondWith(200, { apps: [CATALOG_ROW] }),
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
      },
    ]);
  });

  it('(b) reports an empty catalog only when the owner is entitled and nothing is published', async () => {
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

  it('(d) maps 403 to forbidden, distinct from unauthenticated (BR-refound-10)', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      BASE_URL,
      respondWith(403, { error: 'plan does not include the catalog' }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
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

  it('RULE-refound-07: sends the owner Bearer on the subscription-bound route', async () => {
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
  it('AC-refound-09: names every new state in both locales', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);

      // (c) identidade não aceita — tem saída de reautenticação.
      expect(lookup(dict, 'catalog.unauthenticated.title')).toBeTruthy();
      expect(lookup(dict, 'catalog.unauthenticated.body')).toBeTruthy();
      expect(lookup(dict, 'catalog.unauthenticated.cta')).toBeTruthy();

      // (d) assinatura sem direito — sem saída de reautenticação.
      expect(lookup(dict, 'catalog.forbidden.title')).toBeTruthy();
      expect(lookup(dict, 'catalog.forbidden.body')).toBeTruthy();
      expect(lookup(dict, 'catalog.forbidden.repositoryCta')).toBeTruthy();
      expect(lookup(dict, 'catalog.forbidden.cta')).toBeUndefined();

      // (e) indisponível e (b) vazio seguem existindo e distintos.
      expect(lookup(dict, 'catalog.unavailable.title')).toBeTruthy();
      expect(lookup(dict, 'catalog.empty.title')).toBeTruthy();

      // Card de atualização: as duas causas de alvo indeterminado.
      expect(lookup(dict, 'apps.update.unknownTarget.lookupFailed')).toBeTruthy();
      expect(lookup(dict, 'apps.update.unknownTarget.notListed')).toBeTruthy();
    }
  });

  it('AC-refound-09: keeps the five states textually distinct in every locale', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);
      const titles = [
        lookup(dict, 'catalog.unauthenticated.title'),
        lookup(dict, 'catalog.forbidden.title'),
        lookup(dict, 'catalog.unavailable.title'),
        lookup(dict, 'catalog.empty.title'),
      ];

      expect(new Set(titles).size).toBe(titles.length);
    }
  });

  it('BR-refound-10: the forbidden state offers the Repository channel, never a login', () => {
    const page = readFileSync(
      join(PANEL_ROOT, 'app', '(panel)', 'install', 'page.tsx'),
      'utf8',
    );
    const forbiddenBranch = page.slice(
      page.indexOf("catalog.reason === 'forbidden'"),
      page.indexOf("!catalog.ok ? ("),
    );

    expect(forbiddenBranch).toContain('forbidden.repositoryCta');
    expect(forbiddenBranch).toContain('PUBLISH_CHANNELS.repository');
    expect(forbiddenBranch).not.toContain('/login');
  });
});
