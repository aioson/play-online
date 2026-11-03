// play-online-service Phase 3 — o gateway de IA do operador
// (CAP-04, AC-04, AC-08, AC-11), e gateway-ia-central Phase 1 — o gateway que
// mede cada resposta sozinho (CAP-gic-enforced-metering, AC-gic-05, AC-gic-08,
// AC-gic-09, AC-gic-10, AC-gic-20, AC-gic-26).
//
// Quatro perguntas da primeira fase, e todas têm a mesma raiz: a chave do
// provedor é do operador, e o cliente usa a IA sem nunca chegar perto dela.
//
//   - **Autenticação**: só a credencial restrita abre o gateway; a chave de
//     operador não serve, e uma credencial assinada por outra raiz não passa.
//   - **Isolamento**: a credencial de um cliente não responde por outro, e uma
//     instância suspensa para de consumir mesmo com o HMAC íntegro.
//   - **Indisponibilidade**: sem conexão configurada, ou com o provedor fora
//     do ar, a resposta é uma recusa tipada — nunca um sucesso vazio.
//   - **Segredo**: nada em nenhuma resposta, de sucesso ou de erro, contém a
//     chave do provedor.
//
// E a da segunda: nenhuma geração concedida fica sem unidade, qualquer que
// seja o comportamento do app — inclusive o do atendimento já publicado.

import { describe, expect, it } from 'vitest';

import { HOSTING_API_KEY_HEADER } from '../src/api/server.js';
import { BillingEventConsumer } from '../src/llm/billing-events.js';
import {
  mintAiCredential,
  revokeAiCredentialByCredential,
  verifyAiCredential,
  type AiCredentialClaims,
} from '../src/llm/gateway.js';
import { mintTenantServiceToken } from '../src/provisioner.js';
import { API_KEY, APP, PROVIDER_KEY, makeAiHarness } from './helpers/ai-harness.js';

const SLUG_A = 'cliente-a';
const SLUG_B = 'cliente-b';
const ACC_A = `acc-${SLUG_A}`;

function claimsFor(tenant: string, app = APP): AiCredentialClaims {
  return { acc: `acc-${tenant}`, tenant, app, inst: `inst-${tenant}`, iat: 1_780_000_000 };
}

/** Harness com o tenant A emitido e com saldo — o caso comum de cada teste. */
async function withTenantA(options: Parameters<typeof makeAiHarness>[0] = {}) {
  const harness = await makeAiHarness(options);
  const { credential, claims } = await harness.issue(SLUG_A);
  harness.seed(ACC_A, { allowanceTotal: 100 });
  return { ...harness, credential, claims };
}

// ---- Credencial -------------------------------------------------------------

describe('credencial de serviço de IA', () => {
  it('só é aceita pela raiz que a assinou e não sobrevive a adulteração', () => {
    const credential = mintAiCredential(claimsFor(SLUG_A), API_KEY);

    expect(verifyAiCredential(credential, API_KEY)).toMatchObject({ tenant: SLUG_A });
    expect(verifyAiCredential(credential, 'outra-raiz-0123456789abcdef')).toBeNull();

    const [prefix, payload, mac] = credential.split('.');
    const forged = Buffer.from(JSON.stringify(claimsFor(SLUG_B))).toString('base64url');
    expect(verifyAiCredential(`${prefix}.${forged}.${mac}`, API_KEY)).toBeNull();
    expect(verifyAiCredential(`${prefix}.${payload}.${'A'.repeat(43)}`, API_KEY)).toBeNull();
    // A chave do operador não é uma credencial.
    expect(verifyAiCredential(API_KEY, API_KEY)).toBeNull();
  });
});

// ---- Autenticação e isolamento ---------------------------------------------

