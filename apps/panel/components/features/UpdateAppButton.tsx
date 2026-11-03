'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUpCircle } from 'lucide-react';

import { Button } from '../ui/button.js';
import { APP_DATABASE_CARD_ANCHOR } from './ManagedDatabaseCard.js';
import { updateAppAction } from '../../lib/app-actions.js';
import type { UpdateAvailability } from '../../lib/update-availability.js';
import type { EntitlementDeniedState } from '../../lib/wizard-actions.js';

/** As chaves de `wizard.entitlement` — o mesmo copy nomeia o estado nos dois
 * lugares em que ele aparece (instalação e atualização, AC-cloud-02). */
const ENTITLEMENT_KEY: Record<EntitlementDeniedState, string> = {
  no_subscription: 'noSubscription',
  identity_rejected: 'identityRejected',
  aioson_unavailable: 'unavailable',
  subscription_expired: 'expired',
};

// Refoundation Phase 1 (AC-refound-02, BR-refound-03) — atualizar um app do
// Catálogo para a versão publicada. Update é hard-to-reverse (para o app,
// troca o binário e roda migrations), então confirma via modal do design
// system antes de disparar (RULE-refound-06 / rule status-change-confirmation).
//
// Refoundation Phase 6 (RULE-refound-08, BR-refound-11) — a decisão de oferecer
// ou não vem de `update-availability.ts`, não de um ramo dentro do JSX. Sem
// versão-alvo determinada o card declara a causa e não oferece atualizar nem
// reinstalar: as duas baixam o build do aioson.com.

export interface UpdateAppButtonProps {
  slug: string;
  availability: UpdateAvailability;
}

export function UpdateAppButton({ slug, availability }: UpdateAppButtonProps) {
  const t = useTranslations('apps.update');
  const tCommon = useTranslations('common');
  const tEntitlement = useTranslations('wizard.entitlement');
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<
    | { kind: 'error'; text: string; restored: boolean; entitlement: EntitlementDeniedState | null }
    | { kind: 'database_required' }
    | { kind: 'success'; text: string }
    | null
  >(null);
  const [isPending, startTransition] = useTransition();

  // AC-cloud-02 (RULE-cloud-09): assinatura vencida é um estado nomeado do
  // card, não uma falha genérica — e sem "Atualizar" nem "Reinstalar", porque
  // as duas baixam um build que o aioson.com recusaria por direito.
  if (availability.state === 'subscription_expired') {
    return (
      <p className="text-sm text-muted" data-entitlement="subscription_expired">
        {t('subscriptionExpired')}
      </p>
    );
  }

  if (availability.state === 'target_unknown') {
    return (
      <p className="text-sm text-muted">
        {availability.cause === 'not_listed'
          ? t('unknownTarget.notListed')
          : t('unknownTarget.lookupFailed')}
      </p>
    );
  }

  const upToDate = availability.state === 'up_to_date';
  const targetVersion =
    availability.state === 'up_to_date' ? availability.version : availability.targetVersion;
  const summary =
    availability.state === 'up_to_date'
      ? t('upToDate', { version: availability.version })
      : t('available', {
          current: availability.installedVersion,
          target: availability.targetVersion,
        });

  const handleConfirm = () => {
    setResult(null);
    startTransition(async () => {
      const state = await updateAppAction(slug, targetVersion);
      // banco-do-app (BR-bda-12, AC-bda-14): nada foi trocado — a saída é
      // criar o banco no card, então a confirmação fecha e o card é o link.
      if (!state.ok && state.databaseRequired) {
        setResult({ kind: 'database_required' });
        setOpen(false);
        return;
      }
      if (!state.ok) {
        const entitlement = state.entitlement ?? null;
        setResult({
          kind: 'error',
          text: state.errorMessage ?? t('failed'),
          restored: state.restored === true,
          entitlement,
        });
        // AC-cloud-02: a recusa que chega no clique fecha a confirmação, senão
        // "Atualizar agora" fica ao lado do aviso de assinatura vencida — o
        // oposto do "sem Atualizar" do critério. Só `aioson_unavailable` a
        // mantém aberta: ali a saída do estado É tentar de novo.
        if (entitlement && entitlement !== 'aioson_unavailable') setOpen(false);
        return;
      }
      setResult({ kind: 'success', text: t('succeeded', { version: targetVersion }) });
      setOpen(false);
    });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{summary}</p>

      {!open ? (
        <Button size="sm" variant={upToDate ? 'outline' : 'default'} onClick={() => setOpen(true)} data-update-open={upToDate ? 'reinstall' : 'update'}>
          <ArrowUpCircle className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {upToDate ? t('reinstall') : t('cta')}
        </Button>
      ) : (
        <div className="rounded border border-border bg-bg p-4" role="dialog" aria-modal="false">
          <h3 className="text-sm font-semibold">{t('confirm.title', { slug, version: targetVersion })}</h3>
          <p className="mt-1 text-sm text-muted">{t('confirm.consequence')}</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={isPending}>
              {tCommon('cancel')}
            </Button>
            <Button size="sm" onClick={handleConfirm} disabled={isPending} data-update-confirm>
              {isPending ? t('updating') : t('confirm.cta')}
            </Button>
          </div>
        </div>
      )}

      {result?.kind === 'error' &&
        (result.entitlement ? (
          // AC-cloud-02: a recusa tipada chegada na hora do clique aparece com
          // o próprio nome, nunca como falha genérica (RULE-cloud-09).
          <p className="text-sm text-danger" role="alert" data-entitlement={result.entitlement}>
            {tEntitlement(`${ENTITLEMENT_KEY[result.entitlement]}.title`)}
            <span className="mt-1 block text-muted">
              {tEntitlement(`${ENTITLEMENT_KEY[result.entitlement]}.body`)}
            </span>
          </p>
        ) : (
          <p className="text-sm text-danger" role="alert">
            {result.text}
            {result.restored && <span className="mt-1 block text-muted">{t('restoredNote')}</span>}
          </p>
        ))}
      {result?.kind === 'database_required' && (
        <p className="text-sm text-danger" role="alert" data-update-database-required>
          {t('databaseRequired')}{' '}
          <a href={`#${APP_DATABASE_CARD_ANCHOR}`} className="font-medium underline underline-offset-2">
            {t('databaseRequiredLink')}
          </a>
        </p>
      )}
      {result?.kind === 'success' && (
        <p className="text-sm text-success" role="status">
          {result.text}
        </p>
      )}
    </div>
  );
}
