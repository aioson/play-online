'use client';

import { useId, useState, useTransition } from 'react';
import { Monitor, ShieldOff } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../ui/card.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import {
  revokePanelSessionAction,
  type PanelSessionView,
} from '../../lib/session-actions.js';
import { sessionLabel, type SessionDirectory } from '../../lib/session-directory.js';

// licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-14) — as
// sessões vivas do painel e a alavanca que corta uma delas.
//
// Um co-administrador entra pelo workspace vinculado; rebaixado no aioson.com,
// o **próximo** login já é recusado, mas a sessão em curso vale até o `exp` do
// Bearer. Este card é como o dono encurta esse prazo para "a próxima
// requisição".
//
// Revogar é irreversível para aquela sessão, então passa pelo modal do design
// system (`status-change-confirmation`), nunca por um `confirm()` nativo.

/** Formata um instante ISO com a mesma granularidade do resto de Configurações. */
export function formatSessionTime(iso: string | null): string | null {
  if (!iso) return null;
  return iso.slice(0, 19).replace('T', ' ');
}

/**
 * A linha da sessão em curso não ganha botão de revogar: derrubar a si mesmo é
 * o `logout`, que também destrói o cookie. Separado do markup para o teste
 * poder provar a regra sem montar a árvore inteira.
 */
export function canRevoke(session: PanelSessionView): boolean {
  return !session.current;
}

/**
 * Uma sessão viva. Fora do card porque a linha é onde a pessoa é identificada
 * e a alavanca é oferecida — o card cuida do estado do modal, e misturar os
 * dois é o que faz um componente virar narrativa.
 */
function SessionRow({
  session,
  directory,
  onRevoke,
}: {
  session: PanelSessionView;
  directory: SessionDirectory | undefined;
  onRevoke: () => void;
}) {
  const t = useTranslations('settings.sessions');
  const identity = directory?.[session.ownerUserId];
  // `sessionLabel` e não `identity?.email ?? id` aqui: a regra de fallback vale
  // também para o título do modal, e duas cópias dela divergem.
  const label = sessionLabel(session.ownerUserId, directory);

  return (
    <div
      // Gancho estável para o roteiro: "o e-mail aparece na página" passaria só
      // pelo card de Instalação logo acima. O que precisa ser provado é que a
      // LINHA DA SESSÃO nomeia a pessoa.
      data-session-user={label}
      className="flex items-start gap-3 rounded-sm border border-border p-3"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={identity ? 'truncate font-medium' : 'font-mono text-xs'}>
            {label}
          </span>
          {identity?.role && (
            <span className="rounded-sm bg-subtle px-1.5 py-0.5 text-xs text-secondary">
              {identity.role}
            </span>
          )}
          {session.current && (
            <span className="rounded-sm bg-subtle px-1.5 py-0.5 text-xs text-secondary">
              {t('current')}
            </span>
          )}
        </div>
        {/* O id não some quando a pessoa é conhecida: ele é o que a trilha de
            auditoria grava em `revoked_user_id`. */}
        {identity && (
          <div className="truncate font-mono text-xs text-muted">{session.ownerUserId}</div>
        )}
        <div className="truncate text-xs text-muted">
          {session.userAgent ?? t('unknownAgent')}
          {session.ipAddress ? ` · ${session.ipAddress}` : ''}
        </div>
        <div className="text-xs text-muted">
          {t('createdAt')}: {formatSessionTime(session.createdAt)} ·{' '}
          {t('lastSeen')}: {formatSessionTime(session.lastSeen) ?? t('neverSeen')} ·{' '}
          {t('expiresAt')}: {formatSessionTime(session.expiresAt)}
        </div>
      </div>
      {canRevoke(session) ? (
        <Button
          variant="ghost"
          size="sm"
          // O nome acessível nomeia a PESSOA, não o id opaco: é por ela que o
          // dono escolhe qual sessão cortar (QA-LPW-02), e é o que dá um alvo
          // único a quem automatiza (QA-LPW-03).
          aria-label={t('revokeAriaLabel', { user: label })}
          onClick={onRevoke}
        >
          <ShieldOff className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t('revoke')}
        </Button>
      ) : (
        <span className="shrink-0 text-xs text-muted">{t('logoutHint')}</span>
      )}
    </div>
  );
}

export interface PanelSessionsCardProps {
  sessions: PanelSessionView[];
  /**
   * Mapa `owner_user_id` → pessoa, montado pela página a partir do dono da
   * instalação e dos membros do workspace vinculado. Opcional: sem ele a linha
   * volta a mostrar só o id, que é o que ela mostrava antes de QA-LPW-02.
   */
  directory?: SessionDirectory;
}

export function PanelSessionsCard({ sessions, directory }: PanelSessionsCardProps) {
  const t = useTranslations('settings.sessions');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const [pendingSession, setPendingSession] = useState<PanelSessionView | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const close = () => {
    setPendingSession(null);
    setErrorMessage(null);
  };

  const confirm = () => {
    const target = pendingSession;
    if (!target || isPending) return;
    startTransition(async () => {
      const result = await revokePanelSessionAction(target.id);
      if (result.ok) close();
      else setErrorMessage(result.errorMessage);
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Monitor className="h-4 w-4" aria-hidden="true" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {sessions.length === 0 ? (
          <p className="text-muted">{t('empty')}</p>
        ) : (
          sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              directory={directory}
              onRevoke={() => {
                setErrorMessage(null);
                setPendingSession(session);
              }}
            />
          ))
        )}
      </CardContent>

      <Dialog open={pendingSession !== null} onClose={close} labelledBy={titleId}>
        <DialogTitle id={titleId}>
          {t('revoke')} —{' '}
          {pendingSession ? sessionLabel(pendingSession.ownerUserId, directory) : ''}
        </DialogTitle>
        <DialogDescription>{t('revokeConsequence')}</DialogDescription>

        {errorMessage && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {errorMessage}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={close} disabled={isPending}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant="danger"
            size="sm"
            // Gancho estável para o roteiro: o nome acessível "Revogar" também
            // casa com o botão da linha ("Revogar a sessão de …"), e num
            // `<dialog>` nativo encadear `role=dialog >> role=button` devolve o
            // container em vez do botão.
            data-revoke-confirm=""
            onClick={confirm}
            disabled={isPending}
          >
            {isPending ? t('revoking') : t('revoke')}
          </Button>
        </DialogFooter>
      </Dialog>
    </Card>
  );
}
