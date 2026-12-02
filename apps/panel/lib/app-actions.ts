'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { redactBearer } from './aioson-com-client.js';
import { prisma } from './db.js';
import { mutationCall } from './internal-api.js';
import { afterUninstallHref } from './uninstall-notice.js';
import { resolveOwnerBearer } from './owner-bearer.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';
import type { EntitlementDeniedState } from './wizard-actions.js';

// Phase 3 (panel-ui-core, slice 32) — Per-app actions.
// Server Actions invoked from AppActionsMenu / UninstallConfirm. Each
// action:
//   1. requireSession (BR-PUC-07) — RSC layout already gates, but Server
//      Actions can be invoked from cached pages, so we re-check.
//   2. delegate to core tRPC via lib/internal-api.ts.
//   3. revalidatePath('/apps') and the detail page so the next render
//      reflects the new status without waiting for the 5s poll.

export interface AppActionState {
  ok: boolean;
  errorMessage?: string;
}

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

async function invoke(
  slug: string,
  procedure: 'apps.start' | 'apps.stop' | 'apps.restart',
): Promise<AppActionState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall(procedure, { slug, actorUserId: actor });
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  revalidatePath('/apps');
  revalidatePath(`/apps/${slug}`);
  return { ok: true };
}

export async function startAppAction(slug: string): Promise<AppActionState> {
  return invoke(slug, 'apps.start');
}

export interface UpdateAppState extends AppActionState {
  /** True quando o update falhou e a versão anterior voltou a servir. */
  restored?: boolean;
  /** Presente só quando a recusa é de direito/identidade (AC-cloud-02). */
  entitlement?: EntitlementDeniedState;
  /**
   * banco-do-app (BR-bda-12, AC-bda-14) — a versão traz migrations e o app
   * não tem banco: nada foi trocado, e o dono cria o banco no card primeiro.
   */
  databaseRequired?: true;
}

/**
 * Recusa tipada do core (IF-cloud-01) — nunca carrega o Bearer. Duplicada de
 * `wizard-actions.ts` porque um módulo `'use server'` só pode exportar funções
 * async; o mapper síncrono não tem como ser compartilhado de lá.
 */
interface MarketplaceDenial {
  ok: false;
  reason: 'unauthenticated' | 'entitlement_required' | 'unavailable' | 'checksum_mismatch' | 'too_large';
  code?: 'app_subscription_required' | 'app_subscription_expired';
  message: string;
}

/** banco-do-app (BR-bda-12) — a recusa que vem antes de trocar a versão. */
interface DatabaseRequiredDenial {
  ok: false;
  reason: 'database_required';
  message: string;
}

type UpdateOutcome = { ok: true; slug: string } | MarketplaceDenial | DatabaseRequiredDenial;

function mapMarketplaceDenial(denial: MarketplaceDenial): EntitlementDeniedState | null {
  switch (denial.reason) {
    case 'unauthenticated':
      return 'identity_rejected';
    case 'entitlement_required':
      return denial.code === 'app_subscription_expired'
        ? 'subscription_expired'
        : 'no_subscription';
    case 'unavailable':
      return 'aioson_unavailable';
    default:
      // checksum_mismatch / too_large seguem no caminho genérico existente.
      return null;
  }
}

/**
 * Refoundation Phase 1 (AC-refound-02) — "Atualizar" do canal Catálogo.
 * O core busca o build publicado da versão-alvo (checksum verificado), roda
 * o LifecycleUpdate preservando a porta e, em falha, restaura o backup —
 * `restored` sinaliza isso na UI (BR-refound-03).
 *
 * AC-cloud-01 (RULE-cloud-01): atualizar é baixar, então a atualização viaja
 * sob a identidade do dono — o Bearer é resolvido aqui, entra no input e não é
 * persistido. A recusa do aioson.com chega como resultado tipado dentro do
 * envelope de transporte (`result.ok` do transporte fica `true`) e vira um dos
 * quatro estados de AC-cloud-02; quem decide entregar o build é o aioson.com,
 * nunca o painel.
 */
export async function updateAppAction(
  slug: string,
  version: string,
): Promise<UpdateAppState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  // Todas as causas de `owner-bearer` têm a mesma saída do dono — entrar de
  // novo —, então convergem em identity_rejected sem tocar o core.
  const owner = await resolveOwnerBearer();
  if (!owner.ok) {
    return {
      ok: false,
      entitlement: 'identity_rejected',
      errorMessage: `owner bearer ${owner.reason}`,
    };
  }

  const result = await mutationCall<UpdateOutcome>(
    'apps.updateFromMarketplace',
    { slug, version, actorUserId: actor, ownerBearer: owner.bearer },
  );

  if (!result.ok) {
    const errorMessage = redactBearer(result.errorMessage, owner.bearer);
    return {
      ok: false,
      errorMessage,
      restored: errorMessage.includes('versão anterior restaurada'),
    };
  }

  const outcome = result.data;
  if (outcome.ok === false && outcome.reason === 'database_required') {
    return { ok: false, databaseRequired: true, errorMessage: outcome.message };
  }
  if (outcome.ok === false) {
    const entitlement = mapMarketplaceDenial(outcome);
    return {
      ok: false,
      ...(entitlement ? { entitlement } : {}),
      errorMessage: redactBearer(outcome.message, owner.bearer),
    };
  }

  revalidatePath('/apps');
  revalidatePath(`/apps/${slug}`);
  return { ok: true };
}