describe('gateway — autenticação e isolamento (AC-04, AC-08)', () => {
  it('responde à credencial registrada e atribui a chamada à conta certa', async () => {
    const { gateway, provider, credential, claims } = await withTenantA();

    const result = await gateway.handle({
      credential,
      operation: 'generate',
      systemPrompt: 'atenda o cliente',
      messages: [{ role: 'user', content: 'oi' }],
    });

    expect(result).toMatchObject({
      ok: true,
      operation: 'generate',
      billable: true,
      attribution: { accountId: claims.acc, appSlug: claims.app, installationId: claims.inst },
    });
    // O provedor recebeu a chave; o chamador não a viu em momento algum.
    expect(provider.requests[0]!.connection.apiKey).toBe(PROVIDER_KEY);
  });

  it('nega credencial órfã, revogada e de instância suspensa, dizendo por quê', async () => {
    const harness = await makeAiHarness();
    harness.addTenant(SLUG_A);
    harness.seed(ACC_A);

    // Assinada por esta raiz, mas órfã: nenhuma emissão viva corresponde a ela.
    const orphan = mintAiCredential(claimsFor(SLUG_A), API_KEY);
    await expect(harness.gateway.handle({ credential: orphan, operation: 'generate' })).resolves.toMatchObject({
      ok: false,
      reason: 'credential_revoked',
      detail: 'orphan',
    });

    const { credential } = await harness.issue(SLUG_A);
    await expect(harness.gateway.handle({ credential, operation: 'generate' })).resolves.toMatchObject({ ok: true });

    harness.db.tenants.get(SLUG_A)!.status = 'suspended';
    await expect(harness.gateway.handle({ credential, operation: 'generate' })).resolves.toMatchObject({
      ok: false,
      reason: 'credential_revoked',
      detail: 'tenant_inactive',
    });

    harness.db.tenants.get(SLUG_A)!.status = 'active';
    await revokeAiCredentialByCredential(harness.db, credential);
    await expect(harness.gateway.handle({ credential, operation: 'generate' })).resolves.toMatchObject({
      ok: false,
      reason: 'credential_revoked',
      detail: 'revoked',
    });
  });

  it('a credencial de um cliente não responde pelo outro', async () => {
    const { gateway, credential } = await withTenantA();

    // Mesma raiz, outro tenant: o registro é por impressão digital, então a
    // credencial de B não existe no registro e não abre nada.
    const credentialB = mintAiCredential(claimsFor(SLUG_B), API_KEY);
    await expect(gateway.handle({ credential: credentialB, operation: 'generate' })).resolves.toMatchObject({
      ok: false,
      reason: 'credential_revoked',
    });

    const result = await gateway.handle({ credential, operation: 'generate' });
    expect(result).toMatchObject({ ok: true, attribution: { accountId: ACC_A } });
  });

  it('sem credencial nenhuma, é recusa de autenticação', async () => {
    const { gateway } = await makeAiHarness();
    await expect(gateway.handle({ credential: '', operation: 'generate' })).resolves.toMatchObject({
      ok: false,
      reason: 'unauthenticated',
    });
  });
});

// ---- Operações e limites ----------------------------------------------------

describe('gateway — operações internas não são resposta comercial (AC-17)', () => {
  it('embed e memory não são cobráveis, e memory tem teto baixo de saída', async () => {
    const { gateway, provider, credential, store } = await withTenantA();

    const embed = await gateway.handle({ credential, operation: 'embed', text: 'produto' });
    expect(embed).toMatchObject({ ok: true, operation: 'embed', billable: false });

    const memory = await gateway.handle({
      credential,
      operation: 'memory',
      systemPrompt: 'extraia fatos',
      messages: [{ role: 'user', content: 'sou alérgico a camarão' }],
    });
    expect(memory).toMatchObject({ ok: true, operation: 'memory', billable: false });

    const memoryRequest = provider.requests.at(-1)!;
    expect(memoryRequest.maxOutputTokens).toBe(256);
    // Nenhuma das duas segurou unidade.
    expect(store.balanceOf(ACC_A, APP).allowanceUsed).toBe(0);

    // Gerar uma resposta comercial custa mais teto do que "lembrar de um fato".
    await gateway.handle({ credential, operation: 'generate', messages: [] });
    expect(provider.requests.at(-1)!.maxOutputTokens).toBe(1024);
  });

  it('entrada acima do teto é recusada antes de chegar ao provedor', async () => {
    const { gateway, provider, credential } = await withTenantA();

    const result = await gateway.handle({
      credential,
      operation: 'memory',
      systemPrompt: 'x'.repeat(9_000),
      messages: [],
    });

    expect(result).toMatchObject({ ok: false, reason: 'input_too_large' });
    expect(provider.requests).toHaveLength(0);
  });
});

