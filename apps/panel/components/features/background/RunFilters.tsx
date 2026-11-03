'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import type { RunFilters as RunFilterValues, RunOrigin } from '../../../lib/background-actions.js';
import { normalizeRunFilters, RUN_FILTER_TEXT_MAX, RUN_STATUS_OPTIONS } from '../../../lib/background-view.js';

// play-vivo Phase 2 (CAP-pv-runs-screen) — the filters of the run list
// (AC-pv-22): state, origin (app schedule or system task), app and a text
// that matches schedule, route, error and output. The text stops at the
// core's 200-character limit and reaches the list after a short pause in
// typing, so each keystroke does not refetch.

/** How long the text waits after the last keystroke before filtering. */
export const RUN_FILTER_TEXT_DELAY_MS = 350;

const ORIGIN_OPTIONS: readonly RunOrigin[] = ['app', 'system'];

type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface RunFilterApp {
  slug: string;
  name: string;
}

/** One filter changed; the others stay. An empty select value clears that filter. */
export function applyRunFilter(
  current: RunFilterValues,
  field: keyof RunFilterValues,
  value: string,
): RunFilterValues {
  return normalizeRunFilters({ ...current, [field]: value || undefined });
}

export interface RunFiltersProps {
  value: RunFilterValues;
  apps: RunFilterApp[];
  onChange: (filters: RunFilterValues) => void;
  /** Test seam; production keeps the default. */
  textDelayMs?: number;
}

const FIELD_CLASS =
  'h-10 min-w-0 rounded-sm border border-border bg-card px-3 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus';

interface FilterSelectProps {
  id: string;
  name: keyof RunFilterValues;
  label: string;
  anyLabel: string;
  value: string | undefined;
  options: Array<{ value: string; label: string }>;
  onSelect: (value: string) => void;
}

function FilterSelect({ id, name, label, anyLabel, value, options, onSelect }: FilterSelectProps) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={id}>
      {label}
      <select id={id} name={name} className={FIELD_CLASS} value={value ?? ''} onChange={(event) => onSelect(event.target.value)}>
        <option value="">{anyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The text box's own state: it follows a reset from outside and reaches the
 * filters after a pause in typing, on top of the latest selects.
 */
function useDelayedText(value: RunFilterValues, onChange: (filters: RunFilterValues) => void, delayMs: number) {
  const [text, setText] = useState(value.q ?? '');
  // The latest filters, so the delayed text never restores a select the owner
  // changed while typing.
  const latest = useRef(value);
  latest.current = value;

  // A cleared filter set from outside ("Clear filters") empties the box too.
  useEffect(() => {
    setText(value.q ?? '');
  }, [value.q]);

  useEffect(() => {
    const q = text.trim();
    if (q === (latest.current.q ?? '')) return;
    const timer = setTimeout(() => onChange(applyRunFilter(latest.current, 'q', q)), delayMs);
    return () => clearTimeout(timer);
  }, [text, delayMs, onChange]);

  const submit = () => onChange(applyRunFilter(latest.current, 'q', text));
  return { text, setText, submit };
}

export function RunFilters({ value, apps, onChange, textDelayMs = RUN_FILTER_TEXT_DELAY_MS }: RunFiltersProps) {
  const t = useTranslations('background.runs.filters') as Translate;
  const tStatus = useTranslations('background.runs.status') as Translate;
  const baseId = useId();
  const { text, setText, submit } = useDelayedText(value, onChange, textDelayMs);
  const select = (field: keyof RunFilterValues) => (next: string) => onChange(applyRunFilter(value, field, next));

  return (
    <form
      role="search"
      aria-label={t('label')}
      data-testid="run-filters"
      className="run-filters grid grid-cols-[repeat(3,minmax(0,10rem))_minmax(0,1fr)] gap-2 max-[899px]:grid-cols-1"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <FilterSelect
        id={`${baseId}-status`}
        name="status"
        label={t('status')}
        anyLabel={t('any')}
        value={value.status}
        options={RUN_STATUS_OPTIONS.map((status) => ({ value: status, label: tStatus(status) }))}
        onSelect={select('status')}
      />
      <FilterSelect
        id={`${baseId}-origin`}
        name="origin"
        label={t('origin')}
        anyLabel={t('any')}
        value={value.origin}
        options={ORIGIN_OPTIONS.map((origin) => ({ value: origin, label: t(`origins.${origin}`) }))}
        onSelect={select('origin')}
      />
      <FilterSelect
        id={`${baseId}-app`}
        name="appSlug"
        label={t('app')}
        anyLabel={t('anyApp')}
        value={value.appSlug}
        options={apps.map((app) => ({ value: app.slug, label: app.name }))}
        onSelect={select('appSlug')}
      />
      <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${baseId}-q`}>
        {t('text')}
        <input
          id={`${baseId}-q`}
          name="q"
          type="search"
          inputMode="search"
          autoComplete="off"
          maxLength={RUN_FILTER_TEXT_MAX}
          placeholder={t('textPlaceholder')}
          className={FIELD_CLASS}
          value={text}
          onChange={(event) => setText(event.target.value.slice(0, RUN_FILTER_TEXT_MAX))}
        />
      </label>
    </form>
  );
}
