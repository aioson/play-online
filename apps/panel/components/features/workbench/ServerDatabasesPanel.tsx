'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Plus, SquareTerminal, Trash2 } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import { createServerDatabaseAction, dropServerDatabaseAction, type ServerDatabaseRow } from '../../../lib/server-view-actions.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import { useToast } from '../../ui/toast.js';
import { formatBytes } from './ResultGrid.js';
import type { ListLoad, useServerView } from './useServerView.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-15, RULE-bgr-08,
// RULE-bgr-19) — the "Bancos" tab: the list, "Criar banco" with the name
// checked beside the field, and "Apagar" — refused for an app's database with
// the way to its page, and for a standalone one only after the name typed back
// and the dump the core writes first.

export const DATABASE_NAME_MAX = 64;
const NAME = /^[a-z][a-z0-9_]*$/;
const RESERVED = /^(aioson|app_|play)|^(mysql|information_schema|performance_schema|sys|postgres|template0|template1|root)$/;

type Translate = (key: string, values?: Record<string, string | number>) => string;
type Bench = ReturnType<typeof useServerView>;

/** The name's problem before any call — the same rules the core enforces (RULE-bgr-24). */
export function databaseNameError(name: string, taken: readonly string[], t: Translate): string | undefined {
  const value = name.trim();
  if (!value) return t('databases.nameRequired');
  if (value.length > DATABASE_NAME_MAX) return t('databases.nameTooLong', { max: DATABASE_NAME_MAX });
  if (!NAME.test(value)) return t('databases.namePattern');
  if (RESERVED.test(value)) return t('databases.nameReserved');
  if (taken.includes(value)) return t('databases.nameTaken');
  return undefined;
}

/** The core's refusal of a name, as the copy beside the field. */
export function databaseTokenError(token: string, t: Translate): string {
  if (token === 'name_taken') return t('databases.nameTaken');
  if (token === 'name_invalid:reserved') return t('databases.nameReserved');
  if (token === 'name_invalid:too_long') return t('databases.nameTooLong', { max: DATABASE_NAME_MAX });
  if (token.startsWith('name_invalid')) return t('databases.namePattern');
  return t('failed');
}

export function ServerDatabasesPanel({ bench, serverLabel }: { bench: Bench; serverLabel: string }) {
  const t = useTranslations('serverView');
  const [creating, setCreating] = useState(false);
  const [dropping, setDropping] = useState<ServerDatabaseRow | null>(null);
  const [dumpingName, setDumpingName] = useState<string | null>(null);
  const load = bench.databases;
  const rows = load.status === 'ready' ? load.rows : [];

  return (
    <div data-server-panel="databases">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <p className="max-w-[72ch] text-[13px] text-secondary">{t('databases.intro')}</p>
        <Button size="sm" onClick={() => setCreating(true)} className="gap-1.5 max-[899px]:min-h-11" data-server-action="create-database">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('databases.create')}
        </Button>
      </div>
      <DatabaseRows load={load} dumping={dumpingName} onDrop={setDropping} />
      <CreateDatabaseDialog open={creating} serverLabel={serverLabel} taken={rows.map((row) => row.name)} bench={bench} onClose={() => setCreating(false)} />
      <DropDatabaseDialog row={dropping} bench={bench} onDumping={setDumpingName} onClose={() => setDropping(null)} />
    </div>
  );
}

function DatabaseRows({ load, dumping, onDrop }: { load: ListLoad<ServerDatabaseRow>; dumping: string | null; onDrop: (row: ServerDatabaseRow) => void }) {
  const t = useTranslations('serverView');
  if (load.status === 'loading' || load.status === 'idle') return <p className="px-4 py-6 text-sm text-muted">{t('loading')}</p>;
  if (load.status === 'error') return <p className="px-4 py-6 text-sm text-danger" role="alert">{t('loadFailed', { message: load.message })}</p>;
  if (load.rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center" data-server-empty="databases">
        <h2 className="text-base font-semibold">{t('databases.emptyTitle')}</h2>
        <p className="max-w-[52ch] text-sm text-secondary">{t('databases.emptyText')}</p>
      </div>
    );
  }
  return (
    <div role="table" aria-label={t('databases.tableLabel')} className="mt-3 text-sm">
      <div role="row" className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem_5rem_auto] gap-3 border-y border-border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.06em] text-muted max-[899px]:hidden">
        <span role="columnheader">{t('databases.columns.name')}</span>
        <span role="columnheader">{t('databases.columns.app')}</span>
        <span role="columnheader">{t('databases.columns.size')}</span>
        <span role="columnheader">{t('databases.columns.tables')}</span>
        <span role="columnheader" className="sr-only">{t('actions')}</span>
      </div>
      {load.rows.map((row) => (
        <DatabaseRow key={row.name} row={row} dumping={dumping === row.name} onDrop={() => onDrop(row)} />
      ))}
    </div>
  );
}