// ---- Indisponibilidade e segredo -------------------------------------------

describe('gateway — indisponibilidade e não exposição de segredos (AC-04, AC-11)', () => {
  it('sem conexão configurada, recusa tipada em vez de resposta vazia — e sem segurar unidade', async () => {
    const { gateway, credential, store } = await withTenantA({ withConnection: false });

    await expect(gateway.handle({ credential, operation: 'generate' })).resolves.toMatchObject({
      ok: false,
      reason: 'no_connection',
    });
    expect(store.balanceOf(ACC_A, APP).allowanceUsed).toBe(0);
  });

  it('provedor fora do ar não vira sucesso, e o erro dele não vaza a chave', async () => {
    const { gateway, provider, credential } = await withTenantA();
    // Um erro de provedor que carrega a chave dentro da mensagem — acontece
    // quando o SDK ecoa a URL ou o header autenticado.
    provider.failWith = new Error(`401 from https://api.openai.com?key=${PROVIDER_KEY}`);

    const result = await gateway.handle({ credential, operation: 'generate' });

    expect(result).toMatchObject({ ok: false, reason: 'provider_unavailable' });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_KEY);
  });

  it('nenhuma resposta do gateway carrega a chave do provedor', async () => {
    const { gateway, credential } = await withTenantA();

    const responses = [
      await gateway.handle({ credential, operation: 'generate', messages: [] }),
      await gateway.handle({ credential, operation: 'embed', text: 'oi' }),
      await gateway.handle({ credential: 'pac1.invalida.x', operation: 'generate' }),
    ];

    for (const response of responses) {
      expect(JSON.stringify(response)).not.toContain(PROVIDER_KEY);
      expect(JSON.stringify(response)).not.toContain(API_KEY);
    }
  });

  it('a listagem administrativa é mascarada e nunca devolve a chave', async () => {
    const { connections } = await makeAiHarness();
    const list = await connections.list();

    expect(list).toHaveLength(1);
    expect(list[0]!.apiKeyMask).toBe('••••9911');
    expect(JSON.stringify(list)).not.toContain(PROVIDER_KEY);
  });
});

// ---- Medição imposta pelo gateway (gateway-ia-central) ---------------------

