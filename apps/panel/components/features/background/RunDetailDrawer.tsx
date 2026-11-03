'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Copy, RotateCcw } from 'lucide-react';

import {
  cancelRunAction,
  getRunAction,
  retryRunAction,
  type RunDetail,
} from '../../../lib/background-actions.js';
import { formatDuration, type FormatLocale } from '../../../lib/background-format.js';
import { runDetailActions, runStartTimes } from '../../../lib/background-view.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { Drawer } from '../../ui/drawer.js';
import { BackgroundConfirmDialog } from './BackgroundConfirmDialog.js';
import { BackgroundState } from './BackgroundStates.js';
import { RunStatusBadge } from './RunsList.js';

// play-vivo Phase 2 (CAP-pv-runs-screen) — the run detail drawer (AC-pv-23):
// origin, app, target, start in the display timezone and in UTC (RULE-pv-03),
// duration, attempt, policies and output. "Retry now" only on a failed run;
// "Cancel run" while running or queued, always through the confirmation
// modal; "Copy output". When the output hit the per-run limit, the drawer
// says only the tail was kept. The drawer is a `<dialog>` opened with
// `showModal()`: focus stays inside and Escape closes it (AC-pv-44).

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type RunCommand = 'retry' | 'cancel';

export interface RunCommandActions {
  retryRunAction: (id: string) => Promise<InternalApiResult<{ ok: true; runId: string }>>;
  cancelRunAction: (id: string) => Promise<InternalApiResult<{ ok: true; runId: string }>>;
}

export type RunCommandOutcome =
  | { kind: 'ok'; command: RunCommand; runId: string }
  | { kind: 'error'; command: RunCommand; message: string };

/** Calls the core for one command and returns what the drawer shows, never throwing. */
export async function runRunCommand(
  command: RunCommand,
  id: string,
  actions: RunCommandActions,
): Promise<RunCommandOutcome> {
  const call = command === 'retry' ? actions.retryRunAction : actions.cancelRunAction;
  try {
    const result = await call(id);
    return result.ok
      ? { kind: 'ok', command, runId: result.data.runId }
      : { kind: 'error', command, message: result.errorMessage };
  } catch (cause) {
    return { kind: 'error', command, message: cause instanceof Error ? cause.message : String(cause) };
  }
}

export interface OutputClipboard {
  writeText: (text: string) => Promise<void>;
}

/** "Copy output": the stored output as is; a missing clipboard is a failure, not a crash. */
export async function copyRunOutput(
  output: string | null,
  clipboard: OutputClipboard | undefined,
): Promise<'copied' | 'failed'> {
  if (!output || !clipboard) return 'failed';
  try {
    await clipboard.writeText(output);
    return 'copied';
  } catch {
    return 'failed';
  }
}

interface FormatProps {
  locale: FormatLocale;
  /** Display timezone when the run carries none. */
  timeZone: string;
}

export interface RunDetailContentProps extends FormatProps {
  run: RunDetail;
}

/** The body of the drawer: the facts of one run and its output. */
export function RunDetailContent({ run, locale, timeZone }: RunDetailContentProps) {
  const t = useTranslations('background.runs.detail') as Translate;
  const zone = run.timezone || timeZone;
  const start = runStartTimes(run, { timeZone: zone, locale });
  const appName = run.origin === 'app' ? run.appSlug : null;

  return (
    <>
      <dl className="m-0 grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm max-[899px]:grid-cols-1">
        <dt className="text-muted">{t('origin')}</dt>
        <dd className="m-0">{t(`origins.${run.origin}`)}</dd>
        {appName ? (
          <>
            <dt className="text-muted">{t('app')}</dt>
            <dd className="m-0">{appName}</dd>
          </>
        ) : null}
        <dt className="text-muted">{t('target')}</dt>
        <dd className="m-0 break-all font-mono text-xs">{run.target ?? run.name}</dd>
        <dt className="text-muted">{t('start')}</dt>
        <dd className="m-0 font-mono text-xs" data-testid="run-start">
          <span data-zone={zone}>
            {start.local} ({zone})
          </span>
          {' · '}
          <span data-zone="UTC">{start.utc}</span>
        </dd>
        <dt className="text-muted">{t('duration')}</dt>
        <dd className="m-0 font-mono text-xs">
          {run.durationMs === null ? t('notFinished') : formatDuration(run.durationMs, locale)}
        </dd>
        <dt className="text-muted">{t('attempt')}</dt>
        <dd className="m-0 font-mono text-xs">{t('attemptOf', { attempt: run.attempt, max: run.maxAttempts })}</dd>
        {run.policies ? (
          <>
            <dt className="text-muted">{t('policies')}</dt>
            <dd className="m-0" data-testid="run-policies">
              {t('policyLine', {
                missed: t(`missed.${run.policies.missed}`),
                overlap: t(`overlap.${run.policies.overlap}`),
              })}
            </dd>
          </>
        ) : null}
      </dl>
      <RunOutput output={run.output} truncated={run.outputTruncated} />
    </>
  );
}

