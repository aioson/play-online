'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  getWorkbenchCatalogAction,
  inspectDatabaseAction,
  recordExportAction,
  type CatalogDatabaseView,
  type ExecuteView,
  type TableSummaryView,
  type WorkbenchCatalogView,
} from '../../../lib/workbench-actions.js';
import { postWorkbench } from '../../../lib/workbench-client.js';
import { csvFileName, toCsv } from '../../../lib/workbench-csv.js';
import { catalogDatabases, tableKey, type DetailLoad, type TablesLoad } from './DatabaseTree.js';
import { EMPTY_TABS, firstRowsSql, newTabId, tabForDatabase, tabsReducer, type QueryTab, type TabsState } from './QueryTabs.js';
import type { TabRun } from './ResultGrid.js';
import { useGridEdits } from './useGridEdits.js';
import { useSavedQueries } from './useSavedQueries.js';
import { useWriteSeal } from './useWriteSeal.js';
import type { WritePreviewView } from './WriteConfirmDialog.js';
import { useToast } from '../../ui/toast.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, AC-bgr-01 to AC-bgr-06, AC-bgr-43)
// — the workbench's state, apart from its layout: the catalog, the tree's
// expansion and lazy reads, the tabs (kept in this browser's storage, never
// their results) and each tab's run. Every read goes through the
// session-checked Server Actions.

const STORAGE_KEY = 'aioson.workbench.tabs.v1';
const TAB_ID = /^[A-Za-z0-9_-]{1,64}$/;

export type CatalogLoad = { status: 'loading' } | { status: 'ready'; catalog: WorkbenchCatalogView } | { status: 'error'; message: string };

/** The stored tabs, validated: a tampered entry is dropped, never sent. */
export function parseStoredTabs(raw: string | null): TabsState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TabsState>;
    if (!Array.isArray(parsed.tabs)) return null;
    const tabs = parsed.tabs.filter(
      (tab): tab is QueryTab =>
        typeof tab?.id === 'string' && TAB_ID.test(tab.id) && typeof tab.databaseKey === 'string' && typeof tab.sql === 'string' && typeof tab.name === 'string',
    );
    const activeId = tabs.some((tab) => tab.id === parsed.activeId) ? (parsed.activeId as string) : (tabs[0]?.id ?? null);
    return { tabs, activeId, opened: Number(parsed.opened) || tabs.length };
  } catch {
    return null;
  }
}

