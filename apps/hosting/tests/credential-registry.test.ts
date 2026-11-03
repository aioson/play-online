// gateway-ia-central Phase 1 — o registro de credenciais
// (CAP-gic-revocation, CAP-gic-remote-access, RULE-gic-09, RULE-gic-17,
// AC-gic-29 do lado do hosting).
//
// Revogar pela própria credencial é o que a desinstalação vai chamar (Fase 2):
// ela tem a credencial e mais nada. Por isso a revogação precisa ser
// idempotente — "não existe" e "já revogada" são confirmação, não erro — e o
// selo precisa continuar valendo, para ninguém revogar a credencial dos outros
// com uma string inventada.

import { describe, expect, it } from 'vitest';

import { mintAiCredential } from '../src/llm/gateway.js';
import { mintTenantServiceToken } from '../src/provisioner.js';
import { API_KEY, APP, makeAiHarness } from './helpers/ai-harness.js';
import { makePublicAiHarness } from './helpers/public-ai-harness.js';

const TENANT = 'cliente-registro';
const ACCOUNT = `acc-${TENANT}`;

describe('revogação pela própria credencial (IF-gic-04, RULE-gic-09)', () => {
  it('revoga, e a chamada seguinte é credential_revoked em toda rota', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue(TENANT);
    harness.seed(ACCOUNT);

    const revoked = await harness.post('/ai/credentials/revoke', { credential });
    expect(revoked.statusCode).toBe(200);
    expect(revoked.json()).toEqual({ ok: true, alreadyRevoked: false });

    const gateway = await harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    const balance = await harness.post('/ai/usage/balance', { credential });
    expect(gateway.json()).toMatchObject({ reason: 'credential_revoked', detail: 'revoked' });
    expect(balance.statusCode).toBe(403);
  });

  it('revogar de novo, ou revogar o que nunca foi registrado, confirma sem erro', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue(TENANT);

    await harness.post('/ai/credentials/revoke', { credential });
    const again = await harness.post('/ai/credentials/revoke', { credential });
    expect(again.json()).toEqual({ ok: true, alreadyRevoked: true });

    const neverIssued = mintAiCredential(
      { acc: ACCOUNT, tenant: TENANT, app: APP, inst: 'inst-fantasma', iat: 1 },
      API_KEY,
    );
    const orphan = await harness.post('/ai/credentials/revoke', { credential: neverIssued });
    expect(orphan.json()).toEqual({ ok: true, alreadyRevoked: true });
  });

  it('um selo inválido é 401 e não revoga nada', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue(TENANT);

    const forged = await harness.post('/ai/credentials/revoke', { credential: `${credential}x` });
    expect(forged.statusCode).toBe(401);
    expect(harness.db.credentialFor(credential)?.revokedAt).toBeNull();
  });

  it('a rota antiga de revogação por token de tenant não existe mais', async () => {
    const harness = await makeAiHarness();
    const response = await harness.api.inject({ method: 'DELETE', url: '/ai/credentials', payload: {} });
    expect(response.statusCode).toBe(404);
  });

  it('reemitir aposenta a credencial anterior do mesmo tenant e app', async () => {
    const harness = await makeAiHarness();
    harness.seed(ACCOUNT);
    const first = await harness.issue(TENANT);
    // Outro instante de emissão: a credencial é outra string, com outro hash.
    const second = await harness.issue(TENANT, { iat: 1_780_000_060 });
    expect(second.credential).not.toBe(first.credential);

    const old = await harness.post('/ai/gateway', { credential: first.credential, operation: 'generate', messages: [] });
    const fresh = await harness.post('/ai/gateway', { credential: second.credential, operation: 'generate', messages: [] });
    expect(old.json()).toMatchObject({ reason: 'credential_revoked', detail: 'orphan' });
    expect(fresh.json()).toMatchObject({ ok: true });
  });
});