/** The stored output; when it hit the per-run limit, only its tail was kept. */
function RunOutput({ output, truncated }: { output: string | null; truncated: boolean }) {
  const t = useTranslations('background.runs.detail') as Translate;
  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-xs uppercase tracking-wider text-muted">{t('output')}</span>
      {truncated ? (
        <p
          data-testid="run-output-truncated"
          className="m-0 rounded-sm border border-warning/45 bg-warning/10 px-3 py-2 text-xs text-warning"
        >
          {t('truncated')}
        </p>
      ) : null}
      {output ? (
        <pre className="run-output" data-testid="run-output" tabIndex={0}>
          {output}
        </pre>
      ) : (
        <p className="m-0 text-sm text-secondary">{t('noOutput')}</p>
      )}
    </div>
  );
}

export interface RunDetailFooterProps {
  run: RunDetail;
  busy?: boolean;
  onRetry: () => void;
  onAskCancel: () => void;
  onCopy: () => void;
}

/** Retry only on failure, cancel only while running or queued, copy when there is output. */
export function RunDetailFooter({ run, busy = false, onRetry, onAskCancel, onCopy }: RunDetailFooterProps) {
  const t = useTranslations('background.runs.detail') as Translate;
  const allowed = runDetailActions(run);
  return (
    <>
      {allowed.retry ? (
        <Button type="button" size="sm" data-act="retry-run" disabled={busy} onClick={onRetry}>
          <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('retry')}
        </Button>
      ) : null}
      {allowed.cancel ? (
        <Button type="button" variant="danger" size="sm" data-act="cancel-run" disabled={busy} onClick={onAskCancel}>
          {t('cancel')}
        </Button>
      ) : null}
      {allowed.copy ? (
        <Button type="button" variant="ghost" size="sm" data-act="copy-output" onClick={onCopy}>
          <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('copy')}
        </Button>
      ) : null}
    </>
  );
}

export interface RunDetailDrawerProps extends FormatProps {
  /** The run to show; `null` keeps the drawer closed. */
  runId: string | null;
  onClose: () => void;
  /** After a retry or cancel, so the list and the staff refresh. */
  onChanged?: (outcome: RunCommandOutcome) => void;
}

type Load =
  | { kind: 'loading'; runId: string | null }
  | { kind: 'error'; runId: string; message: string }
  | { kind: 'ready'; runId: string; run: RunDetail };

type Notice = { tone: 'ok' | 'error'; text: string } | null;

/** Reads one run from the core whenever the drawer opens on it. */
function useRunDetail(runId: string | null) {
  const [load, setLoad] = useState<Load>({ kind: 'loading', runId: null });
  const requestVersion = useRef(0);

  const fetchRun = useCallback(async (id: string) => {
    const version = ++requestVersion.current;
    setLoad({ kind: 'loading', runId: id });
    try {
      const result = await getRunAction(id);
      if (version !== requestVersion.current) return;
      setLoad(
        result.ok
          ? { kind: 'ready', runId: id, run: result.data }
          : { kind: 'error', runId: id, message: result.errorMessage },
      );
    } catch (cause) {
      if (version !== requestVersion.current) return;
      setLoad({ kind: 'error', runId: id, message: cause instanceof Error ? cause.message : String(cause) });
    }
  }, []);

  useEffect(() => {
    if (runId) void fetchRun(runId);
    else requestVersion.current += 1;
  }, [runId, fetchRun]);

  return { load, fetchRun };
}

/** Keeps a previous run's details/actions hidden until the selected run loads. */
export function runDetailLoadFor(runId: string | null, load: Load): Load {
  return runId !== null && load.runId === runId ? load : { kind: 'loading', runId };
}

