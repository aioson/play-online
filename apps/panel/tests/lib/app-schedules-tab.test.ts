import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 3 (CAP-pv-app-schedules) — the Schedules tab of an app
// against IF-pv-11: rows keyed by id with name, route, when (text and
// expression), timezone, next, last and state (AC-pv-29); pause and resume
// through the modal that names the route, run now disabled on a paused
// schedule, and the adjust of one specific row sending that row's schedule
// with only timezone and policies (AC-pv-30); the empty state with a
// declaration example (AC-pv-32). Server Actions are mocked: the subject is
// the screen and what it sends to the core.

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
  listAppSchedulesAction: vi.fn(),
  getStaffAction: vi.fn(),
  runAppScheduleNowAction: vi.fn(),
  pauseAppScheduleAction: vi.fn(),
  resumeAppScheduleAction: vi.fn(),
  adjustAppScheduleAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => actions);

import { confirmDialogActions } from '../../components/features/background/BackgroundConfirmDialog.js';
import { AppBackgroundTabs } from '../../components/features/background/AppBackgroundTabs.js';
import {
  AppScheduleRow,
  AppSchedulesEmpty,
  AppSchedulesTab,
  MANIFEST_EXAMPLE,
  manifestExcerpt,
  runScheduleCommand,
  scheduleConfirmCopy,
  scheduleToggleFor,
} from '../../components/features/background/AppSchedulesTab.js';
import {
  adjustmentFrom,
  timezoneOptions,
} from '../../components/features/background/ScheduleAdjustDrawer.js';
import { scheduleWhen } from '../../lib/background-format.js';
import type { AppSchedule } from '../../lib/background-actions.js';

const t = translator('background.schedules');

function schedule(overrides: Partial<AppSchedule> = {}): AppSchedule {
  return {
    id: '7',
    name: 'tick',
    route: '/api/cron/tick',
    cron: '* * * * *',
    text: null,
    timezone: 'America/Sao_Paulo',
    nextRunAt: '2026-10-01T12:01:00.000Z',
    lastRun: { id: '42', status: 'succeeded', at: '2026-10-01T12:00:00.000Z' },
    state: 'active',
    pausedReason: null,
    ...overrides,
  };
}

const row = (value: AppSchedule) =>
  renderToStaticMarkup(
    createElement(AppScheduleRow, {
      schedule: value,
      locale: 'pt-BR',
      timeZone: 'UTC',
      onRunNow: vi.fn(),
      onToggle: vi.fn(),
      onAdjust: vi.fn(),
    }),
  );

/** The tab's confirm flow without a DOM: only the confirm path reaches the core. */
function openToggle(value: AppSchedule) {
  const calls = { cancelled: 0 };
  let confirmed: Promise<unknown> | null = null;
  const handlers = {
    onCancel: () => {
      calls.cancelled += 1;
    },
    onConfirm: () => {
      confirmed = runScheduleCommand(scheduleToggleFor(value), 'bg-probe', value, actions);
    },
  };
  return {
    calls,
    dialog: (state = { armed: true, pending: false }) => confirmDialogActions(handlers, state),
    settled: () => confirmed,
  };
}

describe('AC-pv-29: the rows and run now', () => {
  it('AC-pv-06: shows the localized suspended-installation reason and disables run now', () => {
    const html = row(schedule({ state: 'paused', nextRunAt: null, pausedReason: 'installation_suspended' }));
    expect(html).toContain('motivo: instalação suspensa');
    expect(html).not.toContain('installation_suspended');
    expect(html).toMatch(/data-act="run-schedule" data-id="7" disabled=""/);
  });

  it('a row shows name, route, when as text and expression, timezone, next, last and state, keyed by id', () => {
    const html = row(schedule());
    expect(html).toContain('data-id="7"');
    expect(html).toContain('data-name="tick"');
    expect(html).toContain('/api/cron/tick');
    expect(html).toContain('a cada minuto');
    expect(html).toContain('* * * * * · Sao Paulo');
    expect(html).toContain('12:01');
    expect(html).toContain('ok às 12:00');
    expect(html).toContain('ativa');
  });

  it('two rows with the same name in different apps stay apart by id in the list', () => {
    const html = [schedule({ id: '7' }), schedule({ id: '8', name: 'falha', route: '/api/cron/fail' })]
      .map(row)
      .join('');
    expect(html.match(/data-testid="app-schedule"/g)).toHaveLength(2);
    expect(html).toContain('data-act="run-schedule" data-id="8"');
  });

  it('an expression the panel cannot read shows the expression beside it', () => {
    expect(scheduleWhen('0 9 1-5 * *', 'pt-BR')).toEqual({ text: '0 9 1-5 * *', recognized: false });
    expect(scheduleWhen('0 8 * * *', 'pt-BR')).toEqual({ text: 'todo dia às 08:00', recognized: true });
    expect(scheduleWhen('0 9 1-5 * *', 'pt-BR', 'dias 1 a 5 às 09:00').text).toBe('dias 1 a 5 às 09:00');
  });

  it('run now calls the core once with the slug and the schedule name, no modal', async () => {
    actions.runAppScheduleNowAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true, runId: '99' } });
    await expect(runScheduleCommand('runNow', 'bg-probe', schedule(), actions)).resolves.toEqual({
      kind: 'ok',
      command: 'runNow',
      id: '7',
      name: 'tick',
    });
    expect(actions.runAppScheduleNowAction).toHaveBeenCalledTimes(1);
    expect(actions.runAppScheduleNowAction).toHaveBeenCalledWith('bg-probe', 'tick');
  });

  it('a core failure becomes an error outcome instead of throwing', async () => {
    actions.runAppScheduleNowAction.mockReset().mockRejectedValue(new Error('core offline'));
    const outcome = await runScheduleCommand('runNow', 'bg-probe', schedule(), actions);
    expect(outcome).toMatchObject({ kind: 'error', message: 'core offline' });
  });
});

