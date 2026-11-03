import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 2 (CAP-pv-attention, AC-pv-21) — "Needs you" against
// IF-pv-06: each kind of item with the action that resolves it (final failure
// → Retry and View output, crash-looping worker → Restart, Keep stopped and
// View logs, HTTP-only domain → View task), one item per cause, failures
// first, and an empty block that says nothing needs the owner. Which items
// exist is the core's call; the subject here is what the panel does with
// them.
//
// play-vivo Phase 4 (CAP-pv-app-workers, AC-pv-21, AC-pv-39) — a worker
// stopped by a crash loop is decided in the block when the screen brings no
// handler: Restart goes through the modal that warns the Play stops it again,
// Keep stopped reaches the core at once, View logs opens the worker's lines.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const bundles = {
  'pt-BR': JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>,
  en: JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'en.json'), 'utf8')) as Record<string, unknown>,
};

function lookup(bundle: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, part) => {
    if (typeof value !== 'object' || value === null) return undefined;
    return (value as Record<string, unknown>)[part];
  }, bundle);
}

function translator(namespace: string) {
  return (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = lookup(bundles['pt-BR'], path);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return Object.entries(values ?? {}).reduce<string>(
      (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
      message,
    );
  };
}

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace: string) => translator(namespace),
}));

const workerActions = vi.hoisted(() => ({
  startAppWorkerAction: vi.fn(),
  keepAppWorkerStoppedAction: vi.fn(),
  getAppWorkerLogsAction: vi.fn(),
  listAppWorkersAction: vi.fn(),
  restartAppWorkerAction: vi.fn(),
  stopAppWorkerAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => workerActions);

import { confirmDialogActions } from '../../components/features/background/BackgroundConfirmDialog.js';
import { workerConfirmCopy } from '../../components/features/background/AppWorkersTab.js';
import {
  ATTENTION_ACTIONS,
  AttentionBlock,
  attentionActions,
  attentionHref,
  attentionKey,
  decidesWorkerHere,
  runWorkerDecision,
  sortAttention,
} from '../../components/features/background/AttentionBlock.js';
import type { AttentionItem } from '../../lib/background-actions.js';

const failed: AttentionItem = {
  kind: 'run_failed',
  target: 'processar-outbox',
  actions: ['retry', 'view_output'],
  runId: '41',
  appSlug: 'business-kit',
};
const worker: AttentionItem = {
  kind: 'worker_crash_loop',
  target: 'whatsapp-qr',
  actions: ['restart', 'keep_stopped', 'view_logs'],
  appSlug: 'atendimento',
};
const domain: AttentionItem = {
  kind: 'domain_http_only',
  target: 'loja.example.com',
  actions: ['view_task'],
};

const noop = () => undefined;

type Node = { type?: unknown; props?: Record<string, any> } | Node[] | string | number | null | undefined | boolean;

/** Walks a rendered element tree, expanding plain function components, to the element with that `data-act`. */
function findByAct(node: Node, act: string): { props: Record<string, any> } | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByAct(child, act);
      if (found) return found;
    }
    return null;
  }
  if (!node || typeof node !== 'object') return null;
  const element = node as { type?: unknown; props?: Record<string, any> };
  if (element.props?.['data-act'] === act) return element as { props: Record<string, any> };
  if (typeof element.type === 'function') {
    return findByAct((element.type as (props: unknown) => Node)(element.props), act);
  }
  return findByAct(element.props?.children as Node, act);
}

function render(items: AttentionItem[], handlers = {}) {
  return renderToStaticMarkup(createElement(AttentionBlock, { items, handlers }));
}

