'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';

import { cn } from '../../../lib/cn.js';
import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';

// bancos-gerenciados (CAP-bgr-consultas-salvas, AC-bgr-13) — "Salvar
// consulta" and "Renomear". The name is required, at most 60 characters and
// unique (the core is the judge of uniqueness; its refusal comes back beside
// the field). A tab opened from a saved query offers "Atualizar <nome>" —
// the same query, the new SQL and database — or "Salvar como nova".

export const QUERY_NAME_MAX = 60;

export type SaveQueryMode = { kind: 'new' } | { kind: 'from_saved'; savedName: string } | { kind: 'rename'; currentName: string };

export type SaveQueryError = { kind: 'name_taken' } | { kind: 'invalid'; message?: string } | { kind: 'failed'; message?: string };

/** The name's own error, before any call (AC-bgr-13). */
export function nameError(name: string, t: (key: string, values?: Record<string, string | number>) => string): string | undefined {
  const value = name.trim();
  if (!value) return t('nameRequired');
  if (value.length > QUERY_NAME_MAX) return t('nameTooLong', { max: QUERY_NAME_MAX });
  return undefined;
}

export function SaveQueryDialog({
  open,
  mode,
  initialName,
  databaseName,
  sql,
  busy,
  error,
  onClose,
  onSave,
  onUpdate,
}: {
  open: boolean;
  mode: SaveQueryMode;
  initialName: string;
  databaseName: string;
  sql: string;
  busy: boolean;
  error: SaveQueryError | null;
  onClose: () => void;
  onSave: (name: string) => void;
  /** "Atualizar <nome>", only for a tab opened from a saved query. */
  onUpdate?: () => void;
}) {
  const t = useTranslations('workbench.saved');
  const ids = { title: useId(), name: useId(), help: useId(), error: useId() };
  const [name, setName] = useState(initialName);
  const [local, setLocal] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setLocal(undefined);
  }, [open, initialName]);

  const shown =
    local ??
    (error?.kind === 'name_taken' ? t('nameTaken') : error?.kind === 'invalid' ? (error.message ?? t('nameRequired')) : error?.kind === 'failed' ? t('failed') : undefined);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = nameError(name, t);
    setLocal(problem);
    if (!problem) onSave(name.trim());
  };

  const renaming = mode.kind === 'rename';
  return (
    <Dialog open={open} onClose={busy ? () => undefined : onClose} labelledBy={ids.title}>
      <form onSubmit={submit} noValidate data-save-query={mode.kind}>
        <DialogTitle id={ids.title}>{renaming ? t('renameTitle', { name: mode.currentName }) : t('saveTitle')}</DialogTitle>
        {!renaming ? <DialogDescription>{t('saveText')}</DialogDescription> : null}
        <div className="mt-4 flex flex-col gap-2">
          <label htmlFor={ids.name} className="text-[13px] font-semibold text-secondary">
            {t('nameLabel')}
          </label>
          <input
            id={ids.name}
            type="text"
            required
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setLocal(undefined);
            }}
            maxLength={QUERY_NAME_MAX}
            autoComplete="off"
            aria-invalid={shown ? true : undefined}
            aria-describedby={shown ? ids.error : ids.help}
            className={cn(
              'min-h-10 w-full rounded-sm border bg-subtle px-3 text-sm text-fg max-[899px]:min-h-11',
              shown ? 'border-danger bg-danger/[0.08]' : 'border-border-strong hover:border-border-hover',
            )}
            data-save-query-field="name"
          />
          {shown ? (
            <p id={ids.error} className="text-xs text-danger" data-save-query-error>
              {shown}
            </p>
          ) : (
            <p id={ids.help} className="text-xs text-muted">
              {t('nameHelp', { max: QUERY_NAME_MAX })} {!renaming ? t('database', { database: databaseName }) : null}
            </p>
          )}
        </div>
        {!renaming ? (
          <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-subtle p-3 font-mono text-xs text-secondary [overflow-wrap:anywhere]">
            {sql}
          </pre>
        ) : null}
        <DialogFooter className="flex-wrap">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11">
            {t('cancel')}
          </Button>
          {mode.kind === 'from_saved' && onUpdate ? (
            <Button type="button" variant="secondary" onClick={onUpdate} disabled={busy} className="max-[899px]:min-h-11" data-save-query-action="update">
              {t('update', { name: mode.savedName })}
            </Button>
          ) : null}
          <Button type="submit" disabled={busy} className="max-[899px]:min-h-11" data-save-query-action="save">
            {renaming ? t('rename') : mode.kind === 'from_saved' ? t('saveAsNew') : t('save')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
