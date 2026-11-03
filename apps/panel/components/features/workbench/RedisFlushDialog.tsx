'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';
import { confirmActions, useArmed } from '../AppDatabaseDialogs.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-33, RULE-bgr-08) — empty
// the prefix on this server, or the whole server (every app's keys, an
// administrator's action). Both need the name typed — the prefix, or the
// server's key (`redis-queue`) — and both say the Play writes a dump first;
// a dump that fails deletes nothing and the modal says why.

export type FlushKind = 'prefix' | 'server';

/** The name the person types back: the prefix (with or without the colon) or the server key. */
export function flushNameMatches(kind: FlushKind, typed: string, expected: string): boolean {
  const value = typed.trim();
  return kind === 'prefix' ? value === expected || value === expected.replace(/:$/, '') : value === expected;
}

export function RedisFlushDialog({
  open,
  kind,
  server,
  serverLabel,
  prefix,
  counts,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean;
  kind: FlushKind;
  server: 'cache' | 'queue';
  serverLabel: string;
  prefix: string;
  counts: { keys: number; waiting?: number; failed?: number };
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (typedName: string) => void;
}) {
  const t = useTranslations('workbench.redis.flush');
  const tCommon = useTranslations('common');
  const titleId = useId();
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [typed, setTyped] = useState('');
  const [tried, setTried] = useState(false);
  const isArmed = useArmed(open);
  const expected = kind === 'prefix' ? prefix : server === 'cache' ? 'redis-cache' : 'redis-queue';
  const matches = flushNameMatches(kind, typed, expected);

  useEffect(() => {
    if (!open) return;
    setTyped('');
    setTried(false);
  }, [open]);

  const actions = confirmActions({ onClose, onConfirm: () => onConfirm(typed.trim()) }, { busy, allowed: matches, isArmed });
  const fieldError = tried && !matches ? t('mismatch', { name: expected }) : null;
  const text =
    kind === 'prefix'
      ? server === 'queue' && counts.waiting !== undefined
        ? t('prefixTextQueue', { count: counts.keys, waiting: counts.waiting, failed: counts.failed ?? 0 })
        : t('prefixText', { count: counts.keys })
      : server === 'queue'
        ? t('serverTextQueue', { prefix })
        : t('serverTextCache', { prefix });

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <form
        data-redis-dialog={kind === 'prefix' ? 'flush-prefix' : 'flush-server'}
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          actions.confirm();
        }}
      >
        <DialogTitle id={titleId}>{kind === 'prefix' ? t('prefixTitle', { prefix, server: serverLabel }) : t('serverTitle', { server: serverLabel })}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
        <label htmlFor={inputId} className="mt-4 block text-sm">
          {t('typePrompt')} <code className="rounded bg-muted/10 px-1 py-0.5 font-mono">{expected}</code> {t('typePromptSuffix')}
        </label>
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          spellCheck={false}
          maxLength={128}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-invalid={Boolean(fieldError)}
          aria-describedby={fieldError ? errorId : undefined}
          className={`mt-1 block w-full rounded border bg-bg px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${fieldError ? 'border-danger' : 'border-border'}`}
          data-redis-flush-input
        />
        {fieldError && (
          <p id={errorId} className="mt-1 text-sm text-danger">
            {fieldError}
          </p>
        )}
        {error && (
          <p className="mt-3 text-sm text-danger" role="alert" data-redis-flush-error>
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" onClick={actions.cancel} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" variant="danger" size="sm" disabled={busy} data-redis-confirm={kind === 'prefix' ? 'flush-prefix' : 'flush-server'}>
            {busy ? t('running') : kind === 'prefix' ? t('confirmPrefix') : t('confirmServer')}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
