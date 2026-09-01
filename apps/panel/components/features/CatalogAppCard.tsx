'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, ShieldCheck } from 'lucide-react';

import { Button } from '../ui/button.js';
import type { MarketplaceCatalogEntry } from '../../lib/aioson-com-client.js';

// Refoundation Phase 1 (AC-refound-02, BR-refound-07) — card de app do
// Catálogo. `vps_partial` mostra o aviso do que fica reduzido ANTES do
// install; `requires_auth_embedded` sinaliza que o app trará auth embutida.

export interface CatalogAppCardProps {
  app: MarketplaceCatalogEntry;
  installAction: (
    slug: string,
    version: string,
    requiresAuthEmbedded: boolean,
  ) => Promise<{ ok: boolean; errorMessage?: string }>;
}

export function CatalogAppCard({ app, installAction }: CatalogAppCardProps) {
  const t = useTranslations('catalog');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleInstall = () => {
    setError(null);
    startTransition(async () => {
      const result = await installAction(app.slug, app.version, app.requiresAuthEmbedded);
      if (!result.ok) {
        setError(result.errorMessage ?? t('installFailed'));
      }
      // Success redirects to the wizard server-side.
    });
  };

  return (
    <article className="flex h-full flex-col rounded-md border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{app.name}</h2>
          <p className="mt-0.5 font-mono text-xs text-muted">
            {app.slug} · v{app.version}
          </p>
        </div>
        {app.vpsPartial && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-warning/30 bg-warning/5 px-2 py-0.5 text-xs font-medium text-warning">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {t('badges.vpsPartial')}
          </span>
        )}
      </div>

      {app.description && <p className="mt-3 text-sm text-muted">{app.description}</p>}

      {app.vpsPartial && (
        <p className="mt-3 rounded-sm border border-warning/20 bg-warning/5 p-2 text-xs text-fg">
          {app.vpsPartialNotes ?? t('badges.vpsPartialFallback')}
        </p>
      )}

      {app.requiresAuthEmbedded && (
        <p className="mt-3 inline-flex items-center gap-1 text-xs text-secondary">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {t('badges.authEmbedded')}
        </p>
      )}

      {error && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="mt-auto pt-4">
        <Button size="sm" onClick={handleInstall} disabled={isPending}>
          {isPending ? t('installing') : t('install')}
        </Button>
      </div>
    </article>
  );
}
