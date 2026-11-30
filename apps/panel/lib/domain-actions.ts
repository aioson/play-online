'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import {
  isValidPublicOrigin,
  updateBindingOrigins,
  type AuthServiceClientFailure,
} from './auth-service-client.js';
import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// Refoundation Phase 2 (AC-refound-04) — o guia assistido de domínio.
// Toda action exige sessão de owner ativa antes de tocar a API interna
// (mesmo padrão de wizard-actions/app-actions); a API interna segue atrás do
// shared-secret. O guia não cria registro DNS em provedor nenhum: mostra o IP,
// valida a propagação e faz o bind quando o registro já aponta para cá.
//
// auth-servico-embarcado Phase 3 (CAP-ase-origin-sync, AC-ase-14, AC-ase-15,
// RULE-ase-03) — depois de `proxy.bind`/`proxy.unbind` a lista de origens
// públicas do app é reenviada ao Auth (IF-ase-05). A operação de domínio nunca
// falha por causa do Auth: com ele fora, o Caddy conclui e o vínculo fica
// `origin_pending` até o "tentar de novo" ou o backfill de "Recuperar conexão".

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export type DnsProbeStatus = 'resolved' | 'wrong_ip' | 'wrong_target' | 'unresolved';

export interface PublicIpState {
  ok: boolean;
  ip?: string | null;
  source?: 'env_override' | 'network_interface' | 'unavailable';
  errorMessage?: string;
}

/** IP para onde o cliente aponta o registro. `ip: null` → entrada manual. */
export async function getPublicIpAction(): Promise<PublicIpState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<{ ip: string | null; source: PublicIpState['source'] }>(
    'domains.publicIp',
    undefined,
  );
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  return { ok: true, ip: result.data.ip, source: result.data.source };
}

// play-online-cloud Phase 2 (CAP-cloud-managed-hint, AC-cloud-07, BR-cloud-10)
// — o que o guia pede ao cliente para publicar no DNS. Com `PLAY_EDGE_TARGET`
// definido no VPS a instalação vive atrás de uma borda e a resposta é um CNAME
// para ela; sem a flag, o IP público como hoje (AC-refound-04). A decisão é do
// core (IF-cloud-04): o painel só repassa.

export type DomainTarget =
  | {
      kind: 'ip';
      ip: string | null;
      source: 'env_override' | 'network_interface' | 'unavailable';
    }
  | { kind: 'cname'; target: string };

export interface DomainTargetState {
  ok: boolean;
  target?: DomainTarget;
  errorMessage?: string;
}

/**
 * Destino que o guia de domínio mostra (IF-cloud-04). Um `PLAY_EDGE_TARGET`
 * malformado volta como erro — o core recusa alto em vez de cair para o IP,
 * porque nesse cenário é a borda, não este VPS, quem termina o tráfego.
 */
export async function getDomainTargetAction(): Promise<DomainTargetState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<DomainTarget>('domains.target', undefined);
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  return { ok: true, target: result.data };
}

/** O registro que o guia espera encontrar no DNS: um A aqui, ou um CNAME na borda. */
export interface ProbeExpectation {
  kind: 'ip' | 'cname';
  value: string;
}

export interface ProbeState {
  ok: boolean;
  status?: DnsProbeStatus;
  resolvedValues?: string[];
  expected?: ProbeExpectation;
  /**
   * play-desktop-vps-bridge (AC-pdvb-36): every A record is a Cloudflare proxy
   * address (orange cloud) — the core counts it as pointed (`resolved`).
   */
  proxied?: boolean;
  errorMessage?: string;
}

/**
 * Revalida a propagação do registro até ficar verde — A/AAAA no modo IP
 * (AC-refound-04), CNAME no modo borda (AC-cloud-07). O despacho entre
 * `probeDns` e `probeCname` é do core; aqui só viaja o `expected` tipado.
 */
export async function probeHostnameAction(
  hostname: string,
  expected: ProbeExpectation,
): Promise<ProbeState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<{
    hostname: string;
    status: DnsProbeStatus;
    resolvedValues: string[];
    expected: ProbeExpectation;
    proxied?: boolean;
  }>('domains.probe', { hostname, expected });

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  return {
    ok: true,
    status: result.data.status,
    resolvedValues: result.data.resolvedValues,
    expected: result.data.expected,
    // Only the A-record probe answers it; the CNAME probe of the edge mode does not.
    ...(result.data.proxied !== undefined ? { proxied: result.data.proxied === true } : {}),
  };
}

