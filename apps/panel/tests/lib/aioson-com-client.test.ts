import { describe, expect, it } from 'vitest';
import {
  HttpAiosonComClient,
  fetchMarketplaceCatalog,
  parseBearerPayload,
  requestAiGatewayProof,
  type FetchLike,
  type BearerPayload,
} from '../../lib/aioson-com-client.js';

// Helper: build a JWT-shaped string with a base64url payload (no real
// signature — architect Phase 3 says we don't validate signatures).
function makeBearer(payload: BearerPayload): string {
  const header = Buffer.from('{"alg":"HS256","typ":"JWT"}', 'utf8').toString(
    'base64url',
  );
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${header}.${body}.signature-stub`;
}

const VALID_PAYLOAD: BearerPayload = {
  exp: 9_999_999_999,
  user_id: 'usr_owner',
  email: 'owner@example.com',
  iat: 1_000_000_000,
};

interface MockOptions {
  status?: number;
  body?: unknown;
  throwOnRequest?: unknown;
  blockUntilAbort?: boolean;
}

function makeFetch(opts: MockOptions): FetchLike {
  return async (_input, init) => {
    if (opts.throwOnRequest !== undefined) throw opts.throwOnRequest;
    if (opts.blockUntilAbort) {
      await new Promise<void>((_, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        signal.addEventListener(
          'abort',
          () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          },
          { once: true },
        );
      });
    }
    const status = opts.status ?? 200;
    const body =
      typeof opts.body === 'string'
        ? opts.body
        : opts.body !== undefined
          ? JSON.stringify(opts.body)
          : '';
    return new Response(body, {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

// --- parseBearerPayload ---------------------------------------------------

describe('parseBearerPayload', () => {
  it('parses a valid JWT payload', () => {
    expect(parseBearerPayload(makeBearer(VALID_PAYLOAD))).toEqual(VALID_PAYLOAD);
  });
  it('returns null for non-JWT strings', () => {
    expect(parseBearerPayload('not.a.jwt')).toBeNull();
    expect(parseBearerPayload('xyz')).toBeNull();
    expect(parseBearerPayload('a.b')).toBeNull();
  });
  it('returns null when required fields are missing', () => {
    const incomplete = Buffer.from(
      JSON.stringify({ exp: 1, user_id: 'x' }),
      'utf8',
    ).toString('base64url');
    expect(parseBearerPayload(`h.${incomplete}.s`)).toBeNull();
  });
  it('returns null when payload is not a JSON object', () => {
    const malformed = Buffer.from('"just a string"', 'utf8').toString(
      'base64url',
    );
    expect(parseBearerPayload(`h.${malformed}.s`)).toBeNull();
  });
});

// --- HttpAiosonComClient — happy ------------------------------------------

describe('HttpAiosonComClient — happy path', () => {
  it('exchanges credentials and returns the parsed payload', async () => {
    const bearer = makeBearer(VALID_PAYLOAD);
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 200, body: { bearer } }),
    });
    const result = await client.exchangeCredentials(
      'owner@example.com',
      'secret123',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bearer).toBe(bearer);
    expect(result.payload).toEqual(VALID_PAYLOAD);
    expect(client.health()).toEqual({
      isOpen: false,
      failures: 0,
      openedAtMs: null,
    });
  });
});

// --- 4xx vs 5xx + breaker semantics ---------------------------------------

describe('HttpAiosonComClient — 4xx (no breaker impact)', () => {
  it('401 → invalid_credentials WITHOUT incrementing failures', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 401, body: { error: 'bad creds' } }),
      openThreshold: 3,
    });
    for (let i = 0; i < 5; i++) {
      const r = await client.exchangeCredentials('a', 'b');
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe('invalid_credentials');
    }
    expect(client.health().isOpen).toBe(false);
    expect(client.health().failures).toBe(0);
  });
});

describe('HttpAiosonComClient — circuit breaker (5xx + network)', () => {
  it('5xx counts toward the breaker; opens after 3 in a row', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 503, body: 'down' }),
      openThreshold: 3,
    });
    for (let i = 0; i < 3; i++) {
      const r = await client.exchangeCredentials('a', 'b');
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe('aioson_com_unavailable');
    }
    expect(client.health().isOpen).toBe(true);
    expect(client.health().failures).toBe(3);
  });

  it('once open, subsequent calls short-circuit without hitting fetch', async () => {
    let calls = 0;
    const fetchSpy: FetchLike = async (_input, init) => {
      calls++;
      return new Response('down', { status: 503 });
    };
    const client = new HttpAiosonComClient({
      fetch: fetchSpy,
      openThreshold: 3,
      now: () => 1_000_000,
      openDurationMs: 60_000,
    });
    // Trip the breaker.
    for (let i = 0; i < 3; i++) await client.exchangeCredentials('a', 'b');
    expect(calls).toBe(3);
    // Next call inside the open window should NOT hit fetch.
    const r = await client.exchangeCredentials('a', 'b');
    expect(calls).toBe(3);
    if (r.ok) throw new Error('expected fail');
    expect(r.reason).toBe('aioson_com_unavailable');
    expect(r.errorMessage).toMatch(/circuit breaker/);
  });

  it('half-open: after openDurationMs, one trial is allowed; success closes the breaker', async () => {
    let nowMs = 1_000_000;
    let nextStatus = 503;
    let nextBody: unknown = 'down';
    const client = new HttpAiosonComClient({
      fetch: async () =>
        new Response(
          typeof nextBody === 'string' ? nextBody : JSON.stringify(nextBody),
          { status: nextStatus, headers: { 'content-type': 'application/json' } },
        ),
      openThreshold: 3,
      openDurationMs: 60_000,
      now: () => nowMs,
    });
    // Trip the breaker.
    for (let i = 0; i < 3; i++) await client.exchangeCredentials('a', 'b');
    expect(client.health().isOpen).toBe(true);

    // Half-open: jump 61s ahead and respond 200 — breaker should close.
    nowMs += 61_000;
    nextStatus = 200;
    nextBody = { bearer: makeBearer(VALID_PAYLOAD) };
    const trial = await client.exchangeCredentials('a', 'b');
    expect(trial.ok).toBe(true);
    expect(client.health()).toEqual({
      isOpen: false,
      failures: 0,
      openedAtMs: null,
    });
  });

  it('half-open: failed trial re-opens the breaker (openedAtMs updates)', async () => {
    let nowMs = 1_000_000;
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 503, body: 'down' }),
      openThreshold: 3,
      openDurationMs: 60_000,
      now: () => nowMs,
    });
    for (let i = 0; i < 3; i++) await client.exchangeCredentials('a', 'b');
    const firstOpenedAt = client.health().openedAtMs;
    expect(firstOpenedAt).toBe(nowMs);

    nowMs += 61_000;
    const trial = await client.exchangeCredentials('a', 'b');
    expect(trial.ok).toBe(false);
    expect(client.health().isOpen).toBe(true);
    expect(client.health().openedAtMs).toBe(nowMs);
  });

  it('network throw → aioson_com_unavailable + counts toward breaker', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ throwOnRequest: new Error('ECONNREFUSED') }),
      openThreshold: 3,
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('aioson_com_unavailable');
    expect(r.errorMessage).toMatch(/network/);
    expect(client.health().failures).toBe(1);
  });

  it('timeout (AbortError) → aioson_com_unavailable + counts toward breaker', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ blockUntilAbort: true }),
      timeoutMs: 30,
      openThreshold: 3,
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('aioson_com_unavailable');
    expect(r.errorMessage).toMatch(/timeout/);
    expect(client.health().failures).toBe(1);
  });
});

describe('HttpAiosonComClient — malformed responses', () => {
  it('200 without bearer field → unknown + counts toward breaker', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 200, body: { foo: 'bar' } }),
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('unknown');
    expect(r.errorMessage).toMatch(/missing bearer/);
    expect(client.health().failures).toBe(1);
  });

  it('200 with unparseable bearer → unknown', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 200, body: { bearer: 'not-a-jwt' } }),
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('unknown');
    expect(r.errorMessage).toMatch(/unparseable/);
  });
});

// AC-refound-02 — canal Catálogo: a lista de apps `targets: vps` alimenta a
// entrada "Instalar do Catálogo". Marketplace fora do ar precisa aparecer
// como erro explícito, nunca como catálogo vazio (que o operador leria como
// "nenhum app publicado").
//
// AC-refound-09 / RULE-refound-07 — a consulta viaja sob a identidade do dono
// e distingue identidade recusada (401) de indisponibilidade.
//
// AC-cloud-04 / RULE-cloud-02 — a listagem não tem gate por plano: cada linha
// carrega `pricing` FREE/PAID, o direito por app (`entitlement`) e a saída
// para assinar (`subscribe_url`); o 403 de catálogo deixou de ser um estado.
describe('fetchMarketplaceCatalog', () => {
  const OWNER_BEARER = 'header.payload-do-dono.assinatura';
  const CATALOG_ROW = {
    slug: 'demo-app',
    name: 'Demo App',
    version: '1.2.0',
    description: 'App de demonstração',
    vps_partial: true,
    vps_partial_notes: 'Sem envio de e-mail no VPS.',
    requires_auth_embedded: true,
    pricing: 'paid',
    entitlement: 'active',
    subscribe_url: 'https://aioson.com/apps/demo-app#subscribe',
  };

  it('requests targets=vps under the owner identity and normalizes the published rows', async () => {
    const seen: Array<{ url: string; auth: string | undefined }> = [];
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test/',
      async (input, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        seen.push({ url: String(input), auth: headers.authorization });
        return new Response(JSON.stringify({ apps: [CATALOG_ROW] }), { status: 200 });
      },
    );

    expect(seen).toEqual([
      {
        url: 'https://aioson.test/api/aioson-play/apps?targets=vps',
        auth: `Bearer ${OWNER_BEARER}`,
      },
    ]);
    expect(result).toEqual({
      ok: true,
      apps: [
        {
          slug: 'demo-app',
          name: 'Demo App',
          version: '1.2.0',
          description: 'App de demonstração',
          vpsPartial: true,
          vpsPartialNotes: 'Sem envio de e-mail no VPS.',
          requiresAuthEmbedded: true,
          pricing: 'paid',
          entitlement: 'active',
          subscribeUrl: 'https://aioson.com/apps/demo-app#subscribe',
        },
      ],
    });
  });

  it('accepts a bare array payload and defaults the optional compatibility flags', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () => new Response(JSON.stringify([{ slug: 'plain', version: '0.1.0' }]), { status: 200 }),
    );

    expect(result).toEqual({
      ok: true,
      apps: [
        {
          slug: 'plain',
          name: 'plain',
          version: '0.1.0',
          description: null,
          vpsPartial: false,
          vpsPartialNotes: null,
          requiresAuthEmbedded: false,
          // AC-cloud-04: linha publicada antes da cobrança por app lê como
          // FREE sem exigência de direito — nada muda para quem já instalava.
          pricing: 'free',
          entitlement: 'not_required',
          subscribeUrl: null,
        },
      ],
    });
  });

  it('AC-cloud-04: a PAID row without a declared entitlement reads as missing, never installable', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () =>
        new Response(
          JSON.stringify([{ slug: 'pro-app', version: '2.0.0', pricing: 'paid', entitlement: 'garbled' }]),
          { status: 200 },
        ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.apps[0]).toMatchObject({ pricing: 'paid', entitlement: 'missing' });
  });

  it('reports an HTTP failure as unavailable instead of an empty catalog', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () => new Response('nope', { status: 503 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('BR-refound-09: reports a refused identity (401) as unauthenticated', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () => new Response(JSON.stringify({ error: 'invalid bearer' }), { status: 401 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'unauthenticated' });
  });

  it('RULE-cloud-02 (AC-cloud-04): a residual 403 is unavailable — the catalog plan gate no longer exists', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () => new Response(JSON.stringify({ error: 'plan' }), { status: 403 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('reports a network failure as unavailable', async () => {
    const result = await fetchMarketplaceCatalog(OWNER_BEARER, 'https://aioson.test', async () => {
      throw new Error('ECONNREFUSED');
    });

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('rejects an unexpected payload shape', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () => new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'invalid_response' });
  });

  it('drops rows without a usable slug/version instead of rendering broken cards', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () =>
        new Response(
          JSON.stringify({ apps: [{ name: 'no slug' }, { slug: 'ok', version: '1.0.0' }] }),
          { status: 200 },
        ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.apps.map((a) => a.slug)).toEqual(['ok']);
  });

  // licenca-por-workspace — RULE-lpw-08 / AC-lpw-13.
  //
  // Com o direito passando a vir também do workspace, há mais um caminho pelo
  // qual a resposta pode chegar incompleta. A regra é a mesma dos quatro
  // estados: só uma resposta explícita concede. Um app pago que abrisse por
  // omissão seria o pior desfecho possível — entregar bytes que ninguém pagou.
  it('AC-lpw-13: direito ausente na linha nega o app pago e deixa o FREE abrindo', async () => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () =>
        new Response(
          JSON.stringify([
            { slug: 'pago', version: '1.0.0', pricing: 'paid' },
            { slug: 'gratis', version: '1.0.0', pricing: 'free' },
          ]),
          { status: 200 },
        ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.apps.find((a) => a.slug === 'pago')).toMatchObject({ entitlement: 'missing' });
    expect(result.apps.find((a) => a.slug === 'gratis')).toMatchObject({
      entitlement: 'not_required',
    });
  });

  it.each([
    ['nulo', null],
    ['numérico', 7],
    ['objeto', { via: 'workspace' }],
    ['string fora do enum', 'workspace_active'],
  ])('AC-lpw-13: direito %s nega o app pago em vez de conceder por omissão', async (_label, entitlement) => {
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () =>
        new Response(
          JSON.stringify([{ slug: 'pago', version: '1.0.0', pricing: 'paid', entitlement }]),
          { status: 200 },
        ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.apps[0]).toMatchObject({ pricing: 'paid', entitlement: 'missing' });
  });

  it('AC-lpw-13: corpo vazio não vira catálogo vazio — vira indisponível', async () => {
    // Catálogo vazio e provedor mudo são coisas diferentes na tela: uma diz
    // "nenhum app publicado", a outra diz "tente de novo".
    const result = await fetchMarketplaceCatalog(
      OWNER_BEARER,
      'https://aioson.test',
      async () => new Response('', { status: 200 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'invalid_response' });
  });
});

// gateway-ia-central Phase 3 (CAP-gic-ownership-proof, IF-gic-06, AC-gic-07,
// RULE-gic-02) — o dono pede ao aioson.com a prova de posse para o gateway de
// IA do operador. O Bearer vai no cabeçalho da chamada ao aioson.com e em mais
// lugar nenhum; a prova volta pronta para o campo `aiProof` do core.
describe('requestAiGatewayProof (IF-gic-06)', () => {
  const PROOF_BEARER = 'header.bearer-canario-do-dono-7731.assinatura';
  const INPUT = {
    aiosonPlayId: '01a08d74-2b0d-70f9-9b0c-4ed87934d70c',
    appSlug: 'atendimento-pwa',
    audience: 'https://ia.aioson.com',
  };
  const PROOF = { version: 1, kid: 'prod-1', payload: 'cGF5bG9hZA', signature: 'assinatura' };

  const reply = (status: number, body: unknown): FetchLike => async () =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('AC-gic-07: o corpo leva só app e audiência; o Bearer só no cabeçalho do aioson.com', async () => {
    const seen: Array<{ url: string; init: RequestInit | undefined }> = [];
    const result = await requestAiGatewayProof(PROOF_BEARER, INPUT, 'https://aioson.test/', async (url, init) => {
      seen.push({ url: String(url), init });
      return new Response(JSON.stringify({ proof: PROOF, expires_at: '2026-09-10T12:05:00.000Z' }), { status: 201 });
    });

    expect(result).toEqual({ ok: true, proof: JSON.stringify(PROOF) });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe(`https://aioson.test/api/aioson-play/installations/by-id/${INPUT.aiosonPlayId}/ai-proof`);
    expect(seen[0]!.init?.method).toBe('POST');
    expect(JSON.parse(String(seen[0]!.init?.body))).toEqual({ app_slug: 'atendimento-pwa', audience: 'https://ia.aioson.com' });
    expect(String(seen[0]!.init?.body)).not.toContain(PROOF_BEARER);
    expect(new Headers(seen[0]!.init?.headers).get('authorization')).toBe(`Bearer ${PROOF_BEARER}`);
    // A prova que desce ao core não carrega o Bearer.
    expect(result.ok && result.proof).not.toContain(PROOF_BEARER);
  });

  it.each([
    ['sessão recusada (401)', reply(401, { error: 'invalid_or_expired_token' }), 'unauthenticated'],
    ['conta inativa (403)', reply(403, { error: 'account_inactive' }), 'unauthenticated'],
    ['instalação não registrada ou de outra conta (404)', reply(404, { error: 'installation_unavailable' }), 'installation_unavailable'],
    ['operador desconhecido (400)', reply(400, { error: 'operator_unknown' }), 'operator_unknown'],
    ['limite (429)', reply(429, { error: 'rate_limited' }), 'rate_limited'],
    ['aioson.com fora (503)', reply(503, { error: 'database_unavailable' }), 'unavailable'],
    ['201 sem prova', reply(201, { expires_at: 'x' }), 'unavailable'],
  ] as const)('%s → %s', async (_label, fetchImpl, reason) => {
    const result = await requestAiGatewayProof(PROOF_BEARER, INPUT, 'https://aioson.test', fetchImpl);
    expect(result).toMatchObject({ ok: false, reason });
  });

  it('erro de rede vira unavailable, sem o Bearer na mensagem', async () => {
    const result = await requestAiGatewayProof(PROOF_BEARER, INPUT, 'https://aioson.test', async () => {
      throw new Error(`connect ECONNREFUSED — Authorization: Bearer ${PROOF_BEARER}`);
    });
    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(JSON.stringify(result)).not.toContain(PROOF_BEARER);
  });
});
