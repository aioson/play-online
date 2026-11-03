'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import {
  reconnectAiPlatformAction,
  verifyAiPlatformAction,
  type AiPlatformState,
  type AiPlatformStatusView,
  type ReconnectAiPlatformResult,
} from '../../lib/ai-platform-actions.js';

// gateway-ia-central Phase 2 (CAP-gic-owner-state, AC-gic-23, AC-gic-24,
// AC-gic-29) — o cartão "IA da plataforma" no detalhe do app, ao lado dos
// cartões de banco, deploy e Auth.
//
// Um estado por vez, sempre em texto, com a causa e a única ação que resolve
// aquele estado — ou nenhuma, quando o que resolve não está no painel. O
// cartão nunca mostra credencial, prova nem o endereço do gateway: ele recebe
// um nome de estado e é só isso que existe para mostrar (RULE-gic-01).

export type AiPlatformAction = 'reconnect' | 'verify' | 'subscribe' | null;

/** A tabela "Estados do cartão" do PRD, coluna "Ação oferecida". */
export function aiPlatformActionFor(status: AiPlatformStatusView): AiPlatformAction {
  switch (status.state) {
    case 'no_credential':
      return 'reconnect';
    case 'unavailable':
      return 'verify';
    case 'no_subscription':
      return status.subscribeUrl ? 'subscribe' : null;
    default:
      return null;
  }
}

const TONES: Record<Exclude<AiPlatformState, 'hidden'>, { dot: string; label: string }> = {
  active: { dot: 'bg-success', label: 'text-success' },
  no_subscription: { dot: 'bg-warning', label: 'text-warning' },
  exhausted: { dot: 'bg-warning', label: 'text-warning' },
  paused: { dot: 'bg-warning', label: 'text-warning' },
  not_linked: { dot: 'bg-danger', label: 'text-danger' },
  no_credential: { dot: 'bg-app-idle', label: 'text-secondary' },
  unavailable: { dot: 'bg-app-idle', label: 'text-secondary' },
};

/** O mesmo clique do duplo clique que abriu o modal não confirma (`status-change-confirmation`). */
export const RECONNECT_ARM_MS = 400;

export interface AiPlatformCardViewProps {
  status: AiPlatformStatusView;
  busy: boolean;
  failure: string | null;
  notice: string | null;
  onReconnect: () => void;
  onVerify: () => void;
}

