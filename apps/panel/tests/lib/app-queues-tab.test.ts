import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 5 (CAP-pv-app-queues) — the Queues tab of an app against
// IF-pv-12: rows keyed by name with consumer, waiting items and state, and
// the definitive failures with time, item and error (AC-pv-34). Pause and
// resume, discard and purge go through the design-system modal with confirm
// and cancel; purge is destructive; reprocess sends the failures back
// (AC-pv-35, RULE-pv-05). No declared queue shows the empty state (AC-pv-36);
// loading and read error with retry follow AC-pv-42. Server Actions are
// mocked: the subject is the screen and what it sends to the core.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const readBundle = (file: string) =>
  JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', file), 'utf8')) as Record<string, unknown>;
const messages = readBundle('pt-BR.json');
const enMessages = readBundle('en.json');

function lookup(bundle: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((value, part) => {
    if (typeof value !== 'object' || value === null) return undefined;
    return (value as Record<string, unknown>)[part];
  }, bundle);
}

function translator(namespace: string) {
  return (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = lookup(messages, path);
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

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement('a', { href, ...rest }, children),
}));

const actions = vi.hoisted(() => ({
  listAppQueuesAction: vi.fn(),
  pauseAppQueueAction: vi.fn(),
  resumeAppQueueAction: vi.fn(),
  reprocessAppQueueDeadAction: vi.fn(),
  discardAppQueueItemAction: vi.fn(),
  purgeAppQueueAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => actions);

import {
  BackgroundConfirmDialog,
  confirmDialogActions,
} from '../../components/features/background/BackgroundConfirmDialog.js';
import {
  AppQueueRow,
  AppQueuesEmpty,
  AppQueuesTab,
  CONFIRMED_QUEUE_COMMANDS,
  QueueMessage,
  formatDeadAt,
  parseQueueConsumer,
  queueConfirmCopy,
  queueToggleCommand,
  runQueueCommand,
  type QueueRequest,
} from '../../components/features/background/AppQueuesTab.js';
import type { AppQueue } from '../../lib/background-actions.js';

const t = translator('background.queues');
const NOW = new Date('2026-10-02T18:00:00.000Z');
const TODAY_1436 = '2026-10-02T17:36:00.000Z';

function queue(overrides: Partial<AppQueue> = {}): AppQueue {
  return {
    name: 'outbox',
    consumer: 'route:/api/jobs/process-outbox',
    waiting: 12,
    state: 'active',
    dead: [
      { id: 'd1', at: TODAY_1436, payloadPreview: 'evento pedido.pago #4821', error: 'HTTP 500 do provedor' },
      { id: 'd2', at: TODAY_1436, payloadPreview: 'evento pedido.pago #4822', error: 'HTTP 500 do provedor' },
    ],
    ...overrides,
  };
}

const row = (value: AppQueue, onCommand = vi.fn()) =>
  renderToStaticMarkup(createElement(AppQueueRow, { queue: value, locale: 'pt-BR', now: NOW, onCommand }));

/** The tab's confirm flow without a DOM: only the confirm path reaches the core. */
function openCommand(request: QueueRequest) {
  const calls = { cancelled: 0 };
  let confirmed: Promise<unknown> | null = null;
  const handlers = {
    onCancel: () => {
      calls.cancelled += 1;
    },
    onConfirm: () => {
      confirmed = runQueueCommand(request, 'bg-probe', actions);
    },
  };
  return {
    calls,
    dialog: (state = { armed: true, pending: false }) => confirmDialogActions(handlers, state),
    settled: () => confirmed,
  };
}

describe('AC-pv-34: the columns and the definitive failures', () => {
  it('a row shows name, consumer, waiting and state, keyed by name', () => {
    const html = row(queue());
    expect(html).toContain('data-testid="app-queue"');
    expect(html).toContain('data-name="outbox"');
    expect(html).toContain('consumida pela rota /api/jobs/process-outbox');
    expect(html).toMatch(/data-field="waiting">.*12 itens<\/span>/);
    expect(html).toContain('>consumindo<');
  });

  it('a worker consumer reads as a worker; each state has its label', () => {
    expect(row(queue({ consumer: 'worker:jobs-worker', state: 'paused' }))).toContain('consumida pelo worker jobs-worker');
    expect(row(queue({ state: 'paused' }))).toContain('>pausada<');
    expect(row(queue({ state: 'worker_down' }))).toContain('>worker fora<');
    expect(parseQueueConsumer('route:/x')).toEqual({ kind: 'route', target: '/x' });
    expect(parseQueueConsumer('worker:w')).toEqual({ kind: 'worker', target: 'w' });
    expect(parseQueueConsumer('agenda x')).toEqual({ kind: 'other', target: 'agenda x' });
  });

  it('the definitive failures list time, item and error, each with its own Discard', () => {
    const html = row(queue());
    expect(html).toContain('data-testid="queue-dead"');
    expect(html).toContain('2 falhas definitivas');
    expect(html).toContain('14:36 · evento pedido.pago #4821 · HTTP 500 do provedor');
    expect(html).toMatch(/data-act="discard-dead" data-queue="outbox" data-id="d1"/);
    expect(html).toMatch(/data-act="discard-dead" data-queue="outbox" data-id="d2"/);
    expect(row(queue({ dead: queue().dead.slice(0, 1) }))).toContain('1 falha definitiva');
    expect(row(queue({ dead: [] }))).not.toContain('data-testid="queue-dead"');
  });

  it('a failure from another day shows the day before the time', () => {
    const yesterday = '2026-10-01T12:05:00.000Z';
    expect(formatDeadAt(yesterday, 'pt-BR', NOW)).toBe('01/10 09:05');
    expect(formatDeadAt(TODAY_1436, 'pt-BR', NOW)).toBe('14:36');
    expect(formatDeadAt('not a date')).toBe('not a date');
  });

  it('uses Brasília day boundaries regardless of the host timezone', () => {
    expect(formatDeadAt('2026-10-02T02:30:00.000Z', 'pt-BR', new Date('2026-10-02T03:30:00.000Z'))).toBe(
      '01/10 23:30',
    );
  });

  it('the tab says when a queue is stopped because its worker is down', () => {
    const html = renderToStaticMarkup(
      createElement(AppQueuesTab, {
        slug: 'bg-probe',
        appName: 'bg-probe',
        initialQueues: [queue({ name: 'jobs', consumer: 'worker:jobs-worker', state: 'worker_down' })],
      }),
    );
    expect(html).toContain('data-testid="worker-down-note"');
    expect(html).toContain('Religue o worker');
  });

  it('there is no create and no delete of a queue on the tab', () => {
    const html = renderToStaticMarkup(
      createElement(AppQueuesTab, { slug: 'bg-probe', appName: 'bg-probe', initialQueues: [queue()] }),
    );
    expect(html).toContain('Filas vêm do manifest do app');
    expect(html).not.toMatch(/data-act="(create|delete)-queue"/);
  });
});

describe('AC-pv-35: the actions and their modals', () => {
  it('an active queue offers Pause; a paused one offers Resume', () => {
    expect(row(queue())).toMatch(/data-act="pause-queue"[^>]*>.*Pausar consumo/);
    expect(row(queue({ state: 'paused' }))).toMatch(/data-act="resume-queue"[^>]*>.*Retomar consumo/);
    expect(queueToggleCommand(queue())).toBe('pause');
    expect(queueToggleCommand(queue({ state: 'paused' }))).toBe('resume');
  });

  it('pause, resume, discard and purge ask first; reprocess does not', () => {
    expect([...CONFIRMED_QUEUE_COMMANDS].sort()).toEqual(['discard', 'pause', 'purge', 'resume']);
    expect(CONFIRMED_QUEUE_COMMANDS.has('reprocess')).toBe(false);
  });

  it('Pause names the queue and says items keep entering; confirm calls pause once', async () => {
    actions.pauseAppQueueAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const request: QueueRequest = { command: 'pause', queue: queue() };
    const copy = queueConfirmCopy(request, t);
    expect(copy.title).toBe('Pausar o consumo de outbox?');
    expect(copy.consequence).toContain('continuam entrando na fila');
    expect(copy.confirmLabel).toBe('Pausar consumo');
    const flow = openCommand(request);
    expect(flow.dialog().confirm()).toMatchObject({ allowed: true });
    await expect(flow.settled()).resolves.toEqual({ kind: 'ok', command: 'pause', name: 'outbox' });
    expect(actions.pauseAppQueueAction).toHaveBeenCalledTimes(1);
    expect(actions.pauseAppQueueAction).toHaveBeenCalledWith('bg-probe', 'outbox');
  });

  it('Resume is not destructive and says the waiting items are delivered again', async () => {
    actions.resumeAppQueueAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const request: QueueRequest = { command: 'resume', queue: queue({ state: 'paused' }) };
    const copy = queueConfirmCopy(request, t);
    expect(copy.destructive).toBe(false);
    expect(copy.consequence).toContain('Os 12 itens esperando');
    const flow = openCommand(request);
    flow.dialog().confirm();
    await flow.settled();
    expect(actions.resumeAppQueueAction).toHaveBeenCalledWith('bg-probe', 'outbox');
  });

  it('Purge is the destructive confirmation; confirm deletes the waiting and reports the count', async () => {
    actions.purgeAppQueueAction.mockReset().mockResolvedValue({ ok: true, data: { deleted: 12 } });
    const request: QueueRequest = { command: 'purge', queue: queue() };
    const copy = queueConfirmCopy(request, t);
    expect(copy.title).toBe('Esvaziar outbox?');
    expect(copy.consequence).toContain('Os 12 itens esperando são apagados e não podem ser recuperados');
    expect(copy.confirmLabel).toBe('Esvaziar fila');
    expect(copy.destructive).toBe(true);
    const modal = renderToStaticMarkup(
      createElement(BackgroundConfirmDialog, {
        open: true,
        title: copy.title,
        consequence: copy.consequence,
        confirmLabel: copy.confirmLabel,
        destructive: copy.destructive,
        onCancel: vi.fn(),
        onConfirm: vi.fn(),
      }),
    );
    expect(modal).toContain('data-destructive="true"');
    expect(modal).toContain('data-act="confirm-ok"');
    expect(modal).toContain('data-act="confirm-cancel"');
    const flow = openCommand(request);
    flow.dialog().confirm();
    const outcome = await flow.settled();
    expect(outcome).toEqual({ kind: 'ok', command: 'purge', name: 'outbox', deleted: 12 });
    expect(actions.purgeAppQueueAction).toHaveBeenCalledWith('bg-probe', 'outbox');
    const message = renderToStaticMarkup(createElement(QueueMessage, { outcome: outcome as never }));
    expect(message).toContain('Fila outbox esvaziada: 12 itens apagados.');
  });

  it('cancel on purge closes the modal and never calls the core', () => {
    actions.purgeAppQueueAction.mockReset();
    const flow = openCommand({ command: 'purge', queue: queue() });
    flow.dialog().cancel();
    expect(flow.calls.cancelled).toBe(1);
    expect(flow.settled()).toBeNull();
    expect(actions.purgeAppQueueAction).not.toHaveBeenCalled();
  });

  it('confirm before the modal arms, or while pending, does nothing', () => {
    actions.purgeAppQueueAction.mockReset();
    const flow = openCommand({ command: 'purge', queue: queue() });
    expect(flow.dialog({ armed: false, pending: false }).confirm()).toMatchObject({ allowed: false });
    expect(flow.dialog({ armed: true, pending: true }).confirm()).toMatchObject({ allowed: false });
    expect(flow.settled()).toBeNull();
    expect(actions.purgeAppQueueAction).not.toHaveBeenCalled();
  });

  it('Discard names the item and removes only that one', async () => {
    actions.discardAppQueueItemAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const target = queue().dead[1]!;
    const request: QueueRequest = { command: 'discard', queue: queue(), item: target };
    const copy = queueConfirmCopy(request, t);
    expect(copy.title).toBe('Descartar este item?');
    expect(copy.consequence).toContain('evento pedido.pago #4822 sai da fila outbox para sempre');
    expect(copy.destructive).toBe(true);
    const flow = openCommand(request);
    flow.dialog().confirm();
    await flow.settled();
    expect(actions.discardAppQueueItemAction).toHaveBeenCalledTimes(1);
    expect(actions.discardAppQueueItemAction).toHaveBeenCalledWith('bg-probe', 'outbox', 'd2');
  });

  it('cancel on discard never calls the core', () => {
    actions.discardAppQueueItemAction.mockReset();
    const flow = openCommand({ command: 'discard', queue: queue(), item: queue().dead[0] });
    flow.dialog().cancel();
    expect(actions.discardAppQueueItemAction).not.toHaveBeenCalled();
  });

  it('Reprocess sends the failures back without a modal', async () => {
    actions.reprocessAppQueueDeadAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const onCommand = vi.fn();
    expect(row(queue(), onCommand)).toMatch(/data-act="reprocess-queue" data-id="outbox"(?![^>]*disabled)/);
    await expect(runQueueCommand({ command: 'reprocess', queue: queue() }, 'bg-probe', actions)).resolves.toEqual({
      kind: 'ok',
      command: 'reprocess',
      name: 'outbox',
    });
    expect(actions.reprocessAppQueueDeadAction).toHaveBeenCalledWith('bg-probe', 'outbox');
  });

  it('Reprocess without failures and Purge of an empty queue are disabled and never reach the core', async () => {
    const html = row(queue({ waiting: 0, dead: [] }));
    expect(html).toMatch(/data-act="reprocess-queue" data-id="outbox" disabled=""/);
    expect(html).toMatch(/data-act="purge-queue" data-id="outbox" disabled=""/);
    actions.reprocessAppQueueDeadAction.mockReset();
    actions.purgeAppQueueAction.mockReset();
    const empty = queue({ waiting: 0, dead: [] });
    expect((await runQueueCommand({ command: 'reprocess', queue: empty }, 'bg-probe', actions)).kind).toBe('error');
    expect((await runQueueCommand({ command: 'purge', queue: empty }, 'bg-probe', actions)).kind).toBe('error');
    expect((await runQueueCommand({ command: 'discard', queue: queue() }, 'bg-probe', actions)).kind).toBe('error');
    expect(actions.reprocessAppQueueDeadAction).not.toHaveBeenCalled();
    expect(actions.purgeAppQueueAction).not.toHaveBeenCalled();
  });

  it('a core refusal becomes an error outcome instead of throwing', async () => {
    actions.pauseAppQueueAction.mockReset().mockResolvedValue({ ok: false, errorMessage: 'NOT_FOUND' });
    await expect(runQueueCommand({ command: 'pause', queue: queue() }, 'bg-probe', actions)).resolves.toMatchObject({
      kind: 'error',
      message: 'NOT_FOUND',
    });
    actions.purgeAppQueueAction.mockReset().mockRejectedValue(new Error('core offline'));
    const outcome = await runQueueCommand({ command: 'purge', queue: queue() }, 'bg-probe', actions);
    expect(outcome).toMatchObject({ kind: 'error', message: 'core offline' });
    const html = renderToStaticMarkup(createElement(QueueMessage, { outcome }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('Não deu para mudar outbox: core offline');
  });

  it('the tab source never uses a native confirm (RULE-pv-05)', () => {
    const source = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'background', 'AppQueuesTab.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/\b(window\.)?(confirm|alert|prompt)\(/);
    expect(source).toContain('BackgroundConfirmDialog');
  });
});

describe('AC-pv-36 and AC-pv-42: empty, loading and error', () => {
  it('an app without queues shows the empty state', () => {
    const html = renderToStaticMarkup(createElement(AppQueuesEmpty, { appName: 'Flow Deck' }));
    expect(html).toContain('data-state="empty"');
    expect(html).toContain('Nenhuma fila declarada');
    expect(html).toContain('Flow Deck não usa filas do Play');
    const tab = renderToStaticMarkup(
      createElement(AppQueuesTab, { slug: 'flow-deck', appName: 'Flow Deck', initialQueues: [] }),
    );
    expect(tab).toContain('data-testid="app-queues-empty"');
    expect(tab).not.toContain('data-testid="app-queue"');
  });

  it('before the first read the tab shows a loading state, not a blank area', () => {
    const html = renderToStaticMarkup(createElement(AppQueuesTab, { slug: 'bg-probe', appName: 'bg-probe' }));
    expect(html).toContain('data-testid="background-state"');
    expect(html).toContain('data-state="loading"');
  });

  it('a failed first read shows the error with a retry action', () => {
    const html = renderToStaticMarkup(
      createElement(AppQueuesTab, { slug: 'bg-probe', appName: 'bg-probe', initialError: 'core offline' }),
    );
    expect(html).toContain('data-state="error"');
    expect(html).toContain('Não deu para ler as filas: core offline');
    expect(html).toContain('data-act="state-retry"');
  });
});

describe('i18n parity', () => {
  function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
  }

  it('background.queues has the same keys in pt-BR and en', () => {
    const pt = keys(lookup(messages, 'background.queues')).sort();
    expect(pt.length).toBeGreaterThan(10);
    expect(keys(lookup(enMessages, 'background.queues')).sort()).toEqual(pt);
  });
});
