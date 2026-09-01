'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// Refoundation Phase 2 (AC-refound-04) — o guia assistido de domínio.
// Toda action exige sessão de owner ativa antes de tocar a API interna
// (mesmo padrão de wizard-actions/app-actions); a API interna segue atrás do
// shared-secret. O guia não cria registro DNS em provedor nenhum: mostra o IP,
// valida a propagação e faz o bind quando o registro já aponta para cá.

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export type DnsProbeStatus = 'resolved' | 'wrong_ip' | 'unresolved';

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

export interface ProbeState {
  ok: boolean;
  status?: DnsProbeStatus;
  resolvedIps?: string[];
  expectedIp?: string;
  errorMessage?: string;
}

/** Revalida a propagação do registro até ficar verde. */
export async function probeHostnameAction(
  hostname: string,
  expectedIp: string,
): Promise<ProbeState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<{
    hostname: string;
    status: DnsProbeStatus;
    resolvedIps: string[];
    expectedIp: string;
  }>('domains.probe', { hostname, expectedIp });

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  return {
    ok: true,
    status: result.data.status,
    resolvedIps: result.data.resolvedIps,
    expectedIp: result.data.expectedIp,
  };
}

export interface BindDomainState {
  ok: boolean;
  certStatus?: string;
  errorMessage?: string;
  /** Set when the hostname is already bound elsewhere. */
  conflict?: boolean;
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

  revalidatePath('/domains');
  revalidatePath(`/apps/${slug}`);
  return { ok: true, certStatus: result.data.certStatus };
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