describe('each kind carries the action that resolves it (AC-pv-21)', () => {
  it('a final failure offers Retry and View output', () => {
    const html = render([failed], { retry: noop, view_output: noop });
    expect(html).toContain('processar-outbox falhou até o fim');
    expect(html).toContain('business-kit · agenda do app');
    expect(html).toMatch(/data-act="att-retry"[^>]*>Retentar</);
    expect(html).toMatch(/data-act="att-view_output"[^>]*>Ver saída</);
  });

  it('a crash-looping worker offers Restart, Keep stopped and View logs', () => {
    const html = render([worker], { restart: noop, keep_stopped: noop });
    expect(html).toContain('whatsapp-qr parou: reinícios em sequência');
    expect(html).toMatch(/data-act="att-restart"[^>]*>Religar</);
    expect(html).toMatch(/data-act="att-keep_stopped"[^>]*>Manter parado</);
    // "View logs" has no handler on this screen: it leads to the app's Workers tab.
    expect(html).toMatch(/<a data-act="att-view_logs"[^>]*href="\/apps\/atendimento\/workers">Ver logs</);
  });

  it('an HTTP-only domain offers View task, leading to the system tasks', () => {
    const html = render([domain]);
    expect(html).toContain('loja.example.com segue só em HTTP');
    expect(html).toMatch(/<a data-act="att-view_task"[^>]*href="\/heartbeat">Ver tarefa</);
  });

  it('dispatches a button action with its item', () => {
    const retry = vi.fn();
    const viewOutput = vi.fn();
    const tree = AttentionBlock({ items: [failed], handlers: { retry, view_output: viewOutput } });
    findByAct(tree, 'att-retry')?.props.onClick();
    findByAct(tree, 'att-view_output')?.props.onClick();
    expect(retry).toHaveBeenCalledWith(failed);
    expect(viewOutput).toHaveBeenCalledWith(failed);
  });

  it('keeps only actions the panel knows and can aim, falling back to the kind defaults', () => {
    expect(attentionActions({ ...failed, actions: ['retry', 'teleport'] })).toEqual(['retry']);
    // A run action needs the run id.
    expect(attentionActions({ ...failed, runId: undefined })).toEqual([]);
    expect(attentionActions({ ...worker, actions: [] })).toEqual(['restart', 'keep_stopped', 'view_logs']);
    expect(attentionActions({ ...domain, actions: ['unknown'] })).toEqual(['view_task']);
    expect(attentionHref(worker, 'restart')).toBe('/apps/atendimento/workers');
    expect(attentionHref(failed, 'retry')).toBeNull();
  });

  it('labels every action in both bundles', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const action of ATTENTION_ACTIONS) {
        expect(lookup(bundles[locale], `background.attention.actions.${action}`), `${locale} ${action}`).toBeTruthy();
      }
      expect(lookup(bundles[locale], 'background.attention.empty')).toBeTruthy();
    }
  });
});