/** O miolo do cartão, sem estado próprio — é o que os testes renderizam. */
export function AiPlatformCardView({ status, busy, failure, notice, onReconnect, onVerify }: AiPlatformCardViewProps) {
  const t = useTranslations('apps.aiPlatform');
  if (status.state === 'hidden') return null;
  const tone = TONES[status.state];
  const action = aiPlatformActionFor(status);

  return (
    <Card data-card="ai-platform">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">{t('title')}</CardTitle>
          <span
            data-ai-platform-state={status.state}
            className={`inline-flex items-center gap-2 text-xs font-medium ${tone.label}`}
          >
            <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
            {t(`states.${status.state}.label`)}
          </span>
        </div>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-secondary">{t(`states.${status.state}.cause`)}</p>

        {failure && (
          <p className="text-sm text-danger" role="alert">
            {failure}
          </p>
        )}
        {notice && (
          <p className="text-sm text-success" role="status">
            {notice}
          </p>
        )}

        {action && (
          <div className="flex justify-end">
            {action === 'subscribe' ? (
              <a
                href={status.subscribeUrl ?? '#'}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center rounded-sm bg-primary px-3 text-xs font-semibold text-primary-fg hover:brightness-90"
              >
                {t('subscribe')}
              </a>
            ) : (
              <Button
                variant={action === 'reconnect' ? 'default' : 'secondary'}
                size="sm"
                disabled={busy}
                onClick={action === 'reconnect' ? onReconnect : onVerify}
                data-ai-platform-action={action}
              >
                {action === 'reconnect' ? (busy ? t('reconnecting') : t('reconnect')) : busy ? t('verifying') : t('verify')}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export interface ReconnectConfirmBodyProps {
  titleId: string;
  appSlug: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** O modal de "Reconectar IA": o aviso de reinício vem antes do verbo (AC-gic-24). */
export function ReconnectConfirmBody({ titleId, appSlug, busy, onCancel, onConfirm }: ReconnectConfirmBodyProps) {
  const t = useTranslations('apps.aiPlatform');
  const tCommon = useTranslations('common');
  return (
    <>
      <DialogTitle id={titleId}>{t('confirmTitle', { app: appSlug })}</DialogTitle>
      <DialogDescription>{t('confirmConsequence')}</DialogDescription>
      <DialogFooter>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          {tCommon('cancel')}
        </Button>
        <Button variant="default" size="sm" data-ai-platform-confirm="" onClick={onConfirm} disabled={busy}>
          {busy ? t('reconnecting') : t('reconnect')}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * O que um resultado de reconexão faz com o cartão. Separado do componente
 * para o teste provar o caminho de confirmar sem montar a árvore.
 */
export interface ReconnectOutcome {
  status: AiPlatformStatusView;
  noticeKey: 'reconnected' | 'reconnectedNotRunning' | null;
  failureKey: `failure.${'refused' | 'unavailable' | 'proof_required'}` | null;
  /** O motivo que o core devolveu, para a mensagem de recusa. */
  failureDetail: string | null;
}

export function applyReconnectResult(current: AiPlatformStatusView, result: ReconnectAiPlatformResult): ReconnectOutcome {
  if (result.ok) {
    return {
      status: result.status,
      noticeKey: result.restarted ? 'reconnected' : 'reconnectedNotRunning',
      failureKey: null,
      failureDetail: null,
    };
  }
  // AC-gic-29: descobrir que o operador não serve o app tira o cartão da tela.
  if (result.reason === 'not_served') {
    return { status: { state: 'hidden', subscribeUrl: null }, noticeKey: null, failureKey: null, failureDetail: null };
  }
  return { status: current, noticeKey: null, failureKey: `failure.${result.reason}`, failureDetail: result.errorMessage };
}

export interface AiPlatformCardProps {
  slug: string;
  initial: AiPlatformStatusView;
}

export function AiPlatformCard({ slug, initial }: AiPlatformCardProps) {
  const t = useTranslations('apps.aiPlatform');
  const titleId = useId();
  const [status, setStatus] = useState<AiPlatformStatusView>(initial);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const openedAt = useRef(0);

  const close = () => {
    if (!isPending) setConfirming(false);
  };

  const confirm = () => {
    if (isPending || Date.now() - openedAt.current < RECONNECT_ARM_MS) return;
    startTransition(async () => {
      const outcome = applyReconnectResult(status, await reconnectAiPlatformAction(slug));
      setStatus(outcome.status);
      setFailure(outcome.failureKey ? t(outcome.failureKey, { detail: outcome.failureDetail ?? '' }) : null);
      setNotice(outcome.noticeKey ? t(outcome.noticeKey) : null);
      setConfirming(false);
    });
  };

  const verify = () => {
    setFailure(null);
    setNotice(null);
    startTransition(async () => setStatus(await verifyAiPlatformAction(slug)));
  };

  if (status.state === 'hidden') return null;

  return (
    <>
      <AiPlatformCardView
        status={status}
        busy={isPending}
        failure={failure}
        notice={notice}
        onReconnect={() => {
          openedAt.current = Date.now();
          setFailure(null);
          setNotice(null);
          setConfirming(true);
        }}
        onVerify={verify}
      />
      <Dialog open={confirming} onClose={close} labelledBy={titleId}>
        {confirming && (
          <ReconnectConfirmBody titleId={titleId} appSlug={slug} busy={isPending} onCancel={close} onConfirm={confirm} />
        )}
      </Dialog>
    </>
  );
}
