'use client';

import { useCallback, useState } from 'react';
import { AppDatabaseCopies } from './AppDatabaseCopies.js';
import { AppDatabaseCredential } from './AppDatabaseCredential.js';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { DatabaseZap, ListOrdered } from 'lucide-react';

import { Button } from '../../ui/button.js';
import { ToastProvider } from '../../ui/toast.js';
import { DatabaseTree } from './DatabaseTree.js';
import { ReachStrip, useAppDatabaseDetails } from './ReachStrip.js';
import type { CatalogDatabaseView } from '../../../lib/workbench-actions.js';
import { QueryTabs } from './QueryTabs.js';
import { ReauthDialog } from './ReauthDialog.js';
import { ResultGrid } from './ResultGrid.js';
import { SavedQueriesDrawer } from './SavedQueriesDrawer.js';
import { SaveQueryDialog } from './SaveQueryDialog.js';
import { useWorkbench } from './useWorkbench.js';
import { AppDatabaseAccessState, AppDatabaseEmptyState, CatalogErrorState, ConnectingState, NoDatabasesState } from './WorkbenchStates.js';
import { ConfirmActionDialog, WriteConfirmDialog } from './WriteConfirmDialog.js';
import { WriteSeal } from './WriteSeal.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, CAP-bgr-modo-protegido,
// CAP-bgr-consultas-salvas, AC-bgr-01 to AC-bgr-13, AC-bgr-43) — Dados ›
// Bancada: the tree of origins on the left; on the right, the seal across the
// workspace, the query tabs and the result, in that order (the prototype's
// composition). `?db=<key>` (the app card's "Abrir na bancada") selects and
// expands that database. The state lives in `useWorkbench`; this file is the
// layout and the decisions' modals.

export function WorkbenchShell({ initialDatabaseKey }: { initialDatabaseKey?: string }) {
  return (
    <ToastProvider>
      <Workbench {...(initialDatabaseKey ? { initialDatabaseKey } : {})} />
    </ToastProvider>
  );
}

function Workbench({ initialDatabaseKey }: { initialDatabaseKey?: string }) {
  const t = useTranslations('workbench');
  const bench = useWorkbench(initialDatabaseKey);
  const appCatalog = bench.load.status === 'ready' && bench.load.catalog.platformReason === 'platform_protected';

  return (
    <div className="flex min-w-0 flex-col gap-4 @container" data-workbench>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 max-w-[76ch] flex-col gap-2">
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-[13px] text-muted">{t(appCatalog ? 'appDatabases.subtitle' : 'subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={bench.saved.openDrawer} className="gap-2 max-[899px]:min-h-11" data-workbench-action="saved-queries">
            <ListOrdered className="h-4 w-4" aria-hidden="true" />
            {t('saved.drawerTitle')}
          </Button>
          {!appCatalog && <Link
            href="/workbench/server"
            className="inline-flex h-9 items-center gap-2 rounded-sm border border-border-strong bg-card px-4 text-sm font-semibold hover:bg-card-hover max-[899px]:h-11"
            data-workbench-action="server-view"
          >
            <DatabaseZap className="h-4 w-4" aria-hidden="true" />
            {t('serverView')}
          </Link>}
        </div>
      </header>

      <div className="grid grid-cols-[248px_minmax(0,1fr)] items-start gap-4 @max-[979px]:grid-cols-[minmax(0,1fr)]">
        {bench.load.status === 'ready' ? (
          <DatabaseTree
            catalog={bench.load.catalog}
            selectedKey={bench.tree.selectedKey}
            expanded={bench.tree.expanded}
            tables={bench.tree.tables}
            details={bench.tree.details}
            openDetails={bench.tree.openDetails}
            unlocked={(key) => bench.seal.sealOf(key).state === 'unlocked'}
            onOpenDatabase={(key, toggle) => void bench.openDatabase(key, toggle)}
            onOpenTable={bench.openTable}
            onToggleTable={(key, table) => void bench.tree.toggleTable(key, table)}
          />
        ) : (
          <TreeSkeleton busy={bench.load.status === 'loading'} label={t('tree.origins')} />
        )}

        <section className="flex min-w-0 flex-col overflow-hidden rounded-md border border-border bg-card" aria-label={t('title')} data-aioson-primary>
          <Workspace bench={bench} />
        </section>
      </div>

      <Decisions bench={bench} />
    </div>
  );
}

