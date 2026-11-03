import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 1 (CAP-pv-system-tasks) — the system tasks on the Heartbeat
// screen against IF-pv-04 (AC-pv-17): pause and resume go through the
// confirmation modal, cancel never reaches the core and confirm calls it
// once; "Run now" calls the core right away; there is no create and no
// delete. Server Actions are mocked: the subject is the screen, and their
// contract lives in `background-actions.test.ts`.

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

const actions = vi.hoisted(() => ({
  listSystemTasksAction: vi.fn(),
  pauseSystemTaskAction: vi.fn(),
  resumeSystemTaskAction: vi.fn(),
  runSystemTaskNowAction: vi.fn(),
}));
vi.mock('../../lib/background-actions.js', () => actions);

import {
  BackgroundConfirmDialog,
  confirmBackgroundAction,
  confirmDialogActions,
} from '../../components/features/background/BackgroundConfirmDialog.js';
import {
  SystemTaskRow,
  SystemTasksList,
  runSystemTaskCommand,
  systemTaskName,
  toggleConfirmCopy,
  toggleFor,
} from '../../components/features/background/SystemTasksList.js';
import type { SystemTask } from '../../lib/background-actions.js';

const t = translator('background.systemTasks');

function task(overrides: Partial<SystemTask> = {}): SystemTask {
  return {
    key: 'cert_retry',
    cron: '* * * * *',
    timezone: 'UTC',
    state: 'active',
    nextRunAt: '2026-10-01T12:01:00.000Z',
    lastRun: { id: '42', status: 'succeeded', at: '2026-10-01T12:00:00.000Z' },
    ...overrides,
  };
}

const row = (value: SystemTask) =>
  renderToStaticMarkup(
    createElement(SystemTaskRow, { task: value, locale: 'pt-BR', timeZone: 'UTC', onToggle: vi.fn(), onRunNow: vi.fn() }),
  );

/**
 * The screen's confirm flow without a DOM: the row asks for a toggle, the
 * modal's cancel or confirm path decides, and only confirm reaches the core.
 */
function openToggle(value: SystemTask) {
  const calls = { cancelled: 0 };
  let confirmed: Promise<unknown> | null = null;
  const handlers = {
    onCancel: () => {
      calls.cancelled += 1;
    },
    onConfirm: () => {
      confirmed = runSystemTaskCommand(toggleFor(value), value.key, actions);
    },
  };
  return {
    calls,
    dialog: (state = { armed: true, pending: false }) => confirmDialogActions(handlers, state),
    settled: () => confirmed,
  };
}

