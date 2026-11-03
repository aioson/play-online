'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  getServerViewStatusAction,
  listServerDatabasesAction,
  listServerUsersAction,
  unlockServerViewAction,
  type ServerDatabaseRow,
  type ServerStatusView,
  type ServerUserRow,
  type ServerViewRefusal,
  type ServerViewStatus,
} from '../../../lib/server-view-actions.js';
import { getReauthModeAction, type ReauthModeView } from '../../../lib/workbench-actions.js';
import { useToast } from '../../ui/toast.js';
import type { ReauthError } from './ReauthDialog.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-14) — the state of Dados ›
// Visão do servidor, apart from its layout: the servers and their counts, the
// 10 minutes the reauthentication opened on each, and the lists of the
// selected one. The grant lives in the core; the countdown here only mirrors
// it, and a list the core refuses as `locked` closes the view at once.

export type ServerSection = 'databases' | 'users';
export type StatusLoad = { status: 'loading' } | { status: 'ready'; view: ServerViewStatus } | { status: 'error'; message: string };
export type ListLoad<T> = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; rows: T[] } | { status: 'error'; message: string };

/** The grants still open at `now`, by server. */
export function openGrants(servers: readonly ServerStatusView[], now: number): Record<string, string> {
  const open: Record<string, string> = {};
  for (const server of servers) if (server.unlockedUntil && Date.parse(server.unlockedUntil) > now) open[server.key] = server.unlockedUntil;
  return open;
}

function useStatus() {
  const [load, setLoad] = useState<StatusLoad>({ status: 'loading' });
  const reload = useCallback(async () => {
    const answer = await getServerViewStatusAction();
    setLoad(answer.ok ? { status: 'ready', view: { servers: answer.servers, hidden: answer.hidden } } : { status: 'error', message: answer.token });
    return answer.ok ? answer.servers : [];
  }, []);
  useEffect(() => void reload(), [reload]);
  return { load, reload };
}

function useLists(serverKey: string | null, open: boolean) {
  const [databases, setDatabases] = useState<ListLoad<ServerDatabaseRow>>({ status: 'idle' });
  const [users, setUsers] = useState<ListLoad<ServerUserRow>>({ status: 'idle' });
  const reload = useCallback(async (): Promise<ServerViewRefusal | null> => {
    if (!serverKey || !open) {
      setDatabases({ status: 'idle' });
      setUsers({ status: 'idle' });
      return null;
    }
    setDatabases((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    setUsers((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    const [dbs, us] = await Promise.all([listServerDatabasesAction(serverKey), listServerUsersAction(serverKey)]);
    setDatabases(dbs.ok ? { status: 'ready', rows: dbs.databases } : { status: 'error', message: dbs.token });
    setUsers(us.ok ? { status: 'ready', rows: us.users } : { status: 'error', message: us.token });
    return !dbs.ok ? dbs : !us.ok ? us : null;
  }, [serverKey, open]);
  return { databases, users, reload };
}

function useReauth(onOpened: (serverKey: string, until: string) => void) {
  const t = useTranslations('serverView');
  const toast = useToast();
  const [dialog, setDialog] = useState<{ serverKey: string; mode: ReauthModeView } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReauthError | null>(null);
  const openDialog = useCallback(async (serverKey: string) => {
    setError(null);
    setDialog({ serverKey, mode: await getReauthModeAction() });
  }, []);
  const submit = useCallback(
    async ({ secret }: { typedName: string; secret: string }) => {
      if (!dialog) return;
      setBusy(true);
      setError(null);
      const result = await unlockServerViewAction({ serverKey: dialog.serverKey, secret });
      setBusy(false);
      if (!result.ok) {
        setError(result.reason === 'limited' ? { kind: 'limited', until: result.until } : result.reason === 'failed' ? { kind: 'failed', ...(result.message ? { message: result.message } : {}) } : { kind: result.reason });
        return;
      }
      onOpened(dialog.serverKey, result.until);
      toast.show(t(dialog.mode === 'totp' ? 'unlockedToastTotp' : 'unlockedToast'), { tone: 'gate' });
      setDialog(null);
    },
    [dialog, onOpened, t, toast],
  );
  return { dialog, busy, error, openDialog: (serverKey: string) => void openDialog(serverKey), close: () => setDialog(null), submit: (input: { typedName: string; secret: string }) => void submit(input) };
}

export function useServerView() {
  const t = useTranslations('serverView');
  const toast = useToast();
  const status = useStatus();
  const [selected, setSelected] = useState<string | null>(null);
  const [section, setSection] = useState<ServerSection>('databases');
  const [grants, setGrants] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());
  const servers = useMemo(() => (status.load.status === 'ready' ? status.load.view.servers : []), [status.load]);

  useEffect(() => {
    setGrants(openGrants(servers, Date.now()));
    setSelected((current) => current ?? servers[0]?.key ?? null);
  }, [servers]);

  const anyOpen = Object.keys(grants).length > 0;
  useEffect(() => {
    if (!anyOpen) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [anyOpen]);

  const close = useCallback(
    (serverKey: string) => {
      setGrants((current) => {
        const next = { ...current };
        delete next[serverKey];
        return next;
      });
      toast.show(t('expired'), { tone: 'warning' });
      void status.reload();
    },
    [t, toast, status],
  );

  // The end of the 10 minutes closes the view by itself (AC-bgr-14).
  useEffect(() => {
    for (const [key, until] of Object.entries(grants)) if (Date.parse(until) <= now) close(key);
  }, [grants, now, close]);

  const open = selected !== null && grants[selected] !== undefined;
  const lists = useLists(selected, open);
  const reloadLists = lists.reload;
  useEffect(() => void reloadLists(), [reloadLists]);

  const reauth = useReauth(useCallback((serverKey: string, until: string) => setGrants((current) => ({ ...current, [serverKey]: until })), []));

  /** A refusal of the core: `locked` closes the view; anything else is the caller's to say. */
  const refused = useCallback(
    (answer: ServerViewRefusal): boolean => {
      if (answer.code === 'FORBIDDEN' && selected) {
        close(selected);
        return true;
      }
      return false;
    },
    [close, selected],
  );

  return {
    load: status.load,
    servers,
    server: servers.find((item) => item.key === selected) ?? null,
    select: setSelected,
    section,
    setSection,
    open,
    until: selected ? (grants[selected] ?? null) : null,
    now,
    reauth,
    databases: lists.databases,
    users: lists.users,
    /** After a change: the lists and the counts again. */
    refresh: async () => {
      const refusal = await reloadLists();
      if (refusal) refused(refusal);
      void status.reload();
    },
    refused,
  };
}
