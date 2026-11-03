'use client';

import { useCallback, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Pause, Play, RotateCcw, Trash2 } from 'lucide-react';

import {
  discardAppQueueItemAction,
  listAppQueuesAction,
  pauseAppQueueAction,
  purgeAppQueueAction,
  reprocessAppQueueDeadAction,
  resumeAppQueueAction,
  type AppQueue,
  type QueueDeadItem,
} from '../../../lib/background-actions.js';
import { DEFAULT_TIMEZONE, formatClock, type FormatLocale } from '../../../lib/background-format.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { BackgroundConfirmDialog } from './BackgroundConfirmDialog.js';
import { BackgroundState } from './BackgroundStates.js';
import { useBackgroundPoll } from './useBackgroundPoll.js';

// play-vivo Phase 5 (CAP-pv-app-queues) — the Queues tab of an app
// (IF-pv-12). One row per declared queue, keyed by its name, with consumer,
// waiting items and state, and under it the definitive failures with time,
// item and error (AC-pv-34). Pause and resume, discard and purge go through
// the design-system modal; purge is the destructive one; "Reprocess failures"
// sends the dead items back without a modal (AC-pv-35, RULE-pv-05). No
// declared queue shows the empty state (AC-pv-36). There is no create and no
// delete: declared queues come and go with the manifest.

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type QueueCommand = 'pause' | 'resume' | 'reprocess' | 'discard' | 'purge';

/** The commands that ask first; "reprocess" only puts items back. */
export const CONFIRMED_QUEUE_COMMANDS: ReadonlySet<QueueCommand> = new Set(['pause', 'resume', 'discard', 'purge']);

export function isQueuePaused(queue: Pick<AppQueue, 'state'>): boolean {
  return queue.state === 'paused';
}

/** Pause what consumes, resume what is paused. */
export function queueToggleCommand(queue: Pick<AppQueue, 'state'>): 'pause' | 'resume' {
  return isQueuePaused(queue) ? 'resume' : 'pause';
}

export interface ParsedConsumer {
  kind: 'route' | 'worker' | 'other';
  target: string;
}

/** `route:/api/jobs/x` or `worker:jobs`, as declared in the manifest. */
export function parseQueueConsumer(consumer: string): ParsedConsumer {
  const match = /^(route|worker):(.*)$/.exec(consumer.trim());
  if (!match) return { kind: 'other', target: consumer };
  return { kind: match[1] as 'route' | 'worker', target: match[2]!.trim() };
}

export interface AppQueueActions {
  pauseAppQueueAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
  resumeAppQueueAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
  reprocessAppQueueDeadAction: (slug: string, name: string) => Promise<InternalApiResult<unknown>>;
  discardAppQueueItemAction: (slug: string, name: string, itemId: string) => Promise<InternalApiResult<{ ok: true }>>;
  purgeAppQueueAction: (slug: string, name: string) => Promise<InternalApiResult<{ deleted: number }>>;
}

export interface QueueRequest {
  command: QueueCommand;
  queue: AppQueue;
  item?: QueueDeadItem;
}

export type QueueOutcome =
  | { kind: 'ok'; command: QueueCommand; name: string; deleted?: number }
  | { kind: 'error'; command: QueueCommand; name: string; message: string };

/**
 * Calls the core for one command on one queue and returns what the screen
 * shows, never throwing. A command that cannot apply (discard without an
 * item, purge of an empty queue, reprocess without failures) never reaches
 * the core.
 */
export async function runQueueCommand(
  request: QueueRequest,
  slug: string,
  actions: AppQueueActions,
): Promise<QueueOutcome> {
  const { command, queue, item } = request;
  const name = queue.name;
  const refuse = (message: string): QueueOutcome => ({ kind: 'error', command, name, message });
  if (command === 'discard' && !item) return refuse('no item');
  if (command === 'purge' && queue.waiting <= 0) return refuse('nothing waiting');
  if (command === 'reprocess' && queue.dead.length === 0) return refuse('no failures');
  try {
    if (command === 'purge') {
      const result = await actions.purgeAppQueueAction(slug, name);
      return result.ok
        ? { kind: 'ok', command, name, deleted: result.data.deleted }
        : refuse(result.errorMessage);
    }
    const result =
      command === 'pause'
        ? await actions.pauseAppQueueAction(slug, name)
        : command === 'resume'
          ? await actions.resumeAppQueueAction(slug, name)
          : command === 'reprocess'
            ? await actions.reprocessAppQueueDeadAction(slug, name)
            : await actions.discardAppQueueItemAction(slug, name, item!.id);
    return result.ok ? { kind: 'ok', command, name } : refuse(result.errorMessage);
  } catch (cause) {
    return refuse(cause instanceof Error ? cause.message : String(cause));
  }
}

