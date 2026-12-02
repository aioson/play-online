'use client';

import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, Database, Eye, Lock, LockOpen, Table2 } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import { useAppDatabaseDetails } from './ReachStrip.js';
import type {
  CatalogDatabaseView,
  CatalogOriginView,
  TableDetailView,
  TableSummaryView,
  UnavailableReason,
  WorkbenchCatalogView,
} from '../../../lib/workbench-actions.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, AC-bgr-01, AC-bgr-43, RULE-bgr-01,
// RULE-bgr-02) — the tree of origins. Origin first, because it decides what
// dropping removes: the Play's server (with engine and version), a server the
// Play installed, a container created before the servers, an external
// connection (with its host). Each database names its app, or "avulso, sem
// app", and its seal. Expanding a database lists its tables (by schema on
// PostgreSQL); expanding a table shows its columns, keys and indexes. The
// footer says which system databases are hidden. When the workspace is
// narrower than 980 px the tree becomes a select.

export type TablesLoad =
  | { status: 'loading' }
  | { status: 'ready'; tables: TableSummaryView[] }
  | { status: 'error'; message: string }
  | { status: 'unavailable'; reason: UnavailableReason };

export type DetailLoad = { status: 'loading' } | { status: 'ready'; detail: TableDetailView | null } | { status: 'error'; message: string };

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** The heading of an origin group (AC-bgr-01). */
export function originLabel(origin: CatalogOriginView, t: Translate, engineName: (engine: string) => string): string {
  const engine = origin.engine ? engineName(origin.engine) : '';
  if (origin.kind === 'play_server') {
    return origin.version ? t('tree.origin.play_server', { engine, version: origin.version }) : t('tree.origin.play_server_unversioned', { engine });
  }
  if (origin.kind === 'managed_server') return t('tree.origin.managed_server', { engine });
  return t(`tree.origin.${origin.kind}`);
}

/** Every database of the catalog, in tree order. */
export function catalogDatabases(catalog: WorkbenchCatalogView): CatalogDatabaseView[] {
  return catalog.origins.flatMap((origin) => origin.databases);
}

/** The key of one table's detail, unique within the workbench. */
export function tableKey(databaseKey: string, table: { schema?: string; name: string }): string {
  return `${databaseKey}|${table.schema ?? ''}.${table.name}`;
}

export interface DatabaseTreeProps {
  catalog: WorkbenchCatalogView;
  selectedKey: string | null;
  expanded: ReadonlySet<string>;
  tables: Readonly<Record<string, TablesLoad>>;
  details: Readonly<Record<string, DetailLoad>>;
  openDetails: ReadonlySet<string>;
  /** Phase 2 (AC-bgr-08): whether this session unlocked writing on a database. */
  unlocked?: (key: string) => boolean;
  onOpenDatabase: (key: string, toggle: boolean) => void;
  onOpenTable: (key: string, table: TableSummaryView) => void;
  onToggleTable: (key: string, table: TableSummaryView) => void;
}

