'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  changeDbServerAdminPasswordAction,
  dbServerAttentionAction,
  dbServerJobAction,
  dbServerDetailAction,
  dbServerLogsAction,
  installDbServerAction,
  listDbServersAction,
  restartDbServerAction,
  setDbServerMaxmemoryAction,
  uninstallDbServerAction,
  type HelperKeyView,
  type InstallFormView,
  type JobViewModel,
  type Refusal,
  type ServerDetailView,
  type ServerKeyView,
  type ServerRowViewModel,
  type ServerSignalView,
} from '../../../lib/db-server-actions.js';
import { getReauthModeAction, type ReauthModeView } from '../../../lib/workbench-actions.js';
import { useToast } from '../../ui/toast.js';
import type { ReauthError } from '../workbench/ReauthDialog.js';
import type { LogLoad } from './ServerDetailDrawer.js';
import { jobRunning, serverName } from './server-labels.js';

// bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-sinais) — the state of
// Serviços' database servers: the rows and the signals, re-read every 1.5 s
// while a job runs (an install keeps going on the server whatever the page
// does — RULE-bgr-23), the detail drawer and its log, and the decisions. A
// job this page followed keeps its last lines under the row once it ends
// ("PostgreSQL 14.13 instalado e no ar"), until the page is reloaded.

type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface DbServersInitial {
  installForm: InstallFormView;
  servers: ServerRowViewModel[];
  signals: ServerSignalView[];
}

export type DialogState =
  | { kind: 'install' | 'restart' | 'uninstall' | 'maxmemory'; key: HelperKeyView }
  | { kind: 'password'; key: HelperKeyView; mode: ReauthModeView }
  | null;

/** A refusal of the core as the copy the page shows. */
export function refusalText(answer: Refusal, t: Translate): string {
  const [reason, detail = ''] = answer.token.split(/:(.*)/s);
  if (reason === 'apps_linked') return t('errors.appsLinked', { apps: detail.split(',').join(', ') });
  if (reason === 'install_form') return t(`errors.installForm.${detail === 'image' ? 'image' : 'legacy'}`);
  if (reason === 'maxmemory_range') {
    const [min, max] = detail.split(':');
    return t('maxmemory.range', { min: min ?? '', max: max ?? '' });
  }
  if (reason === 'panel_server' || reason === 'not_applicable' || reason === 'not_installed' || reason === 'helper_unavailable') return t(`errors.${reason}`);
  return t('errors.failed');
}

