import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 4 (CAP-pv-app-workers) — the Workers tab of an app against
// IF-pv-12: rows keyed by name with command, memory, restarts and state;
// Restart on a running worker, Start on a stopped or crash-looped one and
// Stop all go through the modal with confirm and cancel; Logs opens the last
// lines (AC-pv-39). Loading, read error with retry and the empty state
// (AC-pv-42). Server Actions are mocked: the subject is the screen and what
// it sends to the core.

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
  listAppWorkersAction: vi.fn(),
  restartAppWorkerAction: vi.fn(),
  startAppWorkerAction: vi.fn(),
  stopAppWorkerAction: vi.fn(),
  keepAppWorkerStoppedAction: vi.fn(),
  getAppWorkerLogsAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => actions);

import { confirmDialogActions } from '../../components/features/background/BackgroundConfirmDialog.js';
import {
  AppWorkerRow,
  AppWorkersEmpty,
  AppWorkersTab,
  formatWorkerMemory,
  runWorkerCommand,
  workerConfirmCopy,
  workerPrimaryCommand,
  type WorkerCommand,
} from '../../components/features/background/AppWorkersTab.js';
import {
  WorkerLogsBody,
  WorkerLogsDialog,
  loadWorkerLogs,
  workerLogLines,
} from '../../components/features/background/WorkerLogsDialog.js';
import type { AppWorker } from '../../lib/background-actions.js';

const t = translator('background.workers');

function worker(overrides: Partial<AppWorker> = {}): AppWorker {
  return {
    name: 'probe-worker',
    command: 'node worker.mjs',
    memoryBytes: 256 * 1024 * 1024,
    restarts: 2,
    state: 'running',
    ...overrides,
  };
}

const row = (value: AppWorker) =>
  renderToStaticMarkup(
    createElement(AppWorkerRow, { worker: value, locale: 'pt-BR', onCommand: vi.fn(), onLogs: vi.fn() }),
  );

/** The tab's confirm flow without a DOM: only the confirm path reaches the core. */
function openCommand(command: WorkerCommand, value: AppWorker) {
  const calls = { cancelled: 0 };
  let confirmed: Promise<unknown> | null = null;
  const handlers = {
    onCancel: () => {
      calls.cancelled += 1;
    },
    onConfirm: () => {
      confirmed = runWorkerCommand(command, 'bg-probe', value, actions);
    },
  };
  return {
    calls,
    dialog: (state = { armed: true, pending: false }) => confirmDialogActions(handlers, state),
    settled: () => confirmed,
  };
}

describe('AC-pv-39: the columns', () => {
  it('a row shows name, command, memory, restarts and state, keyed by name', () => {
    const html = row(worker());
    expect(html).toContain('data-testid="app-worker"');
    expect(html).toContain('data-name="probe-worker"');
    expect(html).toContain('node worker.mjs · supervisionado pelo PM2');
    expect(html).toContain('256 MB');
    expect(html).toMatch(/data-field="restarts">.*2<\/span>/);
    expect(html).toContain('rodando');
  });

  it('memory reads in MB and GB, and an unknown value shows a dash', () => {
    expect(formatWorkerMemory(512 * 1024 * 1024)).toBe('512 MB');
    expect(formatWorkerMemory(1.5 * 1024 * 1024 * 1024, 'en')).toBe('1.5 GB');
    expect(formatWorkerMemory(null)).toBe('—');
  });

  it('each state has its label; a crash-looped worker offers Start and cannot be stopped', () => {
    expect(row(worker({ state: 'stopped' }))).toContain('>parado<');
    const html = row(worker({ state: 'crash_loop', restarts: 5 }));
    expect(html).toContain('parado por crash-loop');
    expect(html).toMatch(/data-act="start-worker"[^>]*>.*Religar/);
    expect(html).toMatch(/data-act="stop-worker" data-id="probe-worker" disabled=""/);
    expect(workerPrimaryCommand(worker())).toBe('restart');
    expect(workerPrimaryCommand(worker({ state: 'crash_loop' }))).toBe('start');
  });

  it('a running worker offers Restart, Stop and Logs', () => {
    const html = row(worker());
    expect(html).toMatch(/data-act="restart-worker"[^>]*>.*Reiniciar/);
    expect(html).not.toMatch(/data-act="stop-worker"[^>]*disabled/);
    expect(html).toMatch(/data-act="logs-worker"[^>]*>.*Logs/);
  });

  it('the tab warns about the crash-loop rule when a worker was stopped by it', () => {
    const html = renderToStaticMarkup(
      createElement(AppWorkersTab, {
        slug: 'bg-probe',
        appName: 'bg-probe',
        initialWorkers: [worker({ state: 'crash_loop', restarts: 5 })],
      }),
    );
    expect(html).toContain('data-testid="crash-loop-note"');
    expect(html).toContain('5 reinícios em 60 s');
  });

  it('there is no create and no delete on the tab', () => {
    const source = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'background', 'AppWorkersTab.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/appWorkers\.(create|delete)|createAppWorker|deleteAppWorker/);
  });
});

