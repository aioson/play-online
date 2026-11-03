import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 3 (CAP-pv-app-limits) — the Limits drawer of an app
// (AC-pv-40): the current values rendered with "In use: N", the minimum
// interval limited to 1, 5 or 15 minutes, the concurrent runs with the note on
// the 512 MB limit, one specific message per field marked with
// `aria-invalid` and `aria-describedby`, and the save sending the limits of
// the right app. Server Actions are mocked: the subject is the drawer and what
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

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import {
  AppBackgroundSection,
  AppLimitsDrawer,
  AppLimitsFields,
  AppLimitsReadError,
  appLimitsHref,
  draftFrom,
  limitsFieldFromError,
  saveAppLimits,
  validateLimitsDraft,
  validateLimitsField,
  type AppLimitsActions,
  type AppLimitsView,
} from '../../components/features/background/AppLimitsDrawer.js';

const t = translator('background.limits');

const VIEW: AppLimitsView = { maxSchedules: 10, minIntervalMinutes: 5, maxConcurrentRuns: 2, inUse: 4, pausedByLimit: 0 };

function renderFields(props: Partial<Parameters<typeof AppLimitsFields>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(AppLimitsFields, { idPrefix: 'li', draft: draftFrom(VIEW), inUse: VIEW.inUse, ...props }),
  );
}

describe('AC-pv-40 — the Limits drawer renders the current values', () => {
  it('fills the three fields with the limits of the app and shows "Em uso: N"', () => {
    const html = renderFields();
    expect(html).toMatch(/id="li-maxSchedules"[^>]*value="10"|value="10"[^>]*id="li-maxSchedules"/);
    expect(html).toMatch(/id="li-maxConcurrentRuns"[^>]*value="2"|value="2"[^>]*id="li-maxConcurrentRuns"/);
    expect(html).toContain('<option value="5" selected="">');
    expect(html).toContain(t('maxSchedulesHint', { inUse: 4 }));
    expect(html).toContain('Em uso: 4. De 1 a 50.');
    expect(html).toContain('512 MB');
  });

  it('offers only 1, 5 and 15 minutes as the minimum interval', () => {
    const html = renderFields();
    const options = [...html.matchAll(/<option value="(\d+)"/g)].map((match) => match[1]);
    expect(options).toEqual(['1', '5', '15']);
  });

  it('ties each field to its hint and starts without aria-invalid', () => {
    const html = renderFields();
    expect(html).toContain('aria-describedby="li-maxSchedules-hint"');
    expect(html).toContain('aria-describedby="li-maxConcurrentRuns-hint"');
    expect(html).not.toContain('aria-invalid');
  });

  it('notes how many schedules the limit paused', () => {
    expect(renderFields({ pausedByLimit: 2 })).toContain('data-field="paused-by-limit"');
    expect(renderFields()).not.toContain('data-field="paused-by-limit"');
  });

  it('starts loading when opened: the values come from the core, never a fixture', () => {
    const actions: AppLimitsActions = { getAppLimits: vi.fn(), setAppLimits: vi.fn() };
    const html = renderToStaticMarkup(
      createElement(AppLimitsDrawer, { open: true, slug: 'bg-probe', appName: 'bg-probe', actions, onClose: () => {} }),
    );
    expect(html).toContain(t('loading'));
    expect(html).toContain(t('title', { app: 'bg-probe' }));
    expect(html).toMatch(/data-act="save-limits"[^>]*disabled=""|disabled=""[^>]*data-act="save-limits"/);
  });
});

describe('AC-pv-40 — validation in the field with a specific message', () => {
  it('maximum of schedules: integer, 1 to 50, never below the declared ones', () => {
    expect(validateLimitsField('maxSchedules', 'abc', 4)).toEqual({ key: 'notInteger', values: { max: 50 } });
    expect(validateLimitsField('maxSchedules', '2.5', 4)).toEqual({ key: 'notInteger', values: { max: 50 } });
    expect(validateLimitsField('maxSchedules', '0', 0)).toEqual({ key: 'outOfRange', values: { max: 50 } });
    expect(validateLimitsField('maxSchedules', '51', 4)).toEqual({ key: 'outOfRange', values: { max: 50 } });
    expect(validateLimitsField('maxSchedules', '3', 4)).toEqual({ key: 'belowDeclared', values: { inUse: 4 } });
    expect(validateLimitsField('maxSchedules', '4', 4)).toBeNull();
    expect(validateLimitsField('maxSchedules', '50', 4)).toBeNull();
  });

  it('minimum interval: only 1, 5 or 15', () => {
    expect(validateLimitsField('minIntervalMinutes', '1', 0)).toBeNull();
    expect(validateLimitsField('minIntervalMinutes', '15', 0)).toBeNull();
    expect(validateLimitsField('minIntervalMinutes', '10', 0)).toEqual({ key: 'notAllowed' });
  });

  it('concurrent runs: integer, 1 to 10', () => {
    expect(validateLimitsField('maxConcurrentRuns', '', 0)).toEqual({ key: 'notInteger', values: { max: 10 } });
    expect(validateLimitsField('maxConcurrentRuns', '11', 0)).toEqual({ key: 'outOfRange', values: { max: 10 } });
    expect(validateLimitsField('maxConcurrentRuns', '10', 0)).toBeNull();
  });

  it('marks the broken field with aria-invalid and its specific message', () => {
    const draft = { ...draftFrom(VIEW), maxSchedules: '3', maxConcurrentRuns: '11' };
    const result = validateLimitsDraft(draft, 4);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const html = renderFields({ draft, errors: result.errors });
    expect(html).toContain('aria-describedby="li-maxSchedules-hint li-maxSchedules-error"');
    expect(html).toContain('id="li-maxSchedules-error"');
    expect(html).toContain('O app já declarou 4 agendas; o máximo não pode ficar abaixo disso.');
    expect(html).toContain('aria-describedby="li-maxConcurrentRuns-hint li-maxConcurrentRuns-error"');
    expect(html).toContain('Use um número de 1 a 10.');
    expect(html.match(/aria-invalid="true"/g)).toHaveLength(2);
  });

  it('puts a core refusal under the field it names', () => {
    expect(limitsFieldFromError('maxSchedules: O app declara 4 agendas')).toBe('maxSchedules');
    expect(limitsFieldFromError('internal API 500')).toBeNull();
    const html = renderFields({ errors: { maxConcurrentRuns: { key: 'server' } }, serverMessage: 'recusado pelo core' });
    expect(html).toContain('recusado pelo core');
    expect(html).toContain('aria-invalid="true"');
  });
});

