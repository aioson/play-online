'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import {
  recreateAuthBinding,
  type AuthBindingStatus,
  type RecreateAuthBindingResult,
} from '../../lib/install-actions.js';

// auth-servico-embarcado Phase 3 (CAP-ase-app-binding, AC-ase-10, AC-ase-11,
// AC-ase-13) — o card do vínculo com o Auth no detalhe do app. Mostra o
// estado persistido em `App.authBindingStatus` (ativo, falhou, origem
// pendente, embedded) e oferece "Recriar vínculo" — que reencontra o vínculo
// no Auth (IF-ase-04 idempotente) com as origens públicas atuais. A falha do
// recreate volta como causa tipada e aparece aqui; embedded não tem recreate,
// porque não tem vínculo (RULE-ase-06).

/** O que o card mostra: os quatro estados persistidos + o desconhecido. */
export type AuthBindingCardView = AuthBindingStatus | 'unknown';

export function deriveBindingView(status: AuthBindingStatus | null): AuthBindingCardView {
  return status ?? 'unknown';
}

const VIEW_TONES: Record<AuthBindingCardView, { dot: string; label: string }> = {
  active: { dot: 'bg-success', label: 'text-success' },
  failed: { dot: 'bg-danger', label: 'text-danger' },
  origin_pending: { dot: 'bg-warning', label: 'text-warning' },
  embedded: { dot: 'bg-primary', label: 'text-primary-ink' },
  unknown: { dot: 'bg-warning', label: 'text-secondary' },
};

export interface AuthBindingCardProps {
  slug: string;
  bindingId: string | null;
  status: AuthBindingStatus | null;
}

export function AuthBindingCard({ slug, bindingId, status }: AuthBindingCardProps) {
  const t = useTranslations('apps.authBinding');
  const [liveStatus, setLiveStatus] = useState<AuthBindingStatus | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const view = deriveBindingView(liveStatus ?? status);
  const tone = VIEW_TONES[view];

  const handleRecreate = () => {
    setFailure(null);
    startTransition(async () => {
      const result: RecreateAuthBindingResult = await recreateAuthBinding(slug);
      if (!result.ok) {
        setFailure(
          result.reason ? t(`failure.${result.reason}`) : (result.errorMessage ?? t('failure.unavailable')),
        );
        return;
      }
      if (result.status) setLiveStatus(result.status);
    });
  };

  return (
    <Card data-card="auth-binding">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">{t('title')}</CardTitle>
          <span
            data-binding-status={view}
            className={`inline-flex items-center gap-2 text-xs font-medium ${tone.label}`}
          >
            <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
            {t(`status.${view}`)}
          </span>
        </div>
        <CardDescription>
          {view === 'embedded' ? t('embeddedDescription') : t('description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {failure && (
          <p className="text-sm text-danger" role="alert">
            {failure}
          </p>
        )}

        {bindingId && view !== 'embedded' && (
          <dl className="text-sm">
            <dt className="text-xs text-secondary">{t('bindingIdLabel')}</dt>
            <dd className="m-0 mt-1 font-mono text-xs">{bindingId}</dd>
          </dl>
        )}

        {view !== 'embedded' && (
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={handleRecreate} disabled={isPending}>
              {isPending ? t('recreating') : t('recreate')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