export function DatabaseTree(props: DatabaseTreeProps) {
  const t = useTranslations('workbench');
  const tEngines = useTranslations('workbench.engines');
  const engineName = (engine: string) => tEngines(engine);
  const { catalog, selectedKey } = props;
  const all = catalogDatabases(catalog);
  const appCatalog = catalog.platformReason === 'platform_protected';

  return (
    <aside className="min-w-0 rounded-md border border-border bg-card" aria-label={t('tree.label')} data-workbench-tree>
      <div className={cn('flex flex-col gap-1 px-2 py-3', !appCatalog && '@max-[979px]:hidden')} data-workbench-tree-list>
        {all.length === 0 ? (
          <>
            <p className="px-2 pb-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">{t(appCatalog ? 'tree.origin.app_container' : 'tree.origins')}</p>
            <p className="p-2 text-[13px] text-muted" role="status">{t(appCatalog ? 'appDatabases.emptyTitle' : 'tree.noDatabases')}</p>
          </>
        ) : (
          catalog.origins
            .filter((origin) => origin.databases.length > 0)
            .map((origin) => (
              <div key={origin.kind} className="flex flex-col gap-1" data-workbench-origin={origin.kind}>
                <p className="px-2 pb-1 pt-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted first:pt-0">
                  {originLabel(origin, t, engineName)}
                </p>
                {origin.databases.map((database) => (
                  <DatabaseNode key={database.key} database={database} {...props} />
                ))}
              </div>
            ))
        )}
        {appCatalog ? <PlatformDatabaseNote /> : <p className="mt-2 flex items-start gap-2 border-t border-border px-2 pb-1 pt-3 text-xs text-muted" data-workbench-hidden>
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('tree.hidden', { names: catalog.hiddenSystem.join(', ') })}</span>
        </p>}
      </div>

      {!appCatalog && all.length > 0 ? (
        <div className="hidden flex-col gap-2 p-3 @max-[979px]:flex" data-workbench-tree-select>
          <label htmlFor="workbench-database" className="text-[13px] font-semibold text-secondary">
            {t('tree.select')}
          </label>
          <select
            id="workbench-database"
            value={selectedKey ?? ''}
            onChange={(event) => props.onOpenDatabase(event.target.value, false)}
            className="min-h-11 w-full rounded-sm border border-border-strong bg-subtle px-3 text-sm text-fg"
          >
            {selectedKey ? null : <option value="" />}
            {catalog.origins
              .filter((origin) => origin.databases.length > 0)
              .map((origin) => (
                <optgroup key={origin.kind} label={originLabel(origin, t, engineName)}>
                  {origin.databases.map((database) => (
                    <option key={database.key} value={database.key}>
                      {database.name}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
          <p className="text-xs text-muted">{t('tree.hiddenShort')}</p>
        </div>
      ) : null}
    </aside>
  );
}

function PlatformDatabaseNote() {
  const t = useTranslations('workbench.appDatabases');
  return (
    <div className="mt-2 border-t border-border px-2 pb-1 pt-3 text-xs text-muted" data-workbench-hidden>
      <p className="font-mono uppercase tracking-wide">{t('hiddenTitle')}</p>
      <p className="mt-1">{t('hiddenText')}</p>
      <details className="mt-1">
        <summary className="w-fit cursor-pointer text-product underline focus-visible:ring-2 focus-visible:ring-focus">{t('why')}</summary>
        <p className="mt-2" data-workbench-platform-reason>{t('whyText')}</p>
      </details>
    </div>
  );
}

function DatabaseNode({ database, selectedKey, expanded, tables, details, openDetails, unlocked, onOpenDatabase, onOpenTable, onToggleTable }: DatabaseTreeProps & { database: CatalogDatabaseView }) {
  const t = useTranslations('workbench');
  const current = database.key === selectedKey;
  const open = expanded.has(database.key);
  const load = tables[database.key];
  const owner = database.appSlug ? t('tree.app', { slug: database.appSlug }) : t('tree.standalone');
  const appDatabase = database.origin === 'app_container';
  const detailsForApp = useAppDatabaseDetails(database);

  return (
    <div>
      <button
        type="button"
        onClick={() => onOpenDatabase(database.key, true)}
        aria-current={current ? 'true' : undefined}
        aria-expanded={open}
        className={cn(
          'relative flex min-h-9 w-full items-center gap-2 rounded-sm p-2 text-left text-[13px] text-secondary transition-colors hover:bg-card-hover hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:min-h-11',
          current && "bg-card-hover text-fg before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-sm before:bg-product before:content-['']",
        )}
        data-workbench-database={database.key}
      >
        <Database className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="font-mono text-xs font-medium [overflow-wrap:anywhere]">{appDatabase ? detailsForApp.app : database.name}</b>
          <span className="text-[11px] text-muted">
            {appDatabase ? `${detailsForApp.engine} · ${detailsForApp.state}` : owner}
            {database.host ? ` · ${database.host}` : ''}
          </span>
        </span>
        {appDatabase ? <span className="shrink-0 font-mono text-xs text-muted">{detailsForApp.size}</span> : null}
        {unlocked?.(database.key) ? (
          <span className="text-primary-ink" title={t('tree.unlocked')}>
            <LockOpen className="h-4 w-4" aria-label={t('tree.unlocked')} />
          </span>
        ) : (
          <span className="text-protected" title={t('tree.protected')}>
            <Lock className="h-4 w-4" aria-label={t('tree.protected')} />
          </span>
        )}
      </button>
      {open ? <TablesList database={database} load={load} details={details} openDetails={openDetails} onOpenTable={onOpenTable} onToggleTable={onToggleTable} /> : null}
    </div>
  );
}

function TablesList({
  database,
  load,
  details,
  openDetails,
  onOpenTable,
  onToggleTable,
}: {
  database: CatalogDatabaseView;
  load: TablesLoad | undefined;
  details: Readonly<Record<string, DetailLoad>>;
  openDetails: ReadonlySet<string>;
  onOpenTable: (key: string, table: TableSummaryView) => void;
  onToggleTable: (key: string, table: TableSummaryView) => void;
}) {
  const t = useTranslations('workbench');
  const tUnavailable = useTranslations('workbench.unavailable');
  const wrap = (content: React.ReactNode) => (
    <div className="mb-2 ml-5 border-l border-border pl-2" data-workbench-tables={database.key}>
      {content}
    </div>
  );
  if (!load || load.status === 'loading') return wrap(<p className="px-2 py-1 text-xs text-muted">{t('tree.tablesLoading')}</p>);
  if (load.status === 'error') return wrap(<p className="px-2 py-1 text-xs text-danger">{t('tree.tablesError', { message: load.message })}</p>);
  if (load.status === 'unavailable') return wrap(<p className="px-2 py-1 text-xs text-muted">{tUnavailable(load.reason)}</p>);
  if (load.tables.length === 0) return wrap(<p className="px-2 py-1 text-xs text-muted">{t('tree.noTables')}</p>);

  // AC-bgr-43: on PostgreSQL the tables come grouped by schema.
  const schemas = [...new Set(load.tables.map((table) => table.schema ?? ''))];
  return wrap(
    <ul className="m-0 list-none p-0">
      {schemas.map((schema) => (
        <li key={schema || 'default'}>
          {schema ? <p className="px-2 pb-0.5 pt-1 font-mono text-[11px] text-muted">{schema}</p> : null}
          <ul className="m-0 list-none p-0">
            {load.tables
              .filter((table) => (table.schema ?? '') === schema)
              .map((table) => {
                const key = tableKey(database.key, table);
                const showing = openDetails.has(key);
                return (
                  <li key={key}>
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => onToggleTable(database.key, table)}
                        aria-expanded={showing}
                        aria-label={t('tree.showDetail', { table: table.name })}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-sm text-muted hover:bg-card-hover hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:h-11 max-[899px]:w-11"
                        data-workbench-table-toggle={key}
                      >
                        {showing ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTable(database.key, table)}
                        title={t('tree.openTable', { table: table.name })}
                        className="flex min-h-7 min-w-0 flex-1 items-center justify-between gap-2 rounded-sm px-2 py-1 text-left font-mono text-xs text-secondary hover:bg-card-hover hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus max-[899px]:min-h-11"
                        data-workbench-table={key}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {table.kind === 'view' ? <Eye className="h-3 w-3 shrink-0" aria-label={t('tree.view')} /> : <Table2 className="h-3 w-3 shrink-0" aria-hidden="true" />}
                          <span className="truncate">{table.name}</span>
                        </span>
                        {table.rowsEstimate !== null ? <span className="text-muted">{t('tree.rowsEstimate', { count: table.rowsEstimate })}</span> : null}
                      </button>
                    </div>
                    {showing ? <TableDetailBlock load={details[key]} /> : null}
                  </li>
                );
              })}
          </ul>
        </li>
      ))}
    </ul>,
  );
}

function TableDetailBlock({ load }: { load: DetailLoad | undefined }) {
  const t = useTranslations('workbench.tree');
  if (!load || load.status === 'loading') return <p className="ml-7 px-2 py-1 text-xs text-muted">{t('detailLoading')}</p>;
  if (load.status === 'error') return <p className="ml-7 px-2 py-1 text-xs text-danger">{load.message}</p>;
  const detail = load.detail;
  if (!detail) return <p className="ml-7 px-2 py-1 text-xs text-muted">{t('noTables')}</p>;
  return (
    <div className="mb-1 ml-7 flex flex-col gap-2 rounded-sm border border-border bg-subtle px-2 py-2 text-[11px]" data-workbench-table-detail={detail.name}>
      <section>
        <p className="font-mono uppercase tracking-[0.06em] text-muted">{t('columns')}</p>
        <ul className="m-0 list-none p-0">
          {detail.columns.map((column) => (
            <li key={column.name} className="flex flex-wrap items-baseline gap-x-2 font-mono">
              <span className="text-fg">{column.name}</span>
              <span className="text-secondary">{column.type}</span>
              <span className="text-muted">{column.nullable ? t('nullable') : t('notNull')}</span>
              {column.default !== null ? <span className="text-muted">{t('defaultValue', { value: column.default })}</span> : null}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <p className="font-mono uppercase tracking-[0.06em] text-muted">{t('primaryKey')}</p>
        <p className="font-mono text-secondary">{detail.primaryKey.length ? detail.primaryKey.join(', ') : t('none')}</p>
      </section>
      <section>
        <p className="font-mono uppercase tracking-[0.06em] text-muted">{t('foreignKeys')}</p>
        {detail.foreignKeys.length ? (
          <ul className="m-0 list-none p-0 font-mono text-secondary">
            {detail.foreignKeys.map((key) => (
              <li key={key.name}>
                {key.columns.join(', ')} → {key.references}
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-mono text-secondary">{t('none')}</p>
        )}
      </section>
      <section>
        <p className="font-mono uppercase tracking-[0.06em] text-muted">{t('indexes')}</p>
        {detail.indexes.length ? (
          <ul className="m-0 list-none p-0 font-mono text-secondary">
            {detail.indexes.map((index) => (
              <li key={index.name}>
                {index.name} ({index.columns.join(', ')}){index.unique ? ` · ${t('unique')}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-mono text-secondary">{t('none')}</p>
        )}
      </section>
    </div>
  );
}
