'use client';

import { useCallback, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Pause, Play, SlidersHorizontal } from 'lucide-react';

import {
  adjustAppScheduleAction,
  getStaffAction,
  listAppSchedulesAction,
  pauseAppScheduleAction,
  resumeAppScheduleAction,
  runAppScheduleNowAction,
  type AppSchedule,
  type ScheduleAdjustment,
} from '../../../lib/background-actions.js';
import {
  formatClock,
  scheduleWhen,
  timezoneLabel,
  type FormatLocale,
} from '../../../lib/background-format.js';
import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { BackgroundConfirmDialog } from './BackgroundConfirmDialog.js';
import { BackgroundState } from './BackgroundStates.js';
import { ClockStaff } from './ClockStaff.js';
import { ScheduleAdjustDrawer } from './ScheduleAdjustDrawer.js';
import { useBackgroundPoll } from './useBackgroundPoll.js';

// play-vivo Phase 3 (CAP-pv-app-schedules) — the Schedules tab of an app
// (IF-pv-11). The app's staff on top, then one row per declared schedule,
// keyed by its id, with name, route, when (text and expression), timezone,
// next run, last run, state and the pause reason. "Run now" queues a run in
// the current minute (AC-pv-29); pause and resume go through the modal that
// names the route, and a paused schedule cannot run now (AC-pv-30); "Adjust"
// opens the drawer. An app without schedules shows the empty state with a
// declaration example (AC-pv-32). There is no create and no delete: declared
// schedules come and go with the manifest (RULE-pv-04, RULE-pv-05).

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function isSchedulePaused(schedule: Pick<AppSchedule, 'state'>): boolean {
  return schedule.state === 'paused';
}

export type ScheduleToggle = 'pause' | 'resume';

export function scheduleToggleFor(schedule: Pick<AppSchedule, 'state'>): ScheduleToggle {
  return isSchedulePaused(schedule) ? 'resume' : 'pause';
}

export interface AppScheduleActions {
  runAppScheduleNowAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true; runId?: string }>>;
  pauseAppScheduleAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
  resumeAppScheduleAction: (slug: string, name: string) => Promise<InternalApiResult<{ ok: true }>>;
  adjustAppScheduleAction: (
    slug: string,
    name: string,
    adjustment: ScheduleAdjustment,
  ) => Promise<InternalApiResult<{ ok: true }>>;
}

export type ScheduleCommand = ScheduleToggle | 'runNow' | 'adjust';

export type ScheduleOutcome =
  | { kind: 'ok'; command: ScheduleCommand; id: string; name: string }
  | { kind: 'error'; command: ScheduleCommand; id: string; name: string; message: string };

/**
 * Calls the core for one command on one schedule and returns what the screen
 * shows, never throwing. A paused schedule never reaches the core on run now.
 */
export async function runScheduleCommand(
  command: ScheduleCommand,
  slug: string,
  schedule: Pick<AppSchedule, 'id' | 'name' | 'state'>,
  actions: AppScheduleActions,
  adjustment?: ScheduleAdjustment,
): Promise<ScheduleOutcome> {
  const { id, name } = schedule;
  if (command === 'runNow' && isSchedulePaused(schedule)) {
    return { kind: 'error', command, id, name, message: 'paused' };
  }
  try {
    let result: InternalApiResult<unknown>;
    if (command === 'runNow') result = await actions.runAppScheduleNowAction(slug, name);
    else if (command === 'pause') result = await actions.pauseAppScheduleAction(slug, name);
    else if (command === 'resume') result = await actions.resumeAppScheduleAction(slug, name);
    else {
      if (!adjustment) return { kind: 'error', command, id, name, message: 'missing adjustment' };
      result = await actions.adjustAppScheduleAction(slug, name, adjustment);
    }
    return result.ok
      ? { kind: 'ok', command, id, name }
      : { kind: 'error', command, id, name, message: result.errorMessage };
  } catch (cause) {
    return { kind: 'error', command, id, name, message: cause instanceof Error ? cause.message : String(cause) };
  }
}