describe('AC-pv-39: the modals with confirm and cancel', () => {
  it('Restart names the worker; confirm calls restart once with the slug and the name', async () => {
    actions.restartAppWorkerAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const copy = workerConfirmCopy(worker(), 'restart', t);
    expect(copy.title).toBe('Reiniciar probe-worker?');
    expect(copy.confirmLabel).toBe('Reiniciar worker');
    expect(copy.destructive).toBe(false);
    const flow = openCommand('restart', worker());
    expect(flow.dialog().confirm()).toEqual({ allowed: true, blockedBy: null });
    await expect(flow.settled()).resolves.toEqual({ kind: 'ok', command: 'restart', name: 'probe-worker' });
    expect(actions.restartAppWorkerAction).toHaveBeenCalledTimes(1);
    expect(actions.restartAppWorkerAction).toHaveBeenCalledWith('bg-probe', 'probe-worker');
  });

  it('Start warns that the Play stops it again on a new crash loop; confirm calls start', async () => {
    actions.startAppWorkerAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const stopped = worker({ state: 'crash_loop', restarts: 5 });
    const copy = workerConfirmCopy(stopped, 'start', t);
    expect(copy.title).toBe('Religar probe-worker?');
    expect(copy.consequence).toContain('5 vezes em 60 s');
    const flow = openCommand('start', stopped);
    flow.dialog().confirm();
    await flow.settled();
    expect(actions.startAppWorkerAction).toHaveBeenCalledWith('bg-probe', 'probe-worker');
  });

  it('Stop is destructive; cancel closes the modal and never calls the core', () => {
    actions.stopAppWorkerAction.mockReset();
    const copy = workerConfirmCopy(worker(), 'stop', t);
    expect(copy.title).toBe('Parar probe-worker?');
    expect(copy.destructive).toBe(true);
    const flow = openCommand('stop', worker());
    flow.dialog().cancel();
    expect(flow.calls.cancelled).toBe(1);
    expect(flow.settled()).toBeNull();
    expect(actions.stopAppWorkerAction).not.toHaveBeenCalled();
  });

  it('confirm before the modal arms does nothing', () => {
    actions.stopAppWorkerAction.mockReset();
    const flow = openCommand('stop', worker());
    expect(flow.dialog({ armed: false, pending: false }).confirm()).toMatchObject({ allowed: false });
    expect(flow.settled()).toBeNull();
  });

  it('stopping a worker that is not running never reaches the core', async () => {
    actions.stopAppWorkerAction.mockReset();
    const outcome = await runWorkerCommand('stop', 'bg-probe', worker({ state: 'stopped' }), actions);
    expect(outcome.kind).toBe('error');
    expect(actions.stopAppWorkerAction).not.toHaveBeenCalled();
  });

  it('a core refusal becomes an error outcome instead of throwing', async () => {
    actions.startAppWorkerAction.mockReset().mockResolvedValue({ ok: false, errorMessage: 'CONFLICT' });
    await expect(runWorkerCommand('start', 'bg-probe', worker({ state: 'stopped' }), actions)).resolves.toMatchObject({
      kind: 'error',
      message: 'CONFLICT',
    });
    actions.restartAppWorkerAction.mockReset().mockRejectedValue(new Error('core offline'));
    await expect(runWorkerCommand('restart', 'bg-probe', worker(), actions)).resolves.toMatchObject({
      kind: 'error',
      message: 'core offline',
    });
  });
});