describe('gateway-ia-central — toda geração concedida tem unidade (AC-gic-08, AC-gic-10)', () => {
  it('AC-gic-08: gerando sem nunca reservar, concede franquia + extras e recusa a seguinte', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue(SLUG_A);
    harness.seed(ACC_A, { allowanceTotal: 2, extraRemaining: 1 });

    const outcomes = [];
    for (let index = 0; index < 4; index += 1) {
      const response = await harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });
      outcomes.push([response.statusCode, response.json().reason ?? 'ok']);
    }

    expect(outcomes).toEqual([
      [200, 'ok'],
      [200, 'ok'],
      [200, 'ok'],
      [403, 'exhausted'],
    ]);
    expect(harness.provider.requests).toHaveLength(3);
  });

  it('AC-gic-08: um gateway montado sem ledger recusa toda geração e avisa o operador', async () => {
    const harness = await makeAiHarness({ withLedger: false });
    const { credential } = await harness.issue(SLUG_A);

    const response = await harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ ok: false, reason: 'provider_unavailable' });
    expect(harness.provider.requests).toHaveLength(0);
    expect(harness.warnings.join('\n')).toMatch(/sem ledger/);
  });

  it('a resposta devolve a reserva que cobriu a geração', async () => {
    const { post, credential, store } = await withTenantA();

    const response = await post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    const reservationId = response.json().reservationId as string;

    expect(reservationId).toMatch(/^auto-/);
    expect(store.reservations.get(reservationId)).toMatchObject({ autoHeld: true, state: 'reserved' });
  });

  it('AC-gic-10: provedor fora do ar não segura unidade, nem auto-segurada nem a do app', async () => {
    const { post, provider, credential, store, ledger } = await withTenantA();
    provider.failWith = new Error('provider down');

    await post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    await ledger.reserve({ accountId: ACC_A, appSlug: APP, reservationId: 'r-app' });
    await post('/ai/gateway', { credential, operation: 'generate', messages: [], reservationId: 'r-app' });

    const balance = await ledger.balance(ACC_A, APP);
    // Só a reserva que o próprio app fez segue segurada — e sem vínculo.
    expect(balance.allowanceRemaining).toBe(99);
    expect(balance.pendingDeliveries).toBe(1);
    expect(store.reservations.get('r-app')?.generationBoundAt).toBeNull();
  });
});

describe('gateway-ia-central — a sequência do atendimento (AC-gic-09, RULE-gic-12)', () => {
  /**
   * Cada versão publicada do atendimento, pela ordem de chamadas que ela faz.
   * A primeira reserva e gera sem citar a reserva; a segunda passa a citar.
   */
  const versions = {
    'publicada (gera sem reservationId)': false,
    'atualizada (gera citando a reserva)': true,
  } as const;

  for (const [label, citesReservation] of Object.entries(versions)) {
    it(`AC-gic-09: ${label} — cada resposta entregue consome exatamente uma unidade`, async () => {
      const { post, credential, ledger } = await withTenantA();

      for (let index = 0; index < 5; index += 1) {
        const reservationId = `r-${index}`;
        const reserved = await post('/ai/usage/reserve', { credential, reservationId });
        expect(reserved.statusCode).toBe(200);

        const generated = await post('/ai/gateway', {
          credential,
          operation: 'generate',
          messages: [{ role: 'user', content: `mensagem ${index}` }],
          ...(citesReservation ? { reservationId } : {}),
        });
        expect(generated.json()).toMatchObject({ ok: true, reservationId });

        // O recibo de entrega chega depois e liquida a reserva.
        const settled = await post('/ai/usage/settle', { credential, reservationId });
        expect(settled.json()).toMatchObject({ ok: true, alreadySettled: false });
      }

      const balance = await ledger.balance(ACC_A, APP);
      expect(balance.allowanceRemaining).toBe(95);
      expect(balance.pendingDeliveries).toBe(0);
    });
  }

  it('AC-gic-09: recibo repetido não debita de novo, e memória no meio não custa nada', async () => {
    const { post, credential, ledger } = await withTenantA();

    await post('/ai/usage/reserve', { credential, reservationId: 'r-1', messageRef: 'wamid-1' });
    await post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    await post('/ai/gateway', { credential, operation: 'memory', messages: [{ role: 'user', content: 'fato' }] });
    await post('/ai/usage/settle', { credential, messageRef: 'wamid-1' });
    await post('/ai/usage/settle', { credential, messageRef: 'wamid-1' });

    expect((await ledger.balance(ACC_A, APP)).allowanceRemaining).toBe(99);
  });
});