describe('AC-pv-42 — app limits read errors can be retried', () => {
  it('shows the shared read-error guidance and retry action', () => {
    const html = renderToStaticMarkup(
      createElement(AppLimitsReadError, { message: 'core unavailable', onRetry: () => {} }),
    );
    expect(html).toContain('data-state="error"');
    expect(html).toContain('core unavailable');
    expect(html).toContain('data-act="state-retry"');
    expect(html).toContain('Tentar de novo');
  });
});

describe('AC-pv-40 — saving sends the limits of the right app', () => {
  it('does not call the core while a field is invalid', async () => {
    const setAppLimits = vi.fn();
    const outcome = await saveAppLimits('bg-probe', { ...draftFrom(VIEW), maxSchedules: '60' }, 4, { setAppLimits });
    expect(outcome.kind).toBe('invalid');
    expect(setAppLimits).not.toHaveBeenCalled();
  });

  it('sends the slug and the three numbers, and returns the view of the core', async () => {
    const saved: AppLimitsView = { ...VIEW, maxSchedules: 4, minIntervalMinutes: 15, maxConcurrentRuns: 3, pausedByLimit: 1 };
    const setAppLimits = vi.fn().mockResolvedValue({ ok: true, data: saved });
    const draft = { maxSchedules: ' 4 ', minIntervalMinutes: '15', maxConcurrentRuns: '3' };
    const outcome = await saveAppLimits('bg-probe', draft, 4, { setAppLimits });
    expect(setAppLimits).toHaveBeenCalledTimes(1);
    expect(setAppLimits).toHaveBeenCalledWith('bg-probe', { maxSchedules: 4, minIntervalMinutes: 15, maxConcurrentRuns: 3 });
    expect(outcome).toEqual({ kind: 'ok', limits: saved });
  });

  it('keeps the field of a refusal from the core', async () => {
    const setAppLimits = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 400, errorMessage: 'maxConcurrentRuns fora da faixa', code: 'BAD_REQUEST' });
    const outcome = await saveAppLimits('bg-probe', draftFrom(VIEW), 4, { setAppLimits });
    expect(outcome).toEqual({ kind: 'error', field: 'maxConcurrentRuns', message: 'maxConcurrentRuns fora da faixa' });
  });
});

describe('the tab strip mounts the Limits button', () => {
  it('shows "Limites" on the app section and points the sub-routes to the drawer', () => {
    const html = renderToStaticMarkup(
      createElement(AppBackgroundSection, { slug: 'bg-probe', appName: 'bg-probe', active: 'runs' }),
    );
    expect(html).toContain('data-act="open-limits"');
    expect(html).toContain('href="/apps/bg-probe/runs" data-tab="runs" aria-current="page"');
    expect(appLimitsHref('bg-probe')).toBe('/apps/bg-probe/schedules?limits=open');
  });
});

describe('i18n parity of background.limits', () => {
  it('has the same keys in pt-BR and en', () => {
    const keys = (bundle: Record<string, unknown>, prefix = ''): string[] =>
      Object.entries(bundle).flatMap(([key, value]) =>
        typeof value === 'object' && value !== null
          ? keys(value as Record<string, unknown>, `${prefix}${key}.`)
          : [`${prefix}${key}`],
      );
    const pt = keys(lookup(messages, 'background.limits') as Record<string, unknown>).sort();
    const en = keys(lookup(enMessages, 'background.limits') as Record<string, unknown>).sort();
    expect(en).toEqual(pt);
    expect(lookup(enMessages, 'background.tabs.section')).toBeTypeOf('string');
  });
});