describe('AC-pv-39: the logs', () => {
  it('reads the last lines of that worker and shows them', async () => {
    const load = vi.fn().mockResolvedValue({ ok: true, data: { lines: ['conectando', 'erro: sessão expirada (401)'] } });
    const view = await loadWorkerLogs('bg-probe', 'probe-worker', load);
    expect(load).toHaveBeenCalledWith('bg-probe', 'probe-worker');
    expect(view).toEqual({ kind: 'ready', lines: ['conectando', 'erro: sessão expirada (401)'] });
    const html = renderToStaticMarkup(createElement(WorkerLogsBody, { view, t }));
    expect(html).toContain('data-testid="worker-logs"');
    expect(html).toContain('erro: sessão expirada (401)');
  });

  it('accepts a text, a list or an object with the lines', () => {
    expect(workerLogLines('a\nb\n')).toEqual(['a', 'b']);
    expect(workerLogLines(['a'])).toEqual(['a']);
    expect(workerLogLines({ text: 'x\r\ny' })).toEqual(['x', 'y']);
    expect(workerLogLines('')).toEqual([]);
    expect(workerLogLines(null)).toEqual([]);
  });

  it('loading, empty and a failed read each say what is happening', async () => {
    expect(renderToStaticMarkup(createElement(WorkerLogsBody, { view: { kind: 'loading' }, t }))).toContain(
      'aria-busy="true"',
    );
    expect(renderToStaticMarkup(createElement(WorkerLogsBody, { view: { kind: 'ready', lines: [] }, t }))).toContain(
      'ainda não escreveu nada',
    );
    const failed = await loadWorkerLogs('bg-probe', 'probe-worker', vi.fn().mockRejectedValue(new Error('core offline')));
    const html = renderToStaticMarkup(createElement(WorkerLogsBody, { view: failed, t }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('core offline');
  });

  it('the dialog is titled by the worker and offers refresh and close', () => {
    const html = renderToStaticMarkup(
      createElement(WorkerLogsDialog, { open: true, slug: 'bg-probe', name: 'probe-worker', onClose: vi.fn(), load: vi.fn() }),
    );
    expect(html).toContain('id="worker-logs-title">probe-worker<');
    expect(html).toContain('logs do worker · últimas linhas');
    expect(html).toContain('data-act="logs-refresh"');
    expect(html).toContain('data-act="logs-close"');
  });
});

describe('AC-pv-42: loading, error and empty', () => {
  it('before the first read the tab shows a loading state, not a blank area', () => {
    const html = renderToStaticMarkup(createElement(AppWorkersTab, { slug: 'bg-probe', appName: 'bg-probe' }));
    expect(html).toContain('data-testid="background-state"');
    expect(html).toContain('data-state="loading"');
    expect(html).toContain('aria-busy="true"');
  });

  it('a failed first read shows the error with a retry action', () => {
    const html = renderToStaticMarkup(
      createElement(AppWorkersTab, { slug: 'bg-probe', appName: 'bg-probe', initialError: 'core offline' }),
    );
    expect(html).toContain('data-state="error"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('core offline');
    expect(html).toContain('data-act="state-retry"');
  });

  it('an app without workers says what a worker is and that it declared none', () => {
    const html = renderToStaticMarkup(createElement(AppWorkersEmpty, { appName: 'Flow Deck' }));
    expect(html).toContain('data-state="empty"');
    expect(html).toContain('Nenhum worker declarado');
    expect(html).toContain('Flow Deck não declarou nenhum');
    const tab = renderToStaticMarkup(
      createElement(AppWorkersTab, { slug: 'flow-deck', appName: 'Flow Deck', initialWorkers: [] }),
    );
    expect(tab).toContain('data-testid="app-workers-empty"');
    expect(tab).not.toContain('data-testid="app-worker"');
  });
});

describe('i18n parity', () => {
  function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
  }

  it('background.workers and background.attention have the same keys in pt-BR and en', () => {
    for (const path of ['background.workers', 'background.attention']) {
      expect(keys(lookup(enMessages, path)).sort()).toEqual(keys(lookup(messages, path)).sort());
    }
  });
});
