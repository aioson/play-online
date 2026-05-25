'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '../ui/button.js';
import { uninstallAppAction } from '../../lib/app-actions.js';

// Phase 3 (panel-ui-core, slice 32) — typed-confirm uninstall modal.
// AC-PUC-07: operator deve digitar o slug exato pra liberar o botão.
// Padrão herdado do Play desktop (consistência cross-product).
//
// Stateful client component: input controlado + comparação local (server
// também valida — defense in depth).
export interface UninstallConfirmProps {
  slug: string;
}

export function UninstallConfirm({ slug }: UninstallConfirmProps) {
  const t = useTranslations('apps.uninstall');
  const tCommon = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const matches = typed === slug;

  const handleConfirm = () => {
    if (!matches) return;
    setError(null);
    startTransition(async () => {
      const result = await uninstallAppAction(slug, typed);
      if (!result.ok) {
        setError(result.errorMessage ?? t('failed'));
      }
      // Success path triggers redirect server-side; nothing to do here.
    });
  };

  if (!open) {
    return (
      <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
        {t('openButton')}
      </Button>
    );
  }

  return (
    <div className="rounded border border-danger/40 bg-danger/5 p-4">
      <h3 className="text-sm font-semibold">{t('title', { slug })}</h3>
      <p className="mt-1 text-sm text-muted">{t('warning')}</p>
      <label className="mt-3 block text-sm">
        <span className="mb-1 block">
          {t('typePrompt')}{' '}
          <code className="rounded bg-muted/10 px-1 py-0.5">{slug}</code>{' '}
          {t('typePromptSuffix')}
        </span>
        <input
          autoFocus
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm"
          aria-label={t('ariaLabel', { slug })}
        />
      </label>
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setOpen(false);
            setTyped('');
            setError(null);
          }}
          disabled={isPending}
        >
          {tCommon('cancel')}
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={!matches || isPending}
          onClick={handleConfirm}
        >
          {isPending ? t('uninstalling') : t('confirmButton')}
        </Button>
      </div>
    </div>
  );
}
