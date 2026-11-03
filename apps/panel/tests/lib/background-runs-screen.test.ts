import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 2 (CAP-pv-runs-screen, CAP-pv-attention) — the Runs screen
// against IF-pv-06: the clock staff with its explaining line and last-hour
// totals, whose notes open the run detail (AC-pv-19); the four blocks with
// "Needs you" dominant and each small block leading to the screen it
// summarizes (AC-pv-20, AC-pv-21); and the list states — loading, read error
// with "Try again", empty and no filter results (AC-pv-42). Server Actions
// are mocked: the subject is the screen.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const bundles = {
  'pt-BR': JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>,
  en: JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'en.json'), 'utf8')) as Record<string, unknown>,
};
const PAGE_SOURCE = readFileSync(join(PANEL_ROOT, 'app', '(panel)', 'runs', 'page.tsx'), 'utf8');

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

const actions = vi.hoisted(() => ({
  getSummaryAction: vi.fn(),
  getStaffAction: vi.fn(),
  listRunsAction: vi.fn(),
  countNewerRunsAction: vi.fn(),
  getRunAction: vi.fn(),
  retryRunAction: vi.fn(),
  cancelRunAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => actions);

import RunsPage from '../../app/(panel)/runs/page.js';
import { ClockStaff } from '../../components/features/background/ClockStaff.js';
import {
  RunsSummaryBlocks,
  runsListState,
  summaryBlocks,
} from '../../components/features/background/RunsSummaryBlocks.js';
import type { RunsSummary, StaffWindow } from '../../lib/background-actions.js';

const SUMMARY: RunsSummary = {
  attention: [
    { kind: 'domain_http_only', target: 'loja.example.com', actions: ['view_task'] },
    { kind: 'run_failed', target: 'cert_retry', actions: ['retry', 'view_output'], runId: '7' },
  ],
  heartbeat: { state: 'late', missedLast24h: 2 },
  schedules: { schedules: 4, apps: 2, nextHourRuns: 77 },
  queues: { queues: 3, waiting: 12, stopped: 0 },
};

function renderBlocks(props: Partial<Parameters<typeof RunsSummaryBlocks>[0]> = {}) {
  return renderToStaticMarkup(createElement(RunsSummaryBlocks, { summary: SUMMARY, ...props }));
}

describe('the four blocks under the staff (AC-pv-20, AC-pv-21)', () => {
  it('puts "Needs you" first and dominant, then Heartbeat, App schedules and Queues', () => {
    const html = renderBlocks();
    const at = (marker: string) => html.indexOf(marker);
    expect(at('data-testid="attention-block"')).toBeGreaterThan(-1);
    expect(at('data-testid="attention-block"')).toBeLessThan(at('data-block="heartbeat"'));
    expect(at('data-block="heartbeat"')).toBeLessThan(at('data-block="schedules"'));
    expect(at('data-block="schedules"')).toBeLessThan(at('data-block="queues"'));
    // Dominant: the gold border and the widest column of the grid.
    expect(html).toMatch(/data-testid="attention-block"[^>]*border-primary\/45/);
    expect(html).toContain('xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]');
  });

  it('each small block leads to the screen it summarizes', () => {
    const html = renderBlocks();
    expect(html).toMatch(/href="\/heartbeat"[^>]*data-block="heartbeat"|data-block="heartbeat"[^>]*href="\/heartbeat"/);
    expect(html).toMatch(/href="\/apps"[^>]*data-block="schedules"|data-block="schedules"[^>]*href="\/apps"/);
    expect(html).toMatch(/href="\/apps"[^>]*data-block="queues"|data-block="queues"[^>]*href="\/apps"/);
  });

  it('reads the summary parts the core filled', () => {
    const html = renderBlocks();
    expect(html).toContain('Atrasado');
    expect(html).toContain('2 batidas perdidas nas últimas 24 h');
    expect(html).toContain('agendas em 2 apps');
    expect(html).toContain('77 execuções previstas na próxima hora');
    expect(html).toContain('3 filas declaradas pelos apps');
    // The attention items arrive ordered: the failure before the domain.
    expect(html.indexOf('cert_retry falhou até o fim')).toBeLessThan(html.indexOf('loja.example.com segue só em HTTP'));
  });

  it('shows "no reading" instead of a made-up zero for a part the core left empty', () => {
    const view = summaryBlocks({ attention: [], heartbeat: {}, schedules: {}, queues: {} });
    expect(view.heartbeat.state).toBe('unknown');
    expect(view.schedules.schedules).toBeNull();
    expect(view.queues.waiting).toBeNull();
    const html = renderBlocks({ summary: { attention: [], heartbeat: {}, schedules: {}, queues: {} } });
    expect(html).toContain('Sem leitura');
    expect(html).toContain('sem leitura do core');
    expect(html).toContain('Nada precisa de você agora.');
  });

  it('shows loading before the first summary and the read error with "Try again" after a failure', () => {
    const loading = renderBlocks({ summary: undefined });
    expect(loading).toContain('data-state="loading"');
    const failed = renderBlocks({ summary: undefined, error: 'core offline', onRetry: () => undefined });
    expect(failed).toContain('data-state="error"');
    expect(failed).toContain('core offline');
    expect(failed).toContain('Tentar de novo');
  });
});

describe('the list states (AC-pv-42)', () => {
  it('picks loading, error, empty, no results or the list', () => {
    expect(runsListState('loading', 0, {})).toBe('loading');
    expect(runsListState('error', 10, {})).toBe('error');
    expect(runsListState('ready', 0, {})).toBe('empty');
    expect(runsListState('ready', 0, { status: 'failed' })).toBe('no_results');
    expect(runsListState('ready', 0, { q: '   ' })).toBe('empty');
    expect(runsListState('ready', 3, { status: 'failed' })).toBe('list');
  });

  it('every state explains what to do, in both bundles', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of ['loading', 'empty', 'error', 'noResults']) {
        expect(lookup(bundles[locale], `background.states.${key}.title`), `${locale} ${key}`).toBeTruthy();
        expect(lookup(bundles[locale], `background.states.${key}.hint`), `${locale} ${key}`).toBeTruthy();
      }
      expect(lookup(bundles[locale], 'background.states.error.retry')).toBeTruthy();
      expect(lookup(bundles[locale], 'background.states.noResults.clear')).toBeTruthy();
    }
  });

  it('the page wires each state to its way out', () => {
    expect(PAGE_SOURCE).toContain('onRetry={() => void loadFirstPage(filters)}');
    expect(PAGE_SOURCE).toContain('onClearFilters={() => setFilters({})}');
  });
});

