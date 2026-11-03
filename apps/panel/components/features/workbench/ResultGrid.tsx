'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, CheckCircle2, CircleStop, Download, Lock, LockOpen, RotateCw } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import type { CatalogDatabaseView, CellView, ExecuteView } from '../../../lib/workbench-actions.js';
import { Button } from '../../ui/button.js';
import { UnreachableState } from './WorkbenchStates.js';

// bancos-gerenciados (AC-bgr-03, AC-bgr-04, AC-bgr-07, AC-bgr-09, AC-bgr-10,
// AC-bgr-12, AC-bgr-46, BR-bgr-17, BR-bgr-23) — what a command answered, in
// the tab that ran it.
//
// Rows come in a grid with the column types the server reported: numbers
// right-aligned in the machine voice, NULL marked as NULL, a cell above 64 KB
// as its size only. The header says how many rows, how long, which table and
// which limit cut the result. A refusal, a cancel, a timeout or a server error
// is a band beside the result, never a full-screen red. With writing unlocked
// and a result from a table with a single-column primary key, a double click
// or Enter edits a cell; the change stays pending, marked, until "Aplicar
// alterações". Below 700 px the grid becomes read-only cards.

/** The run of one tab: running, or what came back. */
export interface TabRun {
  running: boolean;
  result?: ExecuteView;
  /** The panel could not reach the core at all. */
  failure?: string;
}

/** The grid's edits (AC-bgr-10): pending values by primary key and column. */
export interface GridEditing {
  /** Writing is unlocked for this session on this database. */
  unlocked: boolean;
  pending: Readonly<Record<string, Readonly<Record<string, string | null>>>>;
  conflicts: readonly string[] | null;
  applying: boolean;
  onEdit: (pk: string, column: string, value: string | null) => void;
  onApply: () => void;
  onDiscard: () => void;
  onReload: () => void;
}

type Translate = (key: string, values?: Record<string, string | number>) => string;
type Tone = 'neutro' | 'perigo' | 'aviso' | 'vivo';

const TONES: Record<Tone, { box: string; icon: string }> = {
  neutro: { box: 'border-protected/45 bg-protected/[0.08]', icon: 'text-protected' },
  perigo: { box: 'border-danger/45 bg-danger/[0.08]', icon: 'text-danger' },
  aviso: { box: 'border-warning/45 bg-warning/[0.08]', icon: 'text-warning' },
  vivo: { box: 'border-success/45 bg-success/[0.08]', icon: 'text-success' },
};

/** A size the way the grid says it: bytes, KB or MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The result's header line (AC-bgr-03): rows, time, the limit that cut, the table. */
export function resultSummary(result: Extract<ExecuteView, { kind: 'rows' }>, t: Translate): string {
  const parts = [t('result.summary', { rows: result.rows.length, ms: result.ms })];
  if (result.truncatedBy === 'rows') parts.push(t('result.cutRows'));
  if (result.truncatedBy === 'bytes') parts.push(t('result.cutBytes'));
  if (result.oversizedCells > 0) parts.push(t('result.oversized', { count: result.oversizedCells }));
  return parts.join(' · ');
}

/** The band of a refusal (AC-bgr-07, AC-bgr-12, AC-bgr-46): title and text, nothing sent. */
export function refusalCopy(
  result: Extract<ExecuteView, { kind: 'refused' }>,
  database: Pick<CatalogDatabaseView, 'name'>,
  hiddenSystem: readonly string[],
  t: Translate,
): { title: string; text: string } {
  if (result.class === 'system') {
    return { title: t('refused.systemTitle'), text: t('refused.systemText', { names: hiddenSystem.join(', ') }) };
  }
  if (result.class === 'write' || result.class === 'ddl') {
    return { title: t('refused.protectedTitle', { word: result.word }), text: t('refused.protectedText', { database: database.name }) };
  }
  const reason = t(`refused.classes.${result.class}`);
  const pointer = result.hint === 'server_view' ? ` ${t('refused.serverView')}` : '';
  return {
    title: result.word ? t('refused.classTitle', { word: result.word }) : reason,
    text: `${result.word ? `${capitalize(reason)}. ` : ''}${t('refused.notSent')}${pointer}`,
  };
}

