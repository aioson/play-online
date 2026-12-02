'use client';

import { useId, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import { uninstallAppAction, type UninstallAppState } from '../../lib/app-actions.js';
import type { AppDatabaseStatusView } from '../../lib/database-actions.js';
import type { AppRedisStatusView } from '../../lib/app-redis-actions.js';
import { engineName } from './services/server-labels.js';

// Phase 3 (panel-ui-core, slice 32) — typed-confirm uninstall modal.
// AC-PUC-07: operator deve digitar o slug exato pra liberar o botão.
// Padrão herdado do Play desktop (consistência cross-product).
//
// banco-do-app (CAP-bda-uninstall, RULE-bda-07, AC-bda-12) — the confirmation
// is the design-system modal (`Dialog`, status-change-confirmation) and names
// what happens to the app's database: the database the Play created is deleted
// with the app; an external one is not. The line comes from the core's answer,
// and the core's uninstall removes exactly that database — the panel deletes
// none. The typed slug still gates the verb, and the server checks it again
// (defense in depth).
//
// bancos-gerenciados (AC-bgr-31, RULE-bgr-08): it also names the app's Redis
// prefix — dumped, then its keys and its user removed from the cache and queue
// servers; an external Redis is never touched.
//
// QA-BGR-F1 (RULE-bgr-19): a database on a server the Play installed is named
// too, with that server — the server view sends the owner here for it.

export interface UninstallConfirmProps {
  slug: string;
  /** What the card "Banco do app" knows; `null` when the core did not answer. */
  database: AppDatabaseStatusView | null;
  /** What the card "Redis do app" knows; `null` when the core did not answer. */
  redis?: AppRedisStatusView | null;
  backupRoot?: string | null;
}

type Translate = (key: string, values?: Record<string, string>) => string;

/** The line of the modal about the app's database, or nothing for an app without one. */
export function uninstallDatabaseLine(
  database: AppDatabaseStatusView | null,
  t: Translate,
): { kind: string; text: string } | null {
  if (!database) return { kind: 'unknown', text: t('database.unknown') };
  switch (database.kind) {
    case 'play_server':
      // The Repository channel's database has no user of its own to delete.
      return {
        kind: 'play_server',
        text: t(database.channel === 'repository' ? 'database.playServerRepository' : 'database.playServer', { name: database.name ?? '' }),
      };
    case 'installed_server':
      return { kind: 'installed_server', text: t('database.installedServer', { name: database.name ?? '', engine: installedServerName(database.engine) }) };
    case 'container':
      return { kind: 'container', text: t('database.container', { name: database.name ?? '' }) };
    case 'external':
      return { kind: 'external', text: t('database.external', { host: database.hostLabel ?? '' }) };
    default:
      return null;
  }
}

/** The server a database the Play installed lives on, as Serviços names it. */
function installedServerName(engine: string | undefined): string {
  return engine === 'postgresql' || engine === 'mysql' || engine === 'mariadb' ? engineName(engine) : '—';
}

/** The line of the modal about the app's Redis, or nothing for an app without one. */
export function uninstallRedisLine(redis: AppRedisStatusView | null, t: Translate): { kind: string; text: string } | null {
  if (!redis) return { kind: 'unknown', text: t('redis.unknown') };
  if (!redis.used) return null;
  return redis.kind === 'managed'
    ? { kind: 'managed', text: t('redis.managed', { prefix: redis.prefix, user: redis.username }) }
    : { kind: 'external', text: t('redis.external', { host: redis.host ?? '?' }) };
}

/** What the modal says when the uninstall did not go through. */
export function uninstallErrorText(result: UninstallAppState, t: Translate): { text: string; detail?: string } {
  if (result.diskLow) return { text: t('dockerDiskLow') };
  if (result.dumpFailed) {
    return { text: t('dumpFailed', { cause: t(`dumpCause.${result.dumpFailed}`) }), ...(result.errorMessage ? { detail: result.errorMessage } : {}) };
  }
  if (result.databaseNotRemoved) {
    return { text: t('databaseFailed'), ...(result.errorMessage ? { detail: result.errorMessage } : {}) };
  }
  if (result.redisDumpFailed) {
    return { text: t(`redisDumpCause.${result.redisDumpFailed}`), ...(result.errorMessage ? { detail: result.errorMessage } : {}) };
  }
  if (result.redisNotRemoved) {
    return { text: t('redisFailed'), ...(result.errorMessage ? { detail: result.errorMessage } : {}) };
  }
  return { text: result.errorMessage || t('failed') };
}

/** The modal's state and its two paths: cancelling never acts; confirming needs the slug typed. */
function useUninstall(slug: string, t: Translate) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<{ text: string; detail?: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const matches = typed === slug;

  const close = () => {
    if (isPending) return;
    setOpen(false);
    setTyped('');
    setError(null);
  };

  const confirmUninstall = () => {
    if (!matches || isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await uninstallAppAction(slug, typed);
      // Success redirects server-side; only a failure comes back here.
      if (!result.ok) setError(uninstallErrorText(result, t));
    });
  };

  return { open, openDialog: () => setOpen(true), typed, setTyped, error, isPending, matches, close, confirmUninstall };
}