interface RunDetailBodyProps extends FormatProps {
  runId: string | null;
  load: Load;
  notice: Notice;
  onReload: (id: string) => void;
}

function RunDetailBody({ runId, load, notice, onReload, locale, timeZone }: RunDetailBodyProps) {
  return (
    <div data-testid="run-detail" data-run-id={runId ?? ''} className="flex flex-col gap-4">
      {notice ? (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={notice.tone === 'error' ? 'm-0 text-sm text-danger' : 'm-0 text-sm text-success'}
        >
          {notice.text}
        </p>
      ) : null}
      {load.kind === 'loading' ? <BackgroundState kind="loading" /> : null}
      {load.kind === 'error' ? (
        <BackgroundState kind="error" detail={load.message} onRetry={runId ? () => onReload(runId) : undefined} />
      ) : null}
      {load.kind === 'ready' ? <RunDetailContent run={load.run} locale={locale} timeZone={timeZone} /> : null}
    </div>
  );
}

/** Retry, cancel and copy for the run on screen, with the line that reports each. */
function useRunCommands(
  runId: string | null,
  run: RunDetail | null,
  reload: (id: string) => Promise<void>,
  onChanged: ((outcome: RunCommandOutcome) => void) | undefined,
  t: Translate,
) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    setNotice(null);
    setConfirmCancel(false);
  }, [runId]);

  async function execute(command: RunCommand) {
    if (!run) return;
    setPending(true);
    const outcome = await runRunCommand(command, run.id, { retryRunAction, cancelRunAction });
    setPending(false);
    setConfirmCancel(false);
    setNotice(
      outcome.kind === 'ok'
        ? { tone: 'ok', text: t(command === 'retry' ? 'retried' : 'cancelled', { id: outcome.runId }) }
        : { tone: 'error', text: t('commandFailed', { message: outcome.message }) },
    );
    onChanged?.(outcome);
    if (outcome.kind === 'ok') void reload(run.id);
  }

  async function copy() {
    if (!run) return;
    const result = await copyRunOutput(run.output, typeof navigator === 'undefined' ? undefined : navigator.clipboard);
    setNotice(result === 'copied' ? { tone: 'ok', text: t('copied') } : { tone: 'error', text: t('copyFailed') });
  }

  return { confirmCancel, setConfirmCancel, pending, notice, execute, copy };
}

export function RunDetailDrawer({ runId, onClose, onChanged, locale, timeZone }: RunDetailDrawerProps) {
  const t = useTranslations('background.runs.detail') as Translate;
  const titleId = useId();
  const { load, fetchRun } = useRunDetail(runId);
  const currentLoad = runDetailLoadFor(runId, load);
  const run = currentLoad.kind === 'ready' ? currentLoad.run : null;
  const { confirmCancel, setConfirmCancel, pending, notice, execute, copy } = useRunCommands(
    runId,
    run,
    fetchRun,
    onChanged,
    t,
  );

  return (
    <>
      <Drawer
        open={runId !== null}
        onClose={onClose}
        labelledBy={titleId}
        closeLabel={t('close')}
        title={run ? run.name : t('title')}
        context={runId ? t('context', { id: runId, origin: run ? t(`origins.${run.origin}`) : '…' }) : undefined}
        extra={run ? <RunStatusBadge status={run.status} /> : undefined}
        footer={
          run ? (
            <RunDetailFooter
              run={run}
              busy={pending}
              onRetry={() => void execute('retry')}
              onAskCancel={() => setConfirmCancel(true)}
              onCopy={() => void copy()}
            />
          ) : undefined
        }
      >
        <RunDetailBody
          runId={runId}
          load={currentLoad}
          notice={notice}
          onReload={(id) => void fetchRun(id)}
          locale={locale}
          timeZone={timeZone}
        />
      </Drawer>
      {run ? (
        <BackgroundConfirmDialog
          open={confirmCancel}
          title={t('confirmCancel.title', { name: run.name })}
          consequence={t('confirmCancel.consequence')}
          confirmLabel={t('confirmCancel.confirm')}
          destructive
          pending={pending}
          onCancel={() => setConfirmCancel(false)}
          onConfirm={() => void execute('cancel')}
        />
      ) : null}
    </>
  );
}
