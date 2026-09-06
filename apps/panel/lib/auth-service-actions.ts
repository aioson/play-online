'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { backfillAuthOrigins } from './domain-actions.js';

import { issueHandoffCode } from './auth-service-client.js';
import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// auth-servico-embarcado Phase 1 (AC-ase-02, AC-ase-03, AC-ase-04, AC-ase-29,
// AC-ase-30) — as actions da página Serviços. Toda action exige sessão de
// owner ativa antes de tocar a API interna (mesmo padrão de domain-actions);
// o estado vem de IF-ase-01 (`authService.status`, nunca lança — o serviço
// fora vira `state: 'stopped'`, não erro) e o reinício/recuperação de
// IF-ase-02 (`authService.restart` / `authService.recover`, auditados pelo
// `actorUserId` da sessão). Nenhum campo além dos mapeados aqui atravessa
// para o browser — em particular, nenhum Bearer (RULE-ase-02).

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export type AuthServiceState =
  | 'active'
  | 'restarting'
  | 'stopped'
  | 'error'
  | 'awaiting_setup';

/**
 * Os três sinais de atenção da decisão F13 (AC-ase-03), no vocabulário que o
 * monitor do core serve em IF-ase-01. Um sinal ausente simplesmente não vem
 * no array — a página não reserva espaço para ele.
 */
export type AuthServiceSignal =
  | { kind: 'service_down'; cause: 'service_unreachable' | 'database_unreachable' }
  | { kind: 'binding_failed'; count: number; apps: string[] }
  | { kind: 'domain_insecure'; cause?: string };

export interface AuthServiceStatus {
  state: AuthServiceState;
  /** Versão lida de `/health`; `null` quando o serviço não respondeu. */
  version: string | null;
  /** `https://auth.dominio.com` (ou http em fallback); `null` sem domínio. */
  publicUrl: string | null;
  https: boolean;
  /** Motor lido de `/ready` (ex.: `mariadb`, `postgres`). */
  databaseProvider: string | null;
  signals: AuthServiceSignal[];
}

interface AuthServiceStatusWire {
  state: AuthServiceState;
  version?: string | null;
  publicUrl?: string | null;
  https?: boolean;
  databaseProvider?: string | null;
  signals?: Array<Record<string, unknown>>;
}

// Mapeamento campo a campo: um campo novo no wire (ou um sinal de tipo
// desconhecido) é descartado aqui em vez de vazar para o Client Component.
function mapSignals(wire: AuthServiceStatusWire['signals']): AuthServiceSignal[] {
  const signals: AuthServiceSignal[] = [];
  for (const raw of wire ?? []) {
    switch (raw.kind) {
      case 'service_down':
        signals.push({
          kind: 'service_down',
          cause: raw.cause === 'database_unreachable' ? 'database_unreachable' : 'service_unreachable',
        });
        break;
      case 'binding_failed':
        if (typeof raw.count === 'number' && raw.count > 0) {
          signals.push({
            kind: 'binding_failed',
            count: raw.count,
            apps: Array.isArray(raw.apps)
              ? raw.apps.filter((slug): slug is string => typeof slug === 'string')
              : [],
          });
        }
        break;
      case 'domain_insecure':
        signals.push({
          kind: 'domain_insecure',
          ...(typeof raw.cause === 'string' ? { cause: raw.cause } : {}),
        });
        break;
    }
  }
  return signals;
}

export interface AuthServiceStatusState {
  ok: boolean;
  status?: AuthServiceStatus;
  errorMessage?: string;
}

/**
 * Estado do Auth para a página Serviços (IF-ase-01). O procedure nunca lança:
 * serviço fora vira `state: 'stopped'` com os campos que sobraram. Um `ok:
 * false` aqui significa a própria API interna inalcançável — a página mostra
 * o estado de erro e não quebra (AC-ase-02).
 */
export async function getAuthServiceStatus(): Promise<AuthServiceStatusState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<AuthServiceStatusWire>('authService.status', undefined);
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  const wire = result.data;
  return {
    ok: true,
    status: {
      state: wire.state,
      version: wire.version ?? null,
      publicUrl: wire.publicUrl ?? null,
      https: wire.https ?? false,
      databaseProvider: wire.databaseProvider ?? null,
      signals: mapSignals(wire.signals),
    },
  };
}

/**
 * As causas de IF-ase-02. `restart_unavailable` é BR-ase-17: o caminho de
 * privilégio do core sobre a unit do Auth (a unit de socket que o instalador
 * habilita) não está lá — a página pede a reexecução do instalador e não
 * acusa a unit; o serviço segue no estado em que estava.
 */
export type AuthServiceActionReason = 'restart_unavailable' | 'unit_failed' | 'caddy_unavailable';

