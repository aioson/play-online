// gateway-ia-central Phase 3 — a superfície pública do gateway de IA
// (CAP-gic-remote-access, CAP-gic-ownership-proof; AC-gic-02, AC-gic-06,
// AC-gic-30, AC-gic-32, AC-gic-33; RULE-gic-15, RULE-gic-19, RULE-gic-20).
//
// `buildPublicAiApi` de verdade, com a política, o ledger, o limitador e o
// verificador de produção, pelo `inject` — o caminho que o core de um Play num
// VPS usa, atrás da borda.

import { describe, expect, it } from 'vitest';

import { credentialFingerprint, issueAiCredential } from '../src/llm/gateway.js';
import { PublicAiBootError, buildPublicAiApi, carriesSecretInQuery } from '../src/api/public-ai-server.js';
import { API_KEY, APP } from './helpers/ai-harness.js';
import { CREDENTIAL_KEY, makePublicAiHarness, type PublicAiHarness } from './helpers/public-ai-harness.js';
import { tamper } from './helpers/proof-keys.js';

const INSTALLATION = '01a08d74-2b0d-70f9-9b0c-4ed87934d70c';
const OTHER_INSTALLATION = '01a08d74-2b0d-70f9-9b0c-000000000002';
const ACCOUNT = 'usr_dono_vps';
const PROMPT = { operation: 'generate', messages: [{ role: 'user', content: 'Oi' }] };

async function claimed(harness: PublicAiHarness, installationId = INSTALLATION, accountId = ACCOUNT) {
  const response = await harness.claim({ installationId, accountId });
  expect(response.statusCode).toBe(201);
  return (response.json() as { credential: string }).credential;
}

describe('só as rotas de app existem pela internet (AC-gic-02, RULE-gic-19)', () => {
  it('AC-gic-02: admin, emissão por pts1, ciclo de vida de tenant e páginas da borda não respondem', async () => {
    const harness = await makePublicAiHarness();
    const forbidden: Array<['GET' | 'POST' | 'DELETE', string]> = [
      ['GET', '/admin/ai/usage'],
      ['POST', '/admin/ai/usage/pause'],
      ['GET', '/admin/llm/connections'],
      ['POST', '/ai/credentials'],
      ['POST', '/tenants'],
      ['GET', '/tenants/cliente'],
      ['DELETE', '/tenants/cliente'],
      ['GET', '/edge/ask'],
      ['GET', '/blocked/cliente'],
      ['GET', '/not-found'],
    ];
    for (const [method, url] of forbidden) {
      const response = await harness.api.inject({ method, url, payload: method === 'GET' ? undefined : {} });
      expect(response.statusCode, `${method} ${url}`).toBe(404);
      expect(response.json()).toEqual({ error: 'not_found' });
    }
  });

  it('as rotas de app existem (corpo vazio é 400, não 404)', async () => {
    const harness = await makePublicAiHarness();
    for (const url of ['/ai/gateway', '/ai/usage/balance', '/ai/usage/reserve', '/ai/credentials/claim', '/ai/credentials/revoke']) {
      expect((await harness.post(url, {})).statusCode, url).toBe(400);
    }
  });

  it('OQ-6: uma credencial hospedada (pac1) não vale na superfície pública', async () => {
    const harness = await makePublicAiHarness();
    const hosted = await issueAiCredential(
      harness.db,
      { acc: 'acc-cliente', tenant: 'cliente', app: APP, inst: 'inst-cliente', iat: 1_780_000_000 },
      API_KEY,
    );
    const response = await harness.post('/ai/gateway', { credential: hosted, ...PROMPT });
    expect(response.json()).toMatchObject({ ok: false, reason: 'unauthenticated' });
    expect((await harness.post('/ai/usage/balance', { credential: hosted })).statusCode).toBe(401);
    expect(harness.provider.calls).toBe(0);
  });
});