/** The column that identifies a row for editing, when the result can be edited at all (AC-bgr-10). */
export function editableKeyColumn(result: Extract<ExecuteView, { kind: 'rows' }>): number {
  const key = result.source?.primaryKey;
  return key ? result.columns.findIndex((column) => column.name === key) : -1;
}

/** How many cells wait for "Aplicar alterações". */
export function pendingCount(pending: GridEditing['pending']): number {
  return Object.values(pending).reduce((sum, row) => sum + Object.keys(row).length, 0);
}

export function ResultGrid({
  run,
  database,
  hiddenSystem,
  editing,
  onExportCsv,
  onRetry,
  onUnlock,
}: {
  run: TabRun | undefined;
  database: CatalogDatabaseView;
  hiddenSystem: readonly string[];
  editing: GridEditing;
  onExportCsv: () => void;
  onRetry: () => void;
  onUnlock: () => void;
}) {
  const t = useTranslations('workbench');
  const tUnavailable = useTranslations('workbench.unavailable');

  if (run?.running) {
    return (
      <div className="flex items-center gap-3 p-4 text-[13px] text-secondary" data-workbench-result="running" aria-busy="true">
        <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-border-strong border-t-product" aria-hidden="true" />
        {t('running', { database: database.name })}
      </div>
    );
  }
  if (run?.failure) {
    return <Band tone="perigo" icon={<AlertTriangle className="h-4 w-4" />} title={t('result.error')} text={t('result.failed', { message: run.failure })} kind="error" />;
  }
  const result = run?.result;
  if (!result || result.kind === 'confirm') {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center" data-workbench-result="empty">
        <h2 className="text-base font-semibold">{t('result.nothingYet')}</h2>
        <p className="max-w-[56ch] text-sm text-secondary">{t('result.nothingYetText')}</p>
      </div>
    );
  }

  switch (result.kind) {
    case 'refused': {
      const copy = refusalCopy(result, database, hiddenSystem, t);
      const unlock =
        result.hint === 'unlock' ? (
          <Button size="sm" variant="secondary" onClick={onUnlock} className="gap-1.5 max-[899px]:min-h-11" data-workbench-action="unlock-from-refusal">
            <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {t('seal.unlock')}
          </Button>
        ) : null;
      return <Band tone="neutro" icon={<Lock className="h-4 w-4" />} title={copy.title} text={copy.text} kind={`refused-${result.class}`} actions={unlock} />;
    }
    case 'write':
      return (
        <Band
          tone="vivo"
          icon={<CheckCircle2 className="h-4 w-4" />}
          title={
            result.table && result.statement !== 'CREATE TABLE'
              ? t('result.written', { count: result.affected, table: result.table })
              : t('result.writtenDdl', { statement: result.statement })
          }
          text={t('result.writtenText', { ms: result.ms, database: database.name })}
          kind="write"
        />
      );
    case 'cancelled':
      return <Band tone="aviso" icon={<CircleStop className="h-4 w-4" />} title={t('result.cancelled')} text={t('result.cancelledText')} kind="cancelled" />;
    case 'timeout':
      return <Band tone="aviso" icon={<CircleStop className="h-4 w-4" />} title={t('result.timeout')} text={t('result.timeoutText')} kind="timeout" />;
    case 'error':
      return <Band tone="perigo" icon={<AlertTriangle className="h-4 w-4" />} title={t('result.error')} text={result.message} kind="error" mono />;
    case 'unavailable':
      return <Band tone="neutro" icon={<Lock className="h-4 w-4" />} title={t('result.unavailable')} text={tUnavailable(result.reason)} kind="unavailable" />;
    case 'unreachable':
      return <UnreachableState host={result.host} port={result.port} at={result.at} onRetry={onRetry} />;
    case 'rows':
      return <Rows result={result} editing={editing} onExportCsv={onExportCsv} onUnlock={onUnlock} />;
  }
}

