'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import {
  keepAppWorkerStoppedAction,
  startAppWorkerAction,
  type AttentionItem,
  type AttentionKind,
} from '../../../lib/background-actions.js';
import { cn } from '../../../lib/cn.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { workerConfirmCopy } from './AppWorkersTab.js';
import { BackgroundConfirmDialog } from './BackgroundConfirmDialog.js';
import { WorkerLogsDialog } from './WorkerLogsDialog.js';

// play-vivo Phase 2 (CAP-pv-attention, AC-pv-21) — "Needs you": final
// failures nobody resolved yet, workers stopped by a crash loop and domains
// still HTTP-only. Each item carries the action that resolves it. The core
// decides what is listed (an item leaves when its cause goes away or the
// owner chooses "Keep stopped", BR-pv-16; a schedule that fails again reopens
// a single item), so this block only orders, labels and dispatches.
//
// play-vivo Phase 4 (CAP-pv-app-workers) — a worker stopped by a crash loop
// is decided right here when the screen brings no handler for it: "Restart"
// starts it again after a modal that warns the Play stops it once more if it
// falls 5 times in 60 s, "Keep stopped" records the choice so the item leaves
// (BR-pv-16), and "View logs" opens the worker's last lines.

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** The actions the panel knows how to perform, in the core's vocabulary. */
export const ATTENTION_ACTIONS = ['retry', 'view_output', 'view_task', 'restart', 'keep_stopped', 'view_logs'] as const;
export type AttentionAction = (typeof ATTENTION_ACTIONS)[number];

/** Failures first, then decisions, then warnings — the prototype's order. */
const KIND_ORDER: Record<AttentionKind, number> = {
  run_failed: 0,
  worker_crash_loop: 1,
  domain_http_only: 2,
};

/** What each kind offers when the core sends no action the panel knows. */
export const DEFAULT_ATTENTION_ACTIONS: Record<AttentionKind, readonly AttentionAction[]> = {
  run_failed: ['retry', 'view_output'],
  worker_crash_loop: ['restart', 'keep_stopped', 'view_logs'],
  domain_http_only: ['view_task'],
};

const KNOWN_ACTIONS = new Set<string>(ATTENTION_ACTIONS);
const RUN_ACTIONS = new Set<AttentionAction>(['retry', 'view_output']);
const APP_ACTIONS = new Set<AttentionAction>(['restart', 'keep_stopped', 'view_logs']);

/** One item per cause: a schedule, a worker or a domain. */
export function attentionKey(item: Pick<AttentionItem, 'kind' | 'target'>): string {
  return `${item.kind}:${item.target}`;
}

/** Stable order by kind; within a kind the core's order stays. */
export function sortAttention(items: readonly AttentionItem[]): AttentionItem[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (KIND_ORDER[a.item.kind] ?? 9) - (KIND_ORDER[b.item.kind] ?? 9) || a.index - b.index)
    .map(({ item }) => item);
}

/**
 * The actions an item shows: the ones the core sent that the panel knows and
 * can aim (a run action needs the run id, an app action needs the app), or
 * the kind's defaults when none of them qualifies.
 */
export function attentionActions(item: AttentionItem): AttentionAction[] {
  const usable = (action: AttentionAction) =>
    (!RUN_ACTIONS.has(action) || Boolean(item.runId)) && (!APP_ACTIONS.has(action) || Boolean(item.appSlug));
  const sent = [...new Set(item.actions)].filter(
    (action): action is AttentionAction => KNOWN_ACTIONS.has(action) && usable(action as AttentionAction),
  );
  if (sent.length > 0) return sent;
  return (DEFAULT_ATTENTION_ACTIONS[item.kind] ?? []).filter(usable);
}

/**
 * Where an action leads when the screen has no handler for it: the system
 * tasks live on the Heartbeat screen; the worker controls and logs live on
 * the app's Workers tab.
 */
export function attentionHref(item: AttentionItem, action: AttentionAction): string | null {
  if (action === 'view_task') return '/heartbeat';
  if (APP_ACTIONS.has(action) && item.appSlug) return `/apps/${encodeURIComponent(item.appSlug)}/workers`;
  return null;
}

export type AttentionHandlers = Partial<Record<AttentionAction, (item: AttentionItem) => void>>;

