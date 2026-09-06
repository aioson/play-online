import { beforeEach, describe, expect, it, vi } from 'vitest';

// auth-servico-embarcado Phase 2 (CAP-ase-owner-handoff) — o cliente do Auth
// e a action "Abrir gerenciador" contra IF-ase-03/IF-ase-04/IF-ase-05
// simulados: os headers que toda chamada administrativa envia, as cinco
// causas tipadas de falha, a validação de origem antes de qualquer rede, o
// gate de HTTPS refeito no servidor (AC-ase-30, RULE-ase-13), o redirect do
// handoff (AC-ase-08) e a garantia de que o Bearer do dono nunca aparece em
// retorno nem em mensagem de erro (AC-ase-09, RULE-ase-02).

// Constantes dentro do vi.hoisted: o bloco sobe para antes de qualquer
// declaração deste módulo, então nada de fora pode ser referenciado nele.
const { AUTH_URL, OWNER_BEARER, PLAY_ID, HANDOFF_CODE } = vi.hoisted(() => ({
  AUTH_URL: 'http://auth.internal:9700',
  OWNER_BEARER: 'aioson-com-owner-bearer-3cr3t0',
  PLAY_ID: 'inst-play-0001',
  HANDOFF_CODE: 'Y'.repeat(43), // base64url de 32 bytes, como o Auth emite
}));

