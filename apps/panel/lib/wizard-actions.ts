'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

import {
  authServicePublicUrl,
  createBinding,
  isValidPublicOrigin,
} from './auth-service-client.js';
import { prisma } from './db.js';
import { aiProofFieldsFor, type AiProofFields } from './ai-gateway-proof.js';
import {
  fetchMarketplaceCatalog,
  redactBearer,
  type CatalogPricing,
} from './aioson-com-client.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from './owner-bearer.js';
import { PrismaPanelAuditEmitter } from './audit-emit.js';
import { resolveFreeAppQuota } from './free-app-quota.js';
import type { JobViewModel } from './db-server-actions.js';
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
  pricing?: CatalogPricing,
): Promise<WizardCreateResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  // AC-cloud-04 (IF-cloud-02): o `pricing` da linha do Catálogo viaja com a
  // sessão para ser gravado na linha do app no fim do install.
  const result = await mutationCall<{ sessionId: string; step: string }>(
    'installWizard.create',
    {
      appSlug,
      manifestVersion,
      ownerUserId: actor,
      requiresAuthEmbedded,
      ...(pricing ? { pricing } : {}),
    },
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

  const proof = action === 'start_install' || action === 'retry' ? await installAiProof(sessionId) : {};
  const result = await mutationCall<{ sessionId: string; step: string }>(
    'installWizard.advance',
    { sessionId, action, ...(data ? { data } : {}), ...proof },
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
 * gateway-ia-central Phase 3 (AC-gic-01) — num VPS, a prova de posse que o
 * passo que dispara a instalação leva ao core, sem nenhum campo novo no
 * wizard. Sem sessão legível, sem prova: a instalação segue e o cartão do app
 * mostra "Sem credencial".
 */
async function installAiProof(sessionId: string): Promise<AiProofFields> {
  try {
    const session = await queryCall<{ appSlug: string }>('installWizard.get', { sessionId });
    if (!session.ok) return {};
    return await aiProofFieldsFor(session.data.appSlug);
  } catch {
    return {};
  }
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

export interface CatalogInstallResult {
  ok: boolean;
  /**
   * AC-cloud-13 (RULE-cloud-10): quota de apps FREE excedida. Presente só na
   * negação de quota — o card explica o limite e as saídas com estes números.
   */
  quota?: { limit: number; used: number };
  errorMessage?: string;
}

/**
 * Refoundation Phase 1 (AC-refound-02) — "Instalar" no card do Catálogo:
 * abre a sessão do wizard e leva o operador para os steps. Um install já em
 * andamento (CONFLICT do core) reaproveita a sessão ativa da própria sessão
 * de painel em vez de travar o operador num erro sem saída.
 *
 * play-online-cloud Phase 4 (CAP-cloud-free-quota, AC-cloud-13) — pré-passo de
 * quota ANTES de `installWizard.create`: num Play hospedado
 * (`PLAY_FREE_APP_QUOTA` presente, IF-cloud-07), um app FREE além do limite é
 * negado aqui, sem sessão de wizard e portanto sem download nem estado parcial
 * (RULE-cloud-10). Só apps instalados com `catalogPricing = 'free'` contam;
 * PAID com assinatura instala direto (AC-cloud-13). A negação deixa trilha
 * `install_denied_quota` com limite e uso.
 */
export async function startCatalogInstall(
  slug: string,
  version: string,
  requiresAuthEmbedded: boolean,
  pricing?: CatalogPricing,
): Promise<CatalogInstallResult> {
  if (pricing === 'free') {
    const actor = await getOwnerUserId();
    if (!actor) redirect('/login');

    const installedFreeCount = await prisma.app.count({
      where: { catalogPricing: 'free' },
    });
    const freeQuota = resolveFreeAppQuota(process.env, installedFreeCount);
    if (freeQuota !== 'unlimited' && !freeQuota.allowed) {
      await new PrismaPanelAuditEmitter(prisma).emit({
        action: 'install_denied_quota',
        actorUserId: actor,
        result: 'fail',
        appSlug: slug,
        metadata: { limit: freeQuota.limit, used: freeQuota.used },
      });
      return { ok: false, quota: { limit: freeQuota.limit, used: freeQuota.used } };
    }
  }

  const result = await createWizardSession(slug, version, requiresAuthEmbedded, pricing);
  if (!result.ok) {
    return { ok: false, ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}) };
  }
  redirect(`/install/wizard?sessionId=${result.sessionId}`);
}

/**
 * AC-cloud-02 — os quatro estados tipados da recusa de download, cada um com
 * a própria saída na UI: assinar (no_subscription), reautenticar
 * (identity_rejected), tentar de novo (aioson_unavailable) e renovar, sem
 * "Atualizar" (subscription_expired). Nenhum vira falha genérica
 * (RULE-cloud-09).
 */
export type EntitlementDeniedState =
  | 'no_subscription'
  | 'identity_rejected'
  | 'aioson_unavailable'
  | 'subscription_expired';

export interface WizardPrepareResult {
  ok: boolean;
  /** Presente só quando a recusa é de direito/identidade (AC-cloud-02). */
  entitlement?: EntitlementDeniedState;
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
    /** banco-do-app (IF-bda-01) — what the "Banco de dados" step shows. */
    database: WizardDatabasePlan;
    /** bancos-gerenciados (IF-bgr-10) — the Redis block of the same step; absent from an older core. */
    redis?: WizardRedisPlan;
  };
}