function readStoredTabs(): TabsState | null {
  try {
    return parseStoredTabs(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function storeTabs(state: TabsState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: the tabs simply do not survive a reload */
  }
}

function useCatalog() {
  const [load, setLoad] = useState<CatalogLoad>({ status: 'loading' });
  const reload = useCallback(async () => {
    setLoad({ status: 'loading' });
    const result = await getWorkbenchCatalogAction();
    setLoad(result.ok ? { status: 'ready', catalog: result.data } : { status: 'error', message: result.errorMessage });
  }, []);
  const catalog = load.status === 'ready' ? load.catalog : null;
  const databases = useMemo(() => new Map((catalog ? catalogDatabases(catalog) : []).map((db) => [db.key, db])), [catalog]);
  return { load, catalog, databases, reload };
}

/** The tree's lazy reads: a database's tables, a table's columns, keys and indexes. */
function useTreeReads() {
  const [tables, setTables] = useState<Record<string, TablesLoad>>({});
  const [details, setDetails] = useState<Record<string, DetailLoad>>({});
  const [openDetails, setOpenDetails] = useState<ReadonlySet<string>>(new Set());

  const loadTables = useCallback(async (key: string): Promise<TableSummaryView[]> => {
    const put = (value: TablesLoad) => setTables((current) => ({ ...current, [key]: value }));
    put({ status: 'loading' });
    const result = await inspectDatabaseAction(key);
    if (!result.ok) {
      put({ status: 'error', message: result.errorMessage });
      return [];
    }
    const data = result.data;
    if (data.kind === 'tables') {
      put({ status: 'ready', tables: data.tables });
      return data.tables;
    }
    if (data.kind === 'unavailable') put({ status: 'unavailable', reason: data.reason });
    else if (data.kind === 'unreachable') put({ status: 'error', message: `${data.host}:${data.port}` });
    else if (data.kind === 'error') put({ status: 'error', message: data.message });
    return [];
  }, []);

  const toggleTable = useCallback(
    async (key: string, table: TableSummaryView) => {
      const id = tableKey(key, table);
      if (openDetails.has(id)) {
        setOpenDetails((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
        return;
      }
      setOpenDetails((current) => new Set(current).add(id));
      if (details[id]?.status === 'ready') return;
      setDetails((current) => ({ ...current, [id]: { status: 'loading' } }));
      const result = await inspectDatabaseAction(key, { ...(table.schema ? { schema: table.schema } : {}), name: table.name });
      const next: DetailLoad = !result.ok
        ? { status: 'error', message: result.errorMessage }
        : result.data.kind === 'table'
          ? { status: 'ready', detail: result.data.table }
          : { status: 'error', message: result.data.kind === 'error' ? result.data.message : result.data.kind };
      setDetails((current) => ({ ...current, [id]: next }));
    },
    [openDetails, details],
  );

  return { tables, details, openDetails, loadTables, toggleTable };
}

/** A write the core answered with its preview: the modal decides (RULE-bgr-22). */
export interface PendingWrite {
  tabId: string;
  databaseKey: string;
  sql: string;
  preview: WritePreviewView;
  confirmToken: string;
}

type ExecuteAnswer = Awaited<ReturnType<typeof postWorkbench<ExecuteView>>>;

/** Each tab's run: one command at a time, cancelled on the server; a write waits for its modal. */
function useTabRuns(tabsRef: { current: TabsState }, onNewResult: (tabId: string) => void) {
  const t = useTranslations('workbench.confirm');
  const toast = useToast();
  const [runs, setRuns] = useState<Record<string, TabRun>>({});
  const [pendingWrite, setPendingWrite] = useState<PendingWrite | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const runsRef = useRef(runs);
  runsRef.current = runs;

  const settle = useCallback(
    (tabId: string, result: ExecuteAnswer) => {
      setRuns((current) => ({ ...current, [tabId]: result.ok ? { running: false, result: result.data } : { running: false, failure: result.errorMessage } }));
      onNewResult(tabId);
    },
    [onNewResult],
  );

  const run = useCallback(
    async (tabId: string, override?: { databaseKey: string; sql: string }) => {
      const tab = override ?? tabsRef.current.tabs.find((item) => item.id === tabId);
      if (!tab || !tab.sql.trim()) return;
      const previous = runsRef.current[tabId];
      setRuns((current) => ({ ...current, [tabId]: { running: true } }));
      const result = await postWorkbench<ExecuteView>('execute', { databaseKey: tab.databaseKey, tabId, sql: tab.sql });
      if (result.ok && result.data.kind === 'confirm') {
        const { statement, table, effect, confirmToken } = result.data;
        setRuns((current) => ({ ...current, [tabId]: previous ? { ...previous, running: false } : { running: false } }));
        setPendingWrite({ tabId, databaseKey: tab.databaseKey, sql: tab.sql, preview: { statement, table, effect }, confirmToken });
        return;
      }
      settle(tabId, result);
    },
    [tabsRef, settle],
  );

  /** The modal's "Executar": the same SQL, with the token the preview gave. */
  const confirmWrite = useCallback(async () => {
    if (!pendingWrite) return;
    const { tabId, databaseKey, sql, confirmToken } = pendingWrite;
    setConfirmBusy(true);
    setRuns((current) => ({ ...current, [tabId]: { running: true } }));
    const result = await postWorkbench<ExecuteView>('execute', { databaseKey, tabId, sql, confirmToken });
    setConfirmBusy(false);
    setPendingWrite(null);
    settle(tabId, result);
  }, [pendingWrite, settle]);

  const cancelWrite = useCallback(() => {
    setPendingWrite(null);
    toast.show(t('notSent'), { tone: 'warning' });
  }, [t, toast]);

  const runningIds = useMemo(() => new Set(Object.entries(runs).filter(([, value]) => value.running).map(([id]) => id)), [runs]);
  const cancel = useCallback((tabId: string) => void postWorkbench<{ cancelled: boolean }>('cancel', { tabId }), []);
  return { runs, run, runningIds, cancel, pendingWrite, confirmBusy, confirmWrite: () => void confirmWrite(), cancelWrite };
}

/** "Exportar CSV" of the loaded result, then the audit trail (AC-bgr-04). */
function exportResultCsv(database: CatalogDatabaseView, run: TabRun | undefined): void {
  const result = run?.result;
  if (result?.kind !== 'rows') return;
  const csv = toCsv(result.columns.map((column) => column.name), result.rows);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = csvFileName(result.source?.table);
  link.click();
  URL.revokeObjectURL(url);
  void recordExportAction({ databaseKey: database.key, table: result.source?.table ?? null, rows: result.rows.length });
}

/** The tabs, kept in this browser between visits; a tab of a database the Play no longer knows is dropped (RULE-bgr-02). */
function usePersistedTabs(catalogReady: boolean, databases: Map<string, CatalogDatabaseView>) {
  const [tabs, dispatch] = useReducer(tabsReducer, EMPTY_TABS);
  const [hydrated, setHydrated] = useState(false);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  useEffect(() => {
    const stored = readStoredTabs();
    if (stored) dispatch({ type: 'hydrate', state: stored });
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) storeTabs(tabs);
  }, [tabs, hydrated]);

  useEffect(() => {
    if (catalogReady && hydrated) dispatch({ type: 'forget_database', known: new Set(databases.keys()) });
  }, [catalogReady, databases, hydrated]);

  return { tabs, dispatch, hydrated, tabsRef };
}

/**
 * The write side (Phase 2): each tab's run and its confirmation, the seal of
 * each database, the grid's pending edits and the library. A new result or a
 * seal that closes discards the edits waiting on it.
 */
function useWriteSide(
  databases: Map<string, CatalogDatabaseView>,
  tabsRef: { current: TabsState },
  dispatch: (action: Parameters<typeof tabsReducer>[1]) => void,
  select: (databaseKey: string) => void,
) {
  const rerunRef = useRef<(tabId: string) => void>(() => undefined);
  const edits = useGridEdits(useCallback((tabId: string) => rerunRef.current(tabId), []));
  const discardEdits = edits.discard;
  const runs = useTabRuns(tabsRef, useCallback((tabId: string) => discardEdits([tabId]), [discardEdits]));
  const runTab = runs.run;
  rerunRef.current = (tabId: string) => void runTab(tabId);
  const seal = useWriteSeal(
    databases,
    useCallback(
      (databaseKey: string) => discardEdits(tabsRef.current.tabs.filter((tab) => tab.databaseKey === databaseKey).map((tab) => tab.id)),
      [discardEdits, tabsRef],
    ),
  );
  const saved = useSavedQueries({
    onSavedFromTab: (tabId, query) => dispatch({ type: 'link_saved', id: tabId, savedQueryId: query.id, name: query.name }),
    // AC-bgr-13: "Abrir" opens a tab with the database and the SQL, and runs nothing.
    onOpen: (query) => {
      select(query.databaseKey);
      dispatch({ type: 'open', id: newTabId(), databaseKey: query.databaseKey, sql: query.sql, name: query.name, savedQueryId: query.id });
    },
  });
  return { runs, edits, seal, saved };
}

export function useWorkbench(initialDatabaseKey?: string) {
  const { load, catalog, databases, reload } = useCatalog();
  const tree = useTreeReads();
  const { tabs, dispatch, hydrated, tabsRef } = usePersistedTabs(Boolean(catalog), databases);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const appliedInitial = useRef(false);
  const openRequest = useRef(0);
  const { runs, edits, seal, saved } = useWriteSide(databases, tabsRef, dispatch, setSelectedKey);
  const runTab = runs.run;
  const { tables: knownTables, loadTables } = tree;

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Opens a table in a new tab and shows its first rows (AC-bgr-01, AC-bgr-06). */
  const openTable = useCallback(
    (database: CatalogDatabaseView, table: { schema?: string; name: string }) => {
      const id = newTabId();
      const sql = firstRowsSql(database.engine, table);
      setSelectedKey(database.key);
      dispatch({ type: 'open', id, databaseKey: database.key, sql, name: table.name });
      void runTab(id, { databaseKey: database.key, sql });
    },
    [runTab],
  );

  /** AC-bgr-06: select and expand; reuse the database's tab, or open one on its first table. */
  const openDatabase = useCallback(
    async (key: string, toggle: boolean) => {
      const database = databases.get(key);
      if (!database) return;
      const request = ++openRequest.current;
      const wasSelected = selectedKey === key;
      setSelectedKey(key);
      setExpanded((current) => {
        const next = new Set(current);
        if (toggle && wasSelected && next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      const known = knownTables[key];
      const list = known?.status === 'ready' && database.origin !== 'app_container' ? known.tables : await loadTables(key);
      if (request !== openRequest.current) return;
      const existing = tabForDatabase(tabsRef.current, key);
      if (existing) {
        dispatch({ type: 'select', id: existing.id });
        return;
      }
      const first = list[0];
      if (first) openTable(database, first);
      else dispatch({ type: 'open', id: newTabId(), databaseKey: key, sql: '' });
    },
    [databases, selectedKey, knownTables, loadTables, openTable],
  );

  // `?db=` from the app card, once the catalog is in.
  useEffect(() => {
    if (!catalog || !hydrated || appliedInitial.current) return;
    appliedInitial.current = true;
    if (initialDatabaseKey && databases.has(initialDatabaseKey)) {
      void openDatabase(initialDatabaseKey, false);
      return;
    }
    const active = tabsRef.current.tabs.find((tab) => tab.id === tabsRef.current.activeId);
    if (active && databases.has(active.databaseKey)) {
      if (databases.get(active.databaseKey)?.origin === 'app_container') void openDatabase(active.databaseKey, false);
      else setSelectedKey(active.databaseKey);
    }
  }, [catalog, hydrated, initialDatabaseKey, databases, openDatabase]);

  const activeTab = tabs.tabs.find((tab) => tab.id === tabs.activeId) ?? tabs.tabs[0];
  const activeDatabase = activeTab ? databases.get(activeTab.databaseKey) : selectedKey ? databases.get(selectedKey) : undefined;

  return {
    load,
    databases,
    reload,
    tree: { ...tree, selectedKey, expanded },
    tabs,
    activeTab,
    activeDatabase,
    runs: runs.runs,
    runningIds: runs.runningIds,
    pendingWrite: runs.pendingWrite,
    confirmBusy: runs.confirmBusy,
    confirmWrite: runs.confirmWrite,
    cancelWrite: runs.cancelWrite,
    seal,
    edits,
    saved,
    openDatabase,
    openTable: (key: string, table: TableSummaryView) => {
      const database = databases.get(key);
      if (database) openTable(database, table);
    },
    selectTab: (id: string) => {
      openRequest.current++;
      dispatch({ type: 'select', id });
      const tab = tabs.tabs.find((item) => item.id === id);
      if (tab) setSelectedKey(tab.databaseKey);
    },
    addTab: (databaseKey: string) => dispatch({ type: 'open', id: newTabId(), databaseKey, sql: '' }),
    closeTab: (id: string) => dispatch({ type: 'close', id }),
    editTab: (id: string, sql: string) => dispatch({ type: 'edit', id, sql }),
    run: (id: string) => void runTab(id),
    cancel: runs.cancel,
    exportCsv: () => {
      if (activeTab && activeDatabase) exportResultCsv(activeDatabase, runs.runs[activeTab.id]);
    },
  };
}