export interface AttentionBlockProps {
  items: readonly AttentionItem[];
  handlers?: AttentionHandlers;
  /** The item whose action is in flight; its buttons wait. */
  pendingKey?: string | null;
  /** The outcome of the last action, announced under the list. */
  notice?: { tone: 'ok' | 'error'; text: string } | null;
  className?: string;
}

export type WorkerDecision = 'restart' | 'keep_stopped';

export interface WorkerDecisionActions {
  startAppWorkerAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
  keepAppWorkerStoppedAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
}

export type WorkerDecisionOutcome =
  | { kind: 'ok'; decision: WorkerDecision; name: string }
  | { kind: 'error'; decision: WorkerDecision; name: string; message: string };

/**
 * Sends the owner's decision about a crash-looping worker to the core and
 * returns what the item shows, never throwing. "Restart" starts it again:
 * the Play had stopped it, so there is nothing running to restart.
 */
export async function runWorkerDecision(
  decision: WorkerDecision,
  item: Pick<AttentionItem, 'target' | 'appSlug'>,
  actions: WorkerDecisionActions,
): Promise<WorkerDecisionOutcome> {
  const name = item.target;
  if (!item.appSlug) return { kind: 'error', decision, name, message: 'missing app' };
  try {
    const result =
      decision === 'restart'
        ? await actions.startAppWorkerAction(item.appSlug, name)
        : await actions.keepAppWorkerStoppedAction(item.appSlug, name);
    return result.ok ? { kind: 'ok', decision, name } : { kind: 'error', decision, name, message: result.errorMessage };
  } catch (cause) {
    return { kind: 'error', decision, name, message: cause instanceof Error ? cause.message : String(cause) };
  }
}

/** Whether the block decides a worker item itself: the screen sent no worker handler. */
export function decidesWorkerHere(item: AttentionItem, handlers: AttentionHandlers): boolean {
  return (
    item.kind === 'worker_crash_loop' &&
    Boolean(item.appSlug) &&
    !handlers.restart &&
    !handlers.keep_stopped &&
    !handlers.view_logs
  );
}

/** Read when a decision is sent, so a screen without worker items never touches them. */
function workerDecisionActions(): WorkerDecisionActions {
  return { startAppWorkerAction, keepAppWorkerStoppedAction };
}

export function WorkerAttentionActions({
  item,
  actions,
  t,
  decide,
}: {
  item: AttentionItem;
  actions: AttentionAction[];
  t: Translate;
  decide?: WorkerDecisionActions;
}) {
  const tWorkers = useTranslations('background.workers') as Translate;
  const [confirming, setConfirming] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<WorkerDecisionOutcome | null>(null);
  const copy = workerConfirmCopy({ name: item.target }, 'start', tWorkers);
  const decided = outcome?.kind === 'ok';

  async function send(decision: WorkerDecision) {
    setPending(true);
    setOutcome(await runWorkerDecision(decision, item, decide ?? workerDecisionActions()));
    setPending(false);
  }

  return (
    <>
      {decided ? null : (
        <div className="flex flex-wrap gap-2">
          {actions.map((action, index) => (
            <Button
              key={action}
              type="button"
              size="sm"
              variant={index > 0 ? 'ghost' : 'default'}
              className="min-h-11 sm:min-h-8"
              data-act={`att-${action}`}
              disabled={pending && action !== 'view_logs'}
              aria-busy={pending && action !== 'view_logs' ? 'true' : undefined}
              onClick={() => {
                if (action === 'restart') setConfirming(true);
                else if (action === 'keep_stopped') void send('keep_stopped');
                else if (action === 'view_logs') setLogsOpen(true);
              }}
            >
              {t(`actions.${action}`)}
            </Button>
          ))}
        </div>
      )}
      {outcome ? (
        <p
          role={outcome.kind === 'error' ? 'alert' : 'status'}
          className={cn('m-0 w-full text-sm', outcome.kind === 'error' ? 'text-danger' : 'text-success')}
          data-testid="worker-decision"
          data-outcome={outcome.kind}
        >
          {outcome.kind === 'error'
            ? t('commandFailed', { message: outcome.message })
            : t(`workerDecided.${outcome.decision}`, { name: outcome.name })}
        </p>
      ) : null}
      <BackgroundConfirmDialog
        open={confirming}
        title={copy.title}
        consequence={copy.consequence}
        confirmLabel={copy.confirmLabel}
        destructive={false}
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          void send('restart').finally(() => setConfirming(false));
        }}
      />
      <WorkerLogsDialog open={logsOpen} slug={item.appSlug ?? ''} name={logsOpen ? item.target : null} onClose={() => setLogsOpen(false)} />
    </>
  );
}

