'use client';

import { useId } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight, Clock, DatabaseZap, Lock, Server } from 'lucide-react';

import type { ServerStatusView } from '../../../lib/server-view-actions.js';
import { Button } from '../../ui/button.js';
import { TAB_CLASS, TAB_LIST_CLASS, Tab, TabList, TabPanel } from '../../ui/tabs.js';
import { ToastProvider } from '../../ui/toast.js';
import { ReauthDialog } from './ReauthDialog.js';
import { ServerDatabasesPanel } from './ServerDatabasesPanel.js';
import { ServerUsersPanel } from './ServerUsersPanel.js';
import { useServerView } from './useServerView.js';
import { remainingLabel } from './WriteSeal.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-14) — Dados › Visão do
// servidor. A tab per server (the Play's own and, from Phase 4, the ones it
// installs) and, behind the reauthentication, a tab per section (Bancos,
// Usuários). Without the confirmation the screen is the permission-denied
// state: the counts and the request, nothing listed. The confirmation lasts
// 10 minutes, counted down beside the sections.

const ENGINE_LABELS: Record<string, string> = { mariadb: 'MariaDB', mysql: 'MySQL', postgresql: 'PostgreSQL' };

/** "MariaDB do Play 10.6.23" — the tab of a server. */
export function serverLabel(server: Pick<ServerStatusView, 'key' | 'engine' | 'version'>, t: (key: string, values?: Record<string, string>) => string): string {
  const engine = ENGINE_LABELS[server.engine] ?? server.engine;
  return server.key === 'play' ? t('playServer', { engine }) : t('installedServer', { engine, version: server.version ?? '' });
}

export function ServerViewShell() {
  return (
    <ToastProvider>
      <ServerView />
    </ToastProvider>
  );
}

function ServerView() {
  const t = useTranslations('serverView');
  const bench = useServerView();
  const serverTabs = useId();

  return (
    <div className="flex min-w-0 flex-col gap-4" data-server-view>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 max-w-[76ch] flex-col gap-2">
          <nav aria-label={t('breadcrumb')} className="flex items-center gap-1 text-xs text-muted">
            <Link href="/workbench" className="hover:text-fg max-[899px]:inline-flex max-[899px]:min-h-11 max-[899px]:items-center">
              {t('workbench')}
            </Link>
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
            <span>{t('title')}</span>
          </nav>
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-[13px] text-muted">{t('subtitle')}</p>
        </div>
        <Link href="/services" className="inline-flex h-9 items-center gap-2 rounded-sm border border-border-strong bg-card px-4 text-sm font-semibold hover:bg-card-hover max-[899px]:h-11">
          <Server className="h-4 w-4" aria-hidden="true" />
          {t('services')}
        </Link>
      </header>

      {bench.load.status === 'loading' ? (
        <p className="text-sm text-muted" role="status">
          {t('loading')}
        </p>
      ) : bench.load.status === 'error' ? (
        <p className="text-sm text-danger" role="alert">
          {t('loadFailed', { message: bench.load.message })}
        </p>
      ) : (
        <>
          <TabList label={t('serversLabel')} className={TAB_LIST_CLASS}>
            {bench.servers.map((server) => (
              <Tab key={server.key} id={`${serverTabs}-${server.key}`} controls={`${serverTabs}-panel`} selected={bench.server?.key === server.key} onSelect={() => bench.select(server.key)} className={TAB_CLASS} data-server-tab={server.key}>
                <DatabaseZap className="h-3.5 w-3.5" aria-hidden="true" />
                {serverLabel(server, t)}
              </Tab>
            ))}
          </TabList>
          <TabPanel id={`${serverTabs}-panel`} labelledBy={`${serverTabs}-${bench.server?.key ?? ''}`}>
            {bench.server && (bench.open ? <OpenServer bench={bench} /> : <DeniedServer server={bench.server} onConfirm={() => bench.reauth.openDialog(bench.server!.key)} />)}
            <HiddenFooter hidden={bench.load.view.hidden} />
          </TabPanel>
        </>
      )}

      <ReauthDialog
        open={bench.reauth.dialog !== null}
        title={t('reauthTitle')}
        text={t('reauthText')}
        submitLabel={t('confirmAndOpen')}
        mode={bench.reauth.dialog?.mode ?? 'password'}
        busy={bench.reauth.busy}
        error={bench.reauth.error}
        onClose={bench.reauth.close}
        onSubmit={bench.reauth.submit}
      />
    </div>
  );
}

/** AC-bgr-14: permission denied — the counts and the request, nothing listed. */
export function DeniedServer({ server, onConfirm }: { server: ServerStatusView; onConfirm: () => void }) {
  const t = useTranslations('serverView');
  return (
    <section className="relative flex flex-col items-center gap-3 rounded-md border border-border bg-card px-6 py-10 text-center" data-state="denied" data-server-denied={server.key}>
      <Lock className="h-5 w-5 text-protected" aria-hidden="true" />
      <h2 className="text-base font-semibold">{t('deniedTitle')}</h2>
      <p className="max-w-[60ch] text-sm text-secondary" data-server-counts>
        {t('deniedText', { databases: server.counts.databases, users: server.counts.users })}
      </p>
      <Button onClick={onConfirm} className="max-[899px]:min-h-11" data-server-action="unlock">
        {t('confirmAndOpen')}
      </Button>
    </section>
  );
}

function OpenServer({ bench }: { bench: ReturnType<typeof useServerView> }) {
  const t = useTranslations('serverView');
  const sections = useId();
  const label = bench.server ? serverLabel(bench.server, t) : '';
  const counts = {
    databases: bench.databases.status === 'ready' ? bench.databases.rows.length : (bench.server?.counts.databases ?? 0),
    users: bench.users.status === 'ready' ? bench.users.rows.length : (bench.server?.counts.users ?? 0),
  };
  return (
    <section className="rounded-md border border-border bg-card" data-server-open={bench.server?.key} data-aioson-primary>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4">
        <TabList label={t('sectionsLabel')} className={TAB_LIST_CLASS}>
          {(['databases', 'users'] as const).map((section) => (
            <Tab key={section} id={`${sections}-${section}`} controls={`${sections}-panel`} selected={bench.section === section} onSelect={() => bench.setSection(section)} className={TAB_CLASS} data-server-section={section}>
              {t(`sections.${section}`)} <span className="font-mono text-xs text-muted">{counts[section]}</span>
            </Tab>
          ))}
        </TabList>
        <span className="flex items-center gap-1.5 font-mono text-xs text-primary-ink" title={t('remaining')}>
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span role="timer" aria-live="off" aria-label={t('remaining')} data-server-countdown>
            {bench.until ? remainingLabel(bench.until, bench.now) : ''}
          </span>
        </span>
      </div>
      <TabPanel id={`${sections}-panel`} labelledBy={`${sections}-${bench.section}`}>
        {bench.section === 'databases' ? <ServerDatabasesPanel bench={bench} serverLabel={label} /> : <ServerUsersPanel bench={bench} serverLabel={label} />}
      </TabPanel>
    </section>
  );
}

function HiddenFooter({ hidden }: { hidden: { databases: string[]; users: string[] } }) {
  const t = useTranslations('serverView');
  return (
    <p className="mt-3 flex items-start gap-2 text-xs text-muted" data-server-hidden>
      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t('hidden', { databases: hidden.databases.join(', '), users: hidden.users.join(', ') })}</span>
    </p>
  );
}