export interface QueueConfirmCopy {
  title: string;
  consequence: string;
  confirmLabel: string;
  destructive: boolean;
}

/**
 * The modal names the queue (and the item, on discard). Pausing, discarding
 * and purging are destructive in tone; resuming is not.
 */
export function queueConfirmCopy(request: QueueRequest, t: Translate): QueueConfirmCopy {
  const { command, queue, item } = request;
  const values = { name: queue.name, count: queue.waiting, item: item?.payloadPreview ?? '' };
  return {
    title: t(`confirm.${command}.title`, values),
    consequence: t(`confirm.${command}.consequence`, values),
    confirmLabel: t(`confirm.${command}.confirm`),
    destructive: command !== 'resume',
  };
}

/** The failure time as the owner reads it: HH:mm today, day and time before. */
export function formatDeadAt(at: string, locale: FormatLocale = 'pt-BR', now: Date = new Date()): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  const calendarDay = (value: Date) => new Intl.DateTimeFormat(locale, {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
  const time = formatClock(date, { locale });
  if (calendarDay(date) === calendarDay(now)) return time;
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: DEFAULT_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
  }).format(date);
  return `${day} ${time}`;
}

const STATE_TONE: Record<string, string> = {
  active: 'border-success/30 bg-success/10 text-success',
  paused: 'border-border bg-card text-secondary',
  worker_down: 'border-warning/30 bg-warning/10 text-warning',
};
const KNOWN_STATES = new Set(Object.keys(STATE_TONE));

export interface AppQueueRowProps {
  queue: AppQueue;
  locale: FormatLocale;
  busy?: boolean;
  now?: Date;
  onCommand: (request: QueueRequest) => void;
}