describe('gateway-ia-central — assinatura que chega depois (AC-gic-26)', () => {
  it('AC-gic-26: credencial emitida antes de assinar; a IA passa a responder quando o feed chega', async () => {
    const harness = await makeAiHarness();
    harness.addTenant(SLUG_A);

    // Emitida pelo caminho hospedado, sem assinatura nenhuma ainda (D4).
    const tenantToken = mintTenantServiceToken({ accountId: ACC_A, slug: SLUG_A }, API_KEY, Date.now());
    const issued = await harness.post('/ai/credentials', { tenantToken, appSlug: APP, installationId: 'inst-1' });
    expect(issued.statusCode).toBe(201);
    const credential = issued.json().credential as string;

    const before = await harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    expect(before.json()).toMatchObject({ ok: false, reason: 'subscription_inactive' });

    const consumer = new BillingEventConsumer({
      ledger: harness.ledger,
      feed: {
        fetchPage: async () => ({
          items: [
            {
              eventId: 'renew-a',
              kind: 'renewal',
              accountId: ACC_A,
              appSlug: APP,
              cycleStart: '2026-09-01T00:00:00.000Z',
              cycleEnd: '2026-10-01T00:00:00.000Z',
            },
          ],
          nextCursor: null,
        }),
      },
      cursors: { read: async () => null, write: async () => undefined },
    });
    await consumer.syncOnce();

    // A mesma credencial, sem reinstalar nem reconectar.
    const after = await harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    expect(after.json()).toMatchObject({ ok: true, billable: true });
  });
});