export function UninstallConfirm({ slug, database, redis = null, backupRoot }: UninstallConfirmProps) {
  const t = useTranslations('apps.uninstall');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const inputId = useId();
  const errorId = useId();
  const { open, openDialog, typed, setTyped, error, isPending, matches, close, confirmUninstall } = useUninstall(slug, t as Translate);
  const databaseLine = backupRoot ? null : uninstallDatabaseLine(database, t as Translate);
  const redisLine = backupRoot ? null : uninstallRedisLine(redis, t as Translate);

  return (
    <>
      <Button variant="danger" size="sm" onClick={openDialog} data-uninstall-open>
        {t('openButton')}
      </Button>
      <Dialog open={open} onClose={close} labelledBy={titleId}>
        <div data-uninstall-dialog>
          <DialogTitle id={titleId}>{t('title', { slug })}</DialogTitle>
          <DialogDescription>{t('warning')}</DialogDescription>
          {backupRoot && (
            <div className="mt-3 space-y-2 text-sm" data-uninstall-backup>
              <p>{t('dockerBackup')}</p>
              <p>{t('dockerFolders')}</p>
              <p>{t('dockerBackupLocation')} <code className="break-all font-mono">{backupRoot}</code></p>
            </div>
          )}
          {databaseLine && (
            <p className="mt-3 text-sm" data-uninstall-database={databaseLine.kind}>
              {databaseLine.text}
            </p>
          )}
          {redisLine && (
            <p className="mt-2 text-sm" data-uninstall-redis={redisLine.kind}>
              {redisLine.text}
            </p>
          )}
          <label htmlFor={inputId} className="mt-4 block text-sm">
            {t('typePrompt')} <code className="rounded bg-muted/10 px-1 py-0.5 font-mono">{slug}</code>{' '}
            {t('typePromptSuffix')}
          </label>
          <input
            id={inputId}
            type="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-describedby={error ? errorId : undefined}
            className="mt-1 block w-full rounded border border-border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          />
          {error && (
            <p id={errorId} className="mt-2 text-sm text-danger" role="alert" data-uninstall-error>
              {error.text}
              {error.detail && <span className="mt-1 block text-muted">{error.detail}</span>}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={close} disabled={isPending}>
              {tCommon('cancel')}
            </Button>
            <Button variant="danger" size="sm" disabled={!matches || isPending} onClick={confirmUninstall} data-uninstall-confirm>
              {isPending ? t('uninstalling') : t('confirmButton')}
            </Button>
          </DialogFooter>
        </div>
      </Dialog>
    </>
  );
}
