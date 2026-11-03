'use client';

import { useTranslations } from 'next-intl';
import { Play, Plus, Save, Square, X } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import type { CatalogDatabaseView } from '../../../lib/workbench-actions.js';
import { Button } from '../../ui/button.js';
import { Tab, TabList, TabPanel } from '../../ui/tabs.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, AC-bgr-02, AC-bgr-06) — the query
// tabs. Each tab keeps its database and its SQL, runs one command at a time
// ("Executar" is disabled while it runs) and can be cancelled on the server.
// "+" opens a tab, "×" closes one while there is more than one. The state
// lives in a pure reducer so the behaviour is testable without a browser; the
// shell keeps it in the browser's storage (the tabs, never their results).

export interface QueryTab {
  id: string;
  name: string;
  databaseKey: string;
  sql: string;
  /** Phase 2 (AC-bgr-13): the saved query this tab was opened from, for "Atualizar <nome>". */
  savedQueryId?: string;
}

export interface TabsState {
  tabs: QueryTab[];
  activeId: string | null;
  /** How many tabs were ever opened, for "Consulta N". */
  opened: number;
}

export type TabsAction =
  | { type: 'hydrate'; state: TabsState }
  | { type: 'open'; id: string; databaseKey: string; sql: string; name?: string; savedQueryId?: string }
  | { type: 'link_saved'; id: string; savedQueryId: string; name: string }
  | { type: 'select'; id: string }
  | { type: 'close'; id: string }
  | { type: 'edit'; id: string; sql: string }
  | { type: 'forget_database'; known: ReadonlySet<string> };

export const EMPTY_TABS: TabsState = { tabs: [], activeId: null, opened: 0 };

export function tabsReducer(state: TabsState, action: TabsAction): TabsState {
  switch (action.type) {
    case 'hydrate':
      return action.state;
    case 'open': {
      const opened = state.opened + 1;
      const tab: QueryTab = {
        id: action.id,
        name: action.name ?? '',
        databaseKey: action.databaseKey,
        sql: action.sql,
        ...(action.savedQueryId ? { savedQueryId: action.savedQueryId } : {}),
      };
      return { tabs: [...state.tabs, tab], activeId: tab.id, opened };
    }
    case 'select':
      return state.tabs.some((tab) => tab.id === action.id) ? { ...state, activeId: action.id } : state;
    case 'close': {
      if (state.tabs.length <= 1) return state;
      const index = state.tabs.findIndex((tab) => tab.id === action.id);
      if (index === -1) return state;
      const tabs = state.tabs.filter((tab) => tab.id !== action.id);
      const activeId = state.activeId === action.id ? tabs[Math.min(index, tabs.length - 1)]!.id : state.activeId;
      return { ...state, tabs, activeId };
    }
    case 'edit':
      return { ...state, tabs: state.tabs.map((tab) => (tab.id === action.id ? { ...tab, sql: action.sql } : tab)) };
    case 'link_saved':
      return { ...state, tabs: state.tabs.map((tab) => (tab.id === action.id ? { ...tab, savedQueryId: action.savedQueryId, name: action.name } : tab)) };
    case 'forget_database': {
      // A tab of a database the Play no longer knows cannot run: it goes.
      const tabs = state.tabs.filter((tab) => action.known.has(tab.databaseKey));
      const activeId = tabs.some((tab) => tab.id === state.activeId) ? state.activeId : (tabs[0]?.id ?? null);
      return { ...state, tabs, activeId };
    }
  }
}

/** AC-bgr-06: the tab a database already has, reused before opening another. */
export function tabForDatabase(state: TabsState, databaseKey: string): QueryTab | undefined {
  const active = state.tabs.find((tab) => tab.id === state.activeId);
  if (active?.databaseKey === databaseKey) return active;
  return state.tabs.find((tab) => tab.databaseKey === databaseKey);
}

/** A tab id the core accepts (`^[A-Za-z0-9_-]{1,64}$`). */
export function newTabId(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `t-${random.slice(0, 24)}`;
}

/** The first rows of a table, quoted in the database's dialect (AC-bgr-06). */
export function firstRowsSql(engine: CatalogDatabaseView['engine'], table: { schema?: string; name: string }): string {
  const quote = (name: string) => (engine === 'postgresql' ? `"${name.replace(/"/g, '""')}"` : `\`${name.replace(/`/g, '``')}\``);
  const target = table.schema && engine === 'postgresql' ? `${quote(table.schema)}.${quote(table.name)}` : quote(table.name);
  return `SELECT * FROM ${target}\nLIMIT 100`;
}

/** Ctrl+Enter (or ⌘+Enter) runs the tab. */
export function isRunShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean }): boolean {
  return event.key === 'Enter' && (event.ctrlKey || event.metaKey);
}

export interface QueryTabsProps {
  state: TabsState;
  databases: ReadonlyMap<string, CatalogDatabaseView>;
  runningIds: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
  onEdit: (id: string, sql: string) => void;
  onRun: (id: string) => void;
  onCancel: (id: string) => void;
  /** Phase 2 (AC-bgr-13): "Salvar consulta". */
  onSave: (id: string) => void;
  children: React.ReactNode;
}

const PANEL_ID = 'workbench-tab-panel';
type Translate = (key: string, values?: Record<string, string | number>) => string;

