'use client';

import { useCallback, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { RotateCcw, ScrollText, Square } from 'lucide-react';

import {
  listAppWorkersAction,
  restartAppWorkerAction,
  startAppWorkerAction,
  stopAppWorkerAction,
  type AppWorker,
} from '../../../lib/background-actions.js';
import type { FormatLocale } from '../../../lib/background-format.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { BackgroundConfirmDialog } from './BackgroundConfirmDialog.js';
import { BackgroundState } from './BackgroundStates.js';
import { useBackgroundPoll } from './useBackgroundPoll.js';
import { WorkerLogsDialog } from './WorkerLogsDialog.js';

// play-vivo Phase 4 (CAP-pv-app-workers) — the Workers tab of an app
// (IF-pv-12). One row per declared worker, keyed by its name, with command,
// memory, restarts and state. "Restart" on a running worker, "Start" on a
// stopped one or one the Play stopped after a crash loop, and "Stop" all go
// through the confirm modal; "Logs" opens the last lines (AC-pv-39). Loading,
// read error with retry and the empty state follow AC-pv-42. There is no
// create and no delete: declared workers come and go with the manifest.

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type WorkerCommand = 'restart' | 'start' | 'stop';

export function isWorkerRunning(worker: Pick<AppWorker, 'state'>): boolean {
  return worker.state === 'running';
}

/** The primary command of a row: restart what runs, start what does not. */
export function workerPrimaryCommand(worker: Pick<AppWorker, 'state'>): Exclude<WorkerCommand, 'stop'> {
  return isWorkerRunning(worker) ? 'restart' : 'start';
}

export interface AppWorkerActions {
  restartAppWorkerAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
  startAppWorkerAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
  stopAppWorkerAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
}

export type WorkerOutcome =
  | { kind: 'ok'; command: WorkerCommand; name: string }
  | { kind: 'error'; command: WorkerCommand; name: string; message: string };

/**
 * Calls the core for one command on one worker and returns what the screen
 * shows, never throwing. Stopping a worker that is not running never reaches
 * the core.
 */
export async function runWorkerCommand(
  command: WorkerCommand,
  slug: string,
  worker: Pick<AppWorker, 'name' | 'state'>,
  actions: AppWorkerActions,
): Promise<WorkerOutcome> {
  const { name } = worker;
  if (command === 'stop' && !isWorkerRunning(worker)) {
    return { kind: 'error', command, name, message: 'not running' };
  }
  try {
    const result =
      command === 'restart'
        ? await actions.restartAppWorkerAction(slug, name)
        : command === 'start'
          ? await actions.startAppWorkerAction(slug, name)
          : await actions.stopAppWorkerAction(slug, name);
    return result.ok ? { kind: 'ok', command, name } : { kind: 'error', command, name, message: result.errorMessage };
  } catch (cause) {
    return { kind: 'error', command, name, message: cause instanceof Error ? cause.message : String(cause) };
  }
}

export interface WorkerConfirmCopy {
  title: string;
  consequence: string;
  confirmLabel: string;
  destructive: boolean;
}

/**
 * The modal names the worker. Starting again warns that the Play stops it
 * once more if it falls 5 times in 60 s (RULE-pv-07).
 */
export function workerConfirmCopy(
  worker: Pick<AppWorker, 'name'>,
  command: WorkerCommand,
  t: Translate,
): WorkerConfirmCopy {
  const values = { name: worker.name };
  return {
    title: t(`confirm.${command}.title`, values),
    consequence: t(`confirm.${command}.consequence`, values),
    confirmLabel: t(`confirm.${command}.confirm`),
    destructive: command === 'stop',
  };
}

/** Memory as the owner reads it: MB under a gigabyte, GB above. */
export function formatWorkerMemory(bytes: number | null | undefined, locale: FormatLocale = 'pt-BR'): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(mb / 1024)} GB`;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(mb)} MB`;
}

