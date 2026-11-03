'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Activity, Check, Copy } from 'lucide-react';

import {
  getHeartbeatStatusAction,
  getStaffAction,
  testHeartbeatAction,
  type HeartbeatState,
  type HeartbeatStatus as HeartbeatStatusData,
  type StaffWindow,
  type TestBeatResult,
} from '../../../lib/background-actions.js';
import {
  formatClock,
  formatDuration,
  formatRelativeMinutes,
  formatUtcClock,
  type FormatLocale,
} from '../../../lib/background-format.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { cn } from '../../../lib/cn.js';
import { Button } from '../../ui/button.js';
import { ClockStaff } from './ClockStaff.js';
import { MissedBeatsList, missedMinutes } from './MissedBeatsList.js';
import { useBackgroundPoll } from './useBackgroundPoll.js';

// play-vivo Phase 1 (CAP-pv-heartbeat) — the Heartbeat state card and the
// panel that keeps it live. The state comes ready from the core (IF-pv-03):
// up to 2 min without a beat is "beating", 2 to 5 "late", above 5 "stopped
// for N min" (AC-pv-03). Outside "beating" the card shows how many runs are
// waiting and, on a VPS, the repair command with copy; hosted mode has
// nothing to run. When the beat returns, the recovery banner counts recovered
// and skipped runs (AC-pv-04). "Test a beat now" records a manual beat and
// shows the time and the core response time (AC-pv-05).

export type HeartbeatTone = 'vivo' | 'aviso' | 'perigo';

/** Slot tone per state: vivo when beating, aviso when late, perigo when stopped. */
export function heartbeatTone(state: HeartbeatState): HeartbeatTone {
  if (state === 'beating') return 'vivo';
  if (state === 'late') return 'aviso';
  return 'perigo';
}

const TONE_TEXT: Record<HeartbeatTone, string> = {
  vivo: 'text-success',
  aviso: 'text-warning',
  perigo: 'text-danger',
};

/**
 * IF-pv-03 also carries the installation state from the operator's last beat
 * (Phase 6). Read here so a core without it still counts as active.
 */
export function isInstallationSuspended(status: HeartbeatStatusData): boolean {
  return (status as HeartbeatStatusData & { installationState?: string }).installationState === 'suspended';
}

/** The repair command only shows on a VPS that is not beating. */
export function repairCommandFor(status: HeartbeatStatusData): string | null {
  if (status.state === 'beating' || status.mode !== 'vps') return null;
  return status.repairCommand ?? null;
}

export type TestBeatOutcome =
  | { kind: 'ok'; result: TestBeatResult }
  | { kind: 'error'; message: string };

/** Runs the test beat and returns what the screen shows, never throwing. */
export async function runTestBeat(
  action: () => Promise<InternalApiResult<TestBeatResult>>,
): Promise<TestBeatOutcome> {
  try {
    const result = await action();
    return result.ok ? { kind: 'ok', result: result.data } : { kind: 'error', message: result.errorMessage };
  } catch (cause) {
    return { kind: 'error', message: cause instanceof Error ? cause.message : String(cause) };
  }
}

/** Copies to the clipboard; `false` when the browser refuses. */
export async function copyText(
  text: string,
  clipboard: Pick<Clipboard, 'writeText'> | undefined = globalThis.navigator?.clipboard,
): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface FormatProps {
  locale: FormatLocale;
  timeZone?: string;
}

