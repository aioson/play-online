'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  deleteRedisKeyAction,
  flushRedisPrefixAction,
  flushRedisServerAction,
  listRedisKeysAction,
  lockRedisWriteAction,
  readRedisMetricsAction,
  readRedisValueAction,
  runRedisConsoleAction,
  setRedisTtlAction,
  undoRedisDeleteAction,
  unlockRedisWriteAction,
  type RedisFailure,
  type RedisKeyDetailView,
  type RedisKeyRowView,
  type RedisMetricsView,
  type RedisConsoleReplyView,
  type RedisOverviewView,
  type RedisServer,
} from '../../../lib/redis-workbench-actions.js';
import { getReauthModeAction } from '../../../lib/workbench-actions.js';
import { useToast } from '../../ui/toast.js';
import type { ReauthError } from './ReauthDialog.js';

// bancos-gerenciados (CAP-bgr-bancada-redis, AC-bgr-32 to AC-bgr-34,
// RULE-bgr-14) — the state of Dados › Redis: the server tab and the prefix,
// this session's seal on that pair (counting down once a second and closing by
// itself), the metrics, the keys a page at a time, the key opened, the
// dialogs and the console. Every write asks the core, which checks the seal
// again; a refusal comes back as its code and turns into text here.

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type RedisDialog = 'unlock' | 'ttl' | 'delete' | 'flushPrefix' | 'flushServer' | null;

export interface ConsoleLine {
  id: number;
  command: string;
  text: string;
  tone: 'output' | 'error' | 'refused' | 'info';
}

/** The text of a refusal of the core. */
export function redisErrorText(failure: RedisFailure, t: Translate): string {
  if (failure.code === 'dump_failed') {
    const cause = failure.cause === 'disk_full' || failure.cause === 'server_unreachable' ? failure.cause : 'failed';
    return t(`errors.dumpFailed.${cause}`);
  }
  const known = ['write_locked', 'key_missing', 'key_outside_prefix', 'undo_expired', 'key_exists', 'key_expired', 'credential_unavailable', 'server_unreachable', 'not_found', 'typed_name_mismatch', 'ttl_invalid'];
  return t(`errors.${known.includes(failure.code) ? failure.code : 'failed'}`);
}

/** A console reply as a line: the output, the refusal in words, or the confirmation of emptying the server. */
export function consoleReplyLine(reply: RedisConsoleReplyView, prefix: string, t: Translate): { text: string; tone: ConsoleLine['tone']; confirmFlush: boolean } {
  if (reply.outcome === 'confirm_flush') return { text: t('console.confirmFlush'), tone: 'info', confirmFlush: true };
  if (reply.outcome === 'refused') return { text: t(`console.refused.${reply.code}`, { command: reply.command ?? '', prefix }), tone: 'refused', confirmFlush: false };
  return { text: reply.text, tone: reply.error ? 'error' : 'output', confirmFlush: false };
}

/** The seal key of one prefix on one server — the core's `sealKey`. */
export function redisSealKey(server: RedisServer, prefix: string): string {
  return `${server}:${prefix}`;
}

