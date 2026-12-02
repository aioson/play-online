'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Pause, Play } from 'lucide-react';

import {
  listSystemTasksAction,
  pauseSystemTaskAction,
  resumeSystemTaskAction,
  runSystemTaskNowAction,
  type SystemTask,
} from '../../../lib/background-actions.js';
import { describeCron, formatClock, type FormatLocale } from '../../../lib/background-format.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { BackgroundConfirmDialog } from './BackgroundConfirmDialog.js';
import { useBackgroundPoll } from './useBackgroundPoll.js';

// play-vivo Phase 1 (CAP-pv-system-tasks) — the Play's own tasks on the
// Heartbeat screen (IF-pv-04). One row per persisted task key with its
// schedule, next run, last run and state. Pause and resume go through the
// confirmation modal and only call the core after the owner confirms; "Run
// now" queues an immediate run of an active task (AC-pv-17). There is no
// create and no delete: the core owns the set of system tasks.

/** The task keys the panel has a name for; anything else shows its key. */
export const KNOWN_SYSTEM_TASKS = [
  'cert_retry',
  'cert_watch',
  'audit_retention',
  'ai_revocation',
  'runs_retention',
  'dumps_retention',
  'image_cleanup',
] as const;

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function systemTaskName(task: Pick<SystemTask, 'key'>, t: Translate): string {
  return (KNOWN_SYSTEM_TASKS as readonly string[]).includes(task.key) ? t(`names.${task.key}`) : task.key;
}

export function isTaskPaused(task: Pick<SystemTask, 'state'>): boolean {
  return task.state === 'paused';
}

export type SystemTaskToggle = 'pause' | 'resume';

/** A paused task offers resume; anything else offers pause. */
export function toggleFor(task: Pick<SystemTask, 'state'>): SystemTaskToggle {
  return isTaskPaused(task) ? 'resume' : 'pause';
}

export interface SystemTaskActions {
  pauseSystemTaskAction: (key: string) => Promise<InternalApiResult<{ ok: true }>>;
  resumeSystemTaskAction: (key: string) => Promise<InternalApiResult<{ ok: true }>>;
  runSystemTaskNowAction: (key: string) => Promise<InternalApiResult<{ ok: true }>>;
}

export type SystemTaskCommand = SystemTaskToggle | 'runNow';

export type SystemTaskOutcome =
  | { kind: 'ok'; command: SystemTaskCommand; key: string }
  | { kind: 'error'; command: SystemTaskCommand; key: string; message: string };

/** Calls the core for one command and returns what the screen shows, never throwing. */
export async function runSystemTaskCommand(
  command: SystemTaskCommand,
  key: string,
  actions: SystemTaskActions,
): Promise<SystemTaskOutcome> {
  const call =
    command === 'pause'
      ? actions.pauseSystemTaskAction
      : command === 'resume'
        ? actions.resumeSystemTaskAction
        : actions.runSystemTaskNowAction;
  try {
    const result = await call(key);
    return result.ok
      ? { kind: 'ok', command, key }
      : { kind: 'error', command, key, message: result.errorMessage };
  } catch (cause) {
    return { kind: 'error', command, key, message: cause instanceof Error ? cause.message : String(cause) };
  }
}

export interface ToggleConfirmCopy {
  title: string;
  consequence: string;
  confirmLabel: string;
  destructive: boolean;
}

/** The modal text for pausing or resuming one task; pausing is the destructive one. */
export function toggleConfirmCopy(task: SystemTask, t: Translate): ToggleConfirmCopy {
  const name = systemTaskName(task, t);
  if (toggleFor(task) === 'resume') {
    return {
      title: t('confirm.resume.title', { name }),
      consequence: t('confirm.resume.consequence'),
      confirmLabel: t('confirm.resume.confirm'),
      destructive: false,
    };
  }
  const extra = task.key === 'cert_retry' ? ` ${t('confirm.pause.certRetry')}` : '';
  return {
    title: t('confirm.pause.title', { name }),
    consequence: `${t('confirm.pause.consequence')}${extra}`,
    confirmLabel: t('confirm.pause.confirm'),
    destructive: true,
  };
}

interface FormatProps {
  locale: FormatLocale;
  timeZone?: string;
}

export interface SystemTaskRowProps extends FormatProps {
  task: SystemTask;
  busy?: boolean;
  onToggle: (task: SystemTask) => void;
  onRunNow: (task: SystemTask) => void;
}

