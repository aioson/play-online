'use client';

import type { KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';

import type { StaffWindow } from '../../../lib/background-actions.js';
import { formatClock, type FormatLocale } from '../../../lib/background-format.js';
import { cn } from '../../../lib/cn.js';

// play-vivo Phase 1 (CAP-pv-heartbeat) — the clock staff, the signature of the
// Heartbeat screen. Five 1 px lines 8 px apart, a 2 px measure bar in the
// product slot on the left, one tick per minute whose beat arrived and a
// dashed gap where it did not. Each run is a note in the tone of its status;
// activating a note opens the run detail. The geometry comes from a pure
// function (`buildStaffModel`) so the screen and the tests see the same staff.

export const STAFF_WIDTH = 640;
export const STAFF_HEIGHT = 64;
/** The five staff lines: 1 px each, 8 px apart. */
export const STAFF_LINES = [16, 24, 32, 40, 48] as const;
const X_START = 14;
const X_END = STAFF_WIDTH - 6;

export type NoteTone = 'ok' | 'failed' | 'retrying' | 'skipped' | 'active';

/** Note tone by run status (the same grouping as the Runs list). */
export function noteTone(status: string): NoteTone {
  switch (status) {
    case 'succeeded':
      return 'ok';
    case 'failed':
    case 'timed_out':
      return 'failed';
    case 'retrying':
      return 'retrying';
    case 'queued':
    case 'running':
      return 'active';
    default:
      // skipped, missed, cancelled and anything new: hollow, neutral note.
      return 'skipped';
  }
}

/** SVG classes per tone; skin slots only, never a literal colour. */
export const NOTE_TONE_CLASS: Record<NoteTone, string> = {
  ok: 'fill-success',
  failed: 'fill-danger',
  retrying: 'fill-warning',
  skipped: 'fill-card stroke-app-idle',
  // Running or queued pulses; under reduced motion it holds a still frame.
  active: 'fill-success animate-pulse motion-reduce:animate-none',
};

export interface StaffTick {
  minute: string;
  x: number;
}

export interface StaffGap {
  minute: string;
  x: number;
  width: number;
}

export interface StaffNote {
  runId: string;
  status: string;
  tone: NoteTone;
  minute: string;
  x: number;
  y: number;
}

export interface StaffModel {
  ticks: StaffTick[];
  gaps: StaffGap[];
  notes: StaffNote[];
  firstMinute: string | null;
  lastMinute: string | null;
  counts: { beats: number; gaps: number; runs: number; ok: number; failed: number; skipped: number };
}

/**
 * Staff geometry for a core window. Minutes run oldest (left) to newest
 * ("now", right); notes of the same minute climb one line each, up to five.
 */
export function buildStaffModel(window: StaffWindow): StaffModel {
  const minutes = [...window.minutes].sort((a, b) => Date.parse(a.minute) - Date.parse(b.minute));
  const step = minutes.length > 1 ? (X_END - X_START) / (minutes.length - 1) : 0;
  const model: StaffModel = {
    ticks: [],
    gaps: [],
    notes: [],
    firstMinute: minutes[0]?.minute ?? null,
    lastMinute: minutes[minutes.length - 1]?.minute ?? null,
    counts: { beats: 0, gaps: 0, runs: 0, ok: 0, failed: 0, skipped: 0 },
  };

  minutes.forEach((entry, index) => {
    const x = Number((X_START + index * step).toFixed(1));
    if (entry.beat) {
      model.ticks.push({ minute: entry.minute, x });
      model.counts.beats += 1;
    } else {
      const width = Math.max(2, step - 2);
      model.gaps.push({ minute: entry.minute, x: Number((x - width / 2).toFixed(1)), width: Number(width.toFixed(1)) });
      model.counts.gaps += 1;
    }
    entry.notes.forEach((note, line) => {
      const tone = noteTone(note.status);
      const y = STAFF_LINES[Math.min(line, STAFF_LINES.length - 1)] as number;
      model.notes.push({ runId: note.runId, status: note.status, tone, minute: entry.minute, x, y });
      model.counts.runs += 1;
      if (tone === 'ok') model.counts.ok += 1;
      else if (tone === 'failed') model.counts.failed += 1;
      else if (tone === 'skipped') model.counts.skipped += 1;
    });
  });

  return model;
}

const KNOWN_STATUSES = new Set([
  'queued',
  'running',
  'succeeded',
  'retrying',
  'failed',
  'timed_out',
  'skipped',
  'missed',
  'cancelled',
]);

type Translate = (key: string, values?: Record<string, string | number>) => string;

function StaffKpis({ counts, t }: { counts: StaffModel['counts']; t: Translate }) {
  return (
    <p className="flex flex-wrap gap-4 font-mono text-xs text-secondary" data-testid="clock-staff-kpis">
      <span>
        <b className="font-medium text-fg">{counts.runs}</b> {t('kpis.runs')}
      </span>
      <span>
        <b className="font-medium text-fg">{counts.ok}</b> {t('kpis.ok')}
      </span>
      <span>
        <b className="font-medium text-danger">{counts.failed}</b> {t('kpis.failed')}
      </span>
      <span>
        <b className="font-medium text-fg">{counts.skipped}</b> {t('kpis.skipped')}
      </span>
    </p>
  );
}

function StaffGrid() {
  return (
    <>
      <rect className="fill-product" data-part="measure-bar" x={0} y={16} width={2} height={32} />
      {STAFF_LINES.map((y) => (
        <line
          key={y}
          className="stroke-border-strong"
          data-part="staff-line"
          x1={6}
          x2={STAFF_WIDTH}
          y1={y}
          y2={y}
          strokeWidth={1}
          shapeRendering="crispEdges"
        />
      ))}
    </>
  );
}

function StaffBeats({ model, clock, t }: { model: StaffModel; clock: (value: string) => string; t: Translate }) {
  return (
    <g data-part="history">
      {model.ticks.map((tick) => (
        <line
          key={tick.minute}
          className="stroke-product"
          data-part="beat"
          x1={tick.x}
          x2={tick.x}
          y1={10}
          y2={54}
          strokeWidth={1}
          strokeOpacity={0.42}
          shapeRendering="crispEdges"
        />
      ))}
      {model.gaps.map((gap) => (
        <rect
          key={gap.minute}
          className="fill-warning/15 stroke-warning"
          data-part="gap"
          x={gap.x}
          y={12}
          width={gap.width}
          height={40}
          rx={2}
          strokeWidth={1}
          strokeDasharray="2 2"
        >
          <title>{t('gap', { time: clock(gap.minute) })}</title>
        </rect>
      ))}
    </g>
  );
}

function StaffNoteMark({ note, label, onOpenRun }: { note: StaffNote; label: string; onOpenRun?: (runId: string) => void }) {
  const interaction = onOpenRun
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-label': label,
        onClick: () => onOpenRun(note.runId),
        onKeyDown: (event: KeyboardEvent<SVGCircleElement>) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          onOpenRun(note.runId);
        },
      }
    : {};
  return (
    <circle
      className={cn(NOTE_TONE_CLASS[note.tone], onOpenRun && 'cursor-pointer focus:outline-none')}
      data-part="note"
      data-tone={note.tone}
      data-run-id={note.runId}
      cx={note.x}
      cy={note.y}
      r={3.4}
      strokeWidth={note.tone === 'skipped' ? 1.4 : undefined}
      {...interaction}
    >
      <title>{label}</title>
    </circle>
  );
}

