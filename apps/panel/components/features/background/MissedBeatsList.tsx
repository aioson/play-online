import { useTranslations } from 'next-intl';

import type { MissedBeat } from '../../../lib/background-actions.js';
import { formatClock, formatDateTime, type FormatLocale } from '../../../lib/background-format.js';

// play-vivo Phase 1 (CAP-pv-heartbeat, AC-pv-05) — missed beats of the last
// 24 h as the core groups them: a range of minutes without a beat plus the
// known reason (`core_unreachable` written by the CLI, `core_restart` from the
// boot marker, `no_beat` when the scheduler did not call). A reason the panel
// does not know yet falls back to "unknown" instead of the raw code.

export const MISSED_REASONS = ['core_unreachable', 'core_restart', 'no_beat'] as const;
export type MissedReason = (typeof MISSED_REASONS)[number];

export function missedReasonKey(reason: string): MissedReason | 'unknown' {
  return (MISSED_REASONS as readonly string[]).includes(reason) ? (reason as MissedReason) : 'unknown';
}

/** Total minutes without a beat in the window, for the state card summary. */
export function missedMinutes(missedBeats: readonly MissedBeat[]): number {
  return missedBeats.reduce((total, beat) => total + beat.count, 0);
}

export interface MissedBeatsListProps {
  missedBeats: readonly MissedBeat[];
  locale: FormatLocale;
  timeZone?: string;
}

export function MissedBeatsList({ missedBeats, locale, timeZone }: MissedBeatsListProps) {
  const t = useTranslations('background.heartbeat.missed');
  // Newest first: it is what the operator just repaired.
  const ordered = [...missedBeats].sort((a, b) => Date.parse(b.from) - Date.parse(a.from));

  return (
    <section className="rounded-md border border-border bg-card" aria-labelledby="missed-beats-title">
      <div className="border-b border-border px-4 py-3">
        <p id="missed-beats-title" className="font-mono text-xs uppercase tracking-wider text-muted">
          {t('title')}
        </p>
      </div>
      {ordered.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted" data-testid="missed-beats-empty">
          {t('empty')}
        </p>
      ) : (
        <ul data-testid="missed-beats">
          {ordered.map((beat) => {
            const from = formatDateTime(beat.from, { locale, timeZone });
            const range =
              beat.from === beat.to ? from : t('range', { from, to: formatClock(beat.to, { locale, timeZone }) });
            return (
              <li
                key={`${beat.from}-${beat.reason}`}
                className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-center gap-3 border-b border-border px-4 py-3 text-sm border-l-2 border-l-warning last:border-b-0 max-sm:grid-cols-1"
                data-reason={missedReasonKey(beat.reason)}
              >
                <span className="font-mono text-xs text-secondary">{range}</span>
                <span className="text-fg">
                  {t(`reasons.${missedReasonKey(beat.reason)}`)}{' '}
                  <span className="text-muted">{t('count', { count: beat.count })}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
