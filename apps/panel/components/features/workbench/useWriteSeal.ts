'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import { getReauthModeAction, lockWriteAction, unlockWriteAction, type CatalogDatabaseView } from '../../../lib/workbench-actions.js';
import { useToast } from '../../ui/toast.js';
import type { ReauthError } from './ReauthDialog.js';
import type { WriteState } from './WriteSeal.js';

// bancos-gerenciados (CAP-bgr-modo-protegido, AC-bgr-08, AC-bgr-36,
// BR-bgr-12) — the seal of each database, for this session. It starts as the
// core says (the catalog carries the session's open seals), counts down once a
// second while any is open, and closes by itself at the end: the database goes
// back to protected, the grid's pending edits of that database are discarded
// by the caller, and a notice says so. "Liberar escrita" reauthenticates
// through the dialog; "Voltar ao protegido" closes at once.

export interface UnlockDialogState {
  databaseKey: string;
  mode: 'totp' | 'password';
}

/** The seals the catalog reported, by database key. */
export function sealsFromCatalog(databases: Iterable<CatalogDatabaseView>): Record<string, WriteState> {
  const seals: Record<string, WriteState> = {};
  for (const database of databases) {
    seals[database.key] = database.write.state === 'unlocked' && database.write.until ? { state: 'unlocked', until: database.write.until } : { state: 'protected' };
  }
  return seals;
}

/** The databases whose seal ran out at `now`. */
export function expiredSeals(seals: Record<string, WriteState>, now: number): string[] {
  return Object.entries(seals)
    .filter(([, seal]) => seal.state === 'unlocked' && new Date(seal.until).getTime() <= now)
    .map(([key]) => key);
}

export function useWriteSeal(databases: ReadonlyMap<string, CatalogDatabaseView>, onClosed: (databaseKey: string) => void) {
  const t = useTranslations('workbench.seal');
  const toast = useToast();
  const [seals, setSeals] = useState<Record<string, WriteState>>({});
  const [now, setNow] = useState(() => Date.now());
  const [dialog, setDialog] = useState<UnlockDialogState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReauthError | null>(null);
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;

  useEffect(() => setSeals(sealsFromCatalog(databases.values())), [databases]);

  const anyOpen = Object.values(seals).some((seal) => seal.state === 'unlocked');
  useEffect(() => {
    if (!anyOpen) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [anyOpen]);

  // BR-bgr-12: the end of the window closes the seal by itself.
  useEffect(() => {
    const expired = expiredSeals(seals, now);
    if (expired.length === 0) return;
    setSeals((current) => {
      const next = { ...current };
      for (const key of expired) next[key] = { state: 'protected' };
      return next;
    });
    for (const key of expired) {
      onClosedRef.current(key);
      toast.show(t('expired', { database: databases.get(key)?.name ?? key }), { tone: 'warning' });
    }
  }, [seals, now, databases, t, toast]);

  const openUnlock = useCallback(async (databaseKey: string) => {
    setError(null);
    const mode = await getReauthModeAction();
    setDialog({ databaseKey, mode });
  }, []);

  const submitUnlock = useCallback(
    async (input: { typedName: string; secret: string }) => {
      if (!dialog) return;
      setBusy(true);
      setError(null);
      const result = await unlockWriteAction({ databaseKey: dialog.databaseKey, ...input });
      setBusy(false);
      if (!result.ok) {
        setError(result.reason === 'limited' ? { kind: 'limited', until: result.until } : result.reason === 'failed' ? { kind: 'failed', ...(result.message ? { message: result.message } : {}) } : { kind: result.reason });
        return;
      }
      setSeals((current) => ({ ...current, [dialog.databaseKey]: { state: 'unlocked', until: result.until } }));
      setNow(Date.now());
      toast.show(t('unlockedToast', { database: databases.get(dialog.databaseKey)?.name ?? dialog.databaseKey }), { tone: 'gate' });
      setDialog(null);
    },
    [dialog, databases, t, toast],
  );

  const lock = useCallback(
    async (databaseKey: string) => {
      setBusy(true);
      await lockWriteAction(databaseKey);
      setBusy(false);
      setSeals((current) => ({ ...current, [databaseKey]: { state: 'protected' } }));
      onClosedRef.current(databaseKey);
      toast.show(t('lockedToast'), { tone: 'done' });
    },
    [t, toast],
  );

  const sealOf = useCallback((databaseKey: string): WriteState => seals[databaseKey] ?? { state: 'protected' }, [seals]);

  return {
    sealOf,
    now,
    dialog,
    busy,
    error,
    openUnlock: (databaseKey: string) => void openUnlock(databaseKey),
    closeUnlock: () => setDialog(null),
    submitUnlock: (input: { typedName: string; secret: string }) => void submitUnlock(input),
    lock: (databaseKey: string) => void lock(databaseKey),
  };
}