export interface AuthServiceActionState {
  ok: boolean;
  state?: AuthServiceState;
  reason?: AuthServiceActionReason;
  errorMessage?: string;
}

interface AuthServiceActionWire {
  ok: boolean;
  state?: AuthServiceState;
  reason?: AuthServiceActionReason;
  /** Detalhe voltado ao operador (primeira linha do stderr, erro do Caddy). */
  message?: string;
}

function mapActionResult(
  result: Awaited<ReturnType<typeof mutationCall<AuthServiceActionWire>>>,
): AuthServiceActionState {
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  if (!result.data.ok) {
    return {
      ok: false,
      ...(result.data.reason ? { reason: result.data.reason } : {}),
      ...(result.data.message ? { errorMessage: result.data.message } : {}),
    };
  }
  revalidatePath('/services');
  return { ok: true, ...(result.data.state ? { state: result.data.state } : {}) };
}

/**
 * Confirmação do modal (AC-ase-04): reinicia pela unit de socket que o
 * instalador habilita — o core nunca eleva privilégio (RULE-ase-05,
 * RULE-ase-14). A página segue em "reiniciando" até `/ready` voltar — quem
 * espera é o card, consultando o status.
 *
 * SF-04: o `actorUserId` de IF-ase-02 não vai no corpo — a identidade viaja
 * no transporte (`x-actor-user`, injetado pelo internal-api a partir da
 * sessão) e o router audita a partir dela.
 */
export async function restartAuthService(): Promise<AuthServiceActionState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  return mapActionResult(
    await mutationCall<AuthServiceActionWire>('authService.restart', undefined),
  );
}

/** "Recuperar conexão": republica a rota do Auth no Caddy (IF-ase-02). */
export async function recoverAuthConnection(): Promise<AuthServiceActionState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const recovered = mapActionResult(
    await mutationCall<AuthServiceActionWire>('authService.recover', undefined),
  );
  // AC-ase-15: with the route republished, the origins that stayed pending
  // while the Auth was out go back to it. The backfill's own outcome lives on
  // each app (`origin_pending` clears app by app); a failure here never hides
  // the recovered route.
  if (recovered.ok) {
    await backfillAuthOrigins().catch(() => undefined);
  }
  return recovered;
}

export type OpenAuthManagerReason =
  /** RULE-ase-13: sem HTTPS em `auth.dominio.com` não há handoff. */
  | 'https_required'
  | 'misconfigured'
  | 'unavailable'
  | 'rejected';

/** O sucesso nunca retorna — redireciona para o gerenciador. */
export interface OpenAuthManagerFailure {
  ok: false;
  reason: OpenAuthManagerReason;
}

/**
 * "Abrir gerenciador" (AC-ase-08, CAP-ase-owner-handoff): emite o código de
 * handoff com o Bearer resolvido no servidor (IF-ase-03) e redireciona o
 * browser para a rota de consumo do Auth — a lista de Apps abre sem novo
 * login. Sem sessão do dono, a rota devolve o login do painel; o código é o
 * único segredo que atravessa, de uso único e com TTL de até 120 s — nunca o
 * Bearer (AC-ase-09, RULE-ase-02). O gate de HTTPS roda de novo aqui no
 * servidor: o botão desabilitado no card é cortesia, não a fronteira
 * (AC-ase-30, RULE-ase-13).
 */
export async function openAuthManager(): Promise<OpenAuthManagerFailure> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const status = await queryCall<AuthServiceStatusWire>('authService.status', undefined);
  if (!status.ok) {
    return { ok: false, reason: 'unavailable' };
  }
  const publicUrl = status.data.publicUrl ?? null;
  if (!publicUrl || status.data.https !== true) {
    return { ok: false, reason: 'https_required' };
  }

  const issued = await issueHandoffCode();
  if (!issued.ok) {
    // A sessão morreu entre o gate e a emissão: mesmo destino do gate.
    if (issued.reason === 'no_session' || issued.reason === 'expired') {
      redirect('/login');
    }
    return { ok: false, reason: issued.reason };
  }

  redirect(
    `${publicUrl.replace(/\/+$/, '')}/auth/handoff/${encodeURIComponent(issued.code)}/apps`,
  );
}

export interface RetryAuthCertificateState {
  ok: boolean;
  errorMessage?: string;
}

/**
 * "Tentar agora" do sinal sem HTTPS (AC-ase-30): aciona a nova tentativa de
 * certificado que já existe no core — o mesmo tick usado pelo aviso HTTP-only
 * de Domínios (RULE-ase-13).
 */
export async function retryAuthCertificate(): Promise<RetryAuthCertificateState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall('certs.refresh', undefined);
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  revalidatePath('/services');
  return { ok: true };
}