function Workspace({ bench }: { bench: ReturnType<typeof useWorkbench> }) {
  const t = useTranslations('workbench');
  const { load, activeTab, activeDatabase } = bench;
  if (load.status === 'loading') return <ConnectingState />;
  if (load.status === 'error') return <CatalogErrorState message={load.message} onRetry={() => void bench.reload()} />;
  if (bench.databases.size === 0) return load.catalog.platformReason ? <AppDatabaseEmptyState /> : <NoDatabasesState />;
  const selected = bench.databases.get(bench.tree.selectedKey ?? '');
  if (selected?.origin === 'app_container') return <AppWorkspace key={selected.key} database={selected} bench={bench} />;
  if (!activeTab || !activeDatabase) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center" data-workbench-result="pick">
        <h2 className="text-base font-semibold">{t('result.nothingYet')}</h2>
        <p className="max-w-[56ch] text-sm text-secondary">{t('result.nothingYetText')}</p>
      </div>
    );
  }
  return <QueryWorkspace bench={bench} database={activeDatabase} />;
}

function AppWorkspace({ database, bench }: { database: CatalogDatabaseView; bench: ReturnType<typeof useWorkbench> }) {
  const t = useTranslations('workbench.appDatabases');
  const [section, setSection] = useState<'query' | 'copies' | 'credential'>('query');
  const access = bench.tree.tables[database.key];
  const unavailable = access?.status === 'unavailable' ? access.reason : undefined;
  const state = access?.status === 'ready' ? 'ready'
    : unavailable === 'database_stopped' || (!access && database.state === 'stopped') ? 'stopped'
      : !access || access.status === 'loading' ? 'preparing' : 'unreachable';
  const details = useAppDatabaseDetails(database);
  const refreshDatabase = useCallback(() => { void bench.openDatabase(database.key, false); }, [bench.openDatabase, database.key]);
  return (
    <>
      <header className="space-y-3 border-b border-border p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{details.app} · {details.engine}</h2>
          <p className="text-xs text-muted">{database.name} · {details.size} · {details.state}</p>
        </div>
        <ReachStrip state={state} />
      </header>
      <div className="flex gap-3 border-b border-border px-4 pt-2">
        {(['query', 'copies', 'credential'] as const).map((tab) => <button type="button" key={tab} data-workbench-section={tab}
          aria-pressed={section === tab} onClick={() => setSection(tab)}
          className={`border-b-2 px-1 py-2 text-sm font-semibold ${section === tab ? 'border-product text-fg' : 'border-transparent text-muted'}`}>
          {t(tab === 'query' ? 'query' : tab === 'copies' ? 'copies.tab' : 'credential.tab')}
        </button>)}
      </div>
      {section === 'copies' ? <AppDatabaseCopies databaseKey={database.key} databaseName={database.name} app={details.app}
        running={state === 'ready'} onRestored={refreshDatabase} /> : section === 'credential' ? <AppDatabaseCredential database={database} running={state === 'ready'} /> : state === 'ready' ? <QueryWorkspace bench={bench} database={database} /> : (
        <AppDatabaseAccessState state={state} app={details.app} failed={unavailable === 'access_failed'} onRetry={() => void bench.openDatabase(database.key, false)} />
      )}
    </>
  );
}

function QueryWorkspace({ bench, database: activeDatabase }: { bench: ReturnType<typeof useWorkbench>; database: CatalogDatabaseView }) {
  const { activeTab, load } = bench;
  if (load.status !== 'ready' || !activeTab || activeTab.databaseKey !== activeDatabase.key) return null;
  const seal = bench.seal.sealOf(activeDatabase.key);
  const run = bench.runs[activeTab.id];
  return (
    <>
      <WriteSeal
        database={activeDatabase}
        write={seal}
        now={bench.seal.now}
        busy={bench.seal.busy}
        onUnlock={() => bench.seal.openUnlock(activeDatabase.key)}
        onLock={() => bench.seal.lock(activeDatabase.key)}
      />
      <QueryTabs
        state={bench.tabs}
        databases={bench.databases}
        runningIds={bench.runningIds}
        onSelect={bench.selectTab}
        onAdd={() => bench.addTab(activeDatabase.key)}
        onClose={bench.closeTab}
        onEdit={bench.editTab}
        onRun={bench.run}
        onCancel={bench.cancel}
        onSave={(id) => {
          const tab = bench.tabs.tabs.find((item) => item.id === id);
          if (tab) bench.saved.askSave(tab);
        }}
      >
        <ResultGrid
          run={run}
          database={activeDatabase}
          hiddenSystem={load.catalog.hiddenSystem}
          editing={{
            unlocked: seal.state === 'unlocked',
            pending: bench.edits.pendingOf(activeTab.id),
            conflicts: bench.edits.conflictsOf(activeTab.id),
            applying: bench.edits.applying,
            onEdit: (pk, column, value) => bench.edits.edit(activeTab.id, pk, column, value),
            onApply: () => {
              if (run?.result?.kind === 'rows') bench.edits.askApply(activeTab.id, activeDatabase.key, run.result);
            },
            onDiscard: () => bench.edits.discard([activeTab.id]),
            onReload: () => bench.run(activeTab.id),
          }}
          onExportCsv={bench.exportCsv}
          onRetry={() => bench.run(activeTab.id)}
          onUnlock={() => bench.seal.openUnlock(activeDatabase.key)}
        />
      </QueryTabs>
    </>
  );
}

