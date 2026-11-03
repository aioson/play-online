// gateway-ia-central Phase 3 — a prova de posse no caminho do painel ao core
// (CAP-gic-ownership-proof; AC-gic-01, AC-gic-07, RULE-gic-02, RULE-gic-21).
//
// O que se prova: num VPS, o passo que dispara a instalação (e a reconexão)
// leva ao core a prova do aioson.com — nunca o Bearer do dono, que aqui é um
// canário procurado em todo input que desce ao core; e nenhuma falha no
// caminho da prova impede o `advance`.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const OWNER_BEARER = 'header.bearer-canario-do-dono-9921.assinatura';
const PROOF = { version: 1, kid: 'prod-1', payload: 'cGF5bG9hZA', signature: 'assinatura-da-prova' };
const TARGET = { audience: 'https://ia.aioson.com', aiosonPlayId: '01a08d74-2b0d-70f9-9b0c-4ed87934d70c' };

const mocks = vi.hoisted(() => {
  const state = {
    target: null as null | { audience: string; aiosonPlayId: string },
    bearer: { ok: true, bearer: '', ownerUserId: 'usr_owner' } as
      | { ok: true; bearer: string; ownerUserId: string }
      | { ok: false; reason: 'no_session' | 'expired' | 'misconfigured' },
    proofReply: null as unknown,
    proofCalls: [] as Array<{ bearer: string; input: unknown }>,
    mutations: [] as Array<{ procedure: string; input: unknown }>,
    queries: [] as Array<{ procedure: string; input: unknown }>,
  };
  return {
    state,
    redirect: vi.fn((path: string) => {
      throw Object.assign(new Error('NEXT_REDIRECT'), { path });
    }),
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.queries.push({ procedure, input });
      if (procedure === 'apps.aiProofTarget') return { ok: true, data: { target: state.target } };
      if (procedure === 'installWizard.get') return { ok: true, data: { appSlug: 'atendimento-pwa' } };
      return { ok: false, status: 404, errorMessage: 'not mocked' };
    }),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      if (procedure === 'installWizard.advance') return { ok: true, data: { sessionId: 'sess-1', step: 'installing' } };
      return { ok: true, data: { ok: true, restarted: true, state: 'active' } };
    }),
    requestAiGatewayProof: vi.fn(async (bearer: string, input: unknown) => {
      state.proofCalls.push({ bearer, input });
      return state.proofReply;
    }),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({ queryCall: mocks.queryCall, mutationCall: mocks.mutationCall }));
vi.mock('../../lib/session.js', () => ({ getSession: vi.fn(async () => ({ sessionId: 'sess-owner', save: vi.fn() })) }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId() {
      return { ownerUserId: 'usr_owner' };
    }
  },
}));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: vi.fn(async () => mocks.state.bearer),
  aiosonComBaseUrl: () => 'https://aioson.test',
}));
vi.mock('../../lib/aioson-com-client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/aioson-com-client.js')>()),
  requestAiGatewayProof: mocks.requestAiGatewayProof,
  fetchMarketplaceCatalog: vi.fn(async () => ({ ok: false, reason: 'unavailable', errorMessage: 'x' })),
}));

import { aiProofFieldsFor } from '../../lib/ai-gateway-proof.js';
import { reconnectAiPlatformAction } from '../../lib/ai-platform-actions.js';
import { advanceWizardStep } from '../../lib/wizard-actions.js';

beforeEach(() => {
  mocks.state.target = TARGET;
  mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
  mocks.state.proofReply = { ok: true, proof: JSON.stringify(PROOF) };
  mocks.state.proofCalls.length = 0;
  mocks.state.mutations.length = 0;
  mocks.state.queries.length = 0;
});

