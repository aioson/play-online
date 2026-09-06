import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// AC-refound-04 (CAP-refound-dns-onboarding) — as actions do guia de domínio:
// mostrar o IP do VPS (com null quando a detecção falha — BR-refound-08),
// revalidar a propagação até verde, vincular o hostname ao app e forçar nova
// tentativa de certificado quando o vhost caiu para HTTP-only (BR-refound-01).
// Toda action exige sessão de owner antes de tocar a API interna.
//
// auth-servico-embarcado Phase 3 (CAP-ase-origin-sync), contra IF-ase-05
// simulado no nível HTTP (fetch stubado + auth-service-client real):
//   AC-ase-14 — vincular envia as origens públicas do app ao vínculo no Auth;
//     remover o domínio retira a origem (o Auth recebe a lista restante, e a
//     lista vazia quando o último domínio sai).
//   AC-ase-15 — com o Auth fora, a operação conclui no Caddy e volta
//     `origin_pending` com a causa; "tentar de novo" reenvia; o backfill de
//     "Recuperar conexão" refaz o envio de todos os apps com vínculo.

const { AUTH_URL, OWNER_BEARER, BINDING_ID, PLAY_ID } = vi.hoisted(() => ({
  AUTH_URL: 'https://auth.play.example.com',
  OWNER_BEARER: 'aioson-com-owner-bearer-s3cr3t0',
  BINDING_ID: 'bind-0001',
  PLAY_ID: 'inst-play-0001',
}));

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    result: { ok: true; data: unknown } | { ok: false; errorMessage: string; code?: string };
    /** Overlay por procedure; ausente cai no `result` compartilhado. */
    resultsByProcedure: Record<
      string,
      { ok: true; data: unknown } | { ok: false; errorMessage: string; code?: string }
    >;
    calls: Array<{ procedure: string; input: unknown }>;
    /** `App` por slug para o lookup do vínculo (authBindingId/Status). */
    appsBySlug: Record<
      string,
      { authBindingId: string | null; authBindingStatus: string | null }
    >;
    /** Retorno de `prisma.app.findMany` no backfill. */
    bindingList: Array<{ slug: string }>;
    bearer:
      | { ok: true; bearer: string; ownerUserId: string }
      | { ok: false; reason: 'no_session' | 'expired' | 'misconfigured' };
    /** Fila de respostas do PUT /api/auth/admin/bindings/:id/origins. */
    originsQueue: Array<Response | Error>;
    fetchCalls: Array<{ url: string; init?: RequestInit }>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    result: { ok: true, data: {} },
    resultsByProcedure: {},
    calls: [],
    appsBySlug: {},
    bindingList: [],
    bearer: { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' },
    originsQueue: [],
    fetchCalls: [],
  };

  const record = async (procedure: string, input: unknown) => {
    state.calls.push({ procedure, input });
    return state.resultsByProcedure[procedure] ?? state.result;
  };

  const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const href = String(url);
    state.fetchCalls.push({ url: href, init });
    if (href.includes('/origins')) {
      const next = state.originsQueue.shift();
      if (!next) throw new Error('no origins response queued');
      if (next instanceof Error) throw next;
      return next;
    }
    throw new Error(`unexpected fetch: ${href}`);
  });

  return {
    state,
    fetchImpl,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(record),
    queryCall: vi.fn(record),
    prisma: {
      app: {
        findUnique: vi.fn(async (args: { where: { slug: string } }) => {
          return state.appsBySlug[args.where.slug] ?? null;
        }),
        findMany: vi.fn(async () => state.bindingList),
      },
    },
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: mocks.prisma }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: vi.fn(async () => mocks.state.bearer),
}));
vi.mock('../../lib/installation-store.js', () => ({
  PrismaInstallationStore: class {
    async get() {
      return { aiosonPlayId: PLAY_ID };
    }
  },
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
  backfillAuthOrigins,
  bindDomainAction,
  getDomainStatusAction,
  getPublicIpAction,
  probeHostnameAction,
  retryCertAction,
  retryOriginSyncAction,
  unbindDomainAction,
} from '../../lib/domain-actions.js';

function resetState() {
  vi.clearAllMocks();
  mocks.state.sessionId = 'sess-owner';
  mocks.state.activeSession = { ownerUserId: 'usr_owner' };
  mocks.state.result = { ok: true, data: {} };
  mocks.state.resultsByProcedure = {};
  mocks.state.calls = [];
  mocks.state.appsBySlug = {};
  mocks.state.bindingList = [];
  mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
  mocks.state.originsQueue = [];
  mocks.state.fetchCalls = [];
}

describe('domain onboarding server actions', () => {
  beforeEach(resetState);

  it('AC-refound-04: every action refuses to run without an owner session', async () => {
    mocks.state.sessionId = undefined;

    await expect(getPublicIpAction()).rejects.toMatchObject({ path: '/login' });
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).rejects.toMatchObject({
      path: '/login',
    });
    await expect(bindDomainAction('demo-app', 'app.example.com', 3310)).rejects.toMatchObject({
      path: '/login',
    });
    await expect(getDomainStatusAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(retryCertAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(unbindDomainAction('demo-app', 'app.example.com')).rejects.toMatchObject({
      path: '/login',
    });
    await expect(retryOriginSyncAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(backfillAuthOrigins()).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.queryCall).not.toHaveBeenCalled();
  });

  it('AC-refound-04: getPublicIpAction returns the detected VPS address', async () => {
    mocks.state.result = { ok: true, data: { ip: '203.0.113.10', source: 'env_override' } };

    await expect(getPublicIpAction()).resolves.toEqual({
      ok: true,
      ip: '203.0.113.10',
      source: 'env_override',
    });
    expect(mocks.state.calls).toEqual([{ procedure: 'domains.publicIp', input: undefined }]);
  });

  it('BR-refound-08: a null IP is a successful answer, not an error', async () => {
    mocks.state.result = { ok: true, data: { ip: null, source: 'unavailable' } };

    await expect(getPublicIpAction()).resolves.toEqual({
      ok: true,
      ip: null,
      source: 'unavailable',
    });
  });

  it('AC-refound-04: probing reports each propagation state back to the guide', async () => {
    mocks.state.result = {
      ok: true,
      data: {
        hostname: 'app.example.com',
        status: 'unresolved',
        resolvedIps: [],
        expectedIp: '198.51.100.7',
      },
    };
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).resolves.toMatchObject({
      ok: true,
      status: 'unresolved',
    });

    mocks.state.result = {
      ok: true,
      data: {
        hostname: 'app.example.com',
        status: 'wrong_ip',
        resolvedIps: ['192.0.2.55'],
        expectedIp: '198.51.100.7',
      },
    };
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).resolves.toMatchObject({
      ok: true,
      status: 'wrong_ip',
      resolvedIps: ['192.0.2.55'],
    });

    mocks.state.result = {
      ok: true,
      data: {
        hostname: 'app.example.com',
        status: 'resolved',
        resolvedIps: ['198.51.100.7'],
        expectedIp: '198.51.100.7',
      },
    };
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).resolves.toMatchObject({
      ok: true,
      status: 'resolved',
    });

    expect(mocks.state.calls.map((c) => c.procedure)).toEqual([
      'domains.probe',
      'domains.probe',
      'domains.probe',
    ]);
  });

  it('AC-refound-04: binding sends the app port and normalizes the hostname', async () => {
    mocks.state.result = { ok: true, data: { ok: true, certStatus: 'pending' } };

    // App instalado antes da feature (sem vínculo): o sync é pulado inteiro.
    await expect(bindDomainAction('demo-app', '  App.Example.COM ', 3310)).resolves.toEqual({
      ok: true,
      certStatus: 'pending',
      originSync: { status: 'skipped' },
    });

    expect(mocks.state.calls).toEqual([
      {
        procedure: 'proxy.bind',
        input: {
          slug: 'demo-app',
          hostname: 'app.example.com',
          port: 3310,
          actorUserId: 'usr_owner',
        },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/domains');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('AC-refound-04: a hostname already bound elsewhere is reported as a conflict', async () => {
    mocks.state.result = {
      ok: false,
      errorMessage: "hostname 'app.example.com' is already bound",
      code: 'CONFLICT',
    };

    await expect(bindDomainAction('demo-app', 'app.example.com', 3310)).resolves.toMatchObject({
      ok: false,
      conflict: true,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('BR-refound-01: the HTTP-only fallback state is surfaced and retry forces a new attempt', async () => {
    mocks.state.result = {
      ok: true,
      data: [{ hostname: 'app.example.com', scheme: 'http', certStatus: 'http_only_fallback' }],
    };
    await expect(getDomainStatusAction('demo-app')).resolves.toEqual({
      ok: true,
      domains: [{ hostname: 'app.example.com', scheme: 'http', certStatus: 'http_only_fallback' }],
    });

    mocks.state.result = { ok: true, data: { job: { outcome: 'processed' } } };
    await expect(retryCertAction('demo-app')).resolves.toEqual({ ok: true });

    expect(mocks.state.calls.map((c) => c.procedure)).toEqual(['proxy.status', 'certs.refresh']);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/domains');
  });

  it('surfaces a backend failure instead of pretending the domain is connected', async () => {
    mocks.state.result = { ok: false, errorMessage: 'Caddy admin is not configured' };

    await expect(bindDomainAction('demo-app', 'app.example.com', 3310)).resolves.toEqual({
      ok: false,
      errorMessage: 'Caddy admin is not configured',
      conflict: false,
    });
  });
});

// ─── CAP-ase-origin-sync, contra IF-ase-05 simulado ──────────────────────────

/** What the real route answers (IF-ase-05): `{origins}`, normalized. */
function originsResponse(origins: string[]): Response {
  return new Response(JSON.stringify({ origins }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function originsPutCalls() {
  return mocks.state.fetchCalls.filter((c) => c.url.includes('/origins'));
}

function setAuthBindingCalls() {
  return mocks.state.calls.filter((c) => c.procedure === 'apps.setAuthBinding');
}

describe('origin sync with the embedded Auth (CAP-ase-origin-sync)', () => {
  beforeEach(() => {
    resetState();
    vi.stubGlobal('fetch', mocks.fetchImpl);
    process.env.AIOSON_AUTH_URL = AUTH_URL;

    mocks.state.appsBySlug = {
      'demo-app': { authBindingId: BINDING_ID, authBindingStatus: 'active' },
    };
    mocks.state.resultsByProcedure = {
      'proxy.bind': { ok: true, data: { ok: true, certStatus: 'pending' } },
      'proxy.unbind': { ok: true, data: { ok: true, appDomainId: '7' } },
      'proxy.status': {
        ok: true,
        data: [
          { hostname: 'app.example.com', scheme: 'https', certStatus: 'issued' },
          { hostname: 'alt.example.com', scheme: 'https', certStatus: 'issued' },
        ],
      },
      'apps.setAuthBinding': { ok: true, data: {} },
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AIOSON_AUTH_URL;
  });

  it('AC-ase-14: binding a second domain sends the full origin list to the Auth with the owner Bearer', async () => {
    mocks.state.originsQueue = [
      originsResponse(['https://app.example.com', 'https://alt.example.com']),
    ];

    const result = await bindDomainAction('demo-app', '  Alt.Example.COM ', 3310);

    expect(result).toEqual({
      ok: true,
      certStatus: 'pending',
      originSync: { status: 'synced' },
    });

    // IF-ase-05 recebeu o PUT com as origens públicas atuais do app —
    // exatamente `scheme://hostname` minúsculo, mesma derivação do recreate.
    const [put] = originsPutCalls();
    expect(put).toBeDefined();
    expect(put!.url).toBe(
      `${AUTH_URL}/api/auth/admin/bindings/${BINDING_ID}/origins`,
    );
    expect(put!.init?.method).toBe('PUT');
    const headers = put!.init?.headers as Record<string, string>;
    expect(headers['authorization']).toBe(`Bearer ${OWNER_BEARER}`);
    expect(headers['x-aioson-play-id']).toBe(PLAY_ID);
    const body = JSON.parse(String(put!.init?.body)) as Record<string, unknown>;
    // The strict route contract (QA-ASE-402): {origins} and nothing else.
    expect(Object.keys(body)).toEqual(['origins']);
    expect(body['origins']).toEqual([
      'https://app.example.com',
      'https://alt.example.com',
    ]);

    // O vínculo persiste `active` porque há origem registrada.
    expect(setAuthBindingCalls()).toEqual([
      {
        procedure: 'apps.setAuthBinding',
        input: { slug: 'demo-app', bindingId: BINDING_ID, status: 'active' },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/domains');
  });

  it('AC-ase-14: unbinding a domain sends the remaining origin list — the removed one is gone from the Auth', async () => {
    mocks.state.resultsByProcedure['proxy.status'] = {
      ok: true,
      data: [{ hostname: 'app.example.com', scheme: 'https', certStatus: 'issued' }],
    };
    mocks.state.originsQueue = [originsResponse(['https://app.example.com'])];

    const result = await unbindDomainAction('demo-app', '  Alt.Example.COM ');

    expect(result).toEqual({ ok: true, originSync: { status: 'synced' } });

    const unbind = mocks.state.calls.find((c) => c.procedure === 'proxy.unbind');
    expect(unbind?.input).toEqual({
      slug: 'demo-app',
      hostname: 'alt.example.com',
      actorUserId: 'usr_owner',
    });

    const [put] = originsPutCalls();
    const body = JSON.parse(String(put!.init?.body)) as Record<string, unknown>;
    expect(body['origins']).toEqual(['https://app.example.com']);
    expect(setAuthBindingCalls()).toEqual([
      {
        procedure: 'apps.setAuthBinding',
        input: { slug: 'demo-app', bindingId: BINDING_ID, status: 'active' },
      },
    ]);
  });

  it('AC-ase-14: removing the last domain empties the origins on the Auth — external login is refused again', async () => {
    mocks.state.resultsByProcedure['proxy.status'] = { ok: true, data: [] };
    mocks.state.originsQueue = [originsResponse([])];

    const result = await unbindDomainAction('demo-app', 'app.example.com');

    expect(result).toEqual({ ok: true, originSync: { status: 'synced' } });
    const [put] = originsPutCalls();
    const body = JSON.parse(String(put!.init?.body)) as Record<string, unknown>;
    expect(body['origins']).toEqual([]);
    // Sem origem registrada o vínculo volta a `origin_pending`, o mesmo
    // estado de um app recém-instalado sem domínio.
    expect(setAuthBindingCalls()).toEqual([
      {
        procedure: 'apps.setAuthBinding',
        input: { slug: 'demo-app', bindingId: BINDING_ID, status: 'origin_pending' },
      },
    ]);
  });

  it('AC-ase-15: with the Auth down, the bind concludes on Caddy and comes back origin_pending with the typed cause', async () => {
    mocks.state.originsQueue = [new Error('ECONNREFUSED')];

    const result = await bindDomainAction('demo-app', 'alt.example.com', 3310);

    // A operação de domínio nunca falha por causa do Auth.
    expect(result).toEqual({
      ok: true,
      certStatus: 'pending',
      originSync: { status: 'origin_pending', reason: 'unavailable' },
    });
    expect(setAuthBindingCalls()).toEqual([
      {
        procedure: 'apps.setAuthBinding',
        input: {
          slug: 'demo-app',
          bindingId: BINDING_ID,
          status: 'origin_pending',
          reason: 'unavailable',
        },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/domains');
  });

  it('AC-ase-15: when the domain list itself is unreadable, nothing is sent to the Auth (a partial PUT would wipe live origins)', async () => {
    mocks.state.resultsByProcedure['proxy.status'] = {
      ok: false,
      errorMessage: 'core unavailable',
    };

    const result = await bindDomainAction('demo-app', 'alt.example.com', 3310);

    expect(result.originSync).toEqual({
      status: 'origin_pending',
      reason: 'domains_unreadable',
    });
    expect(originsPutCalls()).toHaveLength(0);
    expect(setAuthBindingCalls()).toEqual([
      {
        procedure: 'apps.setAuthBinding',
        input: {
          slug: 'demo-app',
          bindingId: BINDING_ID,
          status: 'origin_pending',
          reason: 'domains_unreadable',
        },
      },
    ]);
  });

  it('AC-ase-15: "tentar de novo" re-sends the origins without redoing the bind', async () => {
    mocks.state.originsQueue = [
      originsResponse(['https://app.example.com', 'https://alt.example.com']),
    ];

    const result = await retryOriginSyncAction('demo-app');

    expect(result).toEqual({ status: 'synced' });
    expect(mocks.state.calls.map((c) => c.procedure)).toEqual([
      'proxy.status',
      'apps.setAuthBinding',
    ]);
    expect(originsPutCalls()).toHaveLength(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/domains');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('AC-ase-15: backfillAuthOrigins re-syncs every bound app and reports the ones still pending', async () => {
    mocks.state.bindingList = [{ slug: 'demo-app' }, { slug: 'other-app' }];
    mocks.state.appsBySlug['other-app'] = {
      authBindingId: 'bind-0002',
      authBindingStatus: 'origin_pending',
    };
    mocks.state.originsQueue = [
      originsResponse(['https://app.example.com', 'https://alt.example.com']),
      new Response('unavailable', { status: 503 }),
    ];

    const result = await backfillAuthOrigins();

    expect(result).toEqual({
      ok: false,
      synced: 1,
      pending: [{ slug: 'other-app', reason: 'unavailable' }],
    });

    // Cada vínculo recebeu o PUT do seu próprio binding id.
    const urls = originsPutCalls().map((c) => c.url);
    expect(urls).toEqual([
      `${AUTH_URL}/api/auth/admin/bindings/${BINDING_ID}/origins`,
      `${AUTH_URL}/api/auth/admin/bindings/bind-0002/origins`,
    ]);
    expect(setAuthBindingCalls()).toEqual([
      {
        procedure: 'apps.setAuthBinding',
        input: { slug: 'demo-app', bindingId: BINDING_ID, status: 'active' },
      },
      {
        procedure: 'apps.setAuthBinding',
        input: {
          slug: 'other-app',
          bindingId: 'bind-0002',
          status: 'origin_pending',
          reason: 'unavailable',
        },
      },
    ]);
    // O filtro do backfill exclui apps sem vínculo e os `embedded`.
    expect(mocks.prisma.app.findMany).toHaveBeenCalledWith({
      where: { authBindingId: { not: null }, NOT: { authBindingStatus: 'embedded' } },
      select: { slug: true },
    });
  });

  it('RULE-ase-06: an embedded app never syncs origins with the Auth', async () => {
    mocks.state.appsBySlug['demo-app'] = {
      authBindingId: null,
      authBindingStatus: 'embedded',
    };

    const result = await bindDomainAction('demo-app', 'alt.example.com', 3310);

    expect(result.originSync).toEqual({ status: 'skipped' });
    expect(originsPutCalls()).toHaveLength(0);
    expect(setAuthBindingCalls()).toHaveLength(0);
  });
});

// PROM-11 / métrica "onboarding completável sem SSH": o estado vazio é o estado
// default de uma VPS nova, então é justamente ali que o painel não pode mandar
// o operador para a CLI.
describe('AC-refound-04: os estados vazios de domínio apontam para o guia, não para a CLI', () => {
  const locales = ['pt-BR', 'en'] as const;

  it.each(locales)('%s: o CTA primário de Domínios abre o guia assistido', async (locale) => {
    const messages = (await import(`../../i18n/messages/${locale}.json`)).default;

    expect(messages.domains.empty.primaryCta).toBe(messages.domains.connectCta);
    // O corpo pode dizer que SSH não é necessário; o que não pode é mandar usar
    // a CLI para vincular o hostname.
    expect(messages.domains.empty.body).not.toMatch(/via (a |the )?CLI/i);
    expect(messages.domains.empty.body).not.toMatch(/domain-add/);
  });

  it.each(locales)('%s: o detalhe do app oferece conectar domínio em vez do comando', async (locale) => {
    const messages = (await import(`../../i18n/messages/${locale}.json`)).default;

    expect(messages.apps.detail.domains.connectCta).toBe(messages.domains.connectCta);
    expect(messages.apps.detail.domains).not.toHaveProperty('emptyCliHintSuffix');
    expect(messages.apps.detail.domains.empty).not.toMatch(/domain-add/);
  });
});
