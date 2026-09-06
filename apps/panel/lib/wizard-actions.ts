'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

import {
  authServicePublicUrl,
  createBinding,
  isValidPublicOrigin,
} from './auth-service-client.js';
import { prisma } from './db.js';
import { fetchMarketplaceCatalog } from './aioson-com-client.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from './owner-bearer.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export interface WizardCreateResult {
  ok: boolean;
  sessionId?: string;
  errorMessage?: string;
}

export async function createWizardSession(
  appSlug: string,
  manifestVersion: string,
  requiresAuthEmbedded: boolean,
): Promise<WizardCreateResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<{ sessionId: string; step: string }>(
    'installWizard.create',
    { appSlug, manifestVersion, ownerUserId: actor, requiresAuthEmbedded },
  );

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  const session = await getSession();
  session.installSessionId = result.data.sessionId;
  await session.save();

  return { ok: true, sessionId: result.data.sessionId };
}

export interface WizardAdvanceResult {
  ok: boolean;
  step?: string;
  errorMessage?: string;
}

export async function advanceWizardStep(
  sessionId: string,
  action: 'advance' | 'skip_auth' | 'start_install' | 'retry',
  data?: Record<string, unknown>,
): Promise<WizardAdvanceResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<{ sessionId: string; step: string }>(
    'installWizard.advance',
    { sessionId, action, ...(data ? { data } : {}) },
  );

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  if (result.data.step === 'installing') {
    revalidatePath('/apps');
  }

  return { ok: true, step: result.data.step };
}

/**
 * Solta o ponteiro que o cookie do painel guarda para a instalação corrente.
 *
 * O ponteiro existe para devolver o operador a uma instalação em andamento. Uma
 * sessão que já terminou não tem para onde devolver: mantê-lo transforma
 * Catálogo e Repositório em redirect sem saída, porque as duas páginas
 * despacham para o wizard/stream antes de renderizar. Quem chega a um estado
 * terminal solta o ponteiro.
 */
export async function releaseInstallSession(): Promise<void> {
  const session = await getSession();
  if (!session.installSessionId) return;
  session.installSessionId = undefined;
  await session.save();
  revalidatePath('/apps');
}

export async function cancelWizardSession(
  sessionId: string,
): Promise<{ ok: boolean; errorMessage?: string }> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall(
    'installWizard.cancel',
    { sessionId, actorUserId: actor },
  );

  // O ponteiro sai mesmo quando o core recusa o cancelamento. A recusa mais
  // comum é "sessão já em estado terminal" — exatamente o caso em que segurar
  // o ponteiro tranca o operador fora dos dois canais de publicação.
  await releaseInstallSession();

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  return { ok: true };
}

/**
 * Refoundation Phase 1 (AC-refound-02) — "Instalar" no card do Catálogo:
 * abre a sessão do wizard e leva o operador para os steps. Um install já em
 * andamento (CONFLICT do core) reaproveita a sessão ativa da própria sessão
 * de painel em vez de travar o operador num erro sem saída.
 */
export async function startCatalogInstall(
  slug: string,
  version: string,
  requiresAuthEmbedded: boolean,
): Promise<{ ok: boolean; errorMessage?: string }> {
  const result = await createWizardSession(slug, version, requiresAuthEmbedded);
  if (!result.ok) {
    return { ok: false, ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}) };
  }
  redirect(`/install/wizard?sessionId=${result.sessionId}`);
}

export interface WizardPrepareResult {
  ok: boolean;
  errorMessage?: string;
  data?: {
    checksum: string;
    envFields: Array<{
      key: string;
      defaultValue: string;
      description: string | null;
      section: string | null;
      isSecret: boolean;
      isRequired: boolean;
    }>;
    envSections: string[];
    vpsPartial: boolean;
    vpsPartialNotes: string | null;
    requiresAuthEmbedded: boolean;
  };
}

/**
 * Baixa o build publicado (checksum SHA-256 verificado core-side), lê o
 * manifest e o `.env.example` de dentro do tarball e devolve o formulário de
 * envs do step 2. Falha aqui nunca instala nada (BR-refound-02).
 */
export async function prepareWizardSession(sessionId: string): Promise<WizardPrepareResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<NonNullable<WizardPrepareResult['data']>>(
    'installWizard.prepare',
    { sessionId },
  );
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  return { ok: true, data: result.data };
}

export async function getWizardSession(sessionId: string) {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  return queryCall<{
    sessionId: string;
    appSlug: string;
    manifestVersion: string;
    step: string;
    hostname: string | null;
    requiresAuthEmbedded: boolean;
    errorMessage: string | null;
    errorStep: string | null;
  }>('installWizard.get', { sessionId });
}

