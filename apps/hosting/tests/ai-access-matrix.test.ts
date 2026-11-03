// gateway-ia-central Phase 1 — a matriz estado × rota
// (CAP-gic-abuse-limits, RULE-gic-06, RULE-gic-14, AC-gic-13, AC-gic-14,
// AC-gic-28).
//
// A matriz do PRD tem seis estados e cinco colunas; aqui ela é medida pelas
// sete rotas que uma instância chama, pelo HTTP de verdade, com uma credencial
// hospedada (AC-gic-05: as regras novas valem igual para o tenant). Cada
// célula é um caso: se uma rota esquecer de consultar a matriz — que é como
// `/ai/usage/*` atendia credencial revogada —, a célula dela fica vermelha.

import { describe, expect, it } from 'vitest';

import {
  pickAccessState,
  resolveRouteAccess,
  type AccessState,
  type AiRoute,
} from '../src/llm/access-state.js';
import { revokeAiCredentialByCredential } from '../src/llm/gateway.js';
import { APP, makeAiHarness, type AiHarness } from './helpers/ai-harness.js';

const TENANT = 'cliente-matriz';
const ACCOUNT = `acc-${TENANT}`;

/** A ordem importa: `release` devolve saldo, então vem por último. */
const ROUTES: AiRoute[] = ['generate', 'embed', 'memory', 'reserve', 'settle', 'balance', 'release'];

type Cell = 200 | [status: number, reason: string];

/** A tabela do PRD (RULE-gic-14), coluna a coluna. */
const EXPECTED: Record<AccessState, Record<AiRoute, Cell>> = {
  active: { generate: 200, embed: 200, memory: 200, reserve: 200, settle: 200, release: 200, balance: 200 },
  exhausted: {
    generate: [403, 'exhausted'],
    embed: 200,
    memory: 200,
    reserve: [409, 'exhausted'],
    settle: 200,
    release: 200,
    balance: 200,
  },
  subscription_inactive: {
    generate: [403, 'subscription_inactive'],
    embed: [403, 'subscription_inactive'],
    memory: [403, 'subscription_inactive'],
    reserve: [409, 'subscription_inactive'],
    settle: 200,
    release: 200,
    balance: 200,
  },
  operator_suspended: {
    generate: [403, 'operator_suspended'],
    embed: [403, 'operator_suspended'],
    memory: [403, 'operator_suspended'],
    reserve: [409, 'operator_suspended'],
    settle: 200,
    release: 200,
    balance: 200,
  },
  rate_limited: {
    generate: [429, 'rate_limited'],
    embed: [429, 'rate_limited'],
    memory: [429, 'rate_limited'],
    reserve: [429, 'rate_limited'],
    settle: 200,
    release: 200,
    balance: 200,
  },
  credential_revoked: {
    generate: [403, 'credential_revoked'],
    embed: [403, 'credential_revoked'],
    memory: [403, 'credential_revoked'],
    reserve: [403, 'credential_revoked'],
    settle: [403, 'credential_revoked'],
    release: [403, 'credential_revoked'],
    balance: [403, 'credential_revoked'],
  },
};

function call(harness: AiHarness, credential: string, route: AiRoute) {
  switch (route) {
    case 'generate':
      return harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    case 'embed':
      return harness.post('/ai/gateway', { credential, operation: 'embed', text: 'cardápio' });
    case 'memory':
      return harness.post('/ai/gateway', {
        credential,
        operation: 'memory',
        messages: [{ role: 'user', content: 'prefiro sem cebola' }],
      });
    case 'reserve':
      return harness.post('/ai/usage/reserve', { credential, reservationId: 'r-nova' });
    case 'settle':
      return harness.post('/ai/usage/settle', { credential, reservationId: 'r-entregue' });
    case 'release':
      return harness.post('/ai/usage/release', { credential, reservationId: 'r-falhou' });
    case 'balance':
      return harness.post('/ai/usage/balance', { credential });
  }
}

/**
 * Um (conta, app) posto em cada estado. Antes, ainda ativo, ele gera duas
 * respostas citando duas reservas — uma que o recibo vai liquidar, outra cuja
 * entrega vai falhar —, porque é assim que `settle` e `release` existem na
 * vida real: sobre gerações que já aconteceram.
 */