describe('the Runs page (AC-pv-19)', () => {
  it('opens with the staff, the blocks and the list loading, before any read returns', () => {
    const html = renderToStaticMarkup(createElement(RunsPage));
    expect(html).toContain('<h1 class="text-2xl font-semibold">Execuções</h1>');
    expect(html).toContain('Tudo que o Play rodou sozinho nesta VPS');
    expect(html).toMatch(/href="\/heartbeat"[^>]*>Marca-passo</);
    // The staff waits for the core; summary and list say they are loading.
    expect(html).toContain('A pauta aparece quando o core responder');
    expect(html.match(/data-state="loading"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('data-testid="runs-section"');
  });

  it('the staff explains itself, shows the last-hour totals and its notes open the run detail', () => {
    const window: StaffWindow = {
      minutes: Array.from({ length: 60 }, (_, index) => ({
        minute: new Date(Date.UTC(2026, 9, 1, 13, index)).toISOString(),
        beat: index !== 30,
        notes: index === 10 ? [{ runId: '41', status: 'failed' }] : [],
      })),
    };
    const html = renderToStaticMarkup(
      createElement(ClockStaff, { window, locale: 'pt-BR', timeZone: 'UTC', onOpenRun: () => undefined }),
    );
    expect(html).toContain(String(lookup(bundles['pt-BR'], 'background.heartbeat.staff.explain')));
    expect(html).toContain('role="button"');
    // The page hands the staff the same opener the list and "View output" use.
    expect(PAGE_SOURCE).toContain('<ClockStaff window={staff.data} locale={locale} timeZone={DEFAULT_TIMEZONE} onOpenRun={setSelectedRunId} />');
    expect(PAGE_SOURCE).toContain('onOpenRun={(run) => setSelectedRunId(run.id)}');
    expect(PAGE_SOURCE).toMatch(/<RunDetailDrawer\s+runId=\{selectedRunId\}/);
  });

  it('reads through the owner-checked actions and only announces newer runs', () => {
    for (const action of ['getSummaryAction', 'getStaffAction', 'listRunsAction', 'countNewerRunsAction', 'retryRunAction']) {
      expect(PAGE_SOURCE).toContain(action);
    }
    expect(PAGE_SOURCE).toContain('mergeNewerRuns(current, result.data.items)');
    expect(PAGE_SOURCE).toContain('appendRunPage(current, result.data.items)');
  });

  it('is in the navigation under "Trabalho de fundo" in both bundles', () => {
    expect(lookup(bundles['pt-BR'], 'shell.nav.runs')).toBe('Execuções');
    expect(lookup(bundles.en, 'shell.nav.runs')).toBe('Runs');
  });
});