/** As cinco causas tipadas do cliente do Auth — o step traduz cada uma. */
export type WizardAuthBindingFailure =
  | 'no_session'
  | 'expired'
  | 'misconfigured'
  | 'unavailable'
  | 'rejected';

export interface WizardAuthStepResult {
  ok: boolean;
  step?: string;
  /** Causa tipada da falha do vínculo — bloqueia o avanço (AC-ase-11). */
  reason?: WizardAuthBindingFailure;
  errorMessage?: string;
}

/**
 * auth-servico-embarcado Phase 3 (CAP-ase-app-binding, AC-ase-10, AC-ase-11,
 * AC-ase-13) — o step de auth do wizard do Catálogo. Com o hostname já
 * conhecido, cria o vínculo no Auth (IF-ase-04, idempotente por slug) com a
 * origem pública do app e injeta `VITE_AIOSON_AUTH_URL` e
 * `VITE_AIOSON_AUTH_BINDING_ID` nos envs antes do `start_install`. A falha
 * volta como causa tipada e o wizard NÃO avança — o operador vê a causa e
 * "tentar de novo". App com `requires_auth_embedded` avança sem vínculo
 * (RULE-ase-06).
 *
 * `env` é o formulário que o cliente segura; `null` sinaliza que a página foi
 * recarregada no step de auth e os envs autoritativos já estão cifrados
 * core-side — nesse caso o avanço não reenvia envs (reenviar só os VITE
 * substituiria o formulário armazenado).
 */
export async function advanceWizardAuthStep(
  sessionId: string,
  env: Record<string, string> | null,
): Promise<WizardAuthStepResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const session = await queryCall<{
    appSlug: string;
    hostname: string | null;
    requiresAuthEmbedded: boolean;
  }>('installWizard.get', { sessionId });
  if (!session.ok) {
    return { ok: false, errorMessage: session.errorMessage };
  }

  // RULE-ase-06 / AC-ase-13: embedded mantém o contrato — nenhum vínculo.
  if (session.data.requiresAuthEmbedded) {
    return advanceWizardStep(sessionId, 'advance', env ? { env } : undefined);
  }

  const hostname = session.data.hostname?.trim().toLowerCase() ?? '';
  const origin = hostname ? `https://${hostname}` : null;
  const binding = await createBinding({
    appSlug: session.data.appSlug,
    appName: await resolveCatalogAppName(session.data.appSlug),
    acceptedRoles: ['admin', 'operator'],
    allowedOrigins: origin && isValidPublicOrigin(origin) ? [origin] : [],
  });
  if (!binding.ok) {
    return { ok: false, reason: binding.reason };
  }

  // Best-effort: o registro do app só nasce durante o install; numa
  // reinstalação ele já existe e o status persiste agora. O caminho normal é
  // persistido pelo integrador do install (ver relatório da unit).
  await mutationCall('apps.setAuthBinding', {
    slug: session.data.appSlug,
    bindingId: binding.bindingId,
    status: origin ? 'active' : 'origin_pending',
  });

  const authUrl = authServicePublicUrl();
  const bindingEnv: Record<string, string> = {
    ...(authUrl ? { VITE_AIOSON_AUTH_URL: authUrl } : {}),
    VITE_AIOSON_AUTH_BINDING_ID: binding.bindingId,
  };

  // Com o formulário em mãos, os envs vão inteiros. Sem ele (página
  // recarregada neste step), só o vínculo entra, como patch sobre o que o
  // core já guarda cifrado — reenviar um objeto parcial substituiria tudo.
  return advanceWizardStep(
    sessionId,
    'advance',
    env ? { env: { ...env, ...bindingEnv } } : { envPatch: bindingEnv },
  );
}

/**
 * The name the manager shows for the binding. The wizard session only holds
 * the slug; the Catalog entry, read under the owner's identity as the detail
 * page does, has the display name. The Catalog being out never blocks the
 * install: the slug is the fallback.
 */
async function resolveCatalogAppName(slug: string): Promise<string> {
  try {
    const owner = await resolveOwnerBearer();
    if (!owner.ok) return slug;
    const catalog = await fetchMarketplaceCatalog(owner.bearer, aiosonComBaseUrl());
    if (catalog.ok !== true) return slug;
    const entry = catalog.apps.find((app) => app.slug === slug) as { name?: unknown } | undefined;
    return typeof entry?.name === 'string' && entry.name.trim() ? entry.name.trim() : slug;
  } catch {
    return slug;
  }
}

export async function getWizardLogs(sessionId: string, afterSeq: number = 0) {
  return queryCall<{ events: Array<{ seq: number; step: string; status: string; message: string }> }>(
    'installWizard.logs',
    { sessionId, afterSeq },
  );
}