const STATE_TONE: Record<string, string> = {
  running: 'border-success/30 bg-success/10 text-success',
  stopped: 'border-border bg-card text-secondary',
  crash_loop: 'border-danger/30 bg-danger/10 text-danger',
};
const KNOWN_STATES = new Set(Object.keys(STATE_TONE));

export interface AppWorkerRowProps {
  worker: AppWorker;
  locale: FormatLocale;
  busy?: boolean;
  onCommand: (worker: AppWorker, command: WorkerCommand) => void;
  onLogs: (worker: AppWorker) => void;
}

export function AppWorkerRow({ worker, locale, busy = false, onCommand, onLogs }: AppWorkerRowProps) {
  const t = useTranslations('background.workers') as Translate;
  const running = isWorkerRunning(worker);
  const primary = workerPrimaryCommand(worker);
  const known = KNOWN_STATES.has(worker.state);

  return (
    <li
      className="grid gap-2 border-t border-border py-3 first:border-t-0 md:grid-cols-[minmax(0,1.6fr)_80px_96px_minmax(0,1fr)_auto] md:items-center"
      data-testid="app-worker"
      data-id={worker.name}
      data-name={worker.name}
      data-state={worker.state}
    >
      <span className="flex min-w-0 flex-col">
        <b className="text-sm font-semibold text-fg">{worker.name}</b>
        <span className="truncate font-mono text-xs text-muted" data-field="command">
          {t('commandLine', { command: worker.command })}
        </span>
      </span>
      <span className="font-mono text-sm text-fg" data-field="memory">
        <span className="text-xs text-muted md:hidden">{t('columns.memory')}: </span>
        {formatWorkerMemory(worker.memoryBytes, locale)}
      </span>
      <span className="font-mono text-sm text-fg" data-field="restarts">
        <span className="text-xs text-muted md:hidden">{t('columns.restarts')}: </span>
        {worker.restarts}
      </span>
      <span data-field="state">
        <span className={`rounded-sm border px-2 py-0.5 text-xs ${STATE_TONE[worker.state] ?? STATE_TONE.stopped}`}>
          {known ? t(`state.${worker.state}`) : worker.state}
        </span>
      </span>
      <span className="flex flex-wrap gap-2 md:justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-act={`${primary}-worker`}
          data-id={worker.name}
          disabled={busy}
          onClick={() => onCommand(worker, primary)}
        >
          <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t(primary)}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-act="stop-worker"
          data-id={worker.name}
          disabled={!running || busy}
          aria-disabled={!running || busy ? 'true' : undefined}
          onClick={() => onCommand(worker, 'stop')}
        >
          <Square className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t('stop')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-act="logs-worker"
          data-id={worker.name}
          onClick={() => onLogs(worker)}
        >
          <ScrollText className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t('logs.open')}
        </Button>
      </span>
    </li>
  );
}

/** AC-pv-42: no declared workers — say what a worker is and that this app has none. */
export function AppWorkersEmpty({ appName }: { appName: string }) {
  const t = useTranslations('background.workers') as Translate;
  return (
    <section className="rounded-md border border-border bg-card p-4" data-testid="app-workers-empty" data-state="empty">
      <h2 className="text-base font-semibold text-fg">{t('empty.title')}</h2>
      <p className="mt-1 text-sm text-secondary">{t('empty.hint', { app: appName })}</p>
    </section>
  );
}