// ─── origin sync (CAP-ase-origin-sync) ────────────────────────────────────────

export type OriginSyncStatus = 'synced' | 'origin_pending' | 'skipped';

export interface OriginSyncState {
  status: OriginSyncStatus;
  /**
   * Presente em `origin_pending`: a causa tipada do cliente, ou
   * `domains_unreadable` quando a lista de domínios do próprio app não pôde
   * ser lida — nesse caso nada é enviado ao Auth, porque um PUT com lista
   * parcial apagaria origens vivas.
   */
  reason?: AuthServiceClientFailure | 'domains_unreadable';
}

type PublicOriginsRead = { ok: true; origins: string[] } | { ok: false };

/**
 * Mesma derivação do `recreateAuthBinding` (install-actions): a origem é
 * `scheme://hostname` minúsculo de cada domínio ativo, filtrada por
 * `isValidPublicOrigin` — assim recriar e sincronizar nunca divergem.
 */
async function readPublicOrigins(slug: string): Promise<PublicOriginsRead> {
  const result = await queryCall<Array<{ hostname: string; scheme: string }>>(
    'proxy.status',
    { slug, includeRemoved: false },
  );
  if (!result.ok) return { ok: false };
  return {
    ok: true,
    origins: result.data
      .map((d) => `${d.scheme}://${d.hostname}`.toLowerCase())
      .filter(isValidPublicOrigin),
  };
}

/** Melhor esforço: a causa persiste no registro, a falha volta pelo retorno. */
async function persistOriginPending(
  slug: string,
  bindingId: string,
  reason: OriginSyncState['reason'],
): Promise<void> {
  await mutationCall('apps.setAuthBinding', {
    slug,
    bindingId,
    status: 'origin_pending',
    ...(reason ? { reason } : {}),
  });
}

/**
 * IF-ase-05 — substitui as origens do vínculo pelo estado real do Caddy.
 * App sem vínculo (instalado antes da feature) ou `embedded` não sincroniza.
 * Falha nunca desfaz a operação de domínio: marca `origin_pending` e devolve
 * o estado para o "tentar de novo" (AC-ase-15).
 */
async function syncBindingOrigins(slug: string): Promise<OriginSyncState> {
  const app = await prisma.app.findUnique({
    where: { slug },
    select: { authBindingId: true, authBindingStatus: true },
  });
  if (!app?.authBindingId || app.authBindingStatus === 'embedded') {
    return { status: 'skipped' };
  }

  const read = await readPublicOrigins(slug);
  if (!read.ok) {
    await persistOriginPending(slug, app.authBindingId, 'domains_unreadable');
    return { status: 'origin_pending', reason: 'domains_unreadable' };
  }

  const updated = await updateBindingOrigins(app.authBindingId, read.origins);
  if (!updated.ok) {
    await persistOriginPending(slug, app.authBindingId, updated.reason);
    return { status: 'origin_pending', reason: updated.reason };
  }

  // Lista vazia (último domínio removido) esvazia as origens no Auth com
  // sucesso — o login externo passa a ser recusado (AC-ase-14) e o vínculo
  // volta a `origin_pending`, o mesmo estado de um app recém-instalado.
  await mutationCall('apps.setAuthBinding', {
    slug,
    bindingId: app.authBindingId,
    status: read.origins.length > 0 ? 'active' : 'origin_pending',
  });
  return { status: 'synced' };
}

/** "Tentar de novo" de "origem não registrada no Auth" (AC-ase-15). */
export async function retryOriginSyncAction(slug: string): Promise<OriginSyncState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const state = await syncBindingOrigins(slug);
  revalidatePath('/domains');
  revalidatePath(`/apps/${slug}`);
  return state;
}

export interface BackfillAuthOriginsState {
  ok: boolean;
  synced: number;
  pending: Array<{ slug: string; reason?: OriginSyncState['reason'] }>;
}

