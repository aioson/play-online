'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { PrismaPanelAuditEmitter } from './audit-emit.js';
import { prisma } from './db.js';
import { getSession } from './session.js';
import {
  PrismaOwnerSessionStore,
  type ActiveSessionSummary,
} from './session-store.js';

// licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-14) — a
// superfície de sessões do painel.
//
// Um co-administrador entra pelo workspace vinculado (`requirePanelAccess`), e
// perder o papel de OWNER/ADMIN no aioson.com só barra o **próximo** login: a
// sessão já emitida continua valendo até `expires_at`. O prazo é finito por
// construção — `expiresAt` é o `exp` do Bearer —, mas "finito" não é o mesmo
// que "agora". Esta é a alavanca que corta o acesso na requisição seguinte, e
// ela é do dono da instalação: um co-administrador não revoga sessão de
// ninguém, nem a de outro co-administrador.

export interface PanelSessionView {
  id: string;
  ownerUserId: string;
  createdAt: string;
  lastSeen: string | null;
  expiresAt: string;
  userAgent: string | null;
  ipAddress: string | null;
  /** A sessão de quem está olhando a tela. Não tem botão de revogar. */
  current: boolean;
}

export type RevokeSessionState =
  | { ok: true }
  | { ok: false; reason: 'not_found' | 'own_session'; errorMessage: string };

/**
 * Responde "quem está olhando é o dono da instalação?" **sem** redirecionar
 * quem não é. Sessão morta e instalação inexistente continuam levando embora:
 * são os mesmos dois estados que o layout do painel já trata, e nenhuma tela
 * renderiza sem eles.
 */
async function resolvePanelOwnership(): Promise<{
  isOwner: boolean;
  ownerUserId: string;
  sessionId: string;
}> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');

  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');

  const installation = await prisma.installation.findFirst({
    select: { ownerUserId: true },
  });
  if (!installation) redirect('/firstrun');

  return {
    isOwner: installation.ownerUserId === active.ownerUserId,
    ownerUserId: active.ownerUserId,
    sessionId: session.sessionId,
  };
}

/**
 * A fronteira de escrita. Um co-administrador que dispare a action mesmo sem o
 * card na tela cai na mesma recusa do login — falha fechada, como em
 * `totp-actions.ts`.
 */
async function requireInstallationOwner(): Promise<{
  ownerUserId: string;
  sessionId: string;
}> {
  const ownership = await resolvePanelOwnership();
  if (!ownership.isOwner) redirect('/login/ownership-rejection');
  return { ownerUserId: ownership.ownerUserId, sessionId: ownership.sessionId };
}

/**
 * Sessões vivas do painel, mais recente primeiro. Nenhum campo de Bearer.
 *
 * `null` quando quem olha não é o dono da instalação — QA-LPW-01. O gate era
 * para o card e caiu sobre a rota inteira: `listPanelSessions` redirecionava
 * do corpo da página, e o co-administrador, que esta feature acabou de colocar
 * dentro do painel, perdia Configurações inteira para uma recusa que dizia
 * "outro owner já reivindicou este VPS" — falso sobre ele. O card é do dono; o
 * resto da página é de quem entra.
 */
export async function listPanelSessionsForOwner(): Promise<PanelSessionView[] | null> {
  const { isOwner, sessionId } = await resolvePanelOwnership();
  if (!isOwner) return null;

  const store = new PrismaOwnerSessionStore(prisma);
  const rows = await store.listActive(new Date());
  return rows.map((row) => toView(row, sessionId));
}

/**
 * Revoga uma sessão viva. A revogação é soft-delete (`revoked_at`), e
 * `findActiveBySessionId` já a exclui — o acesso cai na requisição seguinte,
 * sem esperar o `exp` do Bearer.
 *
 * A própria sessão em curso não é revogada por aqui: derrubar a si mesmo é o
 * `logoutAction`, que também destrói o cookie. Sem essa recusa, o dono se
 * expulsaria do painel com um clique e sobraria uma sessão órfã no cookie.
 */
export async function revokePanelSessionAction(
  sessionRowId: string,
): Promise<RevokeSessionState> {
  const { ownerUserId, sessionId } = await requireInstallationOwner();

  const store = new PrismaOwnerSessionStore(prisma);
  const target = (await store.listActive(new Date())).find(
    (row) => row.id.toString() === sessionRowId,
  );
  if (!target) {
    return {
      ok: false,
      reason: 'not_found',
      errorMessage: 'Esta sessão já não está ativa.',
    };
  }
  if (target.sessionId === sessionId) {
    return {
      ok: false,
      reason: 'own_session',
      errorMessage: 'Para encerrar a sua própria sessão, use Sair.',
    };
  }

  await store.revoke(target.id);
  await new PrismaPanelAuditEmitter(prisma).emit({
    action: 'panel_session_revoked',
    actorUserId: ownerUserId,
    result: 'success',
    metadata: {
      revoked_user_id: target.ownerUserId,
      revoked_session_row_id: target.id.toString(),
    },
  });

  revalidatePath('/settings');
  return { ok: true };
}

function toView(row: ActiveSessionSummary, currentSessionId: string): PanelSessionView {
  return {
    id: row.id.toString(),
    ownerUserId: row.ownerUserId,
    createdAt: row.createdAt.toISOString(),
    lastSeen: row.lastSeen?.toISOString() ?? null,
    expiresAt: row.expiresAt.toISOString(),
    userAgent: row.userAgent,
    ipAddress: row.ipAddress,
    current: row.sessionId === currentSessionId,
  };
}