describe('emissão por prova de posse (AC-gic-06, IF-gic-03)', () => {
  it('AC-gic-06: prova válida emite pac2, que gera e é contada no saldo da conta', async () => {
    const harness = await makePublicAiHarness();
    harness.seed(ACCOUNT);
    const credential = await claimed(harness);

    expect(credential.startsWith('pac2.')).toBe(true);
    expect(harness.db.credentialFor(credential)).toMatchObject({
      accountId: ACCOUNT,
      installationId: INSTALLATION,
      appSlug: APP,
      installationKind: 'vps',
      tenantSlug: null,
    });

    const response = await harness.post('/ai/gateway', { credential, ...PROMPT });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, billable: true, attribution: { accountId: ACCOUNT, installationId: INSTALLATION } });
    expect((await harness.ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(9);
  });

  it('D9: o e-mail só é gravado quando a prova o trouxe', async () => {
    const harness = await makePublicAiHarness();
    const proof = harness.keys.proofFor({ installationId: INSTALLATION, accountId: ACCOUNT, appSlug: APP }, { email: 'dona@lanchonete.test' });
    const response = await harness.post('/ai/credentials/claim', { proof, installationId: INSTALLATION, appSlug: APP, accountId: ACCOUNT });
    expect(harness.db.credentialFor(response.json().credential)?.accountEmail).toBe('dona@lanchonete.test');
  });

  it('AC-gic-06: os seis casos de recusa têm motivo próprio, não emitem e não aposentam a credencial em uso', async () => {
    let clock = Date.parse('2026-09-10T12:00:00.000Z');
    const harness = await makePublicAiHarness({ now: () => clock });
    harness.seed(ACCOUNT);
    const body = (proof: unknown, overrides: Record<string, string> = {}) => ({
      proof,
      installationId: INSTALLATION,
      appSlug: APP,
      accountId: ACCOUNT,
      ...overrides,
    });
    // A prova nasce na hora da tentativa: entre uma recusa e outra o relógio
    // anda para passar da espera de emissão (AC-gic-30), que começa na 3ª.
    const fresh = (overrides = {}, installationId = INSTALLATION) =>
      harness.keys.proofFor({ installationId, accountId: ACCOUNT, appSlug: APP }, overrides, harness.nowSeconds());

    const reused = fresh();
    const emitted = await harness.post('/ai/credentials/claim', body(reused));
    expect(emitted.statusCode).toBe(201);
    const inUse = emitted.json().credential as string;

    const cases: Array<[string, () => Record<string, unknown>, Record<string, unknown>]> = [
      ['já usada', () => body(reused), { reason: 'proof_reused' }],
      ['adulterada', () => body(tamper(fresh())), { reason: 'proof_invalid' }],
      [
        'vencida',
        () => body(fresh({ iat: harness.nowSeconds() - 400, exp: harness.nowSeconds() - 100 })),
        { reason: 'proof_expired' },
      ],
      ['de outra conta', () => body(fresh(), { accountId: 'usr_outra_conta' }), { reason: 'proof_mismatch', detail: 'account' }],
      [
        'de outra instalação',
        () => body(fresh({}, OTHER_INSTALLATION)),
        { reason: 'proof_mismatch', detail: 'installation' },
      ],
      ['de outro operador', () => body(fresh({ aud: 'https://ia.concorrente.test' })), { reason: 'proof_wrong_audience' }],
    ];

    for (const [label, payload, expected] of cases) {
      const response = await harness.post('/ai/credentials/claim', payload());
      expect(response.statusCode, label).toBe(403);
      expect(response.json(), label).toMatchObject({ ok: false, ...expected });
      expect(response.json(), label).not.toHaveProperty('credential');
      clock += 60 * 60_000;
    }

    // Nenhuma recusa tocou no registro: a credencial em uso segue a única da
    // instalação, e gera.
    const rows = harness.db.credentials.filter((row) => row.installationId === INSTALLATION);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.credentialHash).toBe(credentialFingerprint(inUse));
    expect((await harness.post('/ai/gateway', { credential: inUse, ...PROMPT })).statusCode).toBe(200);
  });

  it('app fora da lista do operador não recebe credencial (RULE-gic-17)', async () => {
    const harness = await makePublicAiHarness({ servedApps: ['outro-app'] });
    const response = await harness.claim({ installationId: INSTALLATION, accountId: ACCOUNT });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ reason: 'app_not_served' });
    expect(harness.db.credentials).toHaveLength(0);
  });

  it('revogar pela própria credencial funciona na superfície pública (IF-gic-04)', async () => {
    const harness = await makePublicAiHarness();
    harness.seed(ACCOUNT);
    const credential = await claimed(harness);

    expect((await harness.post('/ai/credentials/revoke', { credential })).json()).toEqual({ ok: true, alreadyRevoked: false });
    expect((await harness.post('/ai/gateway', { credential, ...PROMPT })).json()).toMatchObject({
      reason: 'credential_revoked',
      detail: 'revoked',
    });
  });
});

describe('limites da superfície pública (AC-gic-30, RULE-gic-15)', () => {
  it('AC-gic-30: acima do limite por IP, qualquer rota pública é 429 — inclusive antes de autenticar', async () => {
    const harness = await makePublicAiHarness({ ipPerMinute: 3 });
    for (let index = 0; index < 3; index += 1) {
      expect((await harness.post('/ai/usage/balance', {}, '198.51.100.77')).statusCode).toBe(400);
    }
    const blocked = await harness.post('/ai/credentials/claim', {}, '198.51.100.77');
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    // Outro cliente atrás da mesma borda tem a própria janela.
    expect((await harness.post('/ai/usage/balance', {}, '198.51.100.78')).statusCode).toBe(400);
  });

  it('AC-gic-30: a emissão por instalação espera mais a cada falha seguida, e um acerto zera', async () => {
    let clock = Date.parse('2026-09-10T12:00:00.000Z');
    const harness = await makePublicAiHarness({ now: () => clock });
    const wrong = () =>
      harness.post('/ai/credentials/claim', {
        proof: tamper(harness.keys.proofFor({ installationId: INSTALLATION, accountId: ACCOUNT, appSlug: APP }, {}, harness.nowSeconds())),
        installationId: INSTALLATION,
        appSlug: APP,
        accountId: ACCOUNT,
      });

    // Três falhas seguidas: a partir daí, espera de 1 min — nem a prova certa passa.
    for (let index = 0; index < 3; index += 1) expect((await wrong()).statusCode).toBe(403);
    const blocked = await harness.claim({ installationId: INSTALLATION, accountId: ACCOUNT });
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBe(60);

    clock += 61_000;
    expect((await wrong()).statusCode).toBe(403);
    const longer = await harness.claim({ installationId: INSTALLATION, accountId: ACCOUNT });
    expect(Number(longer.headers['retry-after'])).toBe(120);

    clock += 121_000;
    expect((await harness.claim({ installationId: INSTALLATION, accountId: ACCOUNT })).statusCode).toBe(201);
    // Outra instalação nunca esteve em espera.
    expect((await harness.claim({ installationId: OTHER_INSTALLATION, accountId: ACCOUNT })).statusCode).toBe(201);
  });
});

