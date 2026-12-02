'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Database, RotateCw, ServerCrash } from 'lucide-react';

import { Button } from '../../ui/button.js';

// bancos-gerenciados (AC-bgr-05, BR-bgr-18, BR-bgr-19) — the workbench's own
// states: connecting (a skeleton, not a spinner), no database yet (what to do
// next: the Catálogo or the servers) and a server that does not answer (host,
// port and time, "Tentar de novo" and the way to Serviços).

const LINK_BUTTON =
  'inline-flex min-h-10 items-center justify-center rounded-sm px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:min-h-11';

export function ConnectingState() {
  const t = useTranslations('workbench.states');
  return (
    <div className="flex flex-col gap-3 p-4" data-workbench-state="loading" aria-busy="true">
      <p className="flex items-center gap-3 text-sm text-secondary" role="status">
        <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-border-strong border-t-product" aria-hidden="true" />
        {t('connecting')}
      </p>
      <div className="h-3 w-[90%] animate-pulse rounded-sm bg-card-hover" />
      <div className="h-3 w-[70%] animate-pulse rounded-sm bg-card-hover" />
      <div className="h-3 w-[80%] animate-pulse rounded-sm bg-card-hover" />
    </div>
  );
}

export function NoDatabasesState() {
  const t = useTranslations('workbench.states');
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center" data-workbench-state="empty">
      <Database className="h-6 w-6 text-product" aria-hidden="true" />
      <h2 className="text-base font-semibold">{t('emptyTitle')}</h2>
      <p className="max-w-[56ch] text-sm text-secondary">{t('emptyText')}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Link href="/install" className={`${LINK_BUTTON} bg-primary text-primary-fg hover:brightness-90`}>
          {t('installFromCatalog')}
        </Link>
        <Link href="/services" className={`${LINK_BUTTON} border border-border-strong bg-card text-fg hover:bg-card-hover`}>
          {t('viewServers')}
        </Link>
      </div>
    </div>
  );
}

export function AppDatabaseEmptyState() {
  const t = useTranslations('workbench.appDatabases');
  return (
    <div className="flex flex-col gap-2 px-6 py-10" data-workbench-state="empty" role="status">
      <h2 className="text-base font-semibold">{t('emptyTitle')}</h2>
      <p className="text-sm text-secondary">{t('emptyText')}</p>
    </div>
  );
}

export function AppDatabaseAccessState({ state, app, failed, onRetry }: {
  state: 'stopped' | 'preparing' | 'unreachable';
  app: string;
  failed: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('workbench.appDatabases');
  const tStates = useTranslations('workbench.states');
  if (state === 'preparing') {
    return (
      <div className="space-y-3 p-4" data-workbench-state="loading" aria-busy="true" role="status">
        <p className="text-sm text-secondary">{t('preparing')}</p>
        <div className="h-3 w-4/5 animate-pulse rounded-sm bg-card-hover motion-reduce:animate-none" />
        <div className="h-3 w-3/5 animate-pulse rounded-sm bg-card-hover motion-reduce:animate-none" />
      </div>
    );
  }
  if (state === 'stopped') {
    return (
      <div className="space-y-3 p-4" data-workbench-state="stopped" role="status">
        <h3 className="font-semibold">{t('stoppedTitle', { app })}</h3>
        <p className="text-sm text-secondary">{t('stoppedText')}</p>
        <Link href="/services" className={`${LINK_BUTTON} border border-border-strong bg-card text-fg hover:bg-card-hover`}>{t('viewServices')}</Link>
      </div>
    );
  }
  return (
    <div className="space-y-3 p-4" data-workbench-state="error" role="alert">
      <h3 className="font-semibold text-danger">{t(failed ? 'accessFailedTitle' : 'unreachableTitle')}</h3>
      <p className="text-sm text-secondary">{t(failed ? 'accessFailedText' : 'unreachableText')}</p>
      <Button variant="secondary" onClick={onRetry} data-workbench-action="retry">{tStates('retry')}</Button>
    </div>
  );
}

/** "HH:MM" of the moment the server refused, in the reader's locale. */
export function refusedAt(at: string, locale: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  return date.toLocaleTimeString(locale === 'en' ? 'en-US' : 'pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function UnreachableState({ host, port, at, onRetry }: { host: string; port: number; at: string; onRetry: () => void }) {
  const t = useTranslations('workbench.states');
  const locale = useLocale();
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center" data-workbench-state="error" role="alert">
      <ServerCrash className="h-6 w-6 text-danger" aria-hidden="true" />
      <h2 className="text-base font-semibold text-danger">{t('unreachableTitle')}</h2>
      <p className="max-w-[56ch] text-sm text-secondary">
        {t('unreachableText', { host, port, time: refusedAt(at, locale) })}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button onClick={onRetry} className="gap-2 max-[899px]:min-h-11" data-workbench-action="retry">
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          {t('retry')}
        </Button>
        <Link href="/services" className={`${LINK_BUTTON} border border-border-strong bg-card text-fg hover:bg-card-hover`}>
          {t('viewServer')}
        </Link>
      </div>
    </div>
  );
}

export function CatalogErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('workbench.states');
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center" data-workbench-state="error" role="alert">
      <h2 className="text-base font-semibold text-danger">{t('catalogErrorTitle')}</h2>
      <p className="max-w-[56ch] text-sm text-secondary">{t('catalogErrorText', { message })}</p>
      <Button onClick={onRetry} className="gap-2 max-[899px]:min-h-11" data-workbench-action="retry">
        <RotateCw className="h-4 w-4" aria-hidden="true" />
        {t('retry')}
      </Button>
    </div>
  );
}