describe('gateway-ia-central — conteúdo não fica em lugar nenhum (AC-gic-20, RULE-gic-10)', () => {
  it('AC-gic-20: o texto enviado não aparece em log, banco nem na lista de consumo', async () => {
    const CANARY = 'CANARIO-CONVERSA-7f3a9c';
    const lines: string[] = [];
    const harness = await makeAiHarness({
      logger: { level: 'trace', stream: { write: (line: string) => lines.push(line) } },
    });
    const { credential } = await harness.issue(SLUG_A);
    harness.seed(ACC_A);

    await harness.post('/ai/gateway', {
      credential,
      operation: 'generate',
      systemPrompt: `sistema ${CANARY}`,
      messages: [{ role: 'user', content: `cliente ${CANARY}` }],
    });
    harness.provider.failWith = new Error(`falha ecoando ${CANARY}`);
    await harness.post('/ai/gateway', {
      credential,
      operation: 'memory',
      messages: [{ role: 'user', content: CANARY }],
    });
    // Corpo inválido: a recusa nomeia o campo, nunca repete o valor.
    const invalid = await harness.post('/ai/gateway', {
      credential,
      operation: 'generate',
      systemPrompt: CANARY,
      messages: [{ role: 'user', content: 42 }],
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.body).not.toContain(CANARY);

    const usage = await harness.api.inject({
      method: 'GET',
      url: '/admin/ai/usage',
      headers: { [HOSTING_API_KEY_HEADER]: API_KEY },
    });

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(CANARY);
    expect(usage.body).not.toContain(CANARY);
    const persisted = JSON.stringify({
      credentials: harness.db.credentials,
      balances: [...harness.store.balances.values()],
      reservations: [...harness.store.reservations.values()],
      events: [...harness.store.events.values()],
    });
    expect(persisted).not.toContain(CANARY);
    // A credencial também não vai para o log (RULE-gic-19).
    expect(lines.join('\n')).not.toContain(credential);
  });
});

// ---- Superfície HTTP --------------------------------------------------------

describe('rotas de IA no servidor de hosting (AC-11, AC-gic-05)', () => {
  it('a superfície administrativa não existe fora do deployment administrativo', async () => {
    const { api } = await makeAiHarness({ adminSurface: false });
    const response = await api.inject({
      method: 'GET',
      url: '/admin/llm/connections',
      headers: { [HOSTING_API_KEY_HEADER]: API_KEY },
    });
    // 404 e não 403: dizer "proibido" já contaria que a rota existe.
    expect(response.statusCode).toBe(404);
  });

  it('a superfície administrativa exige a chave do operador', async () => {
    const { api } = await makeAiHarness();
    const withoutKey = await api.inject({ method: 'GET', url: '/admin/llm/connections' });
    expect(withoutKey.statusCode).toBe(401);

    const withKey = await api.inject({
      method: 'GET',
      url: '/admin/llm/connections',
      headers: { [HOSTING_API_KEY_HEADER]: API_KEY },
    });
    expect(withKey.statusCode).toBe(200);
    expect(withKey.body).not.toContain(PROVIDER_KEY);
  });

  it('o gateway não aceita a chave do operador no lugar da credencial', async () => {
    const { post } = await makeAiHarness();
    const response = await post('/ai/gateway', { credential: API_KEY, operation: 'generate', messages: [] });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ ok: false, reason: 'unauthenticated' });
  });

  it('emite credencial de app para um tenant ativo e recusa token forjado', async () => {
    const { post, addTenant } = await makeAiHarness();
    addTenant(SLUG_A);
    const tenantToken = mintTenantServiceToken({ accountId: ACC_A, slug: SLUG_A }, API_KEY, Date.now());

    const created = await post('/ai/credentials', { tenantToken, appSlug: APP, installationId: 'inst-1' });
    expect(created.statusCode).toBe(201);
    const credential = created.json().credential as string;
    expect(verifyAiCredential(credential, API_KEY)).toMatchObject({ tenant: SLUG_A, app: APP });

    const forged = await post('/ai/credentials', {
      tenantToken: mintTenantServiceToken({ accountId: 'x', slug: SLUG_A }, 'outra-raiz-0123456789', Date.now()),
      appSlug: APP,
      installationId: 'inst-1',
    });
    expect(forged.statusCode).toBe(401);
  });

  it('instância suspensa não recebe credencial nova', async () => {
    const { post, addTenant } = await makeAiHarness();
    addTenant(SLUG_A, 'suspended');
    const tenantToken = mintTenantServiceToken({ accountId: ACC_A, slug: SLUG_A }, API_KEY, Date.now());

    const response = await post('/ai/credentials', { tenantToken, appSlug: APP, installationId: 'inst-1' });
    expect(response.statusCode).toBe(403);
  });

  it('AC-gic-05: o app hospedado recebe a credencial pelo token de tenant e cada resposta mede uma unidade', async () => {
    const { post, addTenant, seed, ledger } = await makeAiHarness();
    addTenant(SLUG_A);
    seed(ACC_A, { allowanceTotal: 3 });
    const tenantToken = mintTenantServiceToken({ accountId: ACC_A, slug: SLUG_A }, API_KEY, Date.now());

    const credential = (await post('/ai/credentials', { tenantToken, appSlug: APP, installationId: 'inst-1' })).json()
      .credential as string;
    const response = await post('/ai/gateway', {
      credential,
      operation: 'generate',
      systemPrompt: 'atenda',
      messages: [{ role: 'user', content: 'oi' }],
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, billable: true });
    expect(response.body).not.toContain(PROVIDER_KEY);
    expect((await ledger.balance(ACC_A, APP)).allowanceRemaining).toBe(2);
  });

  it('AC-gic-23: o saldo diz se há Conexão LLM habilitada, sem chamar o provedor', async () => {
    const ready = await withTenantA();
    const missing = await withTenantA({ withConnection: false });

    const withConnection = (await ready.post('/ai/usage/balance', { credential: ready.credential })).json();
    const withoutConnection = (await missing.post('/ai/usage/balance', { credential: missing.credential })).json();

    expect(withConnection).toMatchObject({ ok: true, connectionReady: true });
    expect(withoutConnection).toMatchObject({ ok: true, connectionReady: false });
    expect(ready.provider.calls + missing.provider.calls).toBe(0);
  });

  it('a chamada concedida grava o último uso da credencial', async () => {
    const { post, credential, db } = await withTenantA();

    expect(db.credentialFor(credential)?.lastUsedAt).toBeNull();
    await post('/ai/gateway', { credential, operation: 'embed', text: 'oi' });
    expect(db.credentialFor(credential)?.lastUsedAt).toBeInstanceOf(Date);
  });
});