describe('AC-pv-17: pause and resume ask for confirmation', () => {
  it('pausing an active task, cancel closes the modal and never calls the core', () => {
    actions.pauseSystemTaskAction.mockReset();
    const flow = openToggle(task());
    flow.dialog().cancel();
    expect(flow.calls.cancelled).toBe(1);
    expect(flow.settled()).toBeNull();
    expect(actions.pauseSystemTaskAction).not.toHaveBeenCalled();
  });

  it('pausing an active task, confirm calls pause once with the persisted key', async () => {
    actions.pauseSystemTaskAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const flow = openToggle(task({ key: 'audit_retention' }));
    expect(flow.dialog().confirm()).toEqual({ allowed: true, blockedBy: null });
    await expect(flow.settled()).resolves.toEqual({ kind: 'ok', command: 'pause', key: 'audit_retention' });
    expect(actions.pauseSystemTaskAction).toHaveBeenCalledTimes(1);
    expect(actions.pauseSystemTaskAction).toHaveBeenCalledWith('audit_retention');
  });

  it('a paused task offers resume; confirm calls resume, cancel does not', async () => {
    actions.resumeSystemTaskAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    const paused = task({ state: 'paused', nextRunAt: null });
    expect(toggleFor(paused)).toBe('resume');

    const cancelled = openToggle(paused);
    cancelled.dialog().cancel();
    expect(actions.resumeSystemTaskAction).not.toHaveBeenCalled();

    const confirmed = openToggle(paused);
    confirmed.dialog().confirm();
    await expect(confirmed.settled()).resolves.toMatchObject({ kind: 'ok', command: 'resume' });
    expect(actions.resumeSystemTaskAction).toHaveBeenCalledWith('cert_retry');
    expect(actions.pauseSystemTaskAction).not.toHaveBeenCalledWith('cert_retry');
  });

  it('the confirm is not armed right after opening and does not fire twice while pending', () => {
    const onConfirm = vi.fn();
    expect(confirmBackgroundAction({ armed: false, pending: false }, onConfirm)).toEqual({
      allowed: false,
      blockedBy: 'not_armed',
    });
    expect(confirmBackgroundAction({ armed: true, pending: true }, onConfirm)).toEqual({
      allowed: false,
      blockedBy: 'pending',
    });
    expect(onConfirm).not.toHaveBeenCalled();
    const onCancel = vi.fn();
    confirmDialogActions({ onCancel, onConfirm }, { armed: true, pending: true }).cancel();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('the modal names action and object, states the consequence and carries the verb', () => {
    const copy = toggleConfirmCopy(task(), t);
    expect(copy).toMatchObject({
      title: 'Pausar Retentativa de certificado?',
      confirmLabel: 'Pausar tarefa',
      destructive: true,
    });
    expect(copy.consequence).toContain('não gera execuções');
    expect(copy.consequence).toContain('só-HTTP');
    expect(toggleConfirmCopy(task({ key: 'cert_watch', state: 'paused' }), t)).toMatchObject({
      title: 'Retomar Vigia de vencimento de certificados?',
      confirmLabel: 'Retomar tarefa',
      destructive: false,
    });

    const html = renderToStaticMarkup(
      createElement(BackgroundConfirmDialog, {
        open: true,
        ...copy,
        onCancel: vi.fn(),
        onConfirm: vi.fn(),
      }),
    );
    expect(html).toContain('Pausar Retentativa de certificado?');
    expect(html).toContain('data-act="confirm-cancel"');
    expect(html).toContain('>Cancelar<');
    expect(html).toContain('>Pausar tarefa<');
    expect(html).toContain('data-destructive="true"');
    // Server markup is the first frame: the confirm starts disarmed.
    expect(html).toMatch(/data-act="confirm-ok"[^>]*data-armed="false"[^>]*disabled=""/);
  });
});

describe('AC-pv-17: run now and the rows', () => {
  it('run now calls the core immediately, with no modal', async () => {
    actions.runSystemTaskNowAction.mockReset().mockResolvedValue({ ok: true, data: { ok: true } });
    await expect(runSystemTaskCommand('runNow', 'cert_watch', actions)).resolves.toEqual({
      kind: 'ok',
      command: 'runNow',
      key: 'cert_watch',
    });
    expect(actions.runSystemTaskNowAction).toHaveBeenCalledWith('cert_watch');
  });

  it('a core failure becomes an error outcome instead of throwing', async () => {
    actions.runSystemTaskNowAction.mockReset().mockResolvedValue({ ok: false, errorMessage: 'NOT_FOUND' });
    await expect(runSystemTaskCommand('runNow', 'x', actions)).resolves.toMatchObject({
      kind: 'error',
      message: 'NOT_FOUND',
    });
    actions.pauseSystemTaskAction.mockReset().mockRejectedValue(new Error('boom'));
    await expect(runSystemTaskCommand('pause', 'x', actions)).resolves.toMatchObject({ kind: 'error', message: 'boom' });
  });

  it('a row shows the persisted key, expression, next, last and state', () => {
    const html = row(task());
    expect(html).toContain('data-key="cert_retry"');
    expect(html).toContain('Retentativa de certificado');
    expect(html).toContain('* * * * * · UTC');
    expect(html).toContain('a cada minuto');
    expect(html).toContain('12:01');
    expect(html).toContain('última: succeeded às 12:00');
    expect(html).toContain('ativa');
    expect(html).toContain('>Pausar<');
    expect(html).toMatch(/data-act="run-task"(?![^>]*disabled)/);
  });

  it('a paused row offers resume and disables run now', () => {
    const html = row(task({ state: 'paused', nextRunAt: null, lastRun: null }));
    expect(html).toContain('data-state="paused"');
    expect(html).toContain('>Retomar<');
    expect(html).toContain('ainda não rodou');
    expect(html).toMatch(/data-act="run-task"[^>]*disabled=""/);
  });

  it('an unknown key shows the key itself', () => {
    expect(systemTaskName({ key: 'future_task' }, t)).toBe('future_task');
  });

  it('there is no create and no delete on the list', () => {
    const html = renderToStaticMarkup(
      createElement(SystemTasksList, { initialTasks: [task(), task({ key: 'runs_retention', cron: '30 3 * * *' })] }),
    );
    expect(html).toContain('Tarefas do sistema');
    expect(html.match(/data-testid="system-task"/g)).toHaveLength(2);
    expect(html).not.toMatch(/data-act="(create|delete|remove)[^"]*"/);
    expect(html).not.toMatch(/Criar|Excluir|Nova tarefa/);
    const source = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'background', 'SystemTasksList.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/(create|delete)SystemTask/i);
  });
});

describe('i18n parity', () => {
  function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
  }

  it('background.systemTasks and background.confirm have the same keys in pt-BR and en', () => {
    for (const ns of ['background.systemTasks', 'background.confirm']) {
      expect(keys(lookup(enMessages, ns)).sort()).toEqual(keys(lookup(messages, ns)).sort());
    }
  });
});
