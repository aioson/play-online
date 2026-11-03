'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { aiProofFieldsFor } from './ai-gateway-proof.js';
import { fetchMarketplaceCatalog } from './aioson-com-client.js';
import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from './owner-bearer.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// gateway-ia-central Phase 2 (CAP-gic-owner-state, AC-gic-23, AC-gic-24) — o
// cartão "IA da plataforma" no detalhe do app, visto pelo dono do Play.
//
// O core decide o estado (`apps.aiPlatformStatus`) e faz a reconexão
// (`apps.reconnectAiPlatform`); estas actions só autenticam o dono, pedem e
// acrescentam o que é do painel: o endereço de "Assine", que vem do catálogo
// do aioson.com consultado com a sessão do dono. Nenhum retorno daqui carrega
// credencial, prova ou endereço do gateway (RULE-gic-01) — o core já não os
// devolve.

export type AiPlatformState =
  | 'active'
  | 'no_subscription'
  | 'exhausted'
  | 'paused'
  | 'not_linked'
  | 'no_credential'
  | 'unavailable'
  | 'hidden';

export interface AiPlatformStatusView {
  state: AiPlatformState;
  /** Só em `no_subscription`, quando o catálogo informa a saída para assinar. */
  subscribeUrl: string | null;
}

export type ReconnectAiPlatformResult =
  | { ok: true; restarted: boolean; status: AiPlatformStatusView }
  | { ok: false; reason: 'not_served' | 'refused' | 'unavailable' | 'proof_required'; errorMessage: string };

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

/** "Assine" leva à linha do catálogo; sem sessão do dono ou sem catálogo, não há link. */
async function subscribeUrlFor(slug: string): Promise<string | null> {
  const owner = await resolveOwnerBearer();
  if (!owner.ok) return null;
  const catalog = await fetchMarketplaceCatalog(owner.bearer, aiosonComBaseUrl());
  if (!catalog.ok) return null;
  return catalog.apps.find((entry) => entry.slug === slug)?.subscribeUrl ?? null;
}

async function withSubscribeUrl(slug: string, state: AiPlatformState): Promise<AiPlatformStatusView> {
  return { state, subscribeUrl: state === 'no_subscription' ? await subscribeUrlFor(slug) : null };
}

/**
 * O estado do cartão. Falha ao consultar o core é "Indisponível" — nunca um
 * cartão que some por causa de uma leitura que falhou.
 */
export async function getAiPlatformStatus(slug: string): Promise<AiPlatformStatusView> {
  const result = await queryCall<{ state: AiPlatformState }>('apps.aiPlatformStatus', { slug });
  if (!result.ok) return { state: 'unavailable', subscribeUrl: null };
  return withSubscribeUrl(slug, result.data.state);
}

/** "Verificar de novo" (AC-gic-24): lê o estado outra vez, sem reiniciar nada. */
export async function verifyAiPlatformAction(slug: string): Promise<AiPlatformStatusView> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  return getAiPlatformStatus(slug);
}

/**
 * "Reconectar IA" (AC-gic-24): nova credencial, reinício do app, sem
 * reinstalar. Chamada só depois da confirmação no modal do cartão.
 */
export async function reconnectAiPlatformAction(slug: string): Promise<ReconnectAiPlatformResult> {
  const actorUserId = await getOwnerUserId();
  if (!actorUserId) redirect('/login');

  // Num VPS a credencial nasce de uma prova de posse nova; o Bearer do dono
  // fica aqui e só a prova desce ao core (RULE-gic-21).
  const proof = await aiProofFieldsFor(slug);
  const result = await mutationCall<
    | { ok: true; restarted: boolean; state: AiPlatformState }
    | { ok: false; reason: 'not_served' | 'refused' | 'unavailable' | 'proof_required'; message: string }
  >('apps.reconnectAiPlatform', { slug, actorUserId, ...proof });

  if (!result.ok) return { ok: false, reason: 'unavailable', errorMessage: result.errorMessage };
  const outcome = result.data;
  revalidatePath(`/apps/${slug}`);
  if (!outcome.ok) return { ok: false, reason: outcome.reason, errorMessage: outcome.message };
  return { ok: true, restarted: outcome.restarted, status: await withSubscribeUrl(slug, outcome.state) };
}
