// gateway-ia-central Phase 1 — limites de entrada (CAP-gic-abuse-limits,
// RULE-gic-07, RULE-gic-16, AC-gic-31, SEC-SBD-01).
//
// Cada teto tem um caso de estouro, e cada caso confere as mesmas duas coisas:
// o provedor não foi chamado nenhuma vez e o saldo não mudou. Um teto que só
// recusa depois de gastar a unidade não protege nada.

import { describe, expect, it } from 'vitest';

import { AI_BODY_LIMIT_BYTES } from '../src/api/ai-routes.js';
import { APP, makeAiHarness } from './helpers/ai-harness.js';

const TENANT = 'cliente-limites';
const ACCOUNT = `acc-${TENANT}`;

async function harnessWithCredential() {
  const harness = await makeAiHarness();
  const { credential } = await harness.issue(TENANT);
  harness.seed(ACCOUNT, { allowanceTotal: 10, extraRemaining: 5 });
  return { ...harness, credential };
}

describe('corpo acima de 1 MiB (AC-gic-31)', () => {
  it('AC-gic-31: é 413 antes de autenticar e sem chamar o provedor', async () => {
    const { api, provider, store } = await harnessWithCredential();
    const before = store.balanceOf(ACCOUNT, APP);

    const response = await api.inject({
      method: 'POST',
      url: '/ai/gateway',
      headers: { 'content-type': 'application/json' },
      // Credencial inventada: se autenticasse primeiro, a resposta seria 403.
      payload: JSON.stringify({
        credential: 'pac1.nao.existe',
        operation: 'generate',
        systemPrompt: 'x'.repeat(AI_BODY_LIMIT_BYTES + 1),
      }),
    });

    expect(response.statusCode).toBe(413);
    expect(provider.calls).toBe(0);
    expect(store.balanceOf(ACCOUNT, APP)).toEqual(before);
  });
});

describe('forma do conteúdo (AC-gic-31)', () => {
  it.each([
    ['número', 42],
    ['objeto solto', { texto: 'oi' }],
    ['parte de tipo desconhecido', [{ type: 'audio', data: 'AAAA' }]],
    ['parte de texto sem texto', [{ type: 'text' }]],
    ['imagem sem URL', [{ type: 'image_url', image_url: {} }]],
  ])('AC-gic-31: content como %s é 400 e não chega ao provedor', async (_label, content) => {
    const { post, provider, credential } = await harnessWithCredential();

    const response = await post('/ai/gateway', {
      credential,
      operation: 'generate',
      messages: [{ role: 'user', content }],
    });

    expect(response.statusCode).toBe(400);
    expect(provider.calls).toBe(0);
  });

  it('as duas formas que o atendimento manda passam: texto e partes tipadas', async () => {
    const { post, credential } = await harnessWithCredential();

    const text = await post('/ai/gateway', { credential, operation: 'generate', messages: [{ role: 'user', content: 'oi' }] });
    const parts = await post('/ai/gateway', {
      credential,
      operation: 'generate',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'olha a foto' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
          ],
        },
      ],
    });

    expect(text.statusCode).toBe(200);
    expect(parts.statusCode).toBe(200);
  });
});

describe('tetos por operação e por campo (RULE-gic-16, AC-gic-31)', () => {
  // Tetos que o gateway confere depois de autenticar: a recusa é tipada.
  it.each([
    ['generate acima de 24.000 caracteres', { operation: 'generate', systemPrompt: 'x'.repeat(24_001) }],
    ['embed acima de 8.000 caracteres', { operation: 'embed', text: 'x'.repeat(8_001) }],
    ['memory acima de 8.000 caracteres', { operation: 'memory', systemPrompt: 'x'.repeat(8_001) }],
  ])('AC-gic-31: %s é input_too_large sem consumir saldo', async (_label, body) => {
    const { post, provider, store, credential } = await harnessWithCredential();
    const before = store.balanceOf(ACCOUNT, APP);

    const response = await post('/ai/gateway', { credential, messages: [], ...body });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ ok: false, reason: 'input_too_large' });
    expect(provider.calls).toBe(0);
    expect(store.balanceOf(ACCOUNT, APP)).toEqual(before);
    expect(store.reservations.size).toBe(0);
  });

  // Tetos de campo, recusados pela validação antes de qualquer outra coisa.
  it.each([
    ['mais de 200 mensagens', { operation: 'generate', messages: Array.from({ length: 201 }, () => ({ role: 'user', content: 'a' })) }],
    ['systemPrompt acima de 40.000 caracteres', { operation: 'generate', systemPrompt: 'x'.repeat(40_001) }],
    ['text acima de 40.000 caracteres', { operation: 'embed', text: 'x'.repeat(40_001) }],
  ])('AC-gic-31: %s é 400 sem consumir saldo', async (_label, body) => {
    const { post, provider, store, credential } = await harnessWithCredential();
    const before = store.balanceOf(ACCOUNT, APP);

    const response = await post('/ai/gateway', { credential, ...body });

    expect(response.statusCode).toBe(400);
    expect(provider.calls).toBe(0);
    expect(store.balanceOf(ACCOUNT, APP)).toEqual(before);
  });

  it('AC-gic-31: credencial acima de 4.096 caracteres é 400', async () => {
    const { post, provider } = await harnessWithCredential();
    const response = await post('/ai/gateway', { credential: 'p'.repeat(4_097), operation: 'generate' });
    expect(response.statusCode).toBe(400);
    expect(provider.calls).toBe(0);
  });

  it('AC-gic-31: o teto de saída é do operador — 1.024 em generate, 256 em memory — e o corpo não o muda', async () => {
    const { post, provider, credential } = await harnessWithCredential();

    await post('/ai/gateway', { credential, operation: 'generate', messages: [], maxOutputTokens: 100_000 });
    await post('/ai/gateway', { credential, operation: 'memory', messages: [], max_tokens: 100_000 });

    expect(provider.requests.map((request) => request.maxOutputTokens)).toEqual([1024, 256]);
  });
});
