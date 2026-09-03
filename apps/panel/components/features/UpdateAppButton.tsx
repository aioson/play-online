'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUpCircle } from 'lucide-react';

import { Button } from '../ui/button.js';
import { updateAppAction } from '../../lib/app-actions.js';
import type { UpdateAvailability } from '../../lib/update-availability.js';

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
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<
    { kind: 'error'; text: string; restored: boolean } | { kind: 'success'; text: string } | null
  >(null);
  const [isPending, startTransition] = useTransition();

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
      if (!state.ok) {
        setResult({
          kind: 'error',
          text: state.errorMessage ?? t('failed'),
          restored: state.restored === true,
        });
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
        <Button size="sm" variant={upToDate ? 'outline' : 'default'} onClick={() => setOpen(true)}>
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
            <Button size="sm" onClick={handleConfirm} disabled={isPending}>
              {isPending ? t('updating') : t('confirm.cta')}
            </Button>
          </div>
        </div>
      )}

      {result?.kind === 'error' && (
        <p className="text-sm text-danger" role="alert">
          {result.text}
          {result.restored && <span className="mt-1 block text-muted">{t('restoredNote')}</span>}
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