async function harnessIn(state: AccessState) {
  const harness = await makeAiHarness({ pairPerMinute: state === 'rate_limited' ? 4 : 1_000 });
  const { credential } = await harness.issue(TENANT);
  harness.seed(ACCOUNT, { allowanceTotal: state === 'exhausted' ? 2 : 10, extraRemaining: 0 });

  for (const reservationId of ['r-entregue', 'r-falhou']) {
    expect((await harness.post('/ai/usage/reserve', { credential, reservationId })).statusCode).toBe(200);
    const generated = await harness.post('/ai/gateway', {
      credential,
      operation: 'generate',
      messages: [],
      reservationId,
    });
    expect(generated.json()).toMatchObject({ ok: true, reservationId });
  }

  const owner = { accountId: ACCOUNT, appSlug: APP };
  if (state === 'subscription_inactive') {
    await harness.ledger.setSubscriptionActive({ eventId: 'sub-off', ...owner, active: false });
  } else if (state === 'operator_suspended') {
    await harness.ledger.setOperatorSuspended({ ...owner, suspended: true });
  } else if (state === 'credential_revoked') {
    await revokeAiCredentialByCredential(harness.db, credential);
  }
  // `rate_limited`: as quatro chamadas acima já gastaram a janela de 4.
  // `exhausted`: as duas gerações já gastaram a franquia de 2.

  return { harness, credential };
}

describe('matriz estado × rota pelo HTTP (AC-gic-28, RULE-gic-14)', () => {
  for (const state of Object.keys(EXPECTED) as AccessState[]) {
    it(`AC-gic-28: estado "${state}" — cada rota responde a célula da matriz`, async () => {
      const { harness, credential } = await harnessIn(state);

      const observed: Record<string, Cell> = {};
      for (const route of ROUTES) {
        const response = await call(harness, credential, route);
        const body = response.json() as { ok?: boolean; reason?: string };
        observed[route] = response.statusCode === 200 ? 200 : [response.statusCode, body.reason ?? '?'];
        if (response.statusCode === 200) expect(body.ok, `${state} × ${route}`).toBe(true);
      }

      expect(observed).toEqual(EXPECTED[state]);
    });
  }

  it('AC-gic-28: rate_limited responde com Retry-After', async () => {
    const { harness, credential } = await harnessIn('rate_limited');
    const response = await call(harness, credential, 'generate');
    expect(response.statusCode).toBe(429);
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('AC-gic-28: credencial revogada diz por quê no detail', async () => {
    const { harness, credential } = await harnessIn('credential_revoked');
    const response = await call(harness, credential, 'balance');
    expect(response.json()).toMatchObject({ reason: 'credential_revoked', detail: 'revoked' });
  });
});

describe('assinatura inativa e franquia esgotada (AC-gic-13, AC-gic-14)', () => {
  it('AC-gic-13: assinatura inativa desliga IA e reserva, mas os extras ficam intactos', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue(TENANT);
    harness.seed(ACCOUNT, { allowanceTotal: 1000, extraRemaining: 500, subscriptionActive: false });

    for (const route of ['generate', 'embed', 'memory', 'reserve'] as const) {
      const body = (await call(harness, credential, route)).json();
      expect(body, route).toMatchObject({ ok: false, reason: 'subscription_inactive' });
    }
    const balance = (await call(harness, credential, 'balance')).json().balance;
    expect(balance).toMatchObject({ extraRemaining: 500, subscriptionActive: false });
    expect(harness.provider.calls).toBe(0);
  });

  it('AC-gic-14: esgotado recusa geração e reserva, mas busca e memória seguem respondendo', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue(TENANT);
    harness.seed(ACCOUNT, { allowanceTotal: 0, extraRemaining: 0 });

    expect((await call(harness, credential, 'generate')).json()).toMatchObject({ reason: 'exhausted' });
    expect((await call(harness, credential, 'reserve')).json()).toMatchObject({ reason: 'exhausted' });
    expect((await call(harness, credential, 'embed')).json()).toMatchObject({ ok: true, operation: 'embed' });
    expect((await call(harness, credential, 'memory')).json()).toMatchObject({ ok: true, operation: 'memory' });
  });
});

describe('a matriz como função pura (RULE-gic-14)', () => {
  it('toda célula da tabela sai de resolveRouteAccess', () => {
    for (const [state, row] of Object.entries(EXPECTED) as Array<[AccessState, Record<AiRoute, Cell>]>) {
      for (const [route, cell] of Object.entries(row) as Array<[AiRoute, Cell]>) {
        const access = resolveRouteAccess(state, route);
        if (cell === 200) expect(access, `${state} × ${route}`).toEqual({ allowed: true });
        else expect(access, `${state} × ${route}`).toEqual({ allowed: false, status: cell[0], reason: cell[1] });
      }
    }
  });

  it('com duas condições ao mesmo tempo, vale a mais permanente', () => {
    expect(pickAccessState({ credentialActive: false, rateLimited: true })).toBe('credential_revoked');
    expect(pickAccessState({ credentialActive: true, rateLimited: true, operatorSuspended: true })).toBe('rate_limited');
    // Assinar não desfaz a pausa do fornecedor: a pausa responde primeiro.
    expect(
      pickAccessState({ credentialActive: true, operatorSuspended: true, subscriptionActive: false }),
    ).toBe('operator_suspended');
    expect(pickAccessState({ credentialActive: true, subscriptionActive: false, exhausted: true })).toBe(
      'subscription_inactive',
    );
    expect(pickAccessState({ credentialActive: true, subscriptionActive: true })).toBe('active');
  });
});