export function QueryTabs({ state, databases, runningIds, onSelect, onAdd, onClose, onEdit, onRun, onCancel, onSave, children }: QueryTabsProps) {
  const active = state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0];
  if (!active) return null;
  return (
    <>
      <TabStrip state={state} activeId={active.id} databases={databases} onSelect={onSelect} onAdd={onAdd} onClose={onClose} />
      <TabPanel id={PANEL_ID} labelledBy={`workbench-tab-${active.id}`} className="focus-visible:outline-none">
        <Editor tab={active} database={databases.get(active.databaseKey)} running={runningIds.has(active.id)} onEdit={onEdit} onRun={onRun} onCancel={onCancel} onSave={onSave} />
        <div aria-live="polite" className="flex min-h-[220px] flex-col">
          {children}
        </div>
      </TabPanel>
    </>
  );
}

function TabStrip({
  state,
  activeId,
  databases,
  onSelect,
  onAdd,
  onClose,
}: Pick<QueryTabsProps, 'state' | 'databases' | 'onSelect' | 'onAdd' | 'onClose'> & { activeId: string }) {
  const t = useTranslations('workbench');
  return (
    <div className="flex items-stretch overflow-x-auto border-b border-border" data-workbench-tabs>
      <TabList label={t('tabs.label')} className="flex items-stretch">
        {state.tabs.map((tab, index) => {
          const label = tabLabel(tab, index, t);
          const selected = tab.id === activeId;
          return (
            <span
              key={tab.id}
              className={cn(
                'flex items-center gap-1 whitespace-nowrap border-b-2 border-r border-r-border pr-1 text-secondary',
                selected ? 'border-b-product bg-card-hover text-fg' : 'border-b-transparent',
              )}
            >
              <Tab
                id={`workbench-tab-${tab.id}`}
                controls={PANEL_ID}
                selected={selected}
                onSelect={() => onSelect(tab.id)}
                className="flex min-h-11 items-center gap-2 whitespace-nowrap pl-4 pr-2 text-[13px]"
                data-workbench-tab={tab.id}
              >
                {label}
                <span className="font-mono text-xs text-muted">{databases.get(tab.databaseKey)?.name.replace(/^aioson_app_/, '') ?? ''}</span>
              </Tab>
              {state.tabs.length > 1 ? (
                <button
                  type="button"
                  onClick={() => onClose(tab.id)}
                  aria-label={t('tabs.close', { name: label })}
                  className="inline-grid h-7 w-7 place-items-center rounded-sm text-muted hover:bg-subtle hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11 max-[899px]:w-11"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </span>
          );
        })}
      </TabList>
      <button
        type="button"
        onClick={onAdd}
        aria-label={t('tabs.add')}
        className="grid min-w-11 place-items-center text-muted hover:text-product focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        data-workbench-action="add-tab"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function Editor({
  tab,
  database,
  running,
  onEdit,
  onRun,
  onCancel,
  onSave,
}: Pick<QueryTabsProps, 'onEdit' | 'onRun' | 'onCancel' | 'onSave'> & { tab: QueryTab; database: CatalogDatabaseView | undefined; running: boolean }) {
  const t = useTranslations('workbench');
  const lines = Math.max(tab.sql.split('\n').length, 5);
  return (
    <>
      <div className="grid grid-cols-[40px_minmax(0,1fr)] border-b border-border bg-subtle max-[520px]:grid-cols-[minmax(0,1fr)]">
        <div
          className="select-none whitespace-pre border-r border-border px-2 py-3 text-right font-mono text-[13px] leading-[1.6] text-muted max-[520px]:hidden"
          aria-hidden="true"
        >
          {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
        </div>
        <textarea
          id="workbench-editor"
          value={tab.sql}
          onChange={(event) => onEdit(tab.id, event.target.value)}
          onKeyDown={(event) => {
            if (isRunShortcut(event)) {
              event.preventDefault();
              if (!running) onRun(tab.id);
            }
          }}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          aria-label={t('editor.label', { database: database?.name ?? '' })}
          className="min-h-[132px] w-full resize-y border-0 bg-transparent p-3 font-mono text-[13px] leading-[1.6] text-fg outline-none [tab-size:2] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
          data-workbench-editor
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <Button onClick={() => onRun(tab.id)} disabled={running || !database} className="gap-2 max-[899px]:min-h-11" data-workbench-action="run">
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          {t('run')}
        </Button>
        {running ? (
          <Button variant="danger" onClick={() => onCancel(tab.id)} className="gap-2 max-[899px]:min-h-11" data-workbench-action="cancel">
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            {t('cancel')}
          </Button>
        ) : null}
        <span className="rounded-[4px] border border-border-strong px-1 font-mono text-[11px] text-muted">{t('shortcut')}</span>
        <Button variant="ghost" onClick={() => onSave(tab.id)} disabled={!tab.sql.trim()} className="gap-2 max-[899px]:min-h-11" data-workbench-action="save-query">
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          {t('saved.saveCta')}
        </Button>
        <span className="ml-auto font-mono text-[11px] text-muted">{t('limits')}</span>
      </div>
    </>
  );
}

function tabLabel(tab: QueryTab, index: number, t: Translate): string {
  return tab.name || t('tabs.untitled', { n: index + 1 });
}
