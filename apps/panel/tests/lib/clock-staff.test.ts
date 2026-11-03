import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo Phase 1 (CAP-pv-heartbeat) — the clock staff of the Heartbeat
// screen: one tick per beat, one gap per missed beat, one note per run in its
// status tone, accessible labels and the still frame under reduced motion.
// Messages are the ones the panel ships.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(
  readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8'),
) as Record<string, unknown>;

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = path.split('.').reduce<unknown>((value, part) => {
      if (typeof value !== 'object' || value === null) return undefined;
      return (value as Record<string, unknown>)[part];
    }, messages);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return Object.entries(values ?? {}).reduce<string>(
      (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
      message,
    );
  },
}));

import {
  ClockStaff,
  NOTE_TONE_CLASS,
  STAFF_LINES,
  buildStaffModel,
  noteTone,
} from '../../components/features/background/ClockStaff.js';
import type { StaffWindow } from '../../lib/background-actions.js';

/** 60 minutes from 11:00 UTC (08:00 in Brasília); 11:02 and 11:03 without a beat. */
function window60(notes: Record<number, Array<{ runId: string; status: string }>> = {}): StaffWindow {
  const start = Date.parse('2026-10-01T11:00:00.000Z');
  return {
    minutes: Array.from({ length: 60 }, (_, index) => ({
      minute: new Date(start + index * 60_000).toISOString(),
      beat: index !== 2 && index !== 3,
      notes: notes[index] ?? [],
    })),
  };
}

function render(props: Parameters<typeof ClockStaff>[0]) {
  return renderToStaticMarkup(createElement(ClockStaff, props));
}

describe('staff geometry', () => {
  it('draws one tick per beat and one gap per missed beat, oldest on the left', () => {
    const shuffled = window60();
    shuffled.minutes.reverse();
    const model = buildStaffModel(shuffled);
    expect(model.ticks).toHaveLength(58);
    expect(model.gaps).toHaveLength(2);
    expect(model.counts).toMatchObject({ beats: 58, gaps: 2 });
    expect(model.firstMinute).toBe('2026-10-01T11:00:00.000Z');
    expect(model.lastMinute).toBe('2026-10-01T11:59:00.000Z');
    expect(model.ticks[0]?.x).toBe(14);
    expect(model.ticks[model.ticks.length - 1]?.x).toBe(634);
    expect(model.gaps.map((gap) => gap.minute)).toEqual([
      '2026-10-01T11:02:00.000Z',
      '2026-10-01T11:03:00.000Z',
    ]);
  });

  it('stacks the notes of one minute on the five lines, 8 px apart', () => {
    expect(STAFF_LINES).toEqual([16, 24, 32, 40, 48]);
    const notes = Array.from({ length: 6 }, (_, i) => ({ runId: `r${i}`, status: 'succeeded' }));
    const model = buildStaffModel(window60({ 10: notes }));
    expect(model.notes.map((note) => note.y)).toEqual([16, 24, 32, 40, 48, 48]);
    expect(new Set(model.notes.map((note) => note.x)).size).toBe(1);
  });

  it('gives each run status its tone and counts ok, failed and skipped', () => {
    expect(noteTone('succeeded')).toBe('ok');
    expect(noteTone('failed')).toBe('failed');
    expect(noteTone('timed_out')).toBe('failed');
    expect(noteTone('retrying')).toBe('retrying');
    expect(noteTone('running')).toBe('active');
    expect(noteTone('queued')).toBe('active');
    expect(noteTone('skipped')).toBe('skipped');
    expect(noteTone('missed')).toBe('skipped');
    expect(noteTone('cancelled')).toBe('skipped');

    const model = buildStaffModel(
      window60({
        5: [{ runId: 'a', status: 'succeeded' }],
        6: [{ runId: 'b', status: 'failed' }, { runId: 'c', status: 'timed_out' }],
        7: [{ runId: 'd', status: 'missed' }],
        8: [{ runId: 'e', status: 'running' }],
      }),
    );
    expect(model.counts).toMatchObject({ runs: 5, ok: 1, failed: 2, skipped: 1 });
  });

  it('paints only skin slots, never a literal colour', () => {
    for (const className of Object.values(NOTE_TONE_CLASS)) {
      expect(className).not.toMatch(/#[0-9a-f]{3,6}|rgb\(/i);
    }
    expect(NOTE_TONE_CLASS.ok).toContain('fill-success');
    expect(NOTE_TONE_CLASS.failed).toContain('fill-danger');
    expect(NOTE_TONE_CLASS.retrying).toContain('fill-warning');
  });
});

describe('ClockStaff render', () => {
  const staffWindow = window60({
    5: [{ runId: 'run-ok', status: 'succeeded' }],
    6: [{ runId: 'run-failed', status: 'failed' }],
    59: [{ runId: 'run-live', status: 'running' }],
  });

  it('renders five 1 px lines, the 2 px measure bar in the product slot, ticks and gaps', () => {
    const html = render({ window: staffWindow, locale: 'pt-BR' });
    expect(html.match(/data-part="staff-line"/g)).toHaveLength(5);
    expect(html).toMatch(/<rect class="fill-product" data-part="measure-bar" x="0" y="16" width="2" height="32"/);
    expect(html.match(/data-part="beat"/g)).toHaveLength(58);
    expect(html.match(/data-part="gap"/g)).toHaveLength(2);
    expect(html).toContain('08:02 · batida não chegou');
  });

  it('labels the staff, each note and the time axis for assistive tech', () => {
    const html = render({ window: staffWindow, locale: 'pt-BR' });
    expect(html).toContain('role="img"');
    expect(html).toContain(
      'aria-label="Pauta do relógio, últimos 60 minutos: 58 batidas, 2 minutos sem batida, 3 execuções."',
    );
    expect(html).toContain('08:05 · ok');
    expect(html).toContain('08:06 · falhou');
    expect(html).toContain('08:59 · rodando');
    expect(html).toContain('08:00');
    expect(html).toContain('08:59 agora');
    expect(html).toContain('Cada risco é uma batida do marca-passo');
  });

  it('notes carry their state tone; running notes pulse with a reduced-motion still frame', () => {
    const html = render({ window: staffWindow, locale: 'pt-BR' });
    expect(html).toMatch(/class="fill-success" data-part="note" data-tone="ok" data-run-id="run-ok"/);
    expect(html).toMatch(/class="fill-danger" data-part="note" data-tone="failed" data-run-id="run-failed"/);
    expect(html).toMatch(/class="[^"]*animate-pulse motion-reduce:animate-none[^"]*" data-part="note" data-tone="active"/);
  });

  it('a note opens the run detail only when a handler is wired', () => {
    const passive = render({ window: staffWindow, locale: 'pt-BR' });
    expect(passive).not.toContain('role="button"');

    const interactive = render({ window: staffWindow, locale: 'pt-BR', onOpenRun: () => undefined });
    expect(interactive.match(/role="button"/g)).toHaveLength(3);
    expect(interactive).toContain('tabindex="0"');
    expect(interactive).toContain('aria-label="08:06 · falhou"');
  });

  it('shows the empty line while the core has not answered', () => {
    expect(render({ window: undefined, locale: 'pt-BR' })).toContain('A pauta aparece quando o core responder.');
  });
});
