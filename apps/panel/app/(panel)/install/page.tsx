import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { getSession } from '../../../lib/session.js';
import { fetchMarketplaceCatalog } from '../../../lib/aioson-com-client.js';
import { startCatalogInstall } from '../../../lib/wizard-actions.js';
import { CatalogAppCard } from '../../../components/features/CatalogAppCard.js';

// Refoundation Phase 1 (AC-refound-02) — canal "Instalar do Catálogo".
// Lista os apps publicados com `targets: vps` (AC-ME-13), marca os
// `vps_partial` com o aviso do que fica reduzido (BR-refound-07) e inicia o
// wizard de instalação. Git não participa deste canal (RULE-refound-03).

export const dynamic = 'force-dynamic';

export default async function CatalogPage() {
  const session = await getSession();
  if (session.installSessionId) {
    redirect(`/install/wizard?sessionId=${session.installSessionId}`);
  }

  const t = await getTranslations('catalog');
  const catalog = await fetchMarketplaceCatalog();

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
      </header>

      {!catalog.ok ? (
        <div className="rounded-md border border-warning/30 bg-warning/5 p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-fg">{t('unavailable.title')}</p>
              <p className="mt-1 text-sm text-muted">{t('unavailable.body')}</p>
              <p className="mt-2 font-mono text-xs text-muted">{catalog.errorMessage}</p>
            </div>
          </div>
        </div>
      ) : catalog.apps.length === 0 ? (
        <div className="rounded-md border border-border bg-card p-6">
          <p className="text-sm font-medium">{t('empty.title')}</p>
          <p className="mt-1 text-sm text-muted">{t('empty.body')}</p>
          <Link
            href="https://aioson.com/apps"
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            {t('empty.browseCta')}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {catalog.apps.map((app) => (
            <li key={app.slug}>
              <CatalogAppCard app={app} installAction={startCatalogInstall} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
