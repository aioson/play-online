'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';

// bancos-gerenciados (RULE-bgr-22, AC-bgr-09, OQ-bgr-04) — before a command
// that writes runs, the modal names the command, the table and the effect: on
// an UPDATE or DELETE without WHERE, how many rows it reaches; on a DROP TABLE
// or TRUNCATE, how many rows go. "Cancelar" sends nothing. Removing data is a
// danger button; any other write is the primary action.

export interface WritePreviewView {
  statement: string;
  table: string | null;
  effect: { kind: 'rows_affected'; count?: number } | { kind: 'rows_removed'; count?: number } | { kind: 'ddl' };
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** Title, text and button of the confirmation, from what the core measured. */
export function confirmCopy(preview: WritePreviewView, database: string, t: Translate): { title: string; text: string; action: string; danger: boolean } {
  const table = preview.table ?? database;
  const { effect } = preview;
  if (effect.kind === 'rows_removed') {
    const dropping = preview.statement.startsWith('DROP');
    return {
      title: dropping ? t('dropTitle', { table }) : t('truncateTitle', { table }),
      text:
        effect.count === undefined
          ? t('removedUnknown', { database })
          : dropping
            ? t('dropText', { count: effect.count, database })
            : t('truncateText', { count: effect.count, database }),
      action: dropping ? t('dropAction') : t('truncateAction'),
      danger: true,
    };
  }
  if (effect.kind === 'ddl') {
    return { title: t('ddlTitle', { statement: preview.statement }), text: t('ddlText', { database }), action: t('run'), danger: false };
  }
  if (effect.count !== undefined) {
    return {
      title: t('allRowsTitle', { statement: preview.statement, table }),
      text: t('allRowsText', { statement: preview.statement, count: effect.count, table }),
      action: t('run'),
      danger: true,
    };
  }
  return { title: t('writeTitle', { statement: preview.statement, table }), text: t('writeText', { database }), action: t('run'), danger: false };
}

export function WriteConfirmDialog({
  preview,
  database,
  busy,
  onClose,
  onConfirm,
}: {
  preview: WritePreviewView | null;
  database: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('workbench.confirm');
  const titleId = useId();
  const copy = preview ? confirmCopy(preview, database, t) : null;
  return (
    <Dialog open={preview !== null} onClose={busy ? () => undefined : onClose} labelledBy={titleId} className={copy?.danger ? 'border-danger/45' : 'border-primary/45'}>
      {copy ? (
        <div data-write-confirm={preview?.effect.kind}>
          <DialogTitle id={titleId}>{copy.title}</DialogTitle>
          <DialogDescription>{copy.text}</DialogDescription>
          <p className="mt-3 text-xs text-muted">{t('audit')}</p>
          <DialogFooter className="flex-wrap">
            <Button variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11" data-write-confirm-action="cancel">
              {t('cancel')}
            </Button>
            <Button variant={copy.danger ? 'danger' : 'default'} onClick={onConfirm} disabled={busy} className="max-[899px]:min-h-11" data-write-confirm-action="confirm">
              {copy.action}
            </Button>
          </DialogFooter>
        </div>
      ) : null}
    </Dialog>
  );
}

/**
 * The other decisions of RULE-bgr-22 in the workbench: applying the grid's
 * edits and removing a saved query. Same modal, same two paths: "Cancelar"
 * changes nothing; the action runs once.
 */
export function ConfirmActionDialog({
  open,
  title,
  text,
  action,
  danger = false,
  busy,
  onClose,
  onConfirm,
  marker,
}: {
  open: boolean;
  title: string;
  text: string;
  action: string;
  danger?: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  marker: string;
}) {
  const t = useTranslations('workbench.confirm');
  const titleId = useId();
  return (
    <Dialog open={open} onClose={busy ? () => undefined : onClose} labelledBy={titleId} className={danger ? 'border-danger/45' : 'border-primary/45'}>
      <div data-confirm-dialog={marker}>
        <DialogTitle id={titleId}>{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
        <DialogFooter className="flex-wrap">
          <Button variant="ghost" onClick={onClose} disabled={busy} className="max-[899px]:min-h-11" data-confirm-action="cancel">
            {t('cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'default'} onClick={onConfirm} disabled={busy} className="max-[899px]:min-h-11" data-confirm-action="confirm">
            {action}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}