export async function stopAppAction(slug: string): Promise<AppActionState> {
  return invoke(slug, 'apps.stop');
}

export async function restartAppAction(slug: string): Promise<AppActionState> {
  return invoke(slug, 'apps.restart');
}

export interface UninstallAppState extends AppActionState {
  diskLow?: boolean;
  /**
   * banco-do-app (AC-bda-12) — o banco do app não pôde ser apagado, então
   * nada mais foi removido: o app segue instalado, parado, e desinstalar de
   * novo tenta outra vez.
   */
  databaseNotRemoved?: true;
  /**
   * bancos-gerenciados (BR-bgr-27): o dump antes de apagar o banco falhou, então
   * nada foi removido; a causa diz o que fazer (disco cheio, servidor fora…).
   */
  dumpFailed?: 'disk_full' | 'server_unreachable' | 'client_version' | 'client_missing' | 'failed';
  /**
   * bancos-gerenciados (AC-bgr-31, RULE-bgr-08): the app's Redis — its dump
   * failed, or its keys and user could not be removed. Nothing else was.
   */
  redisDumpFailed?: 'disk_full' | 'server_unreachable' | 'failed';
  redisNotRemoved?: true;
}

/** O resultado de `apps.uninstall`: a falha que parou antes de apagar, ou os dumps escritos antes. */
interface UninstallOutcome {
  ok: boolean;
  reason?: string;
  errorMessage?: string;
  dumpCause?: UninstallAppState['dumpFailed'];
  dumpFiles?: string[];
  backup_path?: string | null;
}


/**
 * Uninstall — typed-confirm pattern (AC-PUC-07): caller must pass the
 * slug as `typedConfirmation` matching the app's actual slug. Mismatch
 * returns an error WITHOUT touching the backend.
 *
 * banco-do-app (RULE-bda-07, RULE-bda-09, AC-bda-12, AC-bda-17): the panel
 * deletes no database. The core's uninstall — the same one the CLI runs —
 * removes the database the confirmation named, by the core's own record: the
 * one it created for the app, a container, or the `app_<slug>` the Repository
 * channel created (`install-actions.ts`); a connection it did not create is
 * never dropped.
 */
export async function uninstallAppAction(
  slug: string,
  typedConfirmation: string,
): Promise<UninstallAppState> {
  if (typedConfirmation !== slug) {
    return {
      ok: false,
      errorMessage: `confirmation mismatch — type the slug "${slug}" exactly`,
    };
  }

  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<UninstallOutcome>('apps.uninstall', { slug, actorUserId: actor });
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  if (result.data?.ok === false && result.data.reason === 'database_remove_failed') {
    // The app is still there, now stopped: its page shows the new status.
    revalidatePath(`/apps/${slug}`);
    return { ok: false, databaseNotRemoved: true, errorMessage: result.data.errorMessage ?? '' };
  }
  if (result.data?.ok === false && result.data.reason === 'database_dump_failed') {
    revalidatePath(`/apps/${slug}`);
    return { ok: false, dumpFailed: result.data.dumpCause ?? 'failed', errorMessage: result.data.errorMessage ?? '' };
  }
  if (result.data?.ok === false && result.data.reason === 'redis_dump_failed') {
    revalidatePath(`/apps/${slug}`);
    const cause = result.data.dumpCause;
    return { ok: false, redisDumpFailed: cause === 'disk_full' || cause === 'server_unreachable' ? cause : 'failed', errorMessage: result.data.errorMessage ?? '' };
  }
  if (result.data?.ok === false && result.data.reason === 'redis_remove_failed') {
    revalidatePath(`/apps/${slug}`);
    return { ok: false, redisNotRemoved: true, errorMessage: result.data.errorMessage ?? '' };
  }
  if (result.data?.ok === false) {
    return { ok: false, diskLow: result.data.dumpCause === 'disk_full', errorMessage: result.data.errorMessage ?? '' };
  }

  revalidatePath('/apps');
  revalidatePath(`/apps/${slug}`);
  redirect(afterUninstallHref(slug, result.data?.dumpFiles, result.data?.backup_path));
}