export interface ScheduleConfirmCopy {
  title: string;
  consequence: string;
  confirmLabel: string;
  destructive: boolean;
}

/** The modal for pausing or resuming one schedule names it and its route. */
export function scheduleConfirmCopy(schedule: AppSchedule, t: Translate): ScheduleConfirmCopy {
  const values = { name: schedule.name, route: schedule.route };
  const toggle = scheduleToggleFor(schedule);
  return {
    title: t(`confirm.${toggle}.title`, values),
    consequence: t(`confirm.${toggle}.consequence`, values),
    confirmLabel: t(`confirm.${toggle}.confirm`),
    destructive: toggle === 'pause',
  };
}

/** The example of the empty state: one schedule in the 2.1 manifest. */
export const MANIFEST_EXAMPLE = `{
  "manifest_schema_version": "2.1",
  "schedules": [
    { "name": "gerar-resumo", "route": "/api/cron/digest",
      "cron": "0 * * * *", "missed": "catch_up_once", "overlap": "skip" }
  ]
}`;

/** The "how the app declared it" excerpt, rebuilt from the rows the core returns. */
export function manifestExcerpt(schedules: AppSchedule[], version = '2.1'): string {
  const lines = schedules.map(
    (schedule) =>
      `    { "name": ${JSON.stringify(schedule.name)}, "route": ${JSON.stringify(schedule.route)},\n` +
      `      "cron": ${JSON.stringify(schedule.cron)}, "timezone": ${JSON.stringify(schedule.timezone)}` +
      (schedule.missed ? `, "missed": ${JSON.stringify(schedule.missed)}` : '') +
      (schedule.overlap ? `, "overlap": ${JSON.stringify(schedule.overlap)}` : '') +
      ' }',
  );
  return `{\n  "manifest_schema_version": ${JSON.stringify(version)},\n  "schedules": [\n${lines.join(',\n')}\n  ]\n}`;
}