function StaffLegend({ t }: { t: Translate }) {
  const dot = 'inline-block h-2 w-2 rounded-full';
  const items: Array<[string, string]> = [
    [`${dot} bg-success`, t('legend.ok')],
    [`${dot} bg-danger`, t('legend.failed')],
    [`${dot} bg-warning`, t('legend.retrying')],
    [`${dot} border border-app-idle`, t('legend.skipped')],
    ['inline-block h-3 w-3 rounded-[2px] border border-dashed border-warning bg-warning/15', t('legend.gap')],
  ];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 font-mono text-xs text-muted" aria-label={t('eyebrow')}>
      {items.map(([swatch, label]) => (
        <li key={label} className="inline-flex items-center gap-2">
          <i className={swatch} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}

export interface ClockStaffProps {
  window: StaffWindow | undefined;
  locale: FormatLocale;
  timeZone?: string;
  /** Opens the run detail; without it the notes are not interactive. */
  onOpenRun?: (runId: string) => void;
  className?: string;
}

export function ClockStaff({ window, locale, timeZone, onOpenRun, className }: ClockStaffProps) {
  const t = useTranslations('background.heartbeat.staff') as Translate;
  const clock = (value: string) => formatClock(value, { locale, timeZone });
  const statusLabel = (status: string) => t(`status.${KNOWN_STATUSES.has(status) ? status : 'unknown'}`);

  if (!window || window.minutes.length === 0) {
    return (
      <section className={cn('rounded-md border border-border bg-card p-4', className)} aria-label={t('eyebrow')}>
        <p className="font-mono text-xs uppercase tracking-wider text-muted">{t('eyebrow')}</p>
        <p className="mt-2 text-sm text-muted">{t('empty')}</p>
      </section>
    );
  }

  const model = buildStaffModel(window);
  const summary = t('aria', { beats: model.counts.beats, gaps: model.counts.gaps, runs: model.counts.runs });

  return (
    <section
      className={cn('flex flex-col gap-3 rounded-md border border-border bg-card p-4', className)}
      aria-labelledby="clock-staff-title"
      data-testid="clock-staff"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="clock-staff-title" className="font-mono text-xs uppercase tracking-wider text-muted">
          {t('eyebrow')}
        </p>
        <StaffKpis counts={model.counts} t={t} />
      </div>
      <p className="text-sm text-secondary">{t('explain')}</p>
      <svg
        className="block h-[72px] w-full overflow-visible max-sm:h-16"
        viewBox={`0 0 ${STAFF_WIDTH} ${STAFF_HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={summary}
      >
        <StaffGrid />
        <StaffBeats model={model} clock={clock} t={t} />
        {model.notes.map((note) => (
          <StaffNoteMark
            key={note.runId}
            note={note}
            label={t('note', { time: clock(note.minute), status: statusLabel(note.status) })}
            onOpenRun={onOpenRun}
          />
        ))}
        <text className="fill-muted font-mono text-[10px]" x={14} y={63}>
          {clock(model.firstMinute!)}
        </text>
        <text className="fill-muted font-mono text-[10px]" x={STAFF_WIDTH - 6} y={63} textAnchor="end">
          {t('now', { time: clock(model.lastMinute!) })}
        </text>
      </svg>
      <StaffLegend t={t} />
    </section>
  );
}