/**
 * "Recuperar conexão" em Serviços (AC-ase-15): refaz o envio de origens de
 * todos os apps com vínculo — o caminho de recuperação depois de um período
 * com o Auth fora.
 */
export async function backfillAuthOrigins(): Promise<BackfillAuthOriginsState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const apps = await prisma.app.findMany({
    where: { authBindingId: { not: null }, NOT: { authBindingStatus: 'embedded' } },
    select: { slug: true },
  });

  let synced = 0;
  const pending: BackfillAuthOriginsState['pending'] = [];
  for (const { slug } of apps) {
    const state = await syncBindingOrigins(slug);
    if (state.status === 'origin_pending') {
      pending.push({ slug, ...(state.reason ? { reason: state.reason } : {}) });
    } else {
      synced += 1;
    }
  }

  revalidatePath('/domains');
  return { ok: pending.length === 0, synced, pending };
}

export interface BindDomainState {
  ok: boolean;
  certStatus?: string;
  errorMessage?: string;
  /**
   * Set when the hostname is already another app's or the platform's address
   * (BR-pdvb-22): the bind is refused and the other one keeps it.
   */
  conflict?: boolean;
  /** Resultado do envio da origem ao Auth (CAP-ase-origin-sync). */
  originSync?: OriginSyncState;
}

/**
 * Vincula o hostname ao app no Caddy. O certificado é emitido em background;
 * em falha de TLS o vhost sobe HTTP-only com retry até 24h (BR-refound-01),
 * comportamento que já existe no core — aqui só o acionamos.
 */
export async function bindDomainAction(
  slug: string,
  hostname: string,
  port: number,
): Promise<BindDomainState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<{ ok: true; certStatus: string }>('proxy.bind', {
    slug,
    hostname: hostname.trim().toLowerCase(),
    port,
    actorUserId: actor,
  });

  if (!result.ok) {
    return {
      ok: false,
      errorMessage: result.errorMessage,
      conflict: result.code === 'CONFLICT',
    };
  }

  // AC-ase-14: o domínio novo vira origem no Auth na mesma operação; a falha
  // do Auth não desfaz o bind — vira `origin_pending` com "tentar de novo".
  const originSync = await syncBindingOrigins(slug);

  revalidatePath('/domains');
  revalidatePath(`/apps/${slug}`);
  return { ok: true, certStatus: result.data.certStatus, originSync };
}

export interface UnbindDomainState {
  ok: boolean;
  errorMessage?: string;
  /** Resultado da retirada da origem no Auth (CAP-ase-origin-sync). */
  originSync?: OriginSyncState;
}

/**
 * Remove o hostname do app no Caddy e retira a origem do vínculo no Auth
 * (AC-ase-14): o login pelo domínio removido passa a ser recusado. Reusa
 * `proxy.unbind` (soft-remove + auditoria no core).
 */
export async function unbindDomainAction(
  slug: string,
  hostname: string,
): Promise<UnbindDomainState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<{ ok: true; appDomainId: string }>('proxy.unbind', {
    slug,
    hostname: hostname.trim().toLowerCase(),
    actorUserId: actor,
  });

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  const originSync = await syncBindingOrigins(slug);

  revalidatePath('/domains');
  revalidatePath(`/apps/${slug}`);
  return { ok: true, originSync };
}

export interface CertStatusState {
  ok: boolean;
  domains?: Array<{ hostname: string; scheme: string; certStatus: string }>;
  errorMessage?: string;
}

/** Estado atual dos hostnames do app — usado para acompanhar a emissão do TLS. */
export async function getDomainStatusAction(slug: string): Promise<CertStatusState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<
    Array<{ hostname: string; scheme: string; certStatus: string }>
  >('proxy.status', { slug, includeRemoved: false });

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  return {
    ok: true,
    domains: result.data.map((d) => ({
      hostname: d.hostname,
      scheme: d.scheme,
      certStatus: d.certStatus,
    })),
  };
}

export interface RetryCertState {
  ok: boolean;
  errorMessage?: string;
}

/** "Tentar agora" do aviso HTTP-only: força um tick do scheduler/watcher. */
export async function retryCertAction(slug: string): Promise<RetryCertState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall('certs.refresh', undefined);
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  revalidatePath('/domains');
  revalidatePath(`/apps/${slug}`);
  return { ok: true };
}