describe('uma credencial por (instalação, app) — Fase 3 (AC-gic-34, RULE-gic-18)', () => {
  const GENERATE = { operation: 'generate', messages: [{ role: 'user', content: 'Oi' }] };

  it('AC-gic-34: dois VPS da mesma conta e app — reemitir num aposenta só a dele', async () => {
    let clock = Date.parse('2026-09-10T12:00:00.000Z');
    const harness = await makePublicAiHarness({ now: () => clock });
    harness.seed('usr_duas_lojas');
    // Cada emissão num segundo diferente: a credencial carrega o instante.
    const claim = async (installationId: string) => {
      clock += 1_000;
      return (await harness.claim({ installationId, accountId: 'usr_duas_lojas' })).json().credential as string;
    };

    const lojaCentro = await claim('inst-loja-centro');
    const lojaBairro = await claim('inst-loja-bairro');
    const lojaCentroNova = await claim('inst-loja-centro');

    const old = await harness.post('/ai/gateway', { credential: lojaCentro, ...GENERATE });
    expect(old.json()).toMatchObject({ reason: 'credential_revoked', detail: 'orphan' });
    expect((await harness.post('/ai/gateway', { credential: lojaBairro, ...GENERATE })).statusCode).toBe(200);
    expect((await harness.post('/ai/gateway', { credential: lojaCentroNova, ...GENERATE })).statusCode).toBe(200);
    // As duas lojas consomem o mesmo saldo do (conta, app).
    expect((await harness.ledger.balance('usr_duas_lojas', APP)).allowanceRemaining).toBe(8);
  });

  it('AC-gic-34: a mesma chave vale para o hospedado — dois tenants da mesma conta não se aposentam', async () => {
    const harness = await makeAiHarness();
    harness.seed('acc-comum');
    const loja = await harness.issue('loja-a', { acc: 'acc-comum' });
    const filial = await harness.issue('loja-b', { acc: 'acc-comum' });
    await harness.issue('loja-a', { acc: 'acc-comum', iat: 1_780_000_060 });

    const old = await harness.post('/ai/gateway', { credential: loja.credential, ...GENERATE });
    expect(old.json()).toMatchObject({ detail: 'orphan' });
    expect((await harness.post('/ai/gateway', { credential: filial.credential, ...GENERATE })).statusCode).toBe(200);
  });

  it('revogar por posse perdida vira detail ownership_lost, não revoked', async () => {
    const harness = await makePublicAiHarness();
    harness.seed('usr_vendeu');
    const credential = (await harness.claim({ installationId: 'inst-vendida', accountId: 'usr_vendeu' })).json().credential;
    Object.assign(harness.db.credentialFor(credential)!, { revokedAt: new Date(), revokedReason: 'ownership_lost' });

    expect((await harness.post('/ai/usage/balance', { credential })).json()).toMatchObject({
      reason: 'credential_revoked',
      detail: 'ownership_lost',
    });
  });
});

describe('apps que o operador serve (AC-gic-29, RULE-gic-17)', () => {
  it('AC-gic-29: app fora da lista não recebe credencial pelo token de tenant', async () => {
    const harness = await makeAiHarness({ servedApps: [APP] });
    harness.addTenant(TENANT);
    const tenantToken = mintTenantServiceToken({ accountId: ACCOUNT, slug: TENANT }, API_KEY, Date.now());

    const response = await harness.post('/ai/credentials', {
      tenantToken,
      appSlug: 'agenda-pwa',
      installationId: 'inst-1',
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: 'app_not_served' });
    expect(harness.db.credentials).toHaveLength(0);
  });

  it('AC-gic-29: com a lista vazia, nenhum app recebe credencial', async () => {
    const harness = await makeAiHarness({ servedApps: [] });
    harness.addTenant(TENANT);
    const tenantToken = mintTenantServiceToken({ accountId: ACCOUNT, slug: TENANT }, API_KEY, Date.now());

    const response = await harness.post('/ai/credentials', { tenantToken, appSlug: APP, installationId: 'inst-1' });
    expect(response.json()).toMatchObject({ error: 'app_not_served' });
  });

  it('AC-gic-29: app retirado da lista passa a credential_revoked em todas as rotas', async () => {
    const harness = await makeAiHarness({ servedApps: [APP] });
    const { credential } = await harness.issue(TENANT);
    harness.seed(ACCOUNT);
    expect((await harness.post('/ai/usage/balance', { credential })).statusCode).toBe(200);

    harness.servedApps.delete(APP);

    for (const [url, body] of [
      ['/ai/gateway', { operation: 'generate', messages: [] }],
      ['/ai/gateway', { operation: 'embed', text: 'x' }],
      ['/ai/usage/reserve', { reservationId: 'r1' }],
      ['/ai/usage/settle', { reservationId: 'r1' }],
      ['/ai/usage/release', { reservationId: 'r1' }],
      ['/ai/usage/balance', {}],
    ] as const) {
      const response = await harness.post(url, { credential, ...body });
      expect(response.statusCode, url).toBe(403);
      expect(response.json(), url).toMatchObject({ reason: 'credential_revoked', detail: 'app_not_served' });
    }
  });

  it('AC-gic-29: conta sem assinatura vinda do feed deste operador não é atendida', async () => {
    const harness = await makeAiHarness();
    const { credential } = await harness.issue(TENANT);
    // Nenhum evento do feed para esta conta: não existe saldo, não existe assinatura.

    const response = await harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });
    expect(response.json()).toMatchObject({ ok: false, reason: 'subscription_inactive' });
    expect(harness.provider.calls).toBe(0);
  });
});