describe('nada de segredo em URL, log ou CORS (AC-gic-32)', () => {
  it('AC-gic-32: credencial ou prova em query string é 400 — pelo nome ou pelo formato', async () => {
    const harness = await makePublicAiHarness();
    for (const url of ['/ai/gateway?credential=pac2.abc.def', '/ai/usage/balance?x=pac2.abc.def', '/ai/credentials/claim?proof=%7B%7D']) {
      const response = await harness.api.inject({ method: 'POST', url, payload: {} });
      expect(response.statusCode, url).toBe(400);
      expect(response.json()).toMatchObject({ error: 'credential_in_query' });
    }
    expect(carriesSecretInQuery('/ai/gateway')).toBe(false);
    expect(carriesSecretInQuery('/ai/gateway?lang=pt')).toBe(false);
  });

  it('AC-gic-32: nenhuma resposta libera outra origem, nem no preflight', async () => {
    const harness = await makePublicAiHarness();
    const preflight = await harness.api.inject({
      method: 'OPTIONS',
      url: '/ai/gateway',
      headers: { origin: 'https://site-malicioso.test', 'access-control-request-method': 'POST' },
    });
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();

    const post = await harness.api.inject({
      method: 'POST',
      url: '/ai/gateway',
      headers: { origin: 'https://site-malicioso.test' },
      payload: {},
    });
    expect(post.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('AC-gic-32: credencial e prova canário não aparecem no log — nem em query string, nem em JSON quebrado', async () => {
    const harness = await makePublicAiHarness();
    harness.seed(ACCOUNT);
    const proof = harness.keys.proofFor({ installationId: INSTALLATION, accountId: ACCOUNT, appSlug: APP });
    const credential = (
      await harness.post('/ai/credentials/claim', { proof, installationId: INSTALLATION, appSlug: APP, accountId: ACCOUNT })
    ).json().credential as string;

    await harness.post('/ai/gateway', { credential, ...PROMPT });
    await harness.post('/ai/credentials/claim', { proof, installationId: INSTALLATION, appSlug: APP, accountId: ACCOUNT });
    await harness.api.inject({ method: 'POST', url: `/ai/gateway?credential=${credential}`, payload: {} });
    await harness.api.inject({
      method: 'POST',
      url: '/ai/gateway',
      headers: { 'content-type': 'application/json' },
      payload: `{"credential":"${credential}", quebrado`,
    });

    const log = harness.logLines.join('\n');
    expect(log.length).toBeGreaterThan(0);
    expect(log).not.toContain(credential);
    expect(log).not.toContain(credential.split('.')[2]);
    expect(log).not.toContain(proof.signature);
    expect(log).not.toContain(proof.payload);
    expect(log).not.toContain(CREDENTIAL_KEY);
  });
});

describe('não sobe incompleta (AC-gic-33, RULE-gic-20)', () => {
  it('AC-gic-33: sem ledger, limitador, política ou verificação de prova, recusa montar e diz o que falta', async () => {
    const harness = await makePublicAiHarness();
    const cases: Array<[string, Record<string, unknown>]> = [
      ['usage ledger', { ledger: null }],
      ['rate limiter', { limiter: null }],
      ['revocation policy', { policy: null }],
      ['proof public keys', { proofs: { ...harness.deps.proofs, keyset: null } }],
      ['used-proof store', { proofs: { ...harness.deps.proofs, used: null } }],
      ['gateway audience', { proofs: { ...harness.deps.proofs, audience: '' } }],
      ['VPS credential key', { credentialKey: 'curta' }],
    ];
    for (const [missing, override] of cases) {
      let error: unknown = null;
      try {
        buildPublicAiApi({ ...harness.deps, ...override });
      } catch (caught) {
        error = caught;
      }
      expect(error, missing).toBeInstanceOf(PublicAiBootError);
      expect((error as PublicAiBootError).missing).toEqual([missing]);
      expect((error as Error).message).toContain(missing);
    }
  });
});