describe('order, identity and the empty block (AC-pv-21)', () => {
  it('lists failures first, then decisions, then warnings, keeping the core order inside a kind', () => {
    const second = { ...failed, target: 'gerar-relatorio', runId: '42' };
    expect(sortAttention([domain, worker, failed, second]).map(attentionKey)).toEqual([
      'run_failed:processar-outbox',
      'run_failed:gerar-relatorio',
      'worker_crash_loop:whatsapp-qr',
      'domain_http_only:loja.example.com',
    ]);

    const html = render([domain, worker, failed]);
    const order = ['data-att="run_failed:', 'data-att="worker_crash_loop:', 'data-att="domain_http_only:'].map((m) =>
      html.indexOf(m),
    );
    expect(order.every((at, i) => at > -1 && (i === 0 || at > order[i - 1]!))).toBe(true);
  });

  it('one row per cause: a schedule that fails again stays a single item', () => {
    const html = render([failed]);
    expect(html.match(/data-att="/g)).toHaveLength(1);
    expect(html).toContain('data-testid="attention-count">1 <span');
    expect(html).toContain('>item<');
  });

  it('says nothing needs the owner when the list is empty', () => {
    const html = render([]);
    expect(html).toContain('data-state="attention-empty"');
    expect(html).toContain('Nada precisa de você agora.');
    expect(html).toContain('data-testid="attention-count">0 <span');
    expect(html).not.toContain('<ul');
  });

  it('holds the buttons of the item whose action is in flight', () => {
    const html = renderToStaticMarkup(
      createElement(AttentionBlock, {
        items: [failed],
        handlers: { retry: noop },
        pendingKey: attentionKey(failed),
        notice: { tone: 'error', text: 'O core recusou: x' },
      }),
    );
    expect(html).toMatch(/data-act="att-retry"[^>]*disabled=""/);
    expect(html).toContain('role="alert"');
  });
});

describe('a crash-looping worker decided in the block (AC-pv-21, AC-pv-39)', () => {
  const tWorkers = translator('background.workers');

  it('without worker handlers the block offers Restart, Keep stopped and View logs as its own buttons', () => {
    expect(decidesWorkerHere(worker, {})).toBe(true);
    expect(decidesWorkerHere(worker, { restart: noop })).toBe(false);
    expect(decidesWorkerHere({ ...worker, appSlug: undefined }, {})).toBe(false);
    const html = render([worker]);
    expect(html).toMatch(/<button[^>]*data-act="att-restart"[^>]*>Religar</);
    expect(html).toMatch(/<button[^>]*data-act="att-keep_stopped"[^>]*>Manter parado</);
    expect(html).toMatch(/<button[^>]*data-act="att-view_logs"[^>]*>Ver logs</);
    expect(html).not.toContain('href="/apps/atendimento');
  });

  it('the Restart modal names the worker and warns the Play stops it again on a new crash loop', () => {
    const copy = workerConfirmCopy({ name: 'whatsapp-qr' }, 'start', tWorkers);
    expect(copy.title).toBe('Religar whatsapp-qr?');
    expect(copy.consequence).toContain('5 vezes em 60 s');
    expect(copy.consequence).toContain('para o worker outra vez');
    expect(copy.confirmLabel).toBe('Religar worker');
    expect(copy.destructive).toBe(false);
  });

  it('cancelling the Restart modal never reaches the core; confirming starts the worker once', async () => {
    workerActions.startAppWorkerAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    let sent: Promise<unknown> | null = null;
    let cancelled = 0;
    const dialog = confirmDialogActions(
      {
        onCancel: () => {
          cancelled += 1;
        },
        onConfirm: () => {
          sent = runWorkerDecision('restart', worker, workerActions);
        },
      },
      { armed: true, pending: false },
    );
    dialog.cancel();
    expect(cancelled).toBe(1);
    expect(sent).toBeNull();
    expect(workerActions.startAppWorkerAction).not.toHaveBeenCalled();

    dialog.confirm();
    await expect(sent).resolves.toEqual({ kind: 'ok', decision: 'restart', name: 'whatsapp-qr' });
    expect(workerActions.startAppWorkerAction).toHaveBeenCalledTimes(1);
    expect(workerActions.startAppWorkerAction).toHaveBeenCalledWith('atendimento', 'whatsapp-qr');
  });

  it('Keep stopped records the choice for that app and worker (BR-pv-16)', async () => {
    workerActions.keepAppWorkerStoppedAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    await expect(runWorkerDecision('keep_stopped', worker, workerActions)).resolves.toMatchObject({ kind: 'ok' });
    expect(workerActions.keepAppWorkerStoppedAction).toHaveBeenCalledWith('atendimento', 'whatsapp-qr');
    expect(lookup(bundles['pt-BR'], 'background.attention.workerDecided.keep_stopped')).toContain('fica parado');
  });

  it('a core refusal becomes an error outcome instead of throwing', async () => {
    workerActions.startAppWorkerAction.mockReset().mockResolvedValue({ ok: false, errorMessage: 'CONFLICT' });
    await expect(runWorkerDecision('restart', worker, workerActions)).resolves.toMatchObject({
      kind: 'error',
      message: 'CONFLICT',
    });
    workerActions.keepAppWorkerStoppedAction.mockReset().mockRejectedValue(new Error('core offline'));
    await expect(runWorkerDecision('keep_stopped', worker, workerActions)).resolves.toMatchObject({
      kind: 'error',
      message: 'core offline',
    });
  });

  it('labels the decisions in both bundles', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const decision of ['restart', 'keep_stopped']) {
        expect(lookup(bundles[locale], `background.attention.workerDecided.${decision}`), `${locale} ${decision}`).toBeTruthy();
      }
    }
  });
});
