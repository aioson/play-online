import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 2 (CAP-pv-runs-screen) — the run detail drawer and the
// pieces of the run list it shares, against IF-pv-05 and IF-pv-06:
// start in the display timezone and in UTC, retry only on failure, cancel
// only while running or queued and always through the confirmation modal,
// copy output, the truncation notice and the `<dialog>` drawer (AC-pv-23,
// AC-pv-44); the list's "Showing N of M", "Load 20 more", the newer-runs
// notice and the filters (AC-pv-22); the four states (AC-pv-42). Server
// Actions are mocked: the subject is the screen.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const readBundle = (file: string) =>
  JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', file), 'utf8')) as Record<string, unknown>;
const messages = readBundle('pt-BR.json');

/**
 * The pt-BR copy this unit proposes for `background.runs.*` and
 * `background.states.*`. The bundles belong to the unit that wires the Runs
 * page; until they carry these keys the test falls back to this copy, and the
 * bundle wins as soon as it has the key.
 */
const PROPOSED_COPY = {
  background: {
    states: {
      loading: { title: 'Carregando…', hint: 'Buscando os dados mais recentes no core.' },
      empty: {
        title: 'Nada por aqui ainda',
        hint: 'Quando uma tarefa do sistema ou uma agenda de app rodar, a execução aparece aqui.',
      },
      error: {
        title: 'Não deu para ler os dados',
        hint: 'O core não respondeu. Tente de novo; se continuar, confira se o serviço está no ar.',
        retry: 'Tentar de novo',
      },
      noResults: {
        title: 'Nenhuma execução com esses filtros',
        hint: 'Afrouxe um filtro ou limpe todos para ver a lista inteira.',
        clear: 'Limpar filtros',
      },
    },
    runs: {
      status: {
        queued: 'na fila',
        running: 'rodando',
        succeeded: 'ok',
        retrying: 'retentando',
        failed: 'falhou',
        timed_out: 'tempo esgotado',
        skipped: 'pulada',
        missed: 'perdida',
        cancelled: 'cancelada',
      },
      filters: {
        label: 'Filtrar execuções',
        status: 'Estado',
        origin: 'Origem',
        app: 'App',
        text: 'Texto',
        any: 'Todos',
        anyApp: 'Todos os apps',
        textPlaceholder: 'agenda, rota ou saída',
        origins: { app: 'agenda de app', system: 'tarefa do sistema' },
      },
      list: {
        title: 'Execuções',
        showing: 'Mostrando {shown} de {total}',
        newer: '{count} execuções novas · mostrar',
        loadMore: 'Carregar mais {count}',
        loadingMore: 'Carregando…',
        attempt: 'tentativa {attempt} de {max}',
        origins: { system: 'tarefa do sistema' },
      },
      detail: {
        title: 'Execução',
        close: 'Fechar',
        context: 'execução {id} · {origin}',
        origin: 'Origem',
        origins: { app: 'agenda declarada no manifest', system: 'tarefa do sistema' },
        app: 'App',
        target: 'Alvo',
        start: 'Início',
        duration: 'Duração',
        notFinished: 'ainda não terminou',
        attempt: 'Tentativa',
        attemptOf: '{attempt} de {max}',
        policies: 'Políticas',
        policyLine: 'perdida: {missed} · sobreposição: {overlap}',
        missed: { catch_up_once: 'recuperar uma vez', skip: 'pular', run_all: 'rodar todas' },
        overlap: { skip: 'pular', queue: 'enfileirar' },
        output: 'Saída',
        truncated: 'A saída passou do limite desta execução; o trecho final foi mantido.',
        noOutput: 'Esta execução não deixou saída.',
        retry: 'Retentar agora',
        cancel: 'Cancelar execução',
        copy: 'Copiar saída',
        copied: 'Saída copiada.',
        copyFailed: 'Não deu para copiar; selecione o texto da saída e copie à mão.',
        retried: 'Retentativa na fila: execução {id}.',
        cancelled: 'Execução {id} cancelada.',
        commandFailed: 'O core recusou: {message}',
        confirmCancel: {
          title: 'Cancelar {name}?',
          consequence:
            'A execução para agora e fica registrada como cancelada. A próxima ocorrência da agenda segue normal.',
          confirm: 'Cancelar execução',
        },
      },
    },
  },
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
    const message = lookup(messages, path) ?? lookup(PROPOSED_COPY, path);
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

const actions = vi.hoisted(() => ({
  getRunAction: vi.fn(),
  retryRunAction: vi.fn(),
  cancelRunAction: vi.fn(),
  listRunsAction: vi.fn(),
  countNewerRunsAction: vi.fn(),
  getSummaryAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => actions);

import { confirmDialogActions } from '../../components/features/background/BackgroundConfirmDialog.js';
import { BackgroundState } from '../../components/features/background/BackgroundStates.js';
import {
  RunDetailContent,
  RunDetailFooter,
  copyRunOutput,
  runDetailLoadFor,
  runRunCommand,
} from '../../components/features/background/RunDetailDrawer.js';
import { RunFilters, applyRunFilter } from '../../components/features/background/RunFilters.js';
import { RunsList } from '../../components/features/background/RunsList.js';
import { Drawer } from '../../components/ui/drawer.js';
import type { RunDetail, RunListItem, RunStatus } from '../../lib/background-actions.js';
import {
  appendRunPage,
  canCancelRun,
  canRetryRun,
  mergeNewerRuns,
  newestRunId,
  normalizeRunFilters,
  RUN_FILTER_TEXT_MAX,
  runStartTimes,
  showingCounts,
} from '../../lib/background-view.js';

function item(overrides: Partial<RunListItem> = {}): RunListItem {
  return {
    id: '42',
    origin: 'system',
    name: 'cert_retry',
    appSlug: null,
    status: 'succeeded',
    trigger: 'schedule',
    scheduledFor: '2026-10-01T12:00:00.000Z',
    startedAt: '2026-10-01T12:00:01.000Z',
    finishedAt: '2026-10-01T12:00:02.000Z',
    durationMs: 850,
    attempt: 1,
    maxAttempts: 4,
    ...overrides,
  };
}

function detail(overrides: Partial<RunDetail> = {}): RunDetail {
  return {
    ...item(),
    target: 'cert_retry',
    timezone: 'America/Sao_Paulo',
    output: 'linha 1\nlinha 2',
    outputTruncated: false,
    policies: { missed: 'catch_up_once', overlap: 'skip' },
    ...overrides,
  };
}

const content = (run: RunDetail) =>
  renderToStaticMarkup(createElement(RunDetailContent, { run, locale: 'pt-BR', timeZone: 'UTC' }));

const footer = (run: RunDetail) =>
  renderToStaticMarkup(
    createElement(RunDetailFooter, { run, onRetry: vi.fn(), onAskCancel: vi.fn(), onCopy: vi.fn() }),
  );

describe('AC-pv-23: the run detail', () => {
  it('does not keep the previous run visible while the selected run loads', () => {
    const previous = { kind: 'ready' as const, runId: '41', run: detail({ id: '41' }) };
    expect(runDetailLoadFor('42', previous)).toEqual({ kind: 'loading', runId: '42' });
    expect(runDetailLoadFor('41', previous)).toEqual(previous);

    const previousError = { kind: 'error' as const, runId: '41', message: 'not found' };
    expect(runDetailLoadFor('42', previousError)).toEqual({ kind: 'loading', runId: '42' });
  });

  it('shows the start in the display timezone and in UTC (RULE-pv-03)', () => {
    const times = runStartTimes(detail(), { timeZone: 'America/Sao_Paulo', locale: 'pt-BR' });
    expect(times.local).toBe('01/10 09:00');
    expect(times.utc).toBe('01/10 12:00 UTC');

    const html = content(detail());
    expect(html).toContain('01/10 09:00 (America/Sao_Paulo)');
    expect(html).toContain('01/10 12:00 UTC');
  });

  it('falls back to the scheduled time before the run starts', () => {
    const times = runStartTimes(detail({ startedAt: null }), { timeZone: 'UTC', locale: 'pt-BR' });
    expect(times.local).toBe('01/10 12:00');
  });

  it('shows origin, target, duration, attempt, policies and output', () => {
    const html = content(detail({ attempt: 2, durationMs: 1200 }));
    expect(html).toContain('tarefa do sistema');
    expect(html).toContain('cert_retry');
    expect(html).toContain('1,2 s');
    expect(html).toContain('2 de 4');
    expect(html).toContain('perdida: recuperar uma vez · sobreposição: pular');
    expect(html).toContain('linha 1\nlinha 2');
  });

  it('an app run names its app; an unfinished run says so', () => {
    const html = content(
      detail({ origin: 'app', appSlug: 'loja', target: '/api/cron/close', durationMs: null, status: 'running' }),
    );
    expect(html).toContain('agenda declarada no manifest');
    expect(html).toContain('loja');
    expect(html).toContain('/api/cron/close');
    expect(html).toContain('ainda não terminou');
  });

  it('warns that only the tail was kept when the output was cut', () => {
    expect(content(detail({ outputTruncated: true }))).toContain('o trecho final foi mantido');
    expect(content(detail({ outputTruncated: false }))).not.toContain('run-output-truncated');
  });

  it('offers "Retry now" only on a failed run', () => {
    const statuses: RunStatus[] = ['failed', 'timed_out'];
    for (const status of statuses) {
      expect(canRetryRun(status)).toBe(true);
      expect(footer(detail({ status }))).toContain('Retentar agora');
    }
    for (const status of ['succeeded', 'running', 'queued', 'cancelled', 'skipped'] as RunStatus[]) {
      expect(canRetryRun(status)).toBe(false);
      expect(footer(detail({ status }))).not.toContain('Retentar agora');
    }
  });

  it('offers "Cancel run" only while running or queued', () => {
    for (const status of ['running', 'queued', 'retrying'] as RunStatus[]) {
      expect(canCancelRun(status)).toBe(true);
      expect(footer(detail({ status }))).toContain('Cancelar execução');
    }
    for (const status of ['succeeded', 'failed', 'cancelled'] as RunStatus[]) {
      expect(canCancelRun(status)).toBe(false);
      expect(footer(detail({ status }))).not.toContain('Cancelar execução');
    }
  });

  it('retry calls the core once with the run id and reports the new run', async () => {
    const retryRunAction = vi.fn().mockResolvedValue({ ok: true, data: { ok: true, runId: '43' } });
    const cancelRunAction = vi.fn();
    const outcome = await runRunCommand('retry', '42', { retryRunAction, cancelRunAction });
    expect(retryRunAction).toHaveBeenCalledTimes(1);
    expect(retryRunAction).toHaveBeenCalledWith('42');
    expect(cancelRunAction).not.toHaveBeenCalled();
    expect(outcome).toEqual({ kind: 'ok', command: 'retry', runId: '43' });
  });

  it('cancel goes through the confirmation: cancel never calls the core, confirm calls it once', async () => {
    const cancelRunAction = vi.fn().mockResolvedValue({ ok: true, data: { ok: true, runId: '42' } });
    const ports = { retryRunAction: vi.fn(), cancelRunAction };
    const close = vi.fn();
    const confirm = vi.fn(() => void runRunCommand('cancel', '42', ports));

    confirmDialogActions({ onCancel: close, onConfirm: confirm }, { armed: true, pending: false }).cancel();
    expect(close).toHaveBeenCalledTimes(1);
    expect(cancelRunAction).not.toHaveBeenCalled();

    const result = confirmDialogActions({ onCancel: close, onConfirm: confirm }, { armed: true, pending: false }).confirm();
    expect(result.allowed).toBe(true);
    await Promise.resolve();
    expect(cancelRunAction).toHaveBeenCalledTimes(1);
    expect(cancelRunAction).toHaveBeenCalledWith('42');
  });

  it('a CONFLICT from the core becomes an error outcome instead of throwing', async () => {
    const ports = {
      retryRunAction: vi.fn().mockResolvedValue({ ok: false, status: 409, errorMessage: 'run is not failed', code: 'CONFLICT' }),
      cancelRunAction: vi.fn().mockRejectedValue(new Error('network down')),
    };
    expect(await runRunCommand('retry', '42', ports)).toEqual({
      kind: 'error',
      command: 'retry',
      message: 'run is not failed',
    });
    expect(await runRunCommand('cancel', '42', ports)).toEqual({
      kind: 'error',
      command: 'cancel',
      message: 'network down',
    });
  });

  it('"Copy output" writes the stored output; no clipboard or a refusal is a failure', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await copyRunOutput('linha 1\nlinha 2', { writeText })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('linha 1\nlinha 2');
    expect(await copyRunOutput('x', undefined)).toBe('failed');
    expect(await copyRunOutput('x', { writeText: vi.fn().mockRejectedValue(new Error('denied')) })).toBe('failed');
    expect(footer(detail({ output: null }))).not.toContain('Copiar saída');
    expect(footer(detail())).toContain('Copiar saída');
  });
});

describe('AC-pv-44: the drawer is a modal <dialog>', () => {
  const drawerSource = readFileSync(join(PANEL_ROOT, 'components', 'ui', 'drawer.tsx'), 'utf8');
  const css = readFileSync(join(PANEL_ROOT, 'app', 'globals.css'), 'utf8');

  it('renders a labelled <dialog> with a named close button', () => {
    const html = renderToStaticMarkup(
      createElement(
        Drawer,
        { open: true, onClose: vi.fn(), labelledBy: 'run-title', closeLabel: 'Fechar', title: 'cert_retry', context: 'execução 42', children: 'corpo' },
      ),
    );
    expect(html).toMatch(/^<dialog/);
    expect(html).toContain('aria-labelledby="run-title"');
    expect(html).toContain('id="run-title"');
    expect(html).toContain('aria-label="Fechar"');
    expect(html).toContain('data-open="true"');
    // The open attribute is never handed to React: showModal() owns it.
    expect(html).not.toMatch(/<dialog[^>]* open[ =>]/);
  });

  it('traps focus with showModal() and closes on Escape through cancel', () => {
    expect(drawerSource).toContain('showModal()');
    expect(drawerSource).toContain('onCancel');
    expect(drawerSource).toContain('event.preventDefault()');
  });

  it('takes the whole screen below 900 px, shows the focus ring and has no motion of its own', () => {
    expect(css).toMatch(/@media \(max-width: 899px\) \{\s*\.drawer \{\s*width: 100%;/);
    expect(css).toMatch(/\.drawer-close \{[^}]*min-width: 44px;[^}]*min-height: 44px;/);
    expect(css).toMatch(/:focus-visible \{\s*outline: 2px solid/);
    // Reduced motion follows the global rule that stops at a visible frame;
    // the drawer and the run rows add no animation that could escape it.
    expect(css).toContain('animation-iteration-count: 1 !important');
    const runsCss = css.slice(css.indexOf('.drawer {'));
    expect(runsCss).not.toMatch(/animation/);
  });
});

describe('AC-pv-22: the run list and its filters', () => {
  const list = (props: Partial<Parameters<typeof RunsList>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(RunsList, {
        runs: [item({ id: '42' }), item({ id: '41', status: 'failed' })],
        total: 57,
        newerCount: 0,
        locale: 'pt-BR',
        timeZone: 'UTC',
        onOpenRun: vi.fn(),
        onShowNewer: vi.fn(),
        onLoadMore: vi.fn(),
        ...props,
      }),
    );

  it('shows "Showing N of M" and "Load 20 more" while there is more', () => {
    const html = list();
    expect(html).toContain('Mostrando 2 de 57');
    expect(html).toContain('Carregar mais 20');
    expect(list({ total: 2 })).not.toContain('Carregar mais');
    expect(showingCounts(5, 3)).toEqual({ shown: 5, total: 5 });
  });

  it('a failed run carries the side stripe; the others do not', () => {
    const html = list();
    expect(html.match(/data-failed="true"/g)).toHaveLength(1);
    expect(html).toContain('data-run-id="41"');
  });

  it('announces new runs without touching the rows until asked', () => {
    expect(list({ newerCount: 3 })).toContain('3 execuções novas · mostrar');
    expect(list()).not.toContain('execuções novas');

    const current = [item({ id: '42' }), item({ id: '41' })];
    const merged = mergeNewerRuns(current, [item({ id: '44' }), item({ id: '43' }), item({ id: '42', status: 'failed' })]);
    expect(merged.map((run) => run.id)).toEqual(['44', '43', '42', '41']);
    expect(merged[2]?.status).toBe('failed');
    expect(newestRunId(merged)).toBe('44');
    expect(newestRunId([])).toBeNull();
  });

  it('a page appends without duplicating a run already on screen', () => {
    const merged = appendRunPage([item({ id: '42' }), item({ id: '41' })], [item({ id: '41' }), item({ id: '40' })]);
    expect(merged.map((run) => run.id)).toEqual(['42', '41', '40']);
  });

  it('filters by state, origin, app and a text capped at 200 characters', () => {
    const html = renderToStaticMarkup(
      createElement(RunFilters, { value: {}, apps: [{ slug: 'loja', name: 'Loja' }], onChange: vi.fn() }),
    );
    expect(html).toContain('name="status"');
    expect(html).toContain('name="origin"');
    expect(html).toContain('name="appSlug"');
    expect(html).toContain('maxLength="200"');
    expect(html).toContain('agenda de app');
    expect(html).toContain('tarefa do sistema');
    expect(html).toContain('Loja');

    expect(applyRunFilter({ origin: 'app' }, 'status', 'failed')).toEqual({ origin: 'app', status: 'failed' });
    expect(applyRunFilter({ origin: 'app', status: 'failed' }, 'origin', '')).toEqual({ status: 'failed' });
    expect(normalizeRunFilters({ q: `  ${'a'.repeat(250)}  ` }).q).toHaveLength(RUN_FILTER_TEXT_MAX);
    expect(normalizeRunFilters({ q: '   ' })).toEqual({});
  });
});

describe('AC-pv-42: the four states say what to do', () => {
  const state = (props: Parameters<typeof BackgroundState>[0]) =>
    renderToStaticMarkup(createElement(BackgroundState, props));

  it('loading, empty, error with "Try again" and no filter result', () => {
    expect(state({ kind: 'loading' })).toContain('Carregando');
    expect(state({ kind: 'empty' })).toContain('a execução aparece aqui');
    const error = state({ kind: 'error', detail: 'ECONNREFUSED', onRetry: vi.fn() });
    expect(error).toContain('role="alert"');
    expect(error).toContain('Tentar de novo');
    expect(error).toContain('ECONNREFUSED');
    const none = state({ kind: 'no_results', onClearFilters: vi.fn() });
    expect(none).toContain('Afrouxe um filtro');
    expect(none).toContain('Limpar filtros');
  });
});