describe('a prova no advance do wizard (AC-gic-01, AC-gic-07)', () => {
  it('AC-gic-01: start_install num VPS leva a prova ao core, sem campo novo no wizard', async () => {
    const result = await advanceWizardStep('sess-1', 'start_install');

    expect(result).toEqual({ ok: true, step: 'installing' });
    const advance = mocks.state.mutations.find((call) => call.procedure === 'installWizard.advance')!;
    expect(advance.input).toEqual({ sessionId: 'sess-1', action: 'start_install', aiProof: JSON.stringify(PROOF) });
    // A prova foi pedida para esta instalação, este app e este operador, com o Bearer do dono.
    expect(mocks.state.proofCalls).toEqual([
      { bearer: OWNER_BEARER, input: { aiosonPlayId: TARGET.aiosonPlayId, appSlug: 'atendimento-pwa', audience: TARGET.audience } },
    ]);
  });

  it('AC-gic-07: o Bearer canário não aparece em nenhum input que desce ao core', async () => {
    await advanceWizardStep('sess-1', 'start_install');
    await advanceWizardStep('sess-1', 'retry');
    await reconnectAiPlatformAction('atendimento-pwa');

    const toCore = JSON.stringify([...mocks.state.mutations, ...mocks.state.queries]);
    expect(toCore).toContain(PROOF.signature);
    expect(toCore).not.toContain(OWNER_BEARER);
    expect(toCore).not.toContain('bearer-canario');
  });

  it('os passos que não disparam a instalação não pedem prova', async () => {
    await advanceWizardStep('sess-1', 'advance', { env: { API_URL: 'https://x.test' } });
    await advanceWizardStep('sess-1', 'skip_auth');

    expect(mocks.state.proofCalls).toEqual([]);
    for (const call of mocks.state.mutations) expect(call.input).not.toHaveProperty('aiProof');
  });

  it('hospedado (sem alvo de prova): nada é pedido ao aioson.com e o advance segue igual', async () => {
    mocks.state.target = null;

    await advanceWizardStep('sess-1', 'start_install');

    expect(mocks.state.proofCalls).toEqual([]);
    expect(mocks.state.mutations[0]!.input).toEqual({ sessionId: 'sess-1', action: 'start_install' });
  });

  it.each([
    ['instalação não é do dono', { ok: false, reason: 'installation_unavailable', errorMessage: 'ai-proof 404' }, 'installation_unavailable'],
    ['aioson.com fora', { ok: false, reason: 'unavailable', errorMessage: 'ai-proof 503' }, 'unavailable'],
    ['operador desconhecido', { ok: false, reason: 'operator_unknown', errorMessage: 'x' }, 'operator_unknown'],
  ])('%s: o advance segue, levando só o motivo', async (_label, reply, reason) => {
    mocks.state.proofReply = reply;

    const result = await advanceWizardStep('sess-1', 'start_install');

    expect(result.ok).toBe(true);
    expect(mocks.state.mutations[0]!.input).toEqual({ sessionId: 'sess-1', action: 'start_install', aiProofError: reason });
  });
});

describe('aiProofFieldsFor — nunca lança', () => {
  it('sem Bearer do dono: unauthenticated, sem chamar o aioson.com', async () => {
    mocks.state.bearer = { ok: false, reason: 'expired' };
    expect(await aiProofFieldsFor('atendimento-pwa')).toEqual({ aiProofError: 'unauthenticated' });
    expect(mocks.state.proofCalls).toEqual([]);
  });

  it('core fora ou cliente que lança: nada de prova, e nada quebra', async () => {
    const fromCore = await aiProofFieldsFor('atendimento-pwa', {
      queryCall: async () => ({ ok: false, status: 0, errorMessage: 'internal API unreachable' }),
      resolveOwnerBearer: async () => ({ ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' }),
      requestAiGatewayProof: mocks.requestAiGatewayProof as never,
      aiosonComBaseUrl: () => 'https://aioson.test',
    });
    expect(fromCore).toEqual({});

    const throwing = await aiProofFieldsFor('atendimento-pwa', {
      queryCall: async () => ({ ok: true, data: { target: TARGET } }),
      resolveOwnerBearer: async () => ({ ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' }),
      requestAiGatewayProof: async () => {
        throw new Error(`boom ${OWNER_BEARER}`);
      },
      aiosonComBaseUrl: () => 'https://aioson.test',
    });
    expect(throwing).toEqual({ aiProofError: 'unavailable' });
    expect(JSON.stringify(throwing)).not.toContain(OWNER_BEARER);
  });
});

describe('a prova na reconexão (AC-gic-24 em VPS)', () => {
  it('"Reconectar IA" num VPS leva uma prova nova ao core', async () => {
    await reconnectAiPlatformAction('atendimento-pwa');

    const reconnect = mocks.state.mutations.find((call) => call.procedure === 'apps.reconnectAiPlatform')!;
    expect(reconnect.input).toEqual({ slug: 'atendimento-pwa', actorUserId: 'usr_owner', aiProof: JSON.stringify(PROOF) });
  });
});