const KNOWN_RUN_STATUSES = new Set([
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

interface FormatProps {
  locale: FormatLocale;
  /** The owner's display zone; each row also shows the schedule's own zone. */
  timeZone?: string;
}

export interface AppScheduleRowProps extends FormatProps {
  schedule: AppSchedule;
  busy?: boolean;
  onRunNow: (schedule: AppSchedule) => void;
  onToggle: (schedule: AppSchedule) => void;
  onAdjust: (schedule: AppSchedule) => void;
}

export function AppScheduleRow({ schedule, locale, timeZone, busy = false, onRunNow, onToggle, onAdjust }: AppScheduleRowProps) {
  const t = useTranslations('background.schedules') as Translate;
  const tStatus = useTranslations('background.runs.status') as Translate;
  const paused = isSchedulePaused(schedule);
  const when = scheduleWhen(schedule.cron, locale, schedule.text);
  const zone = timeZone ?? schedule.timezone;

  return (
    <li
      className="grid gap-2 border-t border-border py-3 first:border-t-0 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,0.6fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_auto] md:items-center"
      data-testid="app-schedule"
      data-id={schedule.id}
      data-name={schedule.name}
      data-state={schedule.state}
    >
      <span className="flex min-w-0 flex-col">
        <b className="text-sm font-semibold text-fg">{schedule.name}</b>
        <span className="truncate font-mono text-xs text-muted" data-field="route">
          {schedule.route}
        </span>
      </span>
      <span className="flex min-w-0 flex-col" data-field="when">
        <span className="text-sm text-secondary">{when.text}</span>
        <span className="font-mono text-xs text-muted">
          {schedule.cron} · {timezoneLabel(schedule.timezone)}
        </span>
      </span>
      <span className="font-mono text-sm text-fg" data-field="next">
        {paused || schedule.nextRunAt === null
          ? t('state.paused')
          : formatClock(schedule.nextRunAt, { locale, timeZone: zone })}
      </span>
      <span className="font-mono text-xs text-muted" data-field="last">
        {schedule.lastRun
          ? t('lastRun', {
              status: KNOWN_RUN_STATUSES.has(schedule.lastRun.status)
                ? tStatus(schedule.lastRun.status)
                : schedule.lastRun.status,
              time: formatClock(schedule.lastRun.at, { locale, timeZone: zone }),
            })
          : t('neverRan')}
      </span>
      <span className="flex flex-col gap-1" data-field="state">
        <span>
          <span
            className={
              paused
                ? 'rounded-sm border border-warning/30 bg-warning/10 px-2 py-0.5 text-xs text-warning'
                : 'rounded-sm border border-success/30 bg-success/10 px-2 py-0.5 text-xs text-success'
            }
          >
            {paused ? t('state.paused') : t('state.active')}
          </span>
        </span>
        {paused && schedule.pausedReason ? (
          <span className="text-xs text-muted" data-field="paused-reason">
            {t('pausedReason', {
              reason: schedule.pausedReason === 'installation_suspended'
                ? t('installationSuspended')
                : schedule.pausedReason,
            })}
          </span>
        ) : null}
      </span>
      <span className="flex gap-2 md:justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-act="run-schedule"
          data-id={schedule.id}
          disabled={paused || busy}
          aria-disabled={paused || busy ? 'true' : undefined}
          onClick={() => onRunNow(schedule)}
        >
          <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t('runNow')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-act="toggle-schedule"
          data-id={schedule.id}
          disabled={busy}
          onClick={() => onToggle(schedule)}
        >
          {paused ? (
            <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Pause className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          )}
          {paused ? t('resume') : t('pause')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-act="adjust-schedule"
          data-id={schedule.id}
          aria-label={t('adjust', { name: schedule.name })}
          disabled={busy}
          onClick={() => onAdjust(schedule)}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </span>
    </li>
  );
}

/** AC-pv-32: no declared schedules — say so and show how to declare one. */
export function AppSchedulesEmpty({ appName }: { appName: string }) {
  const t = useTranslations('background.schedules') as Translate;
  return (
    <>
      <section className="rounded-md border border-border bg-card p-4" data-testid="app-schedules-empty" data-state="empty">
        <h2 className="text-base font-semibold text-fg">{t('empty.title', { app: appName })}</h2>
        <p className="mt-1 text-sm text-secondary">{t('empty.hint')}</p>
      </section>
      <section className="rounded-md border border-border bg-card p-4" aria-label={t('empty.example')}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-label">{t('empty.example')}</p>
          <span className="text-xs text-muted">{t('empty.exampleHint')}</span>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-sm bg-bg p-3 font-mono text-xs text-fg" data-testid="manifest-example">
          {MANIFEST_EXAMPLE}
        </pre>
      </section>
    </>
  );
}

export function ScheduleMessage({ outcome }: { outcome: ScheduleOutcome }) {
  const t = useTranslations('background.schedules') as Translate;
  if (outcome.kind === 'error') {
    return (
      <p role="alert" className="text-sm text-danger" data-testid="schedule-result" data-outcome="error">
        {t('failed', { name: outcome.name, message: outcome.message })}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm text-secondary" data-testid="schedule-result" data-outcome="ok">
      {t(`done.${outcome.command}`, { name: outcome.name })}
    </p>
  );
}

export interface AppSchedulesTabProps {
  slug: string;
  appName: string;
  manifestVersion?: string;
  initialSchedules?: AppSchedule[];
  initialError?: string;
  timeZone?: string;
  /** Opens a run from the staff; without it the notes are not interactive. */
  onOpenRun?: (runId: string) => void;
}

const ACTIONS: AppScheduleActions = {
  runAppScheduleNowAction,
  pauseAppScheduleAction,
  resumeAppScheduleAction,
  adjustAppScheduleAction,
};

/** The live tab: re-reads every 10 s and right after each command. */
export function AppSchedulesTab({
  slug,
  appName,
  manifestVersion,
  initialSchedules,
  initialError,
  timeZone,
  onOpenRun,
}: AppSchedulesTabProps) {
  const t = useTranslations('background.schedules') as Translate;
  const locale = (useLocale() === 'en' ? 'en' : 'pt-BR') satisfies FormatLocale;
  const listAction = useCallback(() => listAppSchedulesAction(slug), [slug]);
  const staffAction = useCallback(() => getStaffAction(slug), [slug]);
  const schedules = useBackgroundPoll(listAction, { initialData: initialSchedules });
  const staff = useBackgroundPoll(staffAction);
  const [confirming, setConfirming] = useState<AppSchedule | null>(null);
  const [adjusting, setAdjusting] = useState<AppSchedule | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ScheduleOutcome | null>(null);
  const error = schedules.error ?? (schedules.data ? undefined : initialError);

  async function run(command: ScheduleCommand, schedule: AppSchedule, adjustment?: ScheduleAdjustment) {
    setBusyId(schedule.id);
    const result = await runScheduleCommand(command, slug, schedule, ACTIONS, adjustment);
    setOutcome(result);
    setBusyId(null);
    await Promise.all([schedules.refresh(), staff.refresh()]);
    return result;
  }

  const copy = confirming ? scheduleConfirmCopy(confirming, t) : null;
  const rows = schedules.data;

  return (
    <div className="flex flex-col gap-4" data-testid="app-schedules">
      {!rows ? (
        error ? (
          <BackgroundState
            kind="error"
            detail={t('loadError', { message: error })}
            onRetry={() => void schedules.refresh()}
          />
        ) : (
          <BackgroundState kind="loading" />
        )
      ) : null}
      {rows && error ? (
        <p role="alert" className="text-sm text-danger">
          {t('loadError', { message: error })}
        </p>
      ) : null}
      {outcome ? <ScheduleMessage outcome={outcome} /> : null}
      {rows && rows.length === 0 ? <AppSchedulesEmpty appName={appName} /> : null}
      {rows && rows.length > 0 ? (
        <>
          <ClockStaff window={staff.data} locale={locale} timeZone={timeZone} onOpenRun={onOpenRun} />
          <section className="rounded-md border border-border bg-card p-4" aria-label={t('title')}>
            <p className="text-xs font-semibold uppercase tracking-wide text-label">{t('title')}</p>
            <ul className="mt-2">
              {rows.map((schedule) => (
                <AppScheduleRow
                  key={schedule.id}
                  schedule={schedule}
                  locale={locale}
                  timeZone={timeZone}
                  busy={busyId === schedule.id}
                  onRunNow={(value) => void run('runNow', value)}
                  onToggle={(value) => setConfirming(value)}
                  onAdjust={(value) => setAdjusting(value)}
                />
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">{t('noDelete')}</p>
          </section>
          <details className="rounded-md border border-border bg-card p-4">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-label">
              {t('manifest.title')} <span className="font-normal normal-case text-muted">· {t('manifest.hint')}</span>
            </summary>
            <pre className="mt-3 overflow-x-auto rounded-sm bg-bg p-3 font-mono text-xs text-fg">
              {manifestExcerpt(rows, manifestVersion)}
            </pre>
          </details>
        </>
      ) : null}
      <BackgroundConfirmDialog
        open={confirming !== null}
        title={copy?.title ?? ''}
        consequence={copy?.consequence ?? ''}
        confirmLabel={copy?.confirmLabel ?? ''}
        destructive={copy?.destructive ?? false}
        pending={confirming !== null && busyId === confirming.id}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const schedule = confirming;
          if (!schedule) return;
          void run(scheduleToggleFor(schedule), schedule).finally(() => setConfirming(null));
        }}
      />
      <ScheduleAdjustDrawer
        schedule={adjusting}
        appName={appName}
        pending={adjusting !== null && busyId === adjusting.id}
        onClose={() => setAdjusting(null)}
        onSave={(schedule, adjustment) => {
          void run('adjust', schedule, adjustment).then((result) => {
            if (result.kind === 'ok') setAdjusting(null);
          });
        }}
      />
    </div>
  );
}
