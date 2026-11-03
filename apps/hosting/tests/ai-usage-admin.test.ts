// gateway-ia-central Phase 1 — Consumo, visto e controlado pelo operador
// (CAP-gic-operator-usage, CAP-gic-revocation; AC-gic-18, AC-gic-19,
// AC-gic-20, AC-gic-22 do lado do hosting; IF-gic-05).

import { describe, expect, it } from 'vitest';

import { HOSTING_API_KEY_HEADER } from '../src/api/server.js';
import { revokeAiCredentialByCredential } from '../src/llm/gateway.js';
import type { AccountAppUsageRow } from '../src/llm/usage-directory.js';
import { API_KEY, APP, makeAiHarness, type AiHarness } from './helpers/ai-harness.js';

const OTHER_APP = 'agenda-pwa';

function adminGet(harness: AiHarness) {
  return harness.api.inject({
    method: 'GET',
    url: '/admin/ai/usage',
    headers: { [HOSTING_API_KEY_HEADER]: API_KEY },
  });
}

function adminPost(harness: AiHarness, action: 'pause' | 'resume', payload: Record<string, unknown>) {
  return harness.api.inject({
    method: 'POST',
    url: `/admin/ai/usage/${action}`,
    headers: { [HOSTING_API_KEY_HEADER]: API_KEY },
    payload,
  });
}

async function rows(harness: AiHarness): Promise<AccountAppUsageRow[]> {
  const response = await adminGet(harness);
  expect(response.statusCode).toBe(200);
  return response.json().rows as AccountAppUsageRow[];
}

describe('a lista de consumo (AC-gic-19, IF-gic-05)', () => {
  it('AC-gic-19: uma linha por (conta, app), com e-mail, instalações, saldo, pendentes e último uso', async () => {
    const harness = await makeAiHarness({ servedApps: [APP, OTHER_APP] });
    const { credential } = await harness.issue('lanchonete');
    harness.seed('acc-lanchonete', { allowanceTotal: 1000, allowanceUsed: 200, extraRemaining: 499 });
    // A mesma conta com um segundo app.
    await harness.issue('lanchonete', { app: OTHER_APP });
    harness.seed('acc-lanchonete', { allowanceTotal: 10 }, OTHER_APP);

    await harness.post('/ai/usage/reserve', { credential, reservationId: 'r-pendente' });
    await harness.post('/ai/gateway', { credential, operation: 'embed', text: 'oi' });

    const list = await rows(harness);
    expect(list).toHaveLength(2);
    const serviceRow = list.find((row) => row.appSlug === APP)!;
    expect(serviceRow).toMatchObject({
      accountId: 'acc-lanchonete',
      email: 'lanchonete@example.com',
      allowanceTotal: 1000,
      allowanceRemaining: 799,
      extraRemaining: 499,
      pendingDeliveries: 1,
      state: 'active',
      installations: [{ kind: 'hosted', label: 'lanchonete', revoked: false }],
    });
    expect(serviceRow.lastUsedAt).not.toBeNull();
    // Quem usou por último vem primeiro.
    expect(list[0]!.appSlug).toBe(APP);
  });

  it('AC-gic-19: conta com duas instalações do mesmo app vira uma linha com as duas', async () => {
    const harness = await makeAiHarness();
    await harness.issue('padaria');
    harness.seed('acc-padaria');
    // Uma segunda instalação da mesma conta, fora do modo hospedagem (VPS).
    harness.db.credentials.push({
      accountId: 'acc-padaria',
      tenantSlug: null as unknown as string,
      appSlug: APP,
      installationId: 'play-vps-7f2c',
      credentialHash: 'hash-vps',
      revokedAt: null,
      issuedAt: new Date(),
      lastUsedAt: null,
    });

    const [row] = await rows(harness);
    expect(row!.installations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'hosted', label: 'padaria' }),
        expect.objectContaining({ kind: 'vps', label: 'play-vps-7f2c' }),
      ]),
    );
  });

  it('AC-gic-19: cada estado aparece em texto na linha', async () => {
    const harness = await makeAiHarness();
    const states: Record<string, string> = {};

    await harness.issue('ativa');
    harness.seed('acc-ativa');
    await harness.issue('pausada');
    harness.seed('acc-pausada');
    await harness.ledger.setOperatorSuspended({ accountId: 'acc-pausada', appSlug: APP, suspended: true });
    await harness.issue('inativa');
    harness.seed('acc-inativa', { subscriptionActive: false });
    await harness.issue('esgotada');
    harness.seed('acc-esgotada', { allowanceTotal: 0, extraRemaining: 0 });
    const { credential } = await harness.issue('revogada');
    harness.seed('acc-revogada');
    await revokeAiCredentialByCredential(harness.db, credential);

    for (const row of await rows(harness)) states[row.accountId] = row.state;
    expect(states).toEqual({
      'acc-ativa': 'active',
      'acc-pausada': 'paused',
      'acc-inativa': 'subscription_inactive',
      'acc-esgotada': 'exhausted',
      'acc-revogada': 'revoked',
    });
  });

  it('AC-gic-19: sem e-mail conhecido, a linha mostra o id da conta', async () => {
    const harness = await makeAiHarness();
    // Assinou pelo feed, nunca teve tenant aqui.
    harness.seed('acc-so-assinatura');

    const [row] = await rows(harness);
    expect(row).toMatchObject({ accountId: 'acc-so-assinatura', email: null, installations: [] });
  });

  it('AC-gic-20: a linha não carrega nenhum campo de conteúdo', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue('lanchonete');
    harness.seed('acc-lanchonete');
    await harness.post('/ai/gateway', {
      credential,
      operation: 'generate',
      messages: [{ role: 'user', content: 'quero dois pastéis' }],
    });

    const [row] = await rows(harness);
    expect(Object.keys(row!).sort()).toEqual(
      [
        'accountId',
        'allowanceRemaining',
        'allowanceTotal',
        'appSlug',
        'email',
        'extraRemaining',
        'installations',
        'lastUsedAt',
        'pendingDeliveries',
        'state',
      ].sort(),
    );
    expect(JSON.stringify(row)).not.toContain('pastéis');
  });
});