/** bancos-gerenciados (IF-bgr-10, AC-bgr-30, AC-bgr-45): the app's Redis and where it comes from. */
export interface WizardRedisPlan {
  needed: boolean;
  /** `managed` — the user on the Play's servers; `install` — a server is missing; `external` — a URL the owner gives. */
  plan: WizardRedisPlanKind | null;
  username?: string;
  prefix?: string;
  missing?: WizardRedisServerKey[];
  reason?: 'image' | 'helper_missing';
  /** How full the queue server is, 0–100 (BR-bgr-08: the step warns at 85). */
  queueUsage?: number;
  /** `install`: the install of a missing server already running — a reload follows it again (QA-BGR-F2). */
  installJob?: JobViewModel;
}

export type WizardRedisPlanKind = 'managed' | 'install' | 'external';
export type WizardRedisServerKey = 'redis-cache' | 'redis-queue';

/** banco-do-app (IF-bda-01): the database a build needs and where it will come from. */
export interface WizardDatabasePlan {
  needed: boolean;
  engine: 'mysql' | 'postgresql' | 'unknown';
  /**
   * bancos-gerenciados (IF-bgr-10): `managed_server` — a server the Play
   * installed; `install_server` — the server is missing and the step offers
   * to install it first.
   */
  plan: WizardDatabasePlanKind | null;
  reason?: WizardDatabaseReason;
  /** The engine of the Play's own database server. */
  serverEngine: 'mariadb' | 'mysql' | 'postgresql' | null;
  /** The engine of the database the app gets — what the step names. */
  databaseEngine?: string | null;
  /** The server the plan uses or installs. */
  serverKey?: 'postgresql' | 'mysql';
  /** The database the app gets — what the Review names. */
  databaseName?: string;
  /** `install_server`: the server's install already running — a reload follows it again (AC-bgr-21, QA-BGR-F2). */
  installJob?: JobViewModel;
}

export type WizardDatabasePlanKind = 'play_server' | 'managed_server' | 'install_server' | 'external';
export type WizardDatabaseReason = 'no_privilege' | 'legacy_postgres_role' | 'image' | 'helper_missing' | 'chosen' | 'install_failed';

/** Recusa tipada do core (IF-cloud-01) — nunca carrega o Bearer. */
interface MarketplaceDenial {
  ok: false;
  reason: 'unauthenticated' | 'entitlement_required' | 'unavailable' | 'checksum_mismatch' | 'too_large';
  code?: 'app_subscription_required' | 'app_subscription_expired';
  message: string;
}

type PrepareOutcome =
  | ({ ok?: true } & NonNullable<WizardPrepareResult['data']>)
  | MarketplaceDenial;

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
 * Baixa o build publicado (checksum SHA-256 verificado core-side), lê o
 * manifest e o `.env.example` de dentro do tarball e devolve o formulário de
 * envs do step 2. Falha aqui nunca instala nada (BR-refound-02).
 *
 * AC-cloud-01 (RULE-cloud-01): o download viaja sob a identidade do dono —
 * o Bearer é resolvido aqui, entra no input de `prepare` e não é persistido
 * em lugar nenhum. A recusa volta tipada (IF-cloud-01) e vira um dos quatro
 * estados de AC-cloud-02; quem decide entregar ou não o build é o aioson.com,
 * nunca o painel.
 */