type RowsResult = Extract<ExecuteView, { kind: 'rows' }>;

/** The cell being typed in, by the row's key — never by its position (rule crud-surface-integrity). */
type EditingCell = { pk: string; column: number };

function Rows({ result, editing, onExportCsv, onUnlock }: { result: RowsResult; editing: GridEditing; onExportCsv: () => void; onUnlock: () => void }) {
  const t = useTranslations('workbench');
  const [cell, setCell] = useState<EditingCell | null>(null);
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const keyColumn = editableKeyColumn(result);
  const canEdit = editing.unlocked && keyColumn !== -1;
  const pending = pendingCount(editing.pending);

  const startEdit = (pk: string, column: number, value: CellView) => {
    if (keyColumn === -1 || column === keyColumn) return;
    if (!editing.unlocked) {
      setNeedsUnlock(true);
      return;
    }
    // Below 700 px the grid is read-only cards (AC-bgr-10).
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 699px)').matches) return;
    if (typeof value === 'object' && value !== null) return;
    setCell({ pk, column });
  };

  const header = <RowsHeader result={result} canEdit={canEdit} keyColumn={keyColumn} onExportCsv={onExportCsv} />;
  if (result.rows.length === 0) {
    return (
      <>
        {header}
        <div className="flex flex-col items-center gap-2 border-t border-border px-6 py-8 text-center" data-workbench-result="no-rows">
          <h2 className="text-base font-semibold">{t('result.empty')}</h2>
          <p className="max-w-[56ch] text-sm text-secondary">{t('result.emptyText')}</p>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      <EditBands editing={editing} needsUnlock={needsUnlock && !editing.unlocked} onUnlock={onUnlock} />
      <GridTable
        result={result}
        keyColumn={keyColumn}
        canEdit={canEdit}
        editing={editing}
        cell={cell}
        onStart={startEdit}
        onCommit={(pk, name, next, shown) => {
          setCell(null);
          if (next !== shown) editing.onEdit(pk, name, next);
        }}
        onCancel={() => setCell(null)}
      />
      {canEdit && pending > 0 ? (
        <PendingBar count={pending} table={result.source?.table ?? ''} editing={editing} />
      ) : canEdit ? (
        <p className="border-t border-border px-4 py-2 text-xs text-muted max-[699px]:hidden">{t('edit.howTo')}</p>
      ) : null}
      <p className="hidden border-t border-border px-4 py-2 text-xs text-muted max-[699px]:block">{t('result.cardsNote')}</p>
    </>
  );
}

/** "Para editar células, libere a escrita" and the conflict of BR-bgr-23. */
function EditBands({ editing, needsUnlock, onUnlock }: { editing: GridEditing; needsUnlock: boolean; onUnlock: () => void }) {
  const t = useTranslations('workbench');
  return (
    <>
      {needsUnlock ? (
        <Band
          tone="neutro"
          icon={<Lock className="h-4 w-4" />}
          title={t('edit.needsUnlock')}
          text={t('edit.needsUnlockText')}
          kind="edit-needs-unlock"
          actions={
            <Button size="sm" variant="secondary" onClick={onUnlock} className="gap-1.5 max-[899px]:min-h-11">
              <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t('seal.unlock')}
            </Button>
          }
        />
      ) : null}
      {editing.conflicts && editing.conflicts.length > 0 ? (
        <Band
          tone="aviso"
          icon={<AlertTriangle className="h-4 w-4" />}
          title={t('edit.conflictTitle')}
          text={t('edit.conflictText', { keys: editing.conflicts.join(', ') })}
          kind="edit-conflict"
          actions={
            <Button size="sm" variant="secondary" onClick={editing.onReload} className="gap-1.5 max-[899px]:min-h-11" data-workbench-action="reload">
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('edit.reload')}
            </Button>
          }
        />
      ) : null}
    </>
  );
}