export function WorkerMessage({ outcome }: { outcome: WorkerOutcome }) {
  const t = useTranslations('background.workers') as Translate;
  if (outcome.kind === 'error') {
    return (
      <p role="alert" className="text-sm text-danger" data-testid="worker-result" data-outcome="error">
        {t('failed', { name: outcome.name, message: outcome.message })}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm text-secondary" data-testid="worker-result" data-outcome="ok">
      {t(`done.${outcome.command}`, { name: outcome.name })}
    </p>
  );
}

export interface AppWorkersTabProps {
  slug: string;
  appName: string;
  initialWorkers?: AppWorker[];
  initialError?: string;
}

/** Read when a command runs, so a screen that never commands never touches them. */
function workerActions(): AppWorkerActions {
  return { restartAppWorkerAction, startAppWorkerAction, stopAppWorkerAction };
}

/** The live tab: re-reads every 10 s and right after each command. */
export function AppWorkersTab({ slug, appName, initialWorkers, initialError }: AppWorkersTabProps) {
  const t = useTranslations('background.workers') as Translate;
  const locale = (useLocale() === 'en' ? 'en' : 'pt-BR') satisfies FormatLocale;
  const listAction = useCallback(() => listAppWorkersAction(slug), [slug]);
  const workers = useBackgroundPoll(listAction, { initialData: initialWorkers });
  const [confirming, setConfirming] = useState<{ worker: AppWorker; command: WorkerCommand } | null>(null);
  const [logsOf, setLogsOf] = useState<string | null>(null);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<WorkerOutcome | null>(null);
  const error = workers.error ?? (workers.data ? undefined : initialError);
  const rows = workers.data;
  const copy = confirming ? workerConfirmCopy(confirming.worker, confirming.command, t) : null;

  async function run(command: WorkerCommand, worker: AppWorker) {
    setBusyName(worker.name);
    const result = await runWorkerCommand(command, slug, worker, workerActions());
    setOutcome(result);
    setBusyName(null);
    await workers.refresh();
  }

  return (
    <div className="flex flex-col gap-4" data-testid="app-workers">
      {!rows ? (
        error ? (
          <BackgroundState kind="error" detail={t('loadError', { message: error })} onRetry={() => void workers.refresh()} />
        ) : (
          <BackgroundState kind="loading" />
        )
      ) : null}
      {rows && error ? (
        <p role="alert" className="text-sm text-danger">
          {t('loadError', { message: error })}
        </p>
      ) : null}
      {outcome ? <WorkerMessage outcome={outcome} /> : null}
      {rows && rows.length === 0 ? <AppWorkersEmpty appName={appName} /> : null}
      {rows && rows.length > 0 ? (
        <section className="rounded-md border border-border bg-card p-4" aria-label={t('title')}>
          <div
            className="hidden text-xs font-semibold uppercase tracking-wide text-label md:grid md:grid-cols-[minmax(0,1.6fr)_80px_96px_minmax(0,1fr)_auto]"
            aria-hidden="true"
          >
            <span>{t('columns.worker')}</span>
            <span>{t('columns.memory')}</span>
            <span>{t('columns.restarts')}</span>
            <span>{t('columns.state')}</span>
            <span />
          </div>
          <ul className="mt-2">
            {rows.map((worker) => (
              <AppWorkerRow
                key={worker.name}
                worker={worker}
                locale={locale}
                busy={busyName === worker.name}
                onCommand={(value, command) => setConfirming({ worker: value, command })}
                onLogs={(value) => setLogsOf(value.name)}
              />
            ))}
          </ul>
          {rows.some((worker) => worker.state === 'crash_loop') ? (
            <p role="note" className="mt-3 rounded-sm border border-warning/30 bg-warning/10 p-2 text-sm text-warning" data-testid="crash-loop-note">
              {t('crashLoopNote')}
            </p>
          ) : null}
          <p className="mt-3 text-xs text-muted">{t('noDelete')}</p>
        </section>
      ) : null}
      <BackgroundConfirmDialog
        open={confirming !== null}
        title={copy?.title ?? ''}
        consequence={copy?.consequence ?? ''}
        confirmLabel={copy?.confirmLabel ?? ''}
        destructive={copy?.destructive ?? false}
        pending={confirming !== null && busyName === confirming.worker.name}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const target = confirming;
          if (!target) return;
          void run(target.command, target.worker).finally(() => setConfirming(null));
        }}
      />
      <WorkerLogsDialog open={logsOf !== null} slug={slug} name={logsOf} onClose={() => setLogsOf(null)} />
    </div>
  );
}
