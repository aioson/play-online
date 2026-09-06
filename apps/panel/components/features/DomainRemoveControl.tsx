'use client';

import { useId, useState, useTransition } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import { unbindDomainAction, type UnbindDomainState } from '../../lib/domain-actions.js';

// auth-servico-embarcado — a superfície de remoção que CAP-ase-origin-sync
// promete ("vincular, trocar o esquema ou remover um domínio de app em
// Domínios") e que AC-ase-14 cobra na segunda metade: retirar o domínio retira
// a origem do vínculo no Auth, e o login por ele passa a ser recusado.
//
// A ação já existia (`unbindDomainAction`, que chama `proxy.unbind` e em
// seguida sincroniza as origens); o que faltava era o controle que a alcança —
// QA-ASE-403 mostrou que sem ele o único caminho de remoção era a CLI do core,
// onde o Bearer do dono não existe e a origem sobrevivia ao domínio.
//
// A confirmação é modal do design system, nunca um diálogo nativo do browser
// (`status-change-confirmation`): título nomeando o objeto, uma linha de
// consequência, e o destrutivo separado do cancelar.

export interface DomainRemoveState {
  removing: boolean;
}

export type RemoveBlockReason = 'removing';

/**
 * O guardião do caminho de confirmação, separado do markup para os dois
 * caminhos serem prováveis por teste: confirmar age exatamente uma vez, e uma
 * remoção em voo não dispara outra pelo segundo clique.
 */
export function requestDomainRemoval(
  state: DomainRemoveState,
  onConfirm: () => void,
): { allowed: boolean; blockedBy: RemoveBlockReason | null } {
  if (state.removing) return { allowed: false, blockedBy: 'removing' };
  onConfirm();
  return { allowed: true, blockedBy: null };
}

export interface DomainRemoveHandlers {
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Os dois caminhos do modal: cancelar só fecha — nunca encosta em `onConfirm`,
 * que é o que garante que nenhum domínio sai por engano — e confirmar passa
 * pelo guardião acima. Enquanto a remoção corre, nenhum dos dois age.
 */
export function domainRemoveActions(
  handlers: DomainRemoveHandlers,
  state: DomainRemoveState,
) {
  return {
    cancel: () => {
      if (!state.removing) handlers.onClose();
    },
    confirm: () => requestDomainRemoval(state, handlers.onConfirm),
  };
}

/**
 * O que o operador precisa ler depois que a remoção conclui. O domínio sai do
 * Caddy de qualquer jeito; o que pode faltar é a retirada da origem no Auth
 * (Auth fora, Bearer recusado). Nesse caso o modal fica de pé com o aviso e o
 * caminho de recuperação — o mesmo vocabulário de AC-ase-15.
 */
export type RemoveOutcome =
  | { kind: 'done' }
  | { kind: 'origin_pending' }
  | { kind: 'failed'; errorMessage?: string };

export function removeOutcome(state: UnbindDomainState): RemoveOutcome {
  if (!state.ok) {
    return state.errorMessage === undefined
      ? { kind: 'failed' }
      : { kind: 'failed', errorMessage: state.errorMessage };
  }
  return state.originSync?.status === 'origin_pending' ? { kind: 'origin_pending' } : { kind: 'done' };
}

export interface DomainRemoveControlProps {
  slug: string;
  hostname: string;
}

export function DomainRemoveControl({ slug, hostname }: DomainRemoveControlProps) {
  const t = useTranslations('domains.remove');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<RemoveOutcome | null>(null);
  const [isPending, startTransition] = useTransition();

  const close = () => {
    setOpen(false);
    setOutcome(null);
  };

  const actions = domainRemoveActions(
    {
      onClose: close,
      onConfirm: () => {
        setOutcome(null);
        startTransition(async () => {
          const result = await unbindDomainAction(slug, hostname);
          const next = removeOutcome(result);
          // Só o caminho limpo fecha sozinho: uma origem pendente ou uma falha
          // precisam ser lidas antes de o modal sair da frente.
          if (next.kind === 'done') close();
          else setOutcome(next);
        });
      },
    },
    { removing: isPending },
  );

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={t('ariaLabel', { hostname })}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        {t('openButton')}
      </Button>

      <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
        <DialogTitle id={titleId}>{t('title', { hostname })}</DialogTitle>
        <DialogDescription>{t('consequence', { slug })}</DialogDescription>

        {outcome?.kind === 'origin_pending' && (
          <p className="mt-3 text-sm text-warning" role="alert">
            {t('originPending')}
          </p>
        )}
        {outcome?.kind === 'failed' && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {outcome.errorMessage ?? t('failed')}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={actions.cancel} disabled={isPending}>
            {outcome ? tCommon('close') : tCommon('cancel')}
          </Button>
          {!outcome && (
            <Button variant="danger" size="sm" onClick={actions.confirm} disabled={isPending}>
              {isPending ? t('removing') : t('confirm')}
            </Button>
          )}
        </DialogFooter>
      </Dialog>
    </>
  );
}