export function useRedisWorkbench(input: { overview: RedisOverviewView; server: RedisServer; prefix: string | null }) {
  const t = useTranslations('workbench.redis') as unknown as Translate;
  const toast = useToast();
  const [server, setServer] = useState<RedisServer>(input.server);
  const [prefix, setPrefix] = useState<string | null>(input.prefix);
  const [seals, setSeals] = useState<Record<string, string>>(input.overview.seals);
  const [now, setNow] = useState(() => Date.now());
  const [metrics, setMetrics] = useState<{ status: 'loading' | 'ok' | 'failed'; data?: RedisMetricsView }>({ status: 'loading' });
  const [keys, setKeys] = useState<{ status: 'loading' | 'ok' | 'failed'; rows: RedisKeyRowView[]; cursor: string }>({ status: 'loading', rows: [], cursor: '0' });
  const [filter, setFilter] = useState('');
  const [type, setType] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ status: 'idle' | 'loading' | 'ok' | 'failed'; data?: RedisKeyDetailView }>({ status: 'idle' });
  const [dialog, setDialog] = useState<RedisDialog>(null);
  const [busy, setBusy] = useState(false);
  const [reauth, setReauth] = useState<{ mode: 'totp' | 'password'; error: ReauthError | null }>({ mode: 'password', error: null });
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [lines, setLines] = useState<ConsoleLine[]>([]);
  const lineId = useRef(0);

  const installed = input.overview.servers.find((row) => row.server === server)?.installed ?? false;
  const ready = Boolean(prefix) && installed;
  const sealUntil = prefix ? seals[redisSealKey(server, prefix)] : undefined;
  const unlocked = Boolean(sealUntil && new Date(sealUntil).getTime() > now);

  // BR-bgr-12: the window counts down and closes by itself.
  useEffect(() => {
    if (!sealUntil) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sealUntil]);
  useEffect(() => {
    if (!prefix || !sealUntil || new Date(sealUntil).getTime() > now) return;
    setSeals((current) => {
      const next = { ...current };
      delete next[redisSealKey(server, prefix)];
      return next;
    });
    toast.show(t('seal.closed', { prefix }), { tone: 'warning' });
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps -- once when the window ends

  const loadMetrics = useCallback(async () => {
    if (!prefix || !installed) return;
    setMetrics({ status: 'loading' });
    const answer = await readRedisMetricsAction({ server, prefix });
    setMetrics(answer.ok ? { status: 'ok', data: answer.data } : { status: 'failed' });
  }, [server, prefix, installed]);

  const loadKeys = useCallback(
    async (cursor?: string) => {
      if (!prefix || !installed) return;
      if (!cursor) setKeys({ status: 'loading', rows: [], cursor: '0' });
      const answer = await listRedisKeysAction({ server, prefix, match: filter, type, ...(cursor ? { cursor } : {}) });
      if (!answer.ok) return setKeys((current) => ({ ...current, status: 'failed' }));
      setKeys((current) => ({ status: 'ok', rows: cursor ? [...current.rows, ...answer.data.keys] : answer.data.keys, cursor: answer.data.cursor }));
    },
    [server, prefix, installed, filter, type],
  );

  const open = useCallback(
    async (key: string) => {
      if (!prefix) return;
      setSelected(key);
      setDetail({ status: 'loading' });
      const answer = await readRedisValueAction({ server, prefix, key });
      setDetail(answer.ok ? { status: 'ok', data: answer.data } : { status: 'failed' });
    },
    [server, prefix],
  );

  useEffect(() => {
    setSelected(null);
    setDetail({ status: 'idle' });
    void loadMetrics();
  }, [loadMetrics]);
  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const refresh = () => {
    void loadMetrics();
    void loadKeys();
  };

  const say = (command: string, text: string, tone: ConsoleLine['tone']) => {
    lineId.current += 1;
    setLines((current) => [...current.slice(-49), { id: lineId.current, command, text, tone }]);
  };

  const openDialog = async (next: Exclude<RedisDialog, null>) => {
    setDialogError(null);
    if (next === 'unlock') {
      const mode = await getReauthModeAction();
      setReauth({ mode, error: null });
    }
    if (next === 'flushServer' && !unlocked) {
      toast.show(t('flush.needsSeal'), { tone: 'warning' });
      return;
    }
    setDialog(next);
  };

  const unlock = async (typedName: string, secret: string) => {
    if (!prefix) return;
    setBusy(true);
    const answer = await unlockRedisWriteAction({ server, prefix, typedName, secret });
    setBusy(false);
    if (!answer.ok) {
      setReauth((current) => ({ ...current, error: answer.reason === 'limited' ? { kind: 'limited', until: answer.until } : answer.reason === 'failed' ? { kind: 'failed', ...(answer.message ? { message: answer.message } : {}) } : { kind: answer.reason } }));
      return;
    }
    setSeals((current) => ({ ...current, [redisSealKey(server, prefix)]: answer.until }));
    setNow(Date.now());
    setDialog(null);
    toast.show(t('seal.opened', { prefix }), { tone: 'gate' });
  };

  const lock = async () => {
    if (!prefix) return;
    setBusy(true);
    await lockRedisWriteAction({ server, prefix });
    setBusy(false);
    setSeals((current) => {
      const next = { ...current };
      delete next[redisSealKey(server, prefix)];
      return next;
    });
  };

  /** A refusal of a write: the seal went back to protected in the core too. */
  const refused = (failure: RedisFailure) => {
    if (failure.code === 'write_locked' && prefix) {
      setSeals((current) => {
        const next = { ...current };
        delete next[redisSealKey(server, prefix)];
        return next;
      });
    }
    return redisErrorText(failure, t);
  };

  const saveTtl = async (ttlSeconds: number | null) => {
    if (!prefix || !selected) return;
    setBusy(true);
    const answer = await setRedisTtlAction({ server, prefix, key: selected, ttlSeconds });
    setBusy(false);
    if (!answer.ok) return setDialogError(refused(answer));
    setDialog(null);
    toast.show(t('ttl.saved', { key: selected }), { tone: 'done' });
    void open(selected);
    void loadKeys();
  };

  const undo = async (undoToken: string, key: string) => {
    const answer = await undoRedisDeleteAction(undoToken);
    if (!answer.ok) return toast.show(redisErrorText(answer, t), { tone: 'error' });
    toast.show(t('delete.undone', { key }), { tone: 'done' });
    refresh();
  };

  const deleteSelected = async () => {
    if (!prefix || !selected) return;
    const key = selected;
    setBusy(true);
    const answer = await deleteRedisKeyAction({ server, prefix, key });
    setBusy(false);
    if (!answer.ok) return setDialogError(refused(answer));
    setDialog(null);
    setSelected(null);
    setDetail({ status: 'idle' });
    setKeys((current) => ({ ...current, rows: current.rows.filter((row) => row.key !== key) }));
    toast.show(t('delete.done', { key }), { tone: 'warning', durationMs: 10_000, action: { label: t('delete.undo'), onAction: () => void undo(answer.data.undoToken, key) } });
    void loadMetrics();
  };

  const flush = async (kind: 'prefix' | 'server', typedName: string) => {
    if (!prefix) return;
    setBusy(true);
    setDialogError(null);
    const answer = kind === 'prefix' ? await flushRedisPrefixAction({ server, prefix, typedName }) : await flushRedisServerAction({ server, prefix, typedName });
    setBusy(false);
    if (!answer.ok) return setDialogError(refused(answer));
    setDialog(null);
    const file = answer.data.dumpFile ?? '—';
    toast.show(
      kind === 'prefix'
        ? t('flush.donePrefix', { file, count: (answer.data as { deleted?: number }).deleted ?? 0 })
        : t('flush.doneServer', { file, server: t(`serverNames.${server}`) }),
      { tone: 'done', durationMs: 12_000 },
    );
    setSelected(null);
    setDetail({ status: 'idle' });
    refresh();
  };

  const runConsole = async (command: string) => {
    if (!prefix || !command.trim()) return;
    const answer = await runRedisConsoleAction({ server, prefix, command });
    if (!answer.ok) return say(command, refused(answer), 'error');
    const reply = answer.data;
    if (reply.outcome === 'refused' && reply.code === 'write_locked') refused({ ok: false, code: 'write_locked' });
    const line = consoleReplyLine(reply, prefix, t);
    say(command, line.text, line.tone);
    if (line.confirmFlush) void openDialog('flushServer');
    else if (reply.outcome === 'output' && !reply.error) refresh();
  };

  return {
    server,
    setServer: (next: RedisServer) => {
      setServer(next);
      setFilter('');
      setType(null);
    },
    prefix,
    setPrefix,
    installed,
    ready,
    unlocked,
    sealUntil: unlocked ? sealUntil! : null,
    now,
    metrics,
    keys,
    filter,
    setFilter,
    type,
    setType,
    loadMore: () => void loadKeys(keys.cursor),
    selected,
    detail,
    open: (key: string) => void open(key),
    dialog,
    openDialog: (next: Exclude<RedisDialog, null>) => void openDialog(next),
    closeDialog: () => {
      if (!busy) setDialog(null);
    },
    busy,
    reauth,
    dialogError,
    unlock: (typedName: string, secret: string) => void unlock(typedName, secret),
    lock: () => void lock(),
    saveTtl: (seconds: number | null) => void saveTtl(seconds),
    deleteSelected: () => void deleteSelected(),
    flush: (kind: 'prefix' | 'server', typedName: string) => void flush(kind, typedName),
    lines,
    runConsole: (command: string) => void runConsole(command),
  };
}

export type RedisWorkbenchState = ReturnType<typeof useRedisWorkbench>;
