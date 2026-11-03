'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import type {
  AppSchedule,
  MissedPolicy,
  OverlapPolicy,
  ScheduleAdjustment,
} from '../../../lib/background-actions.js';
import { DEFAULT_TIMEZONE } from '../../../lib/background-format.js';
import { Button } from '../../ui/button.js';
import { Drawer } from '../../ui/drawer.js';

// play-vivo Phase 3 (CAP-pv-app-schedules) — the "Adjust" drawer of one
// declared schedule (AC-pv-30). The owner changes the timezone and the missed
// and overlap policies; the expression comes from the manifest and stays
// read-only. Saving is a routine edit, so it goes straight to the core with no
// confirmation modal.

export const MISSED_POLICIES: readonly MissedPolicy[] = ['skip', 'catch_up_once', 'run_all'];
export const OVERLAP_POLICIES: readonly OverlapPolicy[] = ['skip', 'queue'];
export const SCHEDULE_TIMEZONES = ['America/Sao_Paulo', 'America/Manaus', 'America/Recife', 'UTC'] as const;

/** The drawer's starting values: what the schedule has now, or the manifest defaults. */
export function adjustmentFrom(schedule: Pick<AppSchedule, 'timezone' | 'missed' | 'overlap'>): ScheduleAdjustment {
  return {
    timezone: schedule.timezone || DEFAULT_TIMEZONE,
    missed: schedule.missed ?? 'catch_up_once',
    overlap: schedule.overlap ?? 'skip',
  };
}

/** The timezone choices, keeping the schedule's own zone when it is not a common one. */
export function timezoneOptions(current: string): string[] {
  const options: string[] = [...SCHEDULE_TIMEZONES];
  return options.includes(current) ? options : [current, ...options];
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface ScheduleAdjustDrawerProps {
  schedule: AppSchedule | null;
  appName: string;
  pending?: boolean;
  onClose: () => void;
  /** Receives the schedule being adjusted, so the caller sends the right one. */
  onSave: (schedule: AppSchedule, adjustment: ScheduleAdjustment) => void;
}

export function ScheduleAdjustDrawer({ schedule, appName, pending = false, onClose, onSave }: ScheduleAdjustDrawerProps) {
  const t = useTranslations('background.schedules.adjustDrawer') as Translate;
  const titleId = useId();
  const zoneId = useId();
  const [value, setValue] = useState<ScheduleAdjustment>(() =>
    schedule ? adjustmentFrom(schedule) : adjustmentFrom({ timezone: DEFAULT_TIMEZONE }),
  );

  useEffect(() => {
    if (schedule) setValue(adjustmentFrom(schedule));
  }, [schedule]);

  const radio = <K extends 'missed' | 'overlap'>(group: K, option: ScheduleAdjustment[K]) => (
    <label key={option} className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="radio"
        name={`${titleId}-${group}`}
        value={option}
        checked={value[group] === option}
        disabled={pending}
        onChange={() => setValue((previous) => ({ ...previous, [group]: option }))}
        className="mt-1"
      />
      <span className="flex flex-col">
        <span className="text-fg">{t(`${group}.${option}`)}</span>
        <small className="text-xs text-muted">{t(`${group}.${option}Hint`)}</small>
      </span>
    </label>
  );

  return (
    <Drawer
      open={schedule !== null}
      onClose={onClose}
      labelledBy={titleId}
      closeLabel={t('close')}
      title={schedule ? t('title', { name: schedule.name }) : ''}
      context={t('context', { app: appName })}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            {t('cancel')}
          </Button>
          <Button
            type="button"
            data-act="save-adjust"
            data-id={schedule?.id}
            disabled={pending || schedule === null}
            onClick={() => {
              if (schedule) onSave(schedule, value);
            }}
          >
            {pending ? t('saving') : t('save')}
          </Button>
        </>
      }
    >
      {schedule ? (
        <div className="flex flex-col gap-5" data-testid="schedule-adjust" data-id={schedule.id}>
          <p className="text-sm text-secondary" data-field="cron" data-cron={schedule.cron}>
            {t('expression', { cron: schedule.cron })}
          </p>
          <div className="flex flex-col gap-1">
            <label htmlFor={zoneId} className="text-sm font-semibold text-fg">
              {t('timezone')}
            </label>
            <select
              id={zoneId}
              name="timezone"
              className="h-10 min-w-0 rounded-sm border border-border bg-card px-3 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              value={value.timezone}
              disabled={pending}
              onChange={(event) => setValue((previous) => ({ ...previous, timezone: event.target.value }))}
            >
              {timezoneOptions(value.timezone).map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted">{t('timezoneHint')}</p>
          </div>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold text-fg">{t('missed.legend')}</legend>
            {MISSED_POLICIES.map((option) => radio('missed', option))}
          </fieldset>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold text-fg">{t('overlap.legend')}</legend>
            {OVERLAP_POLICIES.map((option) => radio('overlap', option))}
          </fieldset>
        </div>
      ) : null}
    </Drawer>
  );
}