/** The workbench's modals and drawer: unlock, write confirmation, apply edits, the library. */
function Decisions({ bench }: { bench: ReturnType<typeof useWorkbench> }) {
  const t = useTranslations('workbench');
  const unlocking = bench.seal.dialog ? bench.databases.get(bench.seal.dialog.databaseKey) : undefined;
  const writing = bench.pendingWrite ? bench.databases.get(bench.pendingWrite.databaseKey) : undefined;
  const applying = bench.edits.confirming;
  const savingTab = bench.saved.target?.kind === 'tab' ? bench.saved.target.tab : null;
  const editCount = applying?.payload.edits.length ?? 0;
  return (
    <>
      <ReauthDialog
        open={bench.seal.dialog !== null}
        title={t('reauth.unlockTitle', { database: unlocking?.name ?? '' })}
        text={t('reauth.unlockText')}
        confirmName={unlocking?.name ?? ''}
        submitLabel={t('reauth.unlockSubmit')}
        mode={bench.seal.dialog?.mode ?? 'password'}
        busy={bench.seal.busy}
        error={bench.seal.error}
        onClose={bench.seal.closeUnlock}
        onSubmit={bench.seal.submitUnlock}
      />
      <WriteConfirmDialog
        preview={bench.pendingWrite?.preview ?? null}
        database={writing?.name ?? ''}
        busy={bench.confirmBusy}
        onClose={bench.cancelWrite}
        onConfirm={bench.confirmWrite}
      />
      <ConfirmActionDialog
        open={applying !== null}
        title={t('edit.applyTitle', { count: editCount, table: applying?.payload.table.name ?? '' })}
        text={t('edit.applyText', { database: applying ? (bench.databases.get(applying.databaseKey)?.name ?? '') : '' })}
        action={t('edit.apply')}
        busy={bench.edits.applying}
        onClose={bench.edits.cancelApply}
        onConfirm={bench.edits.apply}
        marker="apply-edits"
      />
      <SavedQueriesDrawer
        open={bench.saved.drawerOpen}
        load={bench.saved.load}
        databaseName={(key) => bench.databases.get(key)?.name}
        onClose={bench.saved.closeDrawer}
        onOpen={bench.saved.open}
        onRename={bench.saved.askRename}
        onRemove={bench.saved.askRemove}
      />
      <SaveQueryDialog
        open={bench.saved.target !== null}
        mode={bench.saved.dialogMode}
        initialName={bench.saved.initialName}
        databaseName={savingTab ? (bench.databases.get(savingTab.databaseKey)?.name ?? '') : ''}
        sql={savingTab?.sql ?? ''}
        busy={bench.saved.busy}
        error={bench.saved.error}
        onClose={bench.saved.closeDialog}
        onSave={bench.saved.save}
        onUpdate={bench.saved.update}
      />
      <ConfirmActionDialog
        open={bench.saved.removing !== null}
        title={t('saved.removeTitle', { name: bench.saved.removing?.name ?? '' })}
        text={t('saved.removeText')}
        action={t('saved.remove')}
        danger
        busy={bench.saved.busy}
        onClose={bench.saved.cancelRemove}
        onConfirm={bench.saved.remove}
        marker="remove-saved-query"
      />
    </>
  );
}

function TreeSkeleton({ busy, label }: { busy: boolean; label: string }) {
  return (
    <aside className="flex flex-col gap-2 rounded-md border border-border bg-card p-3" aria-busy={busy}>
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">{label}</p>
      <div className="h-3 w-[80%] animate-pulse rounded-sm bg-card-hover" />
      <div className="h-3 w-[64%] animate-pulse rounded-sm bg-card-hover" />
      <div className="h-3 w-[72%] animate-pulse rounded-sm bg-card-hover" />
    </aside>
  );
}