export function SystemTaskRow({ task, locale, timeZone, busy = false, onToggle, onRunNow }: SystemTaskRowProps) {
  const t = useTranslations('background.systemTasks') as Translate;
  const paused = isTaskPaused(task);
  const name = systemTaskName(task, t);

  return (
    <li
      className="grid gap-2 border-t border-border py-3 first:border-t-0 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto] md:items-center"
      data-testid="system-task"
      data-key={task.key}
      data-state={task.state}
    >
      <span className="flex min-w-0 flex-col">
        <b className="text-sm font-semibold text-fg">{name}</b>
        <span className="font-mono text-xs text-muted">
          {task.cron} · {task.timezone}
        </span>
      </span>
      <span className="text-sm text-secondary" data-field="when">
        {describeCron(task.cron, locale)}
        {task.timezone === 'UTC' ? ' (UTC)' : ''}
      </span>
      <span className="font-mono text-sm text-fg" data-field="next">
        {paused || task.nextRunAt === null
          ? t('state.paused')
          : formatClock(task.nextRunAt, { locale, timeZone })}
      </span>
      <span className="flex flex-col gap-1 text-sm" data-field="last">
        <span>
          <span
            className={
              paused
                ? 'rounded-sm border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs text-warning'
                : 'rounded-sm border border-success/30 bg-success/10 px-2 py-0.5 text-xs text-success'
            }
          >
            {paused ? t('state.paused') : t('state.active')}
          </span>
        </span>
        <span className="font-mono text-xs text-muted">
          {task.lastRun
            ? t('lastRun', { status: task.lastRun.status, time: formatClock(task.lastRun.at, { locale, timeZone }) })
            : t('neverRan')}
        </span>
      </span>
      <span className="flex gap-2 md:justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-act="run-task"
          data-key={task.key}
          disabled={paused || busy}
          aria-disabled={paused || busy ? 'true' : undefined}
          onClick={() => onRunNow(task)}
        >
          <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t('runNow')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-act="toggle-task"
          data-key={task.key}
          disabled={busy}
          onClick={() => onToggle(task)}
        >
          {paused ? null : <Pause className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
          {paused ? t('resume') : t('pause')}
        </Button>
      </span>
    </li>
  );
}

export function SystemTaskMessage({ outcome, name }: { outcome: SystemTaskOutcome; name: string }) {
  const t = useTranslations('background.systemTasks') as Translate;
  if (outcome.kind === 'error') {
    return (
      <p role="alert" className="text-sm text-danger" data-testid="system-task-result" data-outcome="error">
        {t('failed', { name, message: outcome.message })}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm text-secondary" data-testid="system-task-result" data-outcome="ok">
      {t(`done.${outcome.command}`, { name })}
    </p>
  );
}

export interface SystemTasksListProps {
  initialTasks?: SystemTask[];
  initialError?: string;
  timeZone?: string;
}

const ACTIONS: SystemTaskActions = { pauseSystemTaskAction, resumeSystemTaskAction, runSystemTaskNowAction };

/** The live list: re-reads every 10 s and right after each command. */
export function SystemTasksList({ initialTasks, initialError, timeZone }: SystemTasksListProps) {
  const t = useTranslations('background.systemTasks') as Translate;
  const locale = (useLocale() === 'en' ? 'en' : 'pt-BR') satisfies FormatLocale;
  const tasks = useBackgroundPoll(listSystemTasksAction, { initialData: initialTasks });
  const [confirming, setConfirming] = useState<SystemTask | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ value: SystemTaskOutcome; name: string } | null>(null);
  const error = tasks.error ?? (tasks.data ? undefined : initialError);

  async function run(command: SystemTaskCommand, task: SystemTask) {
    setBusyKey(task.key);
    const result = await runSystemTaskCommand(command, task.key, ACTIONS);
    setOutcome({ value: result, name: systemTaskName(task, t) });
    setBusyKey(null);
    await tasks.refresh();
  }

  const copy = confirming ? toggleConfirmCopy(confirming, t) : null;

  return (
    <section className="rounded-md border border-border bg-card p-4" aria-label={t('title')} data-testid="system-tasks">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-label">{t('title')}</p>
        <span className="text-xs text-muted">{t('subtitle')}</span>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {t('loadError', { message: error })}
        </p>
      ) : null}
      {outcome ? (
        <div className="mt-3">
          <SystemTaskMessage outcome={outcome.value} name={outcome.name} />
        </div>
      ) : null}
      {tasks.data && tasks.data.length === 0 ? <p className="mt-3 text-sm text-muted">{t('empty')}</p> : null}
      {tasks.data && tasks.data.length > 0 ? (
        <ul className="mt-2">
          {tasks.data.map((task) => (
            <SystemTaskRow
              key={task.key}
              task={task}
              locale={locale}
              timeZone={timeZone}
              busy={busyKey === task.key}
              onToggle={(value) => setConfirming(value)}
              onRunNow={(value) => void run('runNow', value)}
            />
          ))}
        </ul>
      ) : null}
      <BackgroundConfirmDialog
        open={confirming !== null}
        title={copy?.title ?? ''}
        consequence={copy?.consequence ?? ''}
        confirmLabel={copy?.confirmLabel ?? ''}
        destructive={copy?.destructive ?? false}
        pending={confirming !== null && busyKey === confirming.key}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const task = confirming;
          if (!task) return;
          void run(toggleFor(task), task).finally(() => setConfirming(null));
        }}
      />
    </section>
  );
}