const mocks = vi.hoisted(() => {
  const state: {
    bearer:
      | { ok: true; bearer: string; ownerUserId: string }
      | { ok: false; reason: 'no_session' | 'expired' | 'misconfigured' };
    installation: null | { aiosonPlayId: string };
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    queryResult: { ok: true; data: unknown } | { ok: false; errorMessage: string };
    fetchQueue: Array<Response | Error>;
    fetchCalls: Array<{ url: string; init?: RequestInit }>;
  } = {
    bearer: { ok: true, bearer: 'unset', ownerUserId: 'usr_owner' },
    installation: { aiosonPlayId: PLAY_ID },
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    queryResult: { ok: true, data: {} },
    fetchQueue: [],
    fetchCalls: [],
  };

  const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
    state.fetchCalls.push({ url: String(url), init });
    const next = state.fetchQueue.shift();
    if (!next) throw new Error('no response queued');
    if (next instanceof Error) throw next;
    return next;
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
    queryCall: vi.fn(async () => state.queryResult),
    mutationCall: vi.fn(async () => state.queryResult),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: vi.fn(async () => mocks.state.bearer),
}));
vi.mock('../../lib/installation-store.js', () => ({
  PrismaInstallationStore: class {
    async get() {
      return mocks.state.installation;
    }
  },
}));
vi.mock('../../lib/internal-api.js', () => ({
  queryCall: mocks.queryCall,
  mutationCall: mocks.mutationCall,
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

vi.stubGlobal('fetch', mocks.fetchImpl);

import {
  createBinding,
  getStatus,
  isValidPublicOrigin,
  issueHandoffCode,
  updateBindingOrigins,
} from '../../lib/auth-service-client.js';
import { openAuthManager } from '../../lib/auth-service-actions.js';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function queueIssueSuccess() {
  mocks.state.fetchQueue.push(
    jsonResponse(200, { owner_context: HANDOFF_CODE, expires_in_seconds: 120 }),
  );
}

function lastHeaders(): Record<string, string> {
  const init = mocks.state.fetchCalls.at(-1)?.init;
  return (init?.headers ?? {}) as Record<string, string>;
}

function statusWire(overrides: Record<string, unknown> = {}) {
  return {
    state: 'active',
    version: '1.4.2',
    publicUrl: 'https://auth.example.com',
    https: true,
    databaseProvider: 'mariadb',
    signals: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AIOSON_AUTH_URL = AUTH_URL;
  mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
  mocks.state.installation = { aiosonPlayId: PLAY_ID };
  mocks.state.sessionId = 'sess-owner';
  mocks.state.activeSession = { ownerUserId: 'usr_owner' };
  mocks.state.queryResult = { ok: true, data: statusWire() };
  mocks.state.fetchQueue = [];
  mocks.state.fetchCalls = [];
});

describe('issueHandoffCode — headers e contrato de IF-ase-03 (AC-ase-08, AC-ase-09)', () => {
  it('envia POST com o Bearer do dono e X-Aioson-Play-Id, e devolve só código e TTL', async () => {
    queueIssueSuccess();

    const result = await issueHandoffCode({ fetchImpl: mocks.fetchImpl });

    expect(result).toEqual({ ok: true, code: HANDOFF_CODE, expiresInSeconds: 120 });
    expect(mocks.state.fetchCalls).toHaveLength(1);
    const call = mocks.state.fetchCalls[0]!;
    expect(call.url).toBe(`${AUTH_URL}/api/auth/admin/dashboard-context`);
    expect(call.init?.method).toBe('POST');
    expect(lastHeaders()['authorization']).toBe(`Bearer ${OWNER_BEARER}`);
    expect(lastHeaders()['x-aioson-play-id']).toBe(PLAY_ID);
  });

  it('AC-ase-09: o TTL vem do Auth (máximo 120 s) e o retorno não carrega o Bearer', async () => {
    queueIssueSuccess();

    const result = await issueHandoffCode({ fetchImpl: mocks.fetchImpl });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.expiresInSeconds).toBeLessThanOrEqual(120);
      expect(Object.keys(result).sort()).toEqual(['code', 'expiresInSeconds', 'ok']);
    }
    expect(JSON.stringify(result)).not.toContain(OWNER_BEARER);
  });

  it('as causas do resolver passam adiante sem tocar a rede', async () => {
    for (const reason of ['no_session', 'expired', 'misconfigured'] as const) {
      mocks.state.bearer = { ok: false, reason };
      await expect(issueHandoffCode({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
        ok: false,
        reason,
      });
    }
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('sem AIOSON_AUTH_URL ou sem a linha da instalação, a causa é misconfigured', async () => {
    delete process.env.AIOSON_AUTH_URL;
    await expect(issueHandoffCode({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
      ok: false,
      reason: 'misconfigured',
    });

    process.env.AIOSON_AUTH_URL = AUTH_URL;
    mocks.state.installation = null;
    await expect(issueHandoffCode({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
      ok: false,
      reason: 'misconfigured',
    });
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('rede fora, 5xx ou 200 ilegível é unavailable; 4xx é rejected', async () => {
    mocks.state.fetchQueue.push(new Error('ECONNREFUSED'));
    await expect(issueHandoffCode({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });

    mocks.state.fetchQueue.push(jsonResponse(503, { error: 'validation_unavailable' }));
    await expect(issueHandoffCode({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });

    mocks.state.fetchQueue.push(jsonResponse(200, { unexpected: true }));
    await expect(issueHandoffCode({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });

    for (const status of [400, 401, 403, 404]) {
      mocks.state.fetchQueue.push(jsonResponse(status, { error: `refused ${status}` }));
      await expect(issueHandoffCode({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
        ok: false,
        reason: 'rejected',
      });
    }
  });

  it('RULE-ase-02: nenhuma falha carrega o Bearer nem o corpo da recusa do Auth', async () => {
    mocks.state.fetchQueue.push(
      jsonResponse(401, { error: 'invalid_or_expired_token', echoed: `Bearer ${OWNER_BEARER}` }),
    );

    const result = await issueHandoffCode({ fetchImpl: mocks.fetchImpl });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(OWNER_BEARER);
    expect(serialized).not.toContain('Bearer');
    expect(serialized).not.toContain('invalid_or_expired_token');
  });
});

describe('createBinding e updateBindingOrigins — IF-ase-04 e IF-ase-05', () => {
  it('cria o vínculo com corpo snake_case e mapeia binding_id', async () => {
    mocks.state.fetchQueue.push(jsonResponse(200, { binding_id: 'bind_01' }));

    const result = await createBinding(
      {
        appSlug: 'flow-deck',
        appName: 'Flow Deck',
        acceptedRoles: ['admin', 'user'],
        allowedOrigins: ['https://flow.example.com'],
      },
      { fetchImpl: mocks.fetchImpl },
    );

    expect(result).toEqual({ ok: true, bindingId: 'bind_01' });
    const call = mocks.state.fetchCalls[0]!;
    expect(call.url).toBe(`${AUTH_URL}/api/auth/admin/bindings`);
    expect(call.init?.method).toBe('POST');
    expect(JSON.parse(String(call.init?.body))).toEqual({
      app_slug: 'flow-deck',
      app_name: 'Flow Deck',
      accepted_roles: ['admin', 'user'],
      allowed_origins: ['https://flow.example.com'],
    });
    expect(lastHeaders()['authorization']).toBe(`Bearer ${OWNER_BEARER}`);
    expect(lastHeaders()['x-aioson-play-id']).toBe(PLAY_ID);
  });

  it('valida a origem antes de qualquer rede: caminho, esquema exótico e lixo são recusados', async () => {
    for (const origin of [
      'https://flow.example.com/path',
      'javascript:alert(1)',
      'flow.example.com',
      'https://user:pass@flow.example.com',
    ]) {
      await expect(
        createBinding(
          {
            appSlug: 'flow-deck',
            appName: 'Flow Deck',
            acceptedRoles: ['user'],
            allowedOrigins: [origin],
          },
          { fetchImpl: mocks.fetchImpl },
        ),
      ).resolves.toEqual({ ok: false, reason: 'rejected' });
    }
    expect(mocks.state.fetchCalls).toHaveLength(0);

    expect(isValidPublicOrigin('https://flow.example.com')).toBe(true);
    expect(isValidPublicOrigin('http://flow.example.com:8080')).toBe(true);
  });

  it('substitui as origens com PUT {origins} no vínculo — o contrato real da rota (IF-ase-05, QA-ASE-402) — com o id escapado no caminho', async () => {
    mocks.state.fetchQueue.push(
      jsonResponse(200, { origins: ['https://a.example.com', 'https://b.example.com'] }),
    );

    const result = await updateBindingOrigins(
      'bind/01',
      ['https://a.example.com', 'https://b.example.com'],
      { fetchImpl: mocks.fetchImpl },
    );

    expect(result).toEqual({
      ok: true,
      origins: ['https://a.example.com', 'https://b.example.com'],
    });
    const call = mocks.state.fetchCalls[0]!;
    expect(call.url).toBe(`${AUTH_URL}/api/auth/admin/bindings/bind%2F01/origins`);
    expect(call.init?.method).toBe('PUT');
    // Exactly {origins}: the route is .strict(), so a stray key — the
    // allowed_origins of the create contract — is a 400, not a no-op.
    expect(JSON.parse(String(call.init?.body))).toEqual({
      origins: ['https://a.example.com', 'https://b.example.com'],
    });
  });

  it('uma origem inválida na substituição também é recusada localmente', async () => {
    await expect(
      updateBindingOrigins('bind_01', ['https://ok.example.com', 'not-an-origin'], {
        fetchImpl: mocks.fetchImpl,
      }),
    ).resolves.toEqual({ ok: false, reason: 'rejected' });
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });
});

describe('getStatus — a sonda /ready sem credencial (AC-ase-05)', () => {
  it('lê prontidão, versão e motor do banco sem enviar Authorization', async () => {
    // Sem sessão nenhuma: a sonda não depende do Bearer do dono.
    mocks.state.bearer = { ok: false, reason: 'no_session' };
    mocks.state.fetchQueue.push(
      jsonResponse(200, { status: 'ready', version: '1.4.2', databaseProvider: 'mariadb' }),
    );

    const result = await getStatus({ fetchImpl: mocks.fetchImpl });

    expect(result).toEqual({
      ok: true,
      ready: true,
      version: '1.4.2',
      databaseProvider: 'mariadb',
    });
    const call = mocks.state.fetchCalls[0]!;
    expect(call.url).toBe(`${AUTH_URL}/ready`);
    expect(lastHeaders()['authorization']).toBeUndefined();
    expect(lastHeaders()['x-aioson-play-id']).toBeUndefined();
  });

  it('serviço fora é unavailable; sem AIOSON_AUTH_URL é misconfigured', async () => {
    mocks.state.fetchQueue.push(new Error('ECONNREFUSED'));
    await expect(getStatus({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });

    delete process.env.AIOSON_AUTH_URL;
    await expect(getStatus({ fetchImpl: mocks.fetchImpl })).resolves.toEqual({
      ok: false,
      reason: 'misconfigured',
    });
  });
});

describe('openAuthManager — o handoff do dono (AC-ase-08, AC-ase-09, AC-ase-30)', () => {
  it('AC-ase-08: com sessão do dono e HTTPS, redireciona para a rota de consumo — sem novo login', async () => {
    queueIssueSuccess();

    await expect(openAuthManager()).rejects.toMatchObject({
      path: `https://auth.example.com/auth/handoff/${HANDOFF_CODE}/apps`,
    });

    // O status veio de IF-ase-01 e a emissão de IF-ase-03, com os dois headers.
    expect(mocks.queryCall).toHaveBeenCalledWith('authService.status', undefined);
    expect(mocks.state.fetchCalls).toHaveLength(1);
    expect(lastHeaders()['authorization']).toBe(`Bearer ${OWNER_BEARER}`);
    expect(lastHeaders()['x-aioson-play-id']).toBe(PLAY_ID);
  });

  it('AC-ase-08: sem sessão do dono, a rota devolve o login do painel e nada é emitido', async () => {
    mocks.state.sessionId = undefined;

    await expect(openAuthManager()).rejects.toMatchObject({ path: '/login' });
    expect(mocks.queryCall).not.toHaveBeenCalled();
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('AC-ase-30: com o domínio em fallback HTTP, o gate do servidor recusa antes de emitir código', async () => {
    mocks.state.queryResult = {
      ok: true,
      data: statusWire({ publicUrl: 'http://auth.example.com', https: false }),
    };

    await expect(openAuthManager()).resolves.toEqual({ ok: false, reason: 'https_required' });
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('sem domínio público definido também não há handoff', async () => {
    mocks.state.queryResult = { ok: true, data: statusWire({ publicUrl: null, https: false }) };

    await expect(openAuthManager()).resolves.toEqual({ ok: false, reason: 'https_required' });
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('a API interna inalcançável degrada para unavailable, sem tocar o Auth', async () => {
    mocks.state.queryResult = { ok: false, errorMessage: 'internal API unreachable' };

    await expect(openAuthManager()).resolves.toEqual({ ok: false, reason: 'unavailable' });
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('uma sessão que venceu entre o gate e a emissão volta ao login do painel', async () => {
    mocks.state.bearer = { ok: false, reason: 'expired' };

    await expect(openAuthManager()).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.fetchCalls).toHaveLength(0);
  });

  it('AC-ase-09/RULE-ase-02: a recusa do Auth vira causa tipada — nenhum Bearer em nenhum retorno', async () => {
    mocks.state.fetchQueue.push(
      jsonResponse(403, { error: 'ownership_conflict', echoed: `Bearer ${OWNER_BEARER}` }),
    );

    const result = await openAuthManager();

    expect(result).toEqual({ ok: false, reason: 'rejected' });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(OWNER_BEARER);
    expect(serialized).not.toContain('Bearer');
    expect(serialized).not.toContain('ownership_conflict');
  });
});
