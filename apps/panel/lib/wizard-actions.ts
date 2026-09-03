'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

import { prisma } from './db.js';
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

export async function getWizardLogs(sessionId: string, afterSeq: number = 0) {
  return queryCall<{ events: Array<{ seq: number; step: string; status: string; message: string }> }>(
    'installWizard.logs',
    { sessionId, afterSeq },
  );
}