function DatabaseRow({ row, dumping, onDrop }: { row: ServerDatabaseRow; dumping: boolean; onDrop: () => void }) {
  const t = useTranslations('serverView');
  return (
    <div
      role="row"
      className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem_5rem_auto] items-center gap-3 border-b border-border px-4 py-2.5 max-[899px]:grid-cols-[minmax(0,1fr)] max-[899px]:gap-1.5"
      data-server-database={row.name}
    >
      <span role="cell" className="truncate font-mono text-[13px] font-semibold">
        {row.name}
      </span>
      <span role="cell" className="truncate">
        {row.appSlug ? (
          <Link href={`/apps/${row.appSlug}`} className="text-primary-ink underline-offset-2 hover:underline">
            {row.appSlug}
          </Link>
        ) : (
          <span className="text-muted">{t('databases.noApp')}</span>
        )}
      </span>
      <span role="cell" className="font-mono text-xs text-secondary">
        {row.sizeBytes === null ? '?' : formatBytes(row.sizeBytes)}
      </span>
      <span role="cell" className="font-mono text-xs text-secondary">
        {row.tables ?? '?'}
      </span>
      <span role="cell" className="flex flex-wrap justify-end gap-2">
        {dumping ? (
          <span className="rounded-sm border border-primary/45 px-2 py-1 text-xs text-primary-ink" data-server-dumping>
            {t('databases.dumping')}
          </span>
        ) : (
          <>
            {row.appSlug && (
              <Link
                href={`/workbench?db=${encodeURIComponent(`app:${row.appSlug}`)}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-xs font-semibold text-secondary hover:bg-card-hover hover:text-fg max-[899px]:h-11"
              >
                <SquareTerminal className="h-3.5 w-3.5" aria-hidden="true" />
                {t('databases.openWorkbench')}
              </Link>
            )}
            <Button size="sm" variant="ghost" onClick={onDrop} className="gap-1.5 text-danger max-[899px]:min-h-11" data-server-action="drop-database" aria-label={t('databases.dropNamed', { name: row.name })}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('databases.drop')}
            </Button>
          </>
        )}
      </span>
    </div>
  );
}

function CreateDatabaseDialog({ open, serverLabel, taken, bench, onClose }: { open: boolean; serverLabel: string; taken: string[]; bench: Bench; onClose: () => void }) {
  const t = useTranslations('serverView');
  const toast = useToast();
  const ids = { title: useId(), field: useId(), help: useId(), error: useId() };
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setName('');
      setError(undefined);
    }
  }, [open]);

  const submit = async () => {
    const local = databaseNameError(name, taken, t);
    if (local) return setError(local);
    setBusy(true);
    const answer = await createServerDatabaseAction({ serverKey: bench.server?.key ?? '', name: name.trim() });
    setBusy(false);
    if (!answer.ok) {
      if (!bench.refused(answer)) setError(databaseTokenError(answer.token, t));
      return;
    }
    toast.show(t('databases.created', { name: answer.database.name }), { tone: 'done' });
    onClose();
    void bench.refresh();
  };

  return (
    <Dialog open={open} onClose={busy ? () => undefined : onClose} labelledBy={ids.title}>
      <form noValidate onSubmit={(event) => (event.preventDefault(), void submit())} data-server-dialog="create-database">
        <DialogTitle id={ids.title}>{t('databases.createTitle', { server: serverLabel })}</DialogTitle>
        <DialogDescription>{t('databases.createText')}</DialogDescription>
        <NameField id={ids.field} helpId={ids.help} errorId={ids.error} label={t('databases.nameLabel')} help={t('databases.nameHelp')} value={name} maxLength={DATABASE_NAME_MAX} placeholder="relatorios_bi" error={error} onChange={(value) => (setName(value), setError(undefined))} marker="database-name" />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={busy} className="max-[899px]:min-h-11" data-server-confirm="create-database">
            {t('databases.create')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

function DropDatabaseDialog({ row, bench, onDumping, onClose }: { row: ServerDatabaseRow | null; bench: Bench; onDumping: (name: string | null) => void; onClose: () => void }) {
  if (row?.appSlug) return <AppDatabaseNotice row={row} onClose={onClose} />;
  return <DropStandaloneDialog row={row} bench={bench} onDumping={onDumping} onClose={onClose} />;
}

/** RULE-bgr-19: an app's database leaves with the app's uninstall — the way there, not a removal. */
function AppDatabaseNotice({ row, onClose }: { row: ServerDatabaseRow; onClose: () => void }) {
  const t = useTranslations('serverView');
  const titleId = useId();
  return (
    <Dialog open onClose={onClose} labelledBy={titleId}>
      <div data-server-dialog="app-database">
        <DialogTitle id={titleId}>{t('databases.appTitle', { name: row.name, app: row.appSlug ?? '' })}</DialogTitle>
        <DialogDescription>{t('databases.appText', { app: row.appSlug ?? '' })}</DialogDescription>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} className="max-[899px]:min-h-11">
            {t('close')}
          </Button>
          <Link
            href={`/apps/${row.appSlug}`}
            className="inline-flex h-9 items-center rounded-sm border border-border-strong bg-card px-4 text-sm font-semibold hover:bg-card-hover max-[899px]:h-11"
            data-server-confirm="go-to-app"
          >
            {t('databases.goToApp', { app: row.appSlug ?? '' })}
          </Link>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

function DropStandaloneDialog({ row, bench, onDumping, onClose }: { row: ServerDatabaseRow | null; bench: Bench; onDumping: (name: string | null) => void; onClose: () => void }) {
  const t = useTranslations('serverView');
  const toast = useToast();
  const ids = { title: useId(), field: useId(), help: useId(), error: useId() };
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setTyped('');
    setError(undefined);
  }, [row]);
  if (!row) return null;

  const submit = async () => {
    if (typed.trim() !== row.name) return setError(t('databases.typedMismatch', { name: row.name }));
    setBusy(true);
    onDumping(row.name);
    const answer = await dropServerDatabaseAction({ serverKey: bench.server?.key ?? '', name: row.name, typedName: typed.trim() });
    setBusy(false);
    onDumping(null);
    if (answer.ok) {
      toast.show(t('databases.dropped', { file: answer.dumpFile }), { tone: 'done' });
      onClose();
      void bench.refresh();
      return;
    }
    if ('reason' in answer) return setError(t(`dumpCause.${answer.cause}`));
    if (!bench.refused(answer)) setError(answer.token === 'typed_name' ? t('databases.typedMismatch', { name: row.name }) : t('failed'));
  };

  return (
    <Dialog open onClose={busy ? () => undefined : onClose} labelledBy={ids.title} className="border-danger/45">
      <form noValidate onSubmit={(event) => (event.preventDefault(), void submit())} data-server-dialog="drop-database">
        <DialogTitle id={ids.title}>{t('databases.dropTitle', { name: row.name })}</DialogTitle>
        <DialogDescription>{t('databases.dropText', { tables: row.tables ?? 0 })}</DialogDescription>
        <NameField id={ids.field} helpId={ids.help} errorId={ids.error} label={t('databases.typeToConfirm')} value={typed} maxLength={DATABASE_NAME_MAX + 16} placeholder={row.name} error={error} onChange={(value) => (setTyped(value), setError(undefined))} marker="typed-name" />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          <Button type="submit" variant="danger" disabled={busy} className="max-[899px]:min-h-11" data-server-confirm="drop-database">
            {busy ? t('databases.dumping') : t('databases.dropConfirm')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

/** A name field with its help and its error beside it (rule form-fields). */
export function NameField(props: {
  id: string;
  helpId: string;
  errorId: string;
  label: string;
  help?: string;
  value: string;
  maxLength: number;
  placeholder?: string;
  error: string | undefined;
  onChange: (value: string) => void;
  marker: string;
}) {
  const describedBy = [props.help ? props.helpId : null, props.error ? props.errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="mt-4 flex flex-col gap-1.5">
      <label htmlFor={props.id} className="text-[13px] font-semibold text-secondary">
        {props.label}
      </label>
      <input
        id={props.id}
        type="text"
        required
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'min-h-10 w-full rounded-sm border bg-subtle px-3 font-mono text-sm text-fg max-[899px]:min-h-11',
          props.error ? 'border-danger bg-danger/[0.08]' : 'border-border-strong hover:border-border-hover',
        )}
        data-server-field={props.marker}
      />
      {props.help && (
        <p id={props.helpId} className="text-xs text-muted">
          {props.help}
        </p>
      )}
      {props.error && (
        <p id={props.errorId} className="text-xs text-danger" data-server-error={props.marker}>
          {props.error}
        </p>
      )}
    </div>
  );
}