export function AppQueueRow({ queue, locale, busy = false, now, onCommand }: AppQueueRowProps) {
  const t = useTranslations('background.queues') as Translate;
  const toggle = queueToggleCommand(queue);
  const consumer = parseQueueConsumer(queue.consumer);
  const known = KNOWN_STATES.has(queue.state);
  const hasDead = queue.dead.length > 0;
  const hasWaiting = queue.waiting > 0;

  return (
    <li
      className="border-t border-border py-3 first:border-t-0"
      data-testid="app-queue"
      data-id={queue.name}
      data-name={queue.name}
      data-state={queue.state}
    >
      <div className="grid gap-2 md:grid-cols-[minmax(0,1.3fr)_92px_96px_auto] md:items-center">
        <span className="flex min-w-0 flex-col">
          <b className="text-sm font-semibold text-fg">{queue.name}</b>
          <span className="truncate font-mono text-xs text-muted" data-field="consumer">
            {t(`consumer.${consumer.kind}`, { target: consumer.target })}
          </span>
        </span>
        <span className="font-mono text-sm text-fg" data-field="waiting">
          <span className="text-xs text-muted md:hidden">{t('columns.waiting')}: </span>
          {t('waiting', { count: queue.waiting })}
        </span>
        <span data-field="state">
          <span className={`rounded-sm border px-2 py-0.5 text-xs ${STATE_TONE[queue.state] ?? STATE_TONE.paused}`}>
            {known ? t(`state.${queue.state}`) : queue.state}
          </span>
        </span>
        <span className="flex flex-wrap gap-2 md:justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-act={`${toggle}-queue`}
            data-id={queue.name}
            disabled={busy}
            onClick={() => onCommand({ command: toggle, queue })}
          >
            {toggle === 'pause' ? (
              <Pause className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t(toggle)}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-act="reprocess-queue"
            data-id={queue.name}
            disabled={!hasDead || busy}
            aria-disabled={!hasDead || busy ? 'true' : undefined}
            onClick={() => onCommand({ command: 'reprocess', queue })}
          >
            <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            {t('reprocess')}
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            data-act="purge-queue"
            data-id={queue.name}
            disabled={!hasWaiting || busy}
            aria-disabled={!hasWaiting || busy ? 'true' : undefined}
            onClick={() => onCommand({ command: 'purge', queue })}
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            {t('purge')}
          </Button>
        </span>
      </div>
      {hasDead ? (
        <div className="mt-2 rounded-sm border border-border bg-bg p-2" data-testid="queue-dead">
          <p className="text-xs font-semibold text-secondary">
            {queue.dead.length === 1 ? t('deadTitleOne') : t('deadTitle', { count: queue.dead.length })}
          </p>
          <ul className="mt-1">
            {queue.dead.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm"
                data-testid="queue-dead-item"
                data-id={item.id}
              >
                <span className="min-w-0 break-words text-fg">
                  {t('deadLine', {
                    at: formatDeadAt(item.at, locale, now),
                    item: item.payloadPreview,
                    error: item.error,
                  })}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-act="discard-dead"
                  data-queue={queue.name}
                  data-id={item.id}
                  disabled={busy}
                  onClick={() => onCommand({ command: 'discard', queue, item })}
                >
                  {t('discard')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

/** AC-pv-36: no declared queues — say what a queue is and that this app has none. */
export function AppQueuesEmpty({ appName }: { appName: string }) {
  const t = useTranslations('background.queues') as Translate;
  return (
    <section className="rounded-md border border-border bg-card p-4" data-testid="app-queues-empty" data-state="empty">
      <h2 className="text-base font-semibold text-fg">{t('empty.title')}</h2>
      <p className="mt-1 text-sm text-secondary">{t('empty.hint', { app: appName })}</p>
    </section>
  );
}

export function QueueMessage({ outcome }: { outcome: QueueOutcome }) {
  const t = useTranslations('background.queues') as Translate;
  if (outcome.kind === 'error') {
    return (
      <p role="alert" className="text-sm text-danger" data-testid="queue-result" data-outcome="error">
        {t('failed', { name: outcome.name, message: outcome.message })}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm text-secondary" data-testid="queue-result" data-outcome="ok">
      {t(`done.${outcome.command}`, { name: outcome.name, count: outcome.deleted ?? 0 })}
    </p>
  );
}

export interface AppQueuesTabProps {
  slug: string;
  appName: string;
  initialQueues?: AppQueue[];
  initialError?: string;
}

/** Read when a command runs, so a screen that never commands never touches them. */
function queueActions(): AppQueueActions {
  return {
    pauseAppQueueAction,
    resumeAppQueueAction,
    reprocessAppQueueDeadAction,
    discardAppQueueItemAction,
    purgeAppQueueAction,
  };
}

/** The live tab: re-reads every 10 s and right after each command. */
export function AppQueuesTab({ slug, appName, initialQueues, initialError }: AppQueuesTabProps) {
  const t = useTranslations('background.queues') as Translate;
  const locale = (useLocale() === 'en' ? 'en' : 'pt-BR') satisfies FormatLocale;
  const listAction = useCallback(() => listAppQueuesAction(slug), [slug]);
  const queues = useBackgroundPoll(listAction, { initialData: initialQueues });
  const [confirming, setConfirming] = useState<QueueRequest | null>(null);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<QueueOutcome | null>(null);
  const error = queues.error ?? (queues.data ? undefined : initialError);
  const rows = queues.data;
  const copy = confirming ? queueConfirmCopy(confirming, t) : null;

  async function run(request: QueueRequest) {
    setBusyName(request.queue.name);
    const result = await runQueueCommand(request, slug, queueActions());
    setOutcome(result);
    setBusyName(null);
    await queues.refresh();
  }

  function onCommand(request: QueueRequest) {
    if (CONFIRMED_QUEUE_COMMANDS.has(request.command)) setConfirming(request);
    else void run(request);
  }

  return (
    <div className="flex flex-col gap-4" data-testid="app-queues">
      {!rows ? (
        error ? (
          <BackgroundState kind="error" detail={t('loadError', { message: error })} onRetry={() => void queues.refresh()} />
        ) : (
          <BackgroundState kind="loading" />
        )
      ) : null}
      {rows && error ? (
        <p role="alert" className="text-sm text-danger">
          {t('loadError', { message: error })}
        </p>
      ) : null}
      {outcome ? <QueueMessage outcome={outcome} /> : null}
      {rows && rows.length === 0 ? <AppQueuesEmpty appName={appName} /> : null}
      {rows && rows.length > 0 ? (
        <section className="rounded-md border border-border bg-card p-4" aria-label={t('title')}>
          <div
            className="hidden text-xs font-semibold uppercase tracking-wide text-label md:grid md:grid-cols-[minmax(0,1.3fr)_92px_96px_auto]"
            aria-hidden="true"
          >
            <span>{t('columns.queue')}</span>
            <span>{t('columns.waiting')}</span>
            <span>{t('columns.state')}</span>
            <span />
          </div>
          <ul className="mt-2">
            {rows.map((queue) => (
              <AppQueueRow
                key={queue.name}
                queue={queue}
                locale={locale}
                busy={busyName === queue.name}
                onCommand={onCommand}
              />
            ))}
          </ul>
          {rows.some((queue) => queue.state === 'worker_down') ? (
            <p role="note" className="mt-3 rounded-sm border border-warning/30 bg-warning/10 p-2 text-sm text-warning" data-testid="worker-down-note">
              {t('workerDownNote')}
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
        pending={confirming !== null && busyName === confirming.queue.name}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const target = confirming;
          if (!target) return;
          void run(target).finally(() => setConfirming(null));
        }}
      />
    </div>
  );
}