function itemMeta(item: AttentionItem, t: Translate): string {
  if (item.kind === 'run_failed') {
    return item.appSlug ? t('kinds.run_failed.metaApp', { app: item.appSlug }) : t('kinds.run_failed.metaSystem');
  }
  if (item.kind === 'worker_crash_loop') return t('kinds.worker_crash_loop.meta', { app: item.appSlug ?? '—' });
  return t('kinds.domain_http_only.meta');
}

function AttentionRow({
  item,
  handlers,
  pending,
  t,
}: {
  item: AttentionItem;
  handlers: AttentionHandlers;
  pending: boolean;
  t: Translate;
}) {
  const actions = attentionActions(item);
  const workerHere = decidesWorkerHere(item, handlers);

  return (
    <li
      data-att={attentionKey(item)}
      data-kind={item.kind}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 first:border-t-0"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <b className="break-words text-sm font-semibold text-fg">{t(`kinds.${item.kind}.title`, { target: item.target })}</b>
        <span className="break-words font-mono text-xs text-muted">{itemMeta(item, t)}</span>
      </div>
      {workerHere ? (
        <WorkerAttentionActions item={item} actions={actions} t={t} />
      ) : (
        <div className="flex flex-wrap gap-2">
          {actions.map((action, index) => {
            const label = t(`actions.${action}`);
            const variant = index > 0 ? 'ghost' : item.kind === 'domain_http_only' ? 'secondary' : 'default';
            const handler = handlers[action];
            const buttonClass = 'min-h-11 sm:min-h-8';
            if (handler) {
              return (
                <Button
                  key={action}
                  type="button"
                  size="sm"
                  variant={variant}
                  className={buttonClass}
                  data-act={`att-${action}`}
                  disabled={pending}
                  aria-busy={pending ? 'true' : undefined}
                  onClick={() => handler(item)}
                >
                  {label}
                </Button>
              );
            }
            const href = attentionHref(item, action);
            if (!href) return null;
            return (
              <Link
                key={action}
                href={href}
                data-act={`att-${action}`}
                className={cn(
                  'inline-flex items-center justify-center rounded-sm px-3 text-xs font-semibold tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                  buttonClass,
                  variant === 'default'
                    ? 'bg-primary text-primary-fg hover:brightness-90'
                    : variant === 'secondary'
                      ? 'border border-border-strong bg-card text-fg hover:bg-card-hover'
                      : 'text-secondary hover:bg-card hover:text-fg',
                )}
              >
                {label}
              </Link>
            );
          })}
        </div>
      )}
    </li>
  );
}

export function AttentionBlock({ items, handlers = {}, pendingKey = null, notice = null, className }: AttentionBlockProps) {
  const t = useTranslations('background.attention') as Translate;
  const sorted = sortAttention(items);

  return (
    <article
      data-testid="attention-block"
      aria-labelledby="attention-block-title"
      className={cn('flex flex-col gap-2 rounded-md border border-primary/45 bg-primary/5 p-4', className)}
    >
      <p id="attention-block-title" className="m-0 font-mono text-xs uppercase tracking-wider text-primary-ink">
        {t('eyebrow')}
      </p>
      <p className="m-0 text-2xl font-semibold" data-testid="attention-count">
        {sorted.length} <span className="text-sm font-normal text-secondary">{t(sorted.length === 1 ? 'countOne' : 'countOther')}</span>
      </p>
      {sorted.length === 0 ? (
        <p className="m-0 text-sm text-secondary" data-state="attention-empty">
          {t('empty')}
        </p>
      ) : (
        <ul className="m-0 list-none p-0">
          {sorted.map((item) => (
            <AttentionRow
              key={attentionKey(item)}
              item={item}
              handlers={handlers}
              pending={pendingKey === attentionKey(item)}
              t={t}
            />
          ))}
        </ul>
      )}
      {notice ? (
        <p role={notice.tone === 'error' ? 'alert' : 'status'} className={notice.tone === 'error' ? 'm-0 text-sm text-danger' : 'm-0 text-sm text-success'}>
          {notice.text}
        </p>
      ) : null}
    </article>
  );
}
