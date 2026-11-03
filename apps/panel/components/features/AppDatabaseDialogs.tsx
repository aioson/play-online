'use client';

import { useEffect, useId, useRef } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import { expectedDeleteConfirmation } from '../../lib/database-confirmation.js';

// banco-do-app (CAP-bda-settings, RULE-refound-06, status-change-confirmation,
// AC-bda-09 to AC-bda-11) — the confirmations of the card "Banco do app",
// all on the design-system modal (`Dialog`, the native `<dialog>` with focus
// trap and Escape): a title naming the action and the app, one consequence
// line, the verb on the confirm button and a separate "Cancelar". Removing a
// container database — high blast radius, all its data — also asks for the
// name typed.

export interface ConfirmHandlers {
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * The second click of the double click that opened a modal must not confirm
 * it (`status-change-confirmation`): the verb only acts this long after the
 * modal opened — the same guard as the AI platform card.
 */
export const DIALOG_ARM_MS = 400;

/** Whether the modal has been open long enough for its verb to act. */
export function useArmed(open: boolean): () => boolean {
  const openedAt = useRef(0);
  useEffect(() => {
    if (open) openedAt.current = Date.now();
  }, [open]);
  return () => Date.now() - openedAt.current >= DIALOG_ARM_MS;
}

/**
 * The two paths of every modal here, apart from the markup so both are
 * provable: cancelling only closes and never reaches `onConfirm`; confirming
 * acts once; and while the action runs, or before the verb is armed, the
 * confirm does nothing.
 */
export function confirmActions(
  handlers: ConfirmHandlers,
  state: { busy: boolean; allowed?: boolean; isArmed?: () => boolean },
) {
  return {
    cancel: () => {
      if (!state.busy) handlers.onClose();
    },
    confirm: (): boolean => {
      if (state.busy || state.allowed === false) return false;
      if (state.isArmed && !state.isArmed()) return false;
      handlers.onConfirm();
      return true;
    },
  };
}

interface DialogBaseProps {
  open: boolean;
  appSlug: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** AC-bda-10 — "Criar banco para <app>?" */
/** bancos-gerenciados (AC-bgr-28): with `installEngine`, the server of the app's engine is installed first. */
export function CreateDatabaseDialog({ open, appSlug, busy, onClose, onConfirm, installEngine }: DialogBaseProps & { installEngine?: string | null }) {
  const t = useTranslations('apps.detail.database');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const isArmed = useArmed(open);
  const actions = confirmActions({ onClose, onConfirm }, { busy, isArmed });

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <div data-app-database-dialog="create">
        <DialogTitle id={titleId}>{t('create.title', { app: appSlug })}</DialogTitle>
        <DialogDescription>{installEngine ? t('create.consequenceInstall', { engine: installEngine }) : t('create.consequence')}</DialogDescription>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={actions.cancel} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button size="sm" onClick={actions.confirm} disabled={busy} data-app-database-confirm="create">
            {t('create.confirm')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

/** AC-bda-11 — "Aplicar migrations em <app>?" */
/** bancos-gerenciados (AC-bgr-19): the modal names the pending migrations it is about to apply, when the core read them. */
export function ApplyMigrationsDialog({ open, appSlug, pending = null, busy, onClose, onConfirm }: DialogBaseProps & { pending?: string[] | null }) {
  const t = useTranslations('apps.detail.database');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const isArmed = useArmed(open);
  const actions = confirmActions({ onClose, onConfirm }, { busy, isArmed });

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <div data-app-database-dialog="apply">
        <DialogTitle id={titleId}>{t('apply.title', { app: appSlug })}</DialogTitle>
        <DialogDescription>{t('apply.consequence')}</DialogDescription>
        {pending && pending.length > 0 && (
          <div className="mt-3 text-sm" data-app-database-dialog-pending={pending.length}>
            <p className="text-secondary">{t('migrations.pendingTitle', { count: pending.length })}</p>
            <ul className="mt-1 space-y-0.5 font-mono text-xs [overflow-wrap:anywhere]">
              {pending.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={actions.cancel} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button size="sm" onClick={actions.confirm} disabled={busy} data-app-database-confirm="apply">
            {t('apply.confirm')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

/**
 * The external connection on the card: its migrations change a database the
 * owner brought and are not undone automatically — the same weight as
 * "Aplicar migrations", so the same confirmation.
 */
export function ConnectExternalDialog({ open, appSlug, host, busy, onClose, onConfirm }: DialogBaseProps & { host: string }) {
  const t = useTranslations('apps.detail.database');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const isArmed = useArmed(open);
  const actions = confirmActions({ onClose, onConfirm }, { busy, isArmed });

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <div data-app-database-dialog="connect">
        <DialogTitle id={titleId}>{t('connect.title', { app: appSlug, host })}</DialogTitle>
        <DialogDescription>{t('connect.consequence')}</DialogDescription>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={actions.cancel} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button size="sm" onClick={actions.confirm} disabled={busy} data-app-database-confirm="connect">
            {t('connect.confirm')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

/** AC-bda-09 — removing a container database, with the name typed. */
export function RemoveContainerDialog({
  open,
  appSlug,
  databaseName,
  typed,
  onTypedChange,
  busy,
  onClose,
  onConfirm,
}: DialogBaseProps & { databaseName: string; typed: string; onTypedChange: (value: string) => void }) {
  const t = useTranslations('apps.detail.database');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const inputId = useId();
  const expected = expectedDeleteConfirmation(appSlug);
  const matches = typed.trim() === expected;
  const isArmed = useArmed(open);
  const actions = confirmActions({ onClose, onConfirm }, { busy, allowed: matches, isArmed });

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <div data-app-database-dialog="remove">
        <DialogTitle id={titleId}>{t('remove.title', { name: databaseName })}</DialogTitle>
        <DialogDescription>{t('remove.consequence')}</DialogDescription>
        <label htmlFor={inputId} className="mt-4 block text-sm">
          {t('remove.typePrompt')} <code className="rounded bg-muted/10 px-1 py-0.5 font-mono">{expected}</code>
        </label>
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={128}
          value={typed}
          onChange={(e) => onTypedChange(e.target.value)}
          className="mt-1 block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          aria-label={t('remove.ariaLabel', { confirmation: expected })}
        />
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={actions.cancel} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button variant="danger" size="sm" onClick={actions.confirm} disabled={busy || !matches} data-app-database-confirm="remove">
            {busy ? t('remove.removing') : t('remove.confirmCta')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}
