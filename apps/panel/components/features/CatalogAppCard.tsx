'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AlertTriangle, ExternalLink, ShieldCheck } from 'lucide-react';

import { Button } from '../ui/button.js';
import type { CatalogPricing, MarketplaceCatalogEntry } from '../../lib/aioson-com-client.js';

// Refoundation Phase 1 (AC-refound-02, BR-refound-07) — card de app do
// Catálogo. `vps_partial` mostra o aviso do que fica reduzido ANTES do
// install; `requires_auth_embedded` sinaliza que o app trará auth embutida.
//
// play-online-cloud Phase 1 (AC-cloud-04, RULE-cloud-02) — a cobrança é por
// app: badge FREE/PAID e o direito por linha. FREE e PAID com assinatura
// ativa instalam; PAID sem direito troca "Instalar" por "Assine para
// instalar", com saída externa para assinar no aioson.com.
//
// play-online-cloud Phase 4 (AC-cloud-13, RULE-cloud-10) — a negação de quota
// de apps FREE volta tipada da action (nada foi baixado, nenhuma sessão de
// wizard existe) e ganha estado próprio no card: o limite e as duas saídas —
// remover um app FREE ou assinar um PAID, que não conta na quota.

export interface CatalogAppCardProps {
  app: MarketplaceCatalogEntry;
  installAction: (
    slug: string,
    version: string,
    requiresAuthEmbedded: boolean,
    pricing: CatalogPricing,
  ) => Promise<{
    ok: boolean;
    quota?: { limit: number; used: number };
    errorMessage?: string;
  }>;
}

export function CatalogAppCard({ app, installAction }: CatalogAppCardProps) {
  const t = useTranslations('catalog');
  const [error, setError] = useState<string | null>(null);
  const [quotaDenied, setQuotaDenied] = useState<{ limit: number; used: number } | null>(null);
  const [isPending, startTransition] = useTransition();

  const needsSubscription =
    app.pricing === 'paid' && (app.entitlement === 'missing' || app.entitlement === 'expired');
  // Linha PAID sem `subscribe_url`: o marketplace é a saída genérica — o card
  // nunca oferece um "Instalar" que o download recusaria (RULE-cloud-01).
  const subscribeUrl = app.subscribeUrl ?? 'https://aioson.com/apps';
  const entitlementKey =
    app.entitlement === 'expired' ? 'expired' : app.entitlement === 'missing' ? 'missing' : 'active';

  const handleInstall = () => {
    setError(null);
    setQuotaDenied(null);
    startTransition(async () => {
      const result = await installAction(
        app.slug,
        app.version,
        app.requiresAuthEmbedded,
        app.pricing,
      );
      if (!result.ok) {
        // AC-cloud-13: quota excedida nunca vira falha genérica — o estado
        // próprio explica o limite e as saídas.
        if (result.quota) {
          setQuotaDenied(result.quota);
        } else {
          setError(result.errorMessage ?? t('installFailed'));
        }
      }
      // Success redirects to the wizard server-side.
    });
  };

  return (
    <article
      // Gancho de roteiro: com vários apps no catálogo, "o botão Instalar" não
      // identifica um card. O mesmo recurso que `data-entitlement` já cumpre no
      // card de atualização.
      data-catalog-slug={app.slug}
      className="flex h-full flex-col rounded-md border border-border bg-card p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{app.name}</h2>
          <p className="mt-0.5 font-mono text-xs text-muted">
            {app.slug} · v{app.version}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {app.pricing === 'paid' ? (
            <span className="inline-flex items-center rounded-sm border border-primary/30 bg-primary/5 px-2 py-0.5 text-xs font-medium text-primary-ink">
              {t('badges.paid')}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-sm border border-border bg-card px-2 py-0.5 text-xs font-medium text-muted">
              {t('badges.free')}
            </span>
          )}
          {app.vpsPartial && (
            <span className="inline-flex items-center gap-1 rounded-sm border border-warning/30 bg-warning/5 px-2 py-0.5 text-xs font-medium text-warning">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {t('badges.vpsPartial')}
            </span>
          )}
        </div>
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

      {/* AC-cloud-04 — o direito por app aparece na própria linha. */}
      {app.pricing === 'paid' && (
        <p className="mt-3 text-xs text-muted">{t(`entitlement.${entitlementKey}`)}</p>
      )}

      {error && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      {/* AC-cloud-13 (RULE-cloud-10) — quota de FREE excedida: nada foi
          baixado; as saídas são remover um FREE ou assinar um PAID. */}
      {quotaDenied && (
        <div className="mt-3 rounded-sm border border-warning/30 bg-warning/5 p-3" role="alert">
          <p className="text-sm font-medium text-fg">{t('quota.exceeded.title')}</p>
          <p className="mt-1 text-xs text-muted">
            {t('quota.exceeded.body', { used: quotaDenied.used, limit: quotaDenied.limit })}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Link
              href="/apps"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-ink hover:underline"
            >
              {t('quota.exceeded.removeCta')}
            </Link>
            <a
              href="https://aioson.com/apps"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-ink hover:underline"
            >
              {t('quota.exceeded.subscribeCta')}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      <div className="mt-auto pt-4">
        {needsSubscription ? (
          <a
            href={subscribeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-strong bg-card px-3 text-xs font-semibold tracking-wide transition-all hover:border-border-hover hover:bg-card-hover"
          >
            {t('subscribeToInstall')}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : (
          <Button size="sm" onClick={handleInstall} disabled={isPending}>
            {isPending ? t('installing') : t('install')}
          </Button>
        )}
      </div>
    </article>
  );
}