function GridTable({
  result,
  keyColumn,
  canEdit,
  editing,
  cell,
  onStart,
  onCommit,
  onCancel,
}: {
  result: RowsResult;
  keyColumn: number;
  canEdit: boolean;
  editing: GridEditing;
  cell: EditingCell | null;
  onStart: (pk: string, column: number, value: CellView) => void;
  onCommit: (pk: string, name: string, next: string | null, shown: CellView) => void;
  onCancel: () => void;
}) {
  return (
    <div className="max-h-[440px] overflow-auto border-t border-border max-[699px]:max-h-none max-[699px]:overflow-visible">
      <table className="w-max min-w-full border-collapse text-[13px] max-[699px]:block max-[699px]:w-full" data-editable={canEdit ? 'true' : undefined}>
        <thead className="max-[699px]:hidden">
          <tr>
            {result.columns.map((column) => (
              <th
                key={column.name}
                scope="col"
                className={cn(
                  'sticky top-0 z-[1] whitespace-nowrap border-b border-border-strong bg-card-hover px-3 py-2 text-left font-mono text-[11px] font-normal uppercase tracking-[0.06em] text-muted',
                  column.type === 'number' && 'text-right',
                )}
              >
                {column.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-[699px]:block">
          {result.rows.map((row, index) => {
            const pk = keyColumn === -1 ? null : row[keyColumn];
            const pkText = typeof pk === 'string' ? pk : null;
            return (
              // A result with a one-column key is keyed by it; without one it is read-only and its order is the result's.
              <tr
                key={pkText !== null ? `pk:${pkText}` : `row:${index}`}
                className="transition-colors hover:bg-card-hover max-[699px]:block max-[699px]:border-b max-[699px]:border-border-strong max-[699px]:px-4 max-[699px]:py-2"
                data-row={pkText ?? undefined}
              >
                {row.map((value, column) => {
                  const name = result.columns[column]!.name;
                  const pendingValue = pkText !== null ? editing.pending[pkText]?.[name] : undefined;
                  const shown = pendingValue !== undefined ? pendingValue : value;
                  return (
                    <GridCell
                      key={name}
                      cell={shown}
                      column={result.columns[column]!}
                      pending={pendingValue !== undefined}
                      editable={keyColumn !== -1 && column !== keyColumn && pkText !== null}
                      editing={pkText !== null && cell?.pk === pkText && cell.column === column}
                      onStart={() => pkText !== null && onStart(pkText, column, value)}
                      onCommit={(next) => pkText !== null && onCommit(pkText, name, next, shown)}
                      onCancel={onCancel}
                    />
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "N alterações pendentes em <tabela>" with "Descartar" and "Aplicar alterações" (AC-bgr-10). */
function PendingBar({ count, table, editing }: { count: number; table: string; editing: GridEditing }) {
  const t = useTranslations('workbench');
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-primary/45 bg-primary/[0.08] px-4 py-2 text-[13px]" data-workbench-pending={count}>
      <span>
        <b>{t('edit.pending', { count })}</b> {t('edit.pendingIn', { table })}
      </span>
      <span className="ml-auto flex gap-2">
        <Button size="sm" variant="ghost" onClick={editing.onDiscard} disabled={editing.applying} className="max-[899px]:min-h-11" data-workbench-action="discard">
          {t('edit.discard')}
        </Button>
        <Button size="sm" onClick={editing.onApply} disabled={editing.applying} className="max-[899px]:min-h-11" data-workbench-action="apply">
          {t('edit.apply')}
        </Button>
      </span>
    </div>
  );
}

function RowsHeader({
  result,
  canEdit,
  keyColumn,
  onExportCsv,
}: {
  result: Extract<ExecuteView, { kind: 'rows' }>;
  canEdit: boolean;
  keyColumn: number;
  onExportCsv: () => void;
}) {
  const t = useTranslations('workbench');
  const table = result.source?.table;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-muted" data-workbench-result="rows">
      <span>
        {resultSummary(result, t)}
        {table ? (
          <>
            {' · '}
            <span className="font-mono">{table}</span>
          </>
        ) : null}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        {keyColumn !== -1 && !canEdit ? (
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3" aria-hidden="true" />
            {t('result.readOnlyCells')}
          </span>
        ) : null}
        {result.columns.length > 0 ? (
          <Button size="sm" variant="ghost" onClick={onExportCsv} className="gap-1.5 max-[899px]:min-h-11" data-workbench-action="csv">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t('result.csv')}
          </Button>
        ) : null}
      </span>
    </div>
  );
}

function GridCell({
  cell,
  column,
  pending,
  editable,
  editing,
  onStart,
  onCommit,
  onCancel,
}: {
  cell: CellView;
  column: { name: string; type: string };
  pending: boolean;
  editable: boolean;
  editing: boolean;
  onStart: () => void;
  onCommit: (value: string | null) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('workbench.result');
  const isNull = cell === null;
  const oversized = typeof cell === 'object' && cell !== null;
  const text = isNull ? t('null') : oversized ? t('oversizedCell', { size: formatBytes(cell.bytes) }) : cell;
  return (
    <td
      data-col={column.name}
      title={typeof cell === 'string' && cell.length <= 2000 ? cell : undefined}
      tabIndex={editable ? 0 : undefined}
      onDoubleClick={editable ? onStart : undefined}
      onKeyDown={
        editable && !editing
          ? (event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onStart();
              }
            }
          : undefined
      }
      className={cn(
        'max-w-[280px] overflow-hidden text-ellipsis whitespace-nowrap border-b border-border px-3 py-2',
        "max-[699px]:flex max-[699px]:max-w-none max-[699px]:justify-between max-[699px]:gap-3 max-[699px]:whitespace-normal max-[699px]:border-b-0 max-[699px]:px-0 max-[699px]:py-1 max-[699px]:text-right max-[699px]:[overflow-wrap:anywhere] max-[699px]:before:shrink-0 max-[699px]:before:text-left max-[699px]:before:font-mono max-[699px]:before:text-[11px] max-[699px]:before:uppercase max-[699px]:before:tracking-[0.06em] max-[699px]:before:text-muted max-[699px]:before:content-[attr(data-col)]",
        column.type === 'number' && !isNull && 'text-right font-mono text-xs',
        column.type === 'date' && !isNull && 'font-mono text-xs text-secondary',
        (isNull || oversized) && 'font-mono text-xs text-muted',
        editable && 'cursor-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus',
        pending && 'border-l-2 border-l-primary bg-primary/[0.08]',
      )}
      data-null={isNull ? 'true' : undefined}
      data-oversized={oversized ? 'true' : undefined}
      data-pending={pending ? 'true' : undefined}
    >
      {editing ? <CellInput initial={typeof cell === 'string' ? cell : ''} label={column.name} onCommit={onCommit} onCancel={onCancel} /> : text}
    </td>
  );
}

function CellInput({ initial, label, onCommit, onCancel }: { initial: string; label: string; onCommit: (value: string | null) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      autoFocus
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          onCommit(value);
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          onCancel();
        }
      }}
      onBlur={() => onCommit(value)}
      aria-label={label}
      inputMode="text"
      maxLength={65536}
      autoComplete="off"
      spellCheck={false}
      className="w-full min-w-[120px] rounded-[4px] border border-focus bg-subtle px-2 py-1 text-[13px] text-fg"
      data-workbench-cell-input
    />
  );
}

function Band({
  tone,
  icon,
  title,
  text,
  kind,
  mono = false,
  actions,
}: {
  tone: Tone;
  icon: ReactNode;
  title: string;
  text: string;
  kind: string;
  mono?: boolean;
  actions?: ReactNode;
}) {
  return (
    <div className="p-4" data-workbench-result={kind}>
      <div className={cn('flex items-start gap-3 rounded-md border px-4 py-3 text-[13px]', TONES[tone].box)} role="alert">
        <span className={cn('mt-0.5', TONES[tone].icon)} aria-hidden="true">
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <b className="font-semibold text-fg">{title}</b>
          <span className={cn('text-secondary', mono && 'whitespace-pre-wrap font-mono text-xs')}>{text}</span>
          {actions ? <div className="mt-1 flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </div>
    </div>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