describe('pausar e retomar (AC-gic-18, IF-gic-05)', () => {
  it('AC-gic-18: pausa recusa IA e reserva; liquidação segue; retomar volta sem mexer no saldo', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue('lanchonete');
    harness.seed('acc-lanchonete', { allowanceTotal: 100, extraRemaining: 50 });
    await harness.post('/ai/usage/reserve', { credential, reservationId: 'r-em-voo' });
    const before = harness.store.balanceOf('acc-lanchonete', APP);

    const paused = await adminPost(harness, 'pause', { accountId: 'acc-lanchonete', appSlug: APP });
    expect(paused.statusCode).toBe(200);
    expect(paused.json().row).toMatchObject({ state: 'paused' });

    for (const [url, body] of [
      ['/ai/gateway', { operation: 'generate', messages: [] }],
      ['/ai/gateway', { operation: 'embed', text: 'x' }],
      ['/ai/usage/reserve', { reservationId: 'r-nova' }],
    ] as const) {
      expect((await harness.post(url, { credential, ...body })).json(), url).toMatchObject({
        reason: 'operator_suspended',
      });
    }
    // Pausar não confisca recibo: a entrega que já aconteceu é liquidada.
    expect((await harness.post('/ai/usage/settle', { credential, reservationId: 'r-em-voo' })).statusCode).toBe(200);

    const resumed = await adminPost(harness, 'resume', { accountId: 'acc-lanchonete', appSlug: APP });
    expect(resumed.json().row).toMatchObject({ state: 'active' });
    const after = harness.store.balanceOf('acc-lanchonete', APP);
    expect({ allowanceUsed: after.allowanceUsed, extraRemaining: after.extraRemaining }).toEqual({
      allowanceUsed: before.allowanceUsed,
      extraRemaining: before.extraRemaining,
    });

    const generated = await harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    expect(generated.json()).toMatchObject({ ok: true });
  });

  it('um par que nunca existiu é 404, e a pausa não cria saldo do nada', async () => {
    const harness = await makeAiHarness();
    const response = await adminPost(harness, 'pause', { accountId: 'acc-nada', appSlug: APP });
    expect(response.statusCode).toBe(404);
    expect(harness.store.balances.size).toBe(0);
  });

  it('sem a chave do operador é 401', async () => {
    const harness = await makeAiHarness();
    const response = await harness.api.inject({
      method: 'POST',
      url: '/admin/ai/usage/pause',
      payload: { accountId: 'acc-x', appSlug: APP },
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('só no deployment administrativo (AC-gic-22, RULE-gic-11)', () => {
  it('AC-gic-22: fora dele as três rotas respondem 404, mesmo com a chave', async () => {
    const harness = await makeAiHarness({ adminSurface: false });
    await harness.issue('lanchonete');
    harness.seed('acc-lanchonete');

    const list = await adminGet(harness);
    const pause = await adminPost(harness, 'pause', { accountId: 'acc-lanchonete', appSlug: APP });
    const resume = await adminPost(harness, 'resume', { accountId: 'acc-lanchonete', appSlug: APP });

    expect([list.statusCode, pause.statusCode, resume.statusCode]).toEqual([404, 404, 404]);
    expect(harness.store.balanceOf('acc-lanchonete', APP).operatorSuspendedAt).toBeNull();
  });
});
