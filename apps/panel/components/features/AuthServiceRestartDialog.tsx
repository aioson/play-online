'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';

// auth-servico-embarcado Phase 1 (AC-ase-04) — o modal de reinício do Auth.
// RULE-ase-04: a confirmação acontece num modal do design system (o Dialog
// nativo do painel), nunca num diálogo do browser. O título nomeia o serviço
// e a descrição nomeia a consequência antes de a ação ser oferecida.

export interface RestartDialogState {
  restarting: boolean;
}

export type RestartBlockReason = 'restarting';

/**
 * O guardião do caminho de confirmação, separado do markup para os dois
 * caminhos do modal serem prováveis por teste: confirmar age exatamente uma
 * vez e um reinício em voo não é disparado de novo pelo segundo clique.
 */
export function requestServiceRestart(
  state: RestartDialogState,
  onConfirm: () => void,
): { allowed: boolean; blockedBy: RestartBlockReason | null } {
  if (state.restarting) return { allowed: false, blockedBy: 'restarting' };
  onConfirm();
  return { allowed: true, blockedBy: null };
}

export interface RestartDialogHandlers {
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Os dois caminhos do modal (AC-ase-04): cancelar só fecha — nunca encosta em
 * `onConfirm` — e confirmar passa pelo guardião acima. Enquanto o reinício
 * corre, nenhum dos dois age.
 */
export function restartDialogActions(handlers: RestartDialogHandlers, state: RestartDialogState) {
  return {
    cancel: () => {
      if (!state.restarting) handlers.onClose();
    },
    confirm: () => requestServiceRestart(state, handlers.onConfirm),
  };
}

export interface AuthServiceRestartDialogProps {
  open: boolean;
  restarting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function AuthServiceRestartDialog({
  open,
  restarting,
  onClose,
  onConfirm,
}: AuthServiceRestartDialogProps) {
  const t = useTranslations('services.auth.restartDialog');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const actions = restartDialogActions({ onClose, onConfirm }, { restarting });

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <DialogTitle id={titleId}>{t('title')}</DialogTitle>
      <DialogDescription>{t('consequence')}</DialogDescription>
      <DialogFooter>
        <Button variant="ghost" size="sm" onClick={actions.cancel} disabled={restarting}>
          {tCommon('cancel')}
        </Button>
        <Button variant="danger" size="sm" onClick={actions.confirm} disabled={restarting}>
          {restarting ? t('restarting') : t('confirm')}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