describe('AC-pv-30: pause, resume and adjust', () => {
  it('the pause modal names the schedule and its route, and is destructive', () => {
    const copy = scheduleConfirmCopy(schedule(), t);
    expect(copy.title).toBe('Pausar tick?');
    expect(copy.consequence).toContain('/api/cron/tick');
    expect(copy.confirmLabel).toBe('Pausar agenda');
    expect(copy.destructive).toBe(true);
  });

  it('cancel closes the modal and never calls the core', () => {
    actions.pauseAppScheduleAction.mockReset();
    const flow = openToggle(schedule());
    flow.dialog().cancel();
    expect(flow.calls.cancelled).toBe(1);
    expect(flow.settled()).toBeNull();
    expect(actions.pauseAppScheduleAction).not.toHaveBeenCalled();
  });

  it('confirm calls pause once with the slug and the schedule name', async () => {
    actions.pauseAppScheduleAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const flow = openToggle(schedule());
    expect(flow.dialog().confirm()).toEqual({ allowed: true, blockedBy: null });
    await expect(flow.settled()).resolves.toMatchObject({ kind: 'ok', command: 'pause', id: '7' });
    expect(actions.pauseAppScheduleAction).toHaveBeenCalledTimes(1);
    expect(actions.pauseAppScheduleAction).toHaveBeenCalledWith('bg-probe', 'tick');
  });

  it('a paused schedule offers resume naming the route; confirm calls resume', async () => {
    actions.resumeAppScheduleAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const paused = schedule({ state: 'paused', nextRunAt: null, pausedReason: 'limite de agendas' });
    const copy = scheduleConfirmCopy(paused, t);
    expect(copy.title).toBe('Retomar tick?');
    expect(copy.consequence).toContain('/api/cron/tick');
    expect(copy.destructive).toBe(false);
    const flow = openToggle(paused);
    flow.dialog().confirm();
    await flow.settled();
    expect(actions.resumeAppScheduleAction).toHaveBeenCalledWith('bg-probe', 'tick');
  });

  it('a paused row disables run now, shows the reason, and run now never reaches the core', async () => {
    const paused = schedule({ state: 'paused', nextRunAt: null, pausedReason: 'limite de agendas' });
    const html = row(paused);
    expect(html).toMatch(/data-act="run-schedule" data-id="7" disabled=""/);
    expect(html).toContain('Retomar');
    expect(html).toContain('motivo: limite de agendas');
    actions.runAppScheduleNowAction.mockReset();
    const outcome = await runScheduleCommand('runNow', 'bg-probe', paused, actions);
    expect(outcome.kind).toBe('error');
    expect(actions.runAppScheduleNowAction).not.toHaveBeenCalled();
  });

  it('the adjust of one specific row sends that row with only timezone and policies', async () => {
    actions.adjustAppScheduleAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const rows = [
      schedule({ id: '7', name: 'tick' }),
      schedule({ id: '9', name: 'lenta', route: '/api/cron/slow', missed: 'skip', overlap: 'queue' }),
    ];
    const target = rows[1]!;
    const start = adjustmentFrom(target);
    expect(start).toEqual({ timezone: 'America/Sao_Paulo', missed: 'skip', overlap: 'queue' });
    const adjustment = { ...start, timezone: 'UTC', missed: 'run_all' as const };
    await expect(runScheduleCommand('adjust', 'bg-probe', target, actions, adjustment)).resolves.toMatchObject({
      kind: 'ok',
      id: '9',
      name: 'lenta',
    });
    expect(actions.adjustAppScheduleAction).toHaveBeenCalledTimes(1);
    expect(actions.adjustAppScheduleAction).toHaveBeenCalledWith('bg-probe', 'lenta', {
      timezone: 'UTC',
      missed: 'run_all',
      overlap: 'queue',
    });
    const sent = actions.adjustAppScheduleAction.mock.calls[0]![2] as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(['missed', 'overlap', 'timezone']);
  });

  it('the drawer starts from the manifest defaults and keeps an uncommon zone', () => {
    expect(adjustmentFrom({ timezone: 'UTC' })).toEqual({ timezone: 'UTC', missed: 'catch_up_once', overlap: 'skip' });
    expect(timezoneOptions('Europe/Lisbon')[0]).toBe('Europe/Lisbon');
    expect(timezoneOptions('UTC')).not.toContain('Europe/Lisbon');
  });

  it('there is no create and no delete on the tab', () => {
    const source = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'background', 'AppSchedulesTab.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/createAppSchedule|deleteAppSchedule|appSchedules\.(create|delete)/);
    const html = row(schedule());
    expect(html).not.toMatch(/data-act="(create|delete)/);
  });
});

describe('AC-pv-32: an app without schedules', () => {
  it('the empty state names the app and shows a declaration example', () => {
    const html = renderToStaticMarkup(createElement(AppSchedulesEmpty, { appName: 'Flow Deck' }));
    expect(html).toContain('Flow Deck não declarou agendas');
    expect(html).toContain('data-testid="manifest-example"');
    expect(html).toContain('&quot;schedules&quot;');
    expect(JSON.parse(MANIFEST_EXAMPLE)).toMatchObject({ manifest_schema_version: '2.1' });
  });

  it('the tab renders the empty state when the core lists no schedules', () => {
    const html = renderToStaticMarkup(
      createElement(AppSchedulesTab, { slug: 'flow-deck', appName: 'Flow Deck', initialSchedules: [] }),
    );
    expect(html).toContain('data-state="empty"');
    expect(html).not.toContain('data-testid="app-schedule"');
  });

  it('AC-pv-42: before the first read the tab shows a loading state, not a blank area', () => {
    const html = renderToStaticMarkup(createElement(AppSchedulesTab, { slug: 'bg-probe', appName: 'bg-probe' }));
    expect(html).toContain('data-testid="background-state"');
    expect(html).toContain('data-state="loading"');
    expect(html).toContain('aria-busy="true"');
  });

  it('AC-pv-42: a failed first read shows the error with a retry action', () => {
    const html = renderToStaticMarkup(
      createElement(AppSchedulesTab, { slug: 'bg-probe', appName: 'bg-probe', initialError: 'core offline' }),
    );
    expect(html).toContain('data-state="error"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('core offline');
    expect(html).toContain('data-act="state-retry"');
    expect(html).not.toContain('data-state="loading"');
  });

  it('the manifest excerpt of declared schedules is valid JSON', () => {
    const excerpt = manifestExcerpt([schedule({ missed: 'skip', overlap: 'skip' })], '2.1');
    expect(JSON.parse(excerpt).schedules[0]).toMatchObject({ name: 'tick', route: '/api/cron/tick', missed: 'skip' });
  });
});

describe('the tab strip', () => {
  it('marks the current tab with aria-current and shows counts and Limits', () => {
    const html = renderToStaticMarkup(
      createElement(AppBackgroundTabs, {
        slug: 'bg-probe',
        active: 'schedules',
        counts: { schedules: 4, queues: 0, workers: 1 },
        onOpenLimits: vi.fn(),
      }),
    );
    expect(html).toMatch(/href="\/apps\/bg-probe\/schedules" data-tab="schedules" aria-current="page"/);
    expect(html).not.toMatch(/data-tab="runs" aria-current/);
    expect(html).toContain('>4<');
    expect(html).toContain('data-act="open-limits"');
    expect(html).toContain('Execuções');
  });
});

describe('i18n parity', () => {
  function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
  }

  it('background.schedules and background.tabs have the same keys in pt-BR and en', () => {
    for (const path of ['background.schedules', 'background.tabs']) {
      expect(keys(lookup(enMessages, path)).sort()).toEqual(keys(lookup(messages, path)).sort());
    }
  });
});