export function TestBeatMessage({ outcome, locale, timeZone }: FormatProps & { outcome: TestBeatOutcome }) {
  const t = useTranslations('background.heartbeat.test');
  if (outcome.kind === 'error') {
    return (
      <p role="alert" className="text-sm text-danger" data-testid="test-beat-result" data-outcome="error">
        {t('failed', { message: outcome.message })}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm text-secondary" data-testid="test-beat-result" data-outcome="ok">
      {t('result', {
        time: formatClock(outcome.result.at, { locale, timeZone, seconds: true }),
        coreMs: formatDuration(outcome.result.coreMs, locale),
        roundTrip: formatDuration(outcome.result.roundTripMs, locale),
      })}
    </p>
  );
}

export function RepairCommand({ command }: { command: string }) {
  const t = useTranslations('background.heartbeat');
  const [copied, setCopied] = useState<boolean | null>(null);

  return (
    <div className="flex flex-col gap-2" data-testid="repair-command">
      <span className="text-xs font-semibold text-label">{t('repairLabel')}</span>
      <div className="flex items-center gap-2 rounded-sm border border-border-strong bg-subtle py-2 pl-3 pr-2">
        <code className="min-w-0 flex-1 break-all font-mono text-sm text-fg">{command}</code>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-act="copy-repair"
          onClick={async () => setCopied(await copyText(command))}
        >
          {copied ? <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
          {copied ? t('copied') : t('copy')}
        </Button>
      </div>
      {copied === false ? (
        <p role="alert" className="text-xs text-danger">
          {t('copyFailed')}
        </p>
      ) : null}
      <p className="text-xs text-muted">{t('repairHelp')}</p>
    </div>
  );
}

export interface HeartbeatStatusCardProps extends FormatProps {
  status: HeartbeatStatusData;
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** Headline and explanatory line for the current state. */
export function describeHeartbeat(
  status: HeartbeatStatusData,
  t: Translate,
  { locale, timeZone }: FormatProps,
): { headline: string; hint: string | null } {
  const minutes = status.minutesSinceBeat ?? 0;
  // A hosted Play hears the beat from the operator, not from a VPS timer.
  const hints = status.mode === 'hosted' ? 'hosted.' : '';
  if (status.lastBeatAt === null) return { headline: t('state.never'), hint: t(`${hints}neverHint`) };
  if (status.state === 'late') {
    return {
      headline: t('state.late'),
      hint: t(`${hints}lateHint`, { relative: formatRelativeMinutes(minutes, locale) }),
    };
  }
  if (status.state === 'stopped') {
    return {
      headline: t('state.stopped', { minutes }),
      hint: t(`${hints}stoppedHint`, { time: formatClock(status.lastBeatAt, { locale, timeZone }) }),
    };
  }
  return { headline: t('state.beating'), hint: null };
}

function HeartbeatDetails({ status, t }: { status: HeartbeatStatusData; t: Translate }) {
  return (
    <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      <dt className="text-muted">{t('details.mode')}</dt>
      <dd className="m-0">{status.mode === 'vps' ? t('details.modeVps') : t('details.modeHosted')}</dd>
      <dt className="text-muted">{t('details.source')}</dt>
      <dd className="m-0">{status.lastBeatSource ? t(`sources.${status.lastBeatSource}`) : '—'}</dd>
      <dt className="text-muted">{t('details.timezone')}</dt>
      <dd className="m-0">{t('details.timezoneValue')}</dd>
      <dt className="text-muted">{t('details.missed24h')}</dt>
      <dd className="m-0">{t('details.missedCount', { count: missedMinutes(status.missedBeats) })}</dd>
    </dl>
  );
}

export function HeartbeatStatusCard({ status, locale, timeZone }: HeartbeatStatusCardProps) {
  const t = useTranslations('background.heartbeat') as Translate;
  const tone = heartbeatTone(status.state);
  const repair = repairCommandFor(status);
  const hosted = status.mode === 'hosted';
  const suspended = hosted && isInstallationSuspended(status);
  const { headline, hint } = describeHeartbeat(status, t, { locale, timeZone });

  return (
    <section
      className="grid gap-4 rounded-md border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
      aria-label={t('statusLabel')}
      data-testid="heartbeat-status"
      data-state={status.state}
      data-mode={status.mode}
      data-tone={tone}
      data-installation={suspended ? 'suspended' : undefined}
    >
      <div className="flex flex-col gap-2">
        <p className={cn('flex items-center gap-3 text-3xl font-bold leading-tight', TONE_TEXT[tone])}>
          <span
            className={cn(
              'inline-block h-3 w-3 rounded-full bg-current',
              tone === 'vivo' && 'animate-pulse motion-reduce:animate-none',
            )}
            aria-hidden="true"
          />
          {headline}
        </p>
        {hosted ? (
          <p className="text-sm font-semibold text-fg" data-testid="hosted-source">
            {t('hosted.source')}
          </p>
        ) : null}
        {status.lastBeatAt !== null ? (
          <p className="text-sm text-secondary" data-testid="last-beat">
            {t('lastBeat', {
              time: formatClock(status.lastBeatAt, { locale, timeZone, seconds: true }),
              utc: formatUtcClock(status.lastBeatAt, { locale }),
              relative: formatRelativeMinutes(status.minutesSinceBeat ?? 0, locale),
            })}
          </p>
        ) : null}
        {hint ? <p className="text-sm text-secondary">{hint}</p> : null}
        {status.state !== 'beating' || status.waitingCount > 0 ? (
          <p className="text-sm font-semibold text-fg" data-testid="waiting-count">
            {t('waiting', { count: status.waitingCount })}
          </p>
        ) : null}
        {repair ? <RepairCommand command={repair} /> : null}
        {suspended ? (
          <p
            role="status"
            className="rounded-sm border border-warning/45 bg-warning/10 px-3 py-2 text-sm text-fg"
            data-testid="hosted-suspended"
          >
            {t('hosted.suspended')}
          </p>
        ) : null}
        {status.state !== 'beating' && hosted ? (
          <p className="text-sm font-semibold text-fg" data-testid="hosted-hint">
            {t('hosted.contact')}
          </p>
        ) : null}
      </div>
      <HeartbeatDetails status={status} t={t} />
    </section>
  );
}

/** The banner counting what the returning beat recovered and skipped (AC-pv-04). */
export function RecoveryBanner({ status, locale, timeZone }: FormatProps & { status: HeartbeatStatusData }) {
  const t = useTranslations('background.heartbeat');
  if (status.state !== 'beating' || !status.lastRecovery) return null;
  const { recovered, skipped, at } = status.lastRecovery;
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-md border border-success/45 bg-success/10 px-4 py-3 text-sm"
      data-testid="recovery-banner"
    >
      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
      <p className="text-fg">{t('recovery', { time: formatClock(at, { locale, timeZone }), recovered, skipped })}</p>
    </div>
  );
}

export function TestBeatButton({ locale, timeZone, action = testHeartbeatAction, onDone }: FormatProps & {
  action?: () => Promise<InternalApiResult<TestBeatResult>>;
  onDone?: () => void;
}) {
  const t = useTranslations('background.heartbeat.test');
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<TestBeatOutcome | null>(null);

  return (
    <div className="flex flex-col items-end gap-2">
      <Button
        type="button"
        variant="secondary"
        data-act="test-beat"
        disabled={running}
        aria-busy={running}
        onClick={async () => {
          setRunning(true);
          const next = await runTestBeat(action);
          setOutcome(next);
          setRunning(false);
          onDone?.();
        }}
      >
        <Activity className="mr-2 h-4 w-4" aria-hidden="true" />
        {running ? t('running') : t('action')}
      </Button>
      {outcome ? <TestBeatMessage outcome={outcome} locale={locale} timeZone={timeZone} /> : null}
    </div>
  );
}

export interface HeartbeatPanelProps {
  initialStatus?: HeartbeatStatusData;
  initialStaff?: StaffWindow;
  initialError?: string;
  timeZone?: string;
  onOpenRun?: (runId: string) => void;
}

/**
 * The live Heartbeat screen: reads state and staff every 10 s (paused while
 * the tab is hidden) and re-reads both right after a test beat.
 */
export function HeartbeatPanel({ initialStatus, initialStaff, initialError, timeZone, onOpenRun }: HeartbeatPanelProps) {
  const t = useTranslations('background.heartbeat');
  const locale = (useLocale() === 'en' ? 'en' : 'pt-BR') satisfies FormatLocale;
  const status = useBackgroundPoll(getHeartbeatStatusAction, { initialData: initialStatus });
  const staff = useBackgroundPoll(() => getStaffAction(), { initialData: initialStaff });
  const error = status.error ?? (status.data ? undefined : initialError);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <TestBeatButton
          locale={locale}
          timeZone={timeZone}
          onDone={() => {
            void status.refresh();
            void staff.refresh();
          }}
        />
      </div>
      {error ? (
        <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {t('loadError', { message: error })}
        </p>
      ) : null}
      {status.data ? <RecoveryBanner status={status.data} locale={locale} timeZone={timeZone} /> : null}
      <ClockStaff window={staff.data} locale={locale} timeZone={timeZone} onOpenRun={onOpenRun} />
      {status.data ? (
        <>
          <HeartbeatStatusCard status={status.data} locale={locale} timeZone={timeZone} />
          <MissedBeatsList missedBeats={status.data.missedBeats} locale={locale} timeZone={timeZone} />
        </>
      ) : null}
    </div>
  );
}
