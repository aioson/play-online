// gateway-ia-central — o mesmo app nos dois modos (CAP-gic-remote-access;
// AC-gic-04, RULE-gic-03).
//
// O atendimento não sabe onde o Play roda: ele lê `PLAY_AI_GATEWAY_URL` e
// `PLAY_AI_CREDENTIAL` e faz sempre as mesmas chamadas (`lib/ai-usage.ts` e
// `lib/llm-router.ts` do atendimento-pwa): saldo, reserva com `reservationId` e
// `messageRef`, `generate` citando a reserva, liquidação pelo recibo, `embed`
// para a busca, liberação de uma reserva que falhou. Aqui a mesma sequência,
// byte a byte, roda contra a superfície privada com a credencial hospedada
// (`pac1`) e contra a pública com a credencial de VPS (`pac2`) — e as respostas
// precisam ter a mesma forma e o mesmo efeito no saldo. Nenhuma configuração a
// mais do lado do app.

import { describe, expect, it } from 'vitest';

import { makeAiHarness } from './helpers/ai-harness.js';
import { makePublicAiHarness } from './helpers/public-ai-harness.js';

type Post = (url: string, payload: Record<string, unknown>) => Promise<{ statusCode: number; json(): unknown }>;

/** As chamadas do atendimento, na ordem em que ele as faz para uma mensagem. */
async function supportConversation(post: Post, credential: string) {
  const call = async (url: string, payload: Record<string, unknown>) => {
    const response = await post(url, { credential, ...payload });
    return { status: response.statusCode, body: response.json() as Record<string, unknown> };
  };
  const shape = (body: Record<string, unknown>) => Object.keys(body).sort();

  const before = await call('/ai/usage/balance', {});
  const reserve = await call('/ai/usage/reserve', { reservationId: 'res-1', messageRef: 'wamid.1' });
  const generate = await call('/ai/gateway', {
    operation: 'generate',
    reservationId: 'res-1',
    systemPrompt: 'Você é o atendente da Lanchonete X.',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Tem cachorro-quente?' }] }],
  });
  const settle = await call('/ai/usage/settle', { messageRef: 'wamid.1' });
  const embed = await call('/ai/gateway', { operation: 'embed', text: 'Horário: 18h às 23h' });
  const failedReserve = await call('/ai/usage/reserve', { reservationId: 'res-2', messageRef: 'wamid.2' });
  const release = await call('/ai/usage/release', { reservationId: 'res-2' });
  const after = await call('/ai/usage/balance', {});

  const balanceOf = (body: Record<string, unknown>) => body.balance as { allowanceRemaining: number; extraRemaining: number };
  return {
    statuses: [before, reserve, generate, settle, embed, failedReserve, release, after].map((step) => step.status),
    shapes: {
      balance: shape(before.body),
      reserve: shape(reserve.body),
      generate: shape(generate.body),
      settle: shape(settle.body),
      embed: shape(embed.body),
      release: shape(release.body),
    },
    generateCoveredBy: generate.body.reservationId,
    billable: generate.body.billable,
    debited: balanceOf(before.body).allowanceRemaining - balanceOf(after.body).allowanceRemaining,
    balanceFields: Object.keys(balanceOf(after.body)).sort(),
  };
}

describe('o atendimento nos dois modos (AC-gic-04, RULE-gic-03)', () => {
  it('AC-gic-04: a mesma conversa do atendimento responde igual no hospedado (pac1) e no VPS (pac2)', async () => {
    const hosted = await makeAiHarness();
    const { credential: hostedCredential, claims } = await hosted.issue('lanchonete-hospedada');
    hosted.seed(claims.acc);

    const vps = await makePublicAiHarness();
    vps.seed('usr_lanchonete_vps');
    const vpsCredential = (await vps.claim({ installationId: 'inst-lanchonete-vps', accountId: 'usr_lanchonete_vps' })).json()
      .credential as string;

    const inHosting = await supportConversation(hosted.post, hostedCredential);
    const inVps = await supportConversation(vps.post as Post, vpsCredential);

    expect(inHosting.statuses).toEqual([200, 200, 200, 200, 200, 200, 200, 200]);
    expect(inVps).toEqual(inHosting);
    // Uma resposta entregue debita exatamente uma unidade, coberta pela reserva
    // que o app citou; a reserva liberada volta — nos dois modos.
    expect(inVps).toMatchObject({ debited: 1, billable: true, generateCoveredBy: 'res-1' });
    expect(inVps.balanceFields).toContain('operatorSuspended');
  });

  it('AC-gic-04: as recusas que o atendimento traduz em tela têm o mesmo formato nos dois modos', async () => {
    const hosted = await makeAiHarness();
    const { credential: hostedCredential } = await hosted.issue('sem-assinatura-hospedada');

    const vps = await makePublicAiHarness();
    const vpsCredential = (await vps.claim({ installationId: 'inst-sem-assinatura', accountId: 'usr_sem_assinatura' })).json()
      .credential as string;

    const refusal = async (post: Post, credential: string) => {
      const generate = await post('/ai/gateway', { credential, operation: 'generate', messages: [{ role: 'user', content: 'Oi' }] });
      const reserve = await post('/ai/usage/reserve', { credential, reservationId: 'r-1' });
      return {
        generate: { status: generate.statusCode, reason: (generate.json() as { reason?: string }).reason },
        reserve: { status: reserve.statusCode, reason: (reserve.json() as { reason?: string }).reason },
      };
    };

    const inHosting = await refusal(hosted.post, hostedCredential);
    expect(inHosting).toEqual({
      generate: { status: 403, reason: 'subscription_inactive' },
      reserve: { status: 409, reason: 'subscription_inactive' },
    });
    expect(await refusal(vps.post as Post, vpsCredential)).toEqual(inHosting);
  });
});