export function useDbServers(initial: DbServersInitial) {
  const t = useTranslations('services.servers');
  const toast = useToast();
  const [servers, setServers] = useState(initial.servers);
  const [finished, setFinished] = useState<Partial<Record<ServerKeyView, JobViewModel>>>({});
  const followed = useRef<Partial<Record<ServerKeyView, string>>>(Object.fromEntries(initial.servers.filter((row) => jobRunning(row.job)).map((row) => [row.key, row.job!.id])));
  const [signals, setSignals] = useState(initial.signals);
  const [installForm, setInstallForm] = useState(initial.installForm);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reauthError, setReauthError] = useState<ReauthError | null>(null);
  const [detail, setDetail] = useState<ServerDetailView | null>(null);
  const [log, setLog] = useState<LogLoad>({ status: 'idle' });

  const reload = useCallback(async () => {
    const [list, attention] = await Promise.all([listDbServersAction(), dbServerAttentionAction()]);
    if (list.ok) {
      setServers(list.servers);
      setInstallForm(list.installForm);
      for (const row of list.servers) {
        const id = followed.current[row.key];
        if (jobRunning(row.job)) followed.current[row.key] = row.job!.id;
        else if (id) {
          delete followed.current[row.key];
          const last = await dbServerJobAction(id);
          if (last.ok) setFinished((prev) => ({ ...prev, [row.key]: last.job }));
        }
      }
    }
    if (attention.ok) setSignals(attention.signals);
  }, []);

  // RULE-bgr-23: while a job runs, the rows follow it.
  const following = servers.some((row) => jobRunning(row.job));
  useEffect(() => {
    if (!following) return;
    const timer = setInterval(() => void reload(), 1_500);
    return () => clearInterval(timer);
  }, [following, reload]);

  const rows = useMemo(() => servers.map((row) => (row.job || !finished[row.key] ? row : { ...row, job: finished[row.key]! })), [servers, finished]);
  const rowOf = (key: ServerKeyView) => rows.find((row) => row.key === key) ?? null;
  const forget = (key: ServerKeyView) => setFinished(({ [key]: _gone, ...rest }) => rest);
  // A job that ends before the next read (a Redis restart takes a second) still shows how it ended.
  const follow = (key: ServerKeyView, answer: { ok: boolean; job?: JobViewModel }) => {
    if (answer.ok && answer.job) followed.current[key] = answer.job.id;
  };

  const run = async <T extends { ok: boolean }>(call: () => Promise<T>, onDone: (answer: T) => void) => {
    setBusy(true);
    setError(null);
    const answer = await call();
    setBusy(false);
    onDone(answer);
    await reload();
  };

  const openDetail = async (key: ServerKeyView) => {
    setLog({ status: 'idle' });
    const answer = await dbServerDetailAction(key);
    if (answer.ok) setDetail(answer.detail);
    else toast.show(refusalText(answer, t), { tone: 'error' });
  };

  const loadLog = async (key: ServerKeyView) => {
    setLog({ status: 'loading' });
    const answer = await dbServerLogsAction(key);
    setLog(answer.ok ? { status: 'ready', text: answer.text } : { status: 'error', message: refusalText(answer, t) });
  };

  const named = (key: ServerKeyView) => {
    const row = rowOf(key);
    return row ? serverName(row, t) : key;
  };

  return {
    servers: rows,
    signals,
    installForm,
    dialog,
    busy,
    error,
    reauthError,
    detail,
    log,
    rowOf,
    open: (next: Exclude<DialogState, null | { kind: 'password' }>) => (setError(null), setDialog(next)),
    openPassword: async (key: HelperKeyView) => {
      setReauthError(null);
      setDialog({ kind: 'password', key, mode: await getReauthModeAction() });
    },
    close: () => setDialog(null),
    openDetail: (key: ServerKeyView) => void openDetail(key),
    closeDetail: () => setDetail(null),
    loadLog: (key: ServerKeyView) => void loadLog(key),
    install: (key: HelperKeyView) =>
      void (forget(key), run(
        () => installDbServerAction(key),
        (answer) => (follow(key, answer), answer.ok ? setDialog(null) : setError(refusalText(answer, t))),
      )),
    restart: (key: HelperKeyView) =>
      void (forget(key), run(
        () => restartDbServerAction(key),
        (answer) => {
          setDialog(null);
          follow(key, answer);
          if (answer.ok) toast.show(t('restart.started', { name: named(key) }), { tone: 'done' });
          else toast.show(refusalText(answer, t), { tone: 'error' });
        },
      )),
    uninstall: (key: HelperKeyView, input: { purgeData: boolean; typedName?: string }) =>
      void (forget(key), run(
        () => uninstallDbServerAction({ serverKey: key, ...input }),
        (answer) => {
          if (answer.ok) {
            follow(key, answer);
            setDialog(null);
            setDetail(null);
            return toast.show(t(input.purgeData ? 'uninstall.startedPurge' : 'uninstall.startedKeep', { name: named(key) }), { tone: 'warning' });
          }
          setError('reason' in answer ? t(`dumpCause.${answer.cause}`) : refusalText(answer, t));
        },
      )),
    setMaxmemory: (key: HelperKeyView, mb: number) =>
      void run(
        () => setDbServerMaxmemoryAction({ serverKey: key, maxmemoryMb: mb }),
        (answer) => {
          if (!answer.ok) return setError(refusalText(answer, t));
          setDialog(null);
          toast.show(t('maxmemory.saved', { name: named(key), mb: answer.maxmemoryMb }), { tone: 'done' });
          void openDetail(key);
        },
      ),
    changePassword: (key: HelperKeyView, secret: string) =>
      void run(
        () => changeDbServerAdminPasswordAction({ serverKey: key, secret }),
        (answer) => {
          if (answer.ok) {
            setDialog(null);
            return toast.show(t('password.changed', { name: named(key) }), { tone: 'done' });
          }
          setReauthError(answer.reason === 'limited' ? { kind: 'limited', until: answer.until } : answer.reason === 'failed' ? { kind: 'failed', ...(answer.message ? { message: answer.message } : {}) } : { kind: answer.reason });
        },
      ),
  };
}