export async function prepareWizardSession(sessionId: string): Promise<WizardPrepareResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  // Todas as causas de `owner-bearer` têm a mesma saída do dono — entrar de
  // novo —, então convergem em identity_rejected. A razão entra como
  // diagnóstico; nunca carrega o segredo.
  const owner = await resolveOwnerBearer();
  if (!owner.ok) {
    return {
      ok: false,
      entitlement: 'identity_rejected',
      errorMessage: `owner bearer ${owner.reason}`,
    };
  }

  const result = await mutationCall<PrepareOutcome>(
    'installWizard.prepare',
    { sessionId, ownerBearer: owner.bearer },
  );
  if (!result.ok) {
    return { ok: false, errorMessage: redactBearer(result.errorMessage, owner.bearer) };
  }

  const outcome = result.data;
  if (outcome.ok === false) {
    const entitlement = mapMarketplaceDenial(outcome);
    return {
      ok: false,
      ...(entitlement ? { entitlement } : {}),
      errorMessage: redactBearer(outcome.message, owner.bearer),
    };
  }

  const { ok: _ok, ...data } = outcome;
  return { ok: true, data };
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
    /** banco-do-app: `play_server`, `external` or `null` (no database step). */
    databasePlan: string | null;
    /** The engine of the database the app will get — for the Revisão. */
    databaseEngine: string | null;
    /** The host of a tested external connection — never the URL. */
    databaseHost: string | null;
    /** bancos-gerenciados: `managed`, `install`, `external` or `null` (no Redis). */
    redisPlan?: string | null;
    /** The host of the external Redis — never the URL. */
    redisHost?: string | null;
  }>('installWizard.get', { sessionId });
}

/** banco-do-app (IF-bda-03): the categories "Testar conexão" answers with. */
export type DatabaseConnectionFailure =
  | 'invalid_format'
  | 'unreachable'
  | 'auth_failed'
  | 'database_missing'
  | 'engine_mismatch'
  | 'forbidden_target'
  | 'rate_limited';

export type DatabaseConnectionTestResult =
  | { ok: true; engine: 'mysql' | 'mariadb' | 'postgresql'; host: string; version: string | null }
  | { ok: false; reason: DatabaseConnectionFailure | 'failed' };

/**
 * banco-do-app (CAP-bda-external, AC-bda-06, AC-bda-17) — "Testar conexão" of
 * the external database, run by the core from the server. Without an owner
 * session nothing is dialed. The answer is a category; the URL is never
 * echoed back.
 */
export async function testWizardDatabaseConnection(
  sessionId: string,
  url: string,
): Promise<DatabaseConnectionTestResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<DatabaseConnectionTestResult>('installWizard.testDatabaseConnection', {
    sessionId,
    url,
  });
  return result.ok ? result.data : { ok: false, reason: 'failed' };
}

/**
 * bancos-gerenciados (IF-bgr-10, AC-bgr-26, BR-bgr-25) — "Instalar <motor> e
 * continuar": asks the core's helper for the server the session needs, or
 * follows the install already running. The answer is the job, which the step
 * follows with `dbServerJobAction`; a refusal comes back as its token.
 */
export async function installWizardServerAction(
  sessionId: string,
  serverKey?: WizardRedisServerKey,
): Promise<{ ok: true; job: JobViewModel } | { ok: false; token: string }> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  // bancos-gerenciados (AC-bgr-30): a Redis server the step's Redis block is missing.
  const result = await mutationCall<JobViewModel>('installWizard.installServer', { sessionId, ...(serverKey ? { serverKey } : {}) });
  return result.ok ? { ok: true, job: result.data } : { ok: false, token: result.errorMessage ?? 'failed' };
}

/**
 * bancos-gerenciados (AC-bgr-27): "Usar uma conexão externa" / "Prefiro
 * informar um banco externo" (`external`) and "Voltar para instalar no Play"
 * (`server`) — the plan the step shows next.
 */
export async function chooseWizardDatabaseAction(
  sessionId: string,
  choice: 'external' | 'server',
): Promise<{ ok: true; plan: WizardDatabasePlanKind; databaseEngine: string | null; serverKey?: 'postgresql' | 'mysql'; databaseName?: string; installJob?: JobViewModel } | { ok: false }> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  const result = await mutationCall<{ plan: WizardDatabasePlanKind; databaseEngine: string | null; serverKey?: 'postgresql' | 'mysql'; databaseName?: string; installJob?: JobViewModel }>(
    'installWizard.chooseDatabase',
    { sessionId, choice },
  );
  return result.ok ? { ok: true, ...result.data } : { ok: false };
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
