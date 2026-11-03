'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import type { InternalApiResult } from '../../../lib/internal-api.js';
import { Button } from '../../ui/button.js';
import { Drawer } from '../../ui/drawer.js';
import { BackgroundState } from './BackgroundStates.js';
import {
  AppBackgroundTabs,
  appBackgroundTabHref,
  type AppBackgroundCounts,
  type AppBackgroundTab,
} from './AppBackgroundTabs.js';

// play-vivo Phase 3 (CAP-pv-app-limits) — the "Limits" drawer of an app
// (AC-pv-40). The owner edits the maximum of schedules (1 to 50, never below
// the declared ones, shown as "In use: N"), the minimum interval (1, 5 or 15
// min) and the concurrent runs (1 to 10, with the note on the 512 MB limit).
// Each field validates on blur and on save with its own message, marked with
// `aria-invalid` and tied to it by `aria-describedby`; the core repeats the
// same rules and re-pauses the schedules past the limit with the reason.

export interface AppLimits {
  maxSchedules: number;
  minIntervalMinutes: number;
  maxConcurrentRuns: number;
}

/** `appSchedules.limits.get`: the limits plus the declared schedules ("In use"). */
export interface AppLimitsView extends AppLimits {
  inUse: number;
  pausedByLimit: number;
}

export type AppLimitsField = keyof AppLimits;

export const APP_LIMITS_FIELDS: readonly AppLimitsField[] = ['maxSchedules', 'minIntervalMinutes', 'maxConcurrentRuns'];
export const MAX_SCHEDULES_RANGE = { min: 1, max: 50 } as const;
export const MIN_INTERVAL_OPTIONS = [1, 5, 15] as const;
export const MAX_CONCURRENT_RUNS_RANGE = { min: 1, max: 10 } as const;

/** What the owner typed, kept as text so "abc" and "" reach the validation. */
export type AppLimitsDraft = Record<AppLimitsField, string>;

export interface AppLimitsFieldError {
  key: 'notInteger' | 'outOfRange' | 'belowDeclared' | 'notAllowed' | 'server';
  values?: Record<string, string | number>;
}

export type AppLimitsErrors = Partial<Record<AppLimitsField, AppLimitsFieldError>>;

/** Server Actions the drawer talks to; the page passes them in. */
export interface AppLimitsActions {
  getAppLimits: (slug: string) => Promise<InternalApiResult<AppLimitsView>>;
  setAppLimits: (slug: string, limits: AppLimits) => Promise<InternalApiResult<AppLimitsView>>;
}

export function draftFrom(limits: AppLimits): AppLimitsDraft {
  return {
    maxSchedules: String(limits.maxSchedules),
    minIntervalMinutes: String(limits.minIntervalMinutes),
    maxConcurrentRuns: String(limits.maxConcurrentRuns),
  };
}

/** One message per field, the first broken rule wins — the same order as the core. */
export function validateLimitsField(field: AppLimitsField, raw: string, inUse: number): AppLimitsFieldError | null {
  const text = raw.trim();
  if (field === 'minIntervalMinutes') {
    return (MIN_INTERVAL_OPTIONS as readonly number[]).includes(Number(text)) && /^\d+$/.test(text)
      ? null
      : { key: 'notAllowed' };
  }
  const range = field === 'maxSchedules' ? MAX_SCHEDULES_RANGE : MAX_CONCURRENT_RUNS_RANGE;
  if (!/^\d+$/.test(text)) return { key: 'notInteger', values: { max: range.max } };
  const value = Number(text);
  if (value < range.min || value > range.max) return { key: 'outOfRange', values: { max: range.max } };
  if (field === 'maxSchedules' && value < inUse) return { key: 'belowDeclared', values: { inUse } };
  return null;
}

export function validateLimitsDraft(
  draft: AppLimitsDraft,
  inUse: number,
): { ok: true; limits: AppLimits } | { ok: false; errors: AppLimitsErrors } {
  const errors: AppLimitsErrors = {};
  for (const field of APP_LIMITS_FIELDS) {
    const error = validateLimitsField(field, draft[field], inUse);
    if (error) errors[field] = error;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    limits: {
      maxSchedules: Number(draft.maxSchedules.trim()),
      minIntervalMinutes: Number(draft.minIntervalMinutes.trim()),
      maxConcurrentRuns: Number(draft.maxConcurrentRuns.trim()),
    },
  };
}

/** The core names the field in its BAD_REQUEST; the message lands under it. */
export function limitsFieldFromError(message: string): AppLimitsField | null {
  return APP_LIMITS_FIELDS.find((field) => message.includes(field)) ?? null;
}

export type AppLimitsSaveOutcome =
  | { kind: 'invalid'; errors: AppLimitsErrors }
  | { kind: 'ok'; limits: AppLimitsView }
  | { kind: 'error'; field: AppLimitsField | null; message: string };

/** Validates locally, then sends the limits of this app — and only of this app — to the core. */
export async function saveAppLimits(
  slug: string,
  draft: AppLimitsDraft,
  inUse: number,
  actions: Pick<AppLimitsActions, 'setAppLimits'>,
): Promise<AppLimitsSaveOutcome> {
  const validation = validateLimitsDraft(draft, inUse);
  if (!validation.ok) return { kind: 'invalid', errors: validation.errors };
  const result = await actions.setAppLimits(slug, validation.limits);
  if (result.ok) return { kind: 'ok', limits: result.data };
  return { kind: 'error', field: limitsFieldFromError(result.errorMessage), message: result.errorMessage };
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

function fieldMessage(error: AppLimitsFieldError, t: Translate, serverMessage?: string): string {
  if (error.key === 'server') return serverMessage ?? '';
  return t(`errors.${error.key}`, error.values);
}

const INPUT_CLASS =
  'h-10 min-w-0 rounded-sm border border-border bg-card px-3 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-[invalid=true]:border-danger';

export interface AppLimitsFieldsProps {
  idPrefix: string;
  draft: AppLimitsDraft;
  inUse: number;
  pausedByLimit?: number;
  errors?: AppLimitsErrors;
  serverMessage?: string;
  pending?: boolean;
  onChange?: (field: AppLimitsField, value: string) => void;
  onBlur?: (field: AppLimitsField) => void;
}

/** The body of the drawer: three fields, each with its hint and its own error. */
export function AppLimitsFields({
  idPrefix,
  draft,
  inUse,
  pausedByLimit = 0,
  errors = {},
  serverMessage,
  pending = false,
  onChange,
  onBlur,
}: AppLimitsFieldsProps) {
  const t = useTranslations('background.limits') as Translate;
  const id = (field: AppLimitsField, part?: 'hint' | 'error') => `${idPrefix}-${field}${part ? `-${part}` : ''}`;

  const describedBy = (field: AppLimitsField) =>
    [id(field, 'hint'), errors[field] ? id(field, 'error') : null].filter(Boolean).join(' ');

  const errorLine = (field: AppLimitsField) => {
    const error = errors[field];
    return error ? (
      <p id={id(field, 'error')} className="text-xs text-danger" data-error={field}>
        {fieldMessage(error, t, serverMessage)}
      </p>
    ) : null;
  };

  const numberField = (field: 'maxSchedules' | 'maxConcurrentRuns', hint: string) => {
    const range = field === 'maxSchedules' ? MAX_SCHEDULES_RANGE : MAX_CONCURRENT_RUNS_RANGE;
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id(field)} className="text-sm font-semibold text-fg">
          {t(field)}
        </label>
        <input
          id={id(field)}
          name={field}
          type="number"
          inputMode="numeric"
          autoComplete="off"
          min={range.min}
          max={range.max}
          step={1}
          className={INPUT_CLASS}
          value={draft[field]}
          disabled={pending}
          aria-invalid={errors[field] ? 'true' : undefined}
          aria-describedby={describedBy(field)}
          onChange={(event) => onChange?.(field, event.target.value)}
          onBlur={() => onBlur?.(field)}
        />
        <p id={id(field, 'hint')} className="text-xs text-muted">
          {hint}
        </p>
        {errorLine(field)}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5" data-testid="app-limits">
      <p className="text-sm text-secondary">{t('intro')}</p>
      {numberField('maxSchedules', t('maxSchedulesHint', { inUse }))}
      <div className="flex flex-col gap-1">
        <label htmlFor={id('minIntervalMinutes')} className="text-sm font-semibold text-fg">
          {t('minInterval')}
        </label>
        <select
          id={id('minIntervalMinutes')}
          name="minIntervalMinutes"
          className={INPUT_CLASS}
          value={draft.minIntervalMinutes}
          disabled={pending}
          aria-invalid={errors.minIntervalMinutes ? 'true' : undefined}
          aria-describedby={describedBy('minIntervalMinutes')}
          onChange={(event) => onChange?.('minIntervalMinutes', event.target.value)}
        >
          {MIN_INTERVAL_OPTIONS.map((minutes) => (
            <option key={minutes} value={String(minutes)}>
              {minutes === 1 ? t('minIntervalBeat') : t('minIntervalOption', { minutes })}
            </option>
          ))}
        </select>
        <p id={id('minIntervalMinutes', 'hint')} className="text-xs text-muted">
          {t('minIntervalHint')}
        </p>
        {errorLine('minIntervalMinutes')}
      </div>
      {numberField('maxConcurrentRuns', t('maxConcurrentRunsHint'))}
      {pausedByLimit > 0 ? (
        <p className="text-sm text-warning" data-field="paused-by-limit">
          {t('pausedByLimit', { count: pausedByLimit })}
        </p>
      ) : null}
    </div>
  );
}

export function AppLimitsReadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <BackgroundState kind="error" detail={message} onRetry={onRetry} />;
}

type LimitsLoad = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; view: AppLimitsView };

export interface AppLimitsDrawerProps {
  open: boolean;
  slug: string;
  appName: string;
  actions: AppLimitsActions;
  onClose: () => void;
  /** After a save, so the page re-reads the schedules the core re-paused. */
  onSaved?: (limits: AppLimitsView) => void;
}

export function AppLimitsDrawer({ open, slug, appName, actions, onClose, onSaved }: AppLimitsDrawerProps) {
  const t = useTranslations('background.limits') as Translate;
  const titleId = useId();
  const idPrefix = useId();
  const [load, setLoad] = useState<LimitsLoad>({ kind: 'loading' });
  const [draft, setDraft] = useState<AppLimitsDraft | null>(null);
  const [errors, setErrors] = useState<AppLimitsErrors>({});
  const [serverMessage, setServerMessage] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [reloadAttempt, setReloadAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoad({ kind: 'loading' });
    setErrors({});
    setServerMessage(undefined);
    setNotice(null);
    void actions.getAppLimits(slug).then((result) => {
      if (!alive) return;
      if (result.ok) {
        setLoad({ kind: 'ready', view: result.data });
        setDraft(draftFrom(result.data));
      } else {
        setLoad({ kind: 'error', message: result.errorMessage });
      }
    });
    return () => {
      alive = false;
    };
  }, [open, slug, actions, reloadAttempt]);

  const inUse = load.kind === 'ready' ? load.view.inUse : 0;

  function blur(field: AppLimitsField) {
    if (!draft) return;
    const error = validateLimitsField(field, draft[field], inUse);
    setErrors((previous) => {
      const next = { ...previous };
      if (error) next[field] = error;
      else delete next[field];
      return next;
    });
  }

  async function save() {
    if (!draft) return;
    setPending(true);
    setNotice(null);
    const outcome = await saveAppLimits(slug, draft, inUse, actions);
    setPending(false);
    if (outcome.kind === 'invalid') {
      setErrors(outcome.errors);
      const first = APP_LIMITS_FIELDS.find((field) => outcome.errors[field]);
      if (first && typeof document !== 'undefined') document.getElementById(`${idPrefix}-${first}`)?.focus();
      return;
    }
    if (outcome.kind === 'error') {
      if (outcome.field) {
        setServerMessage(outcome.message);
        setErrors({ [outcome.field]: { key: 'server' } });
      } else {
        setNotice(t('saveError', { message: outcome.message }));
      }
      return;
    }
    setLoad({ kind: 'ready', view: outcome.limits });
    setDraft(draftFrom(outcome.limits));
    setErrors({});
    onSaved?.(outcome.limits);
    onClose();
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      closeLabel={t('close')}
      title={t('title', { app: appName })}
      context={t('context')}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            {t('cancel')}
          </Button>
          <Button
            type="button"
            data-act="save-limits"
            data-app={slug}
            disabled={pending || load.kind !== 'ready'}
            onClick={() => void save()}
          >
            {pending ? t('saving') : t('save')}
          </Button>
        </>
      }
    >
      {load.kind === 'loading' ? <p className="text-sm text-muted">{t('loading')}</p> : null}
      {load.kind === 'error' ? (
        <AppLimitsReadError
          message={load.message}
          onRetry={() => {
            setLoad({ kind: 'loading' });
            setReloadAttempt((attempt) => attempt + 1);
          }}
        />
      ) : null}
      {notice ? (
        <p role="alert" className="mb-3 text-sm text-danger">
          {notice}
        </p>
      ) : null}
      {load.kind === 'ready' && draft ? (
        <AppLimitsFields
          idPrefix={idPrefix}
          draft={draft}
          inUse={load.view.inUse}
          pausedByLimit={load.view.pausedByLimit}
          errors={errors}
          serverMessage={serverMessage}
          pending={pending}
          onChange={(field, value) => setDraft((previous) => (previous ? { ...previous, [field]: value } : previous))}
          onBlur={blur}
        />
      ) : null}
    </Drawer>
  );
}

/** The query that opens the Limits drawer on the Schedules sub-route. */
export const LIMITS_QUERY = 'limits';

export function appLimitsHref(slug: string): string {
  return `${appBackgroundTabHref(slug, 'schedules')}?${LIMITS_QUERY}=open`;
}

export interface AppBackgroundSectionProps {
  slug: string;
  appName: string;
  active: AppBackgroundTab;
  counts?: AppBackgroundCounts;
  /** With the actions the drawer opens here; without them "Limits" goes to the Schedules sub-route. */
  limitsActions?: AppLimitsActions;
  limitsOpen?: boolean;
  children?: ReactNode;
}

/** The tab strip with its "Limits" button, mounted on the app detail and its sub-routes. */
export function AppBackgroundSection({
  slug,
  appName,
  active,
  counts,
  limitsActions,
  limitsOpen = false,
  children,
}: AppBackgroundSectionProps) {
  const router = useRouter();
  const [open, setOpen] = useState(limitsOpen && limitsActions !== undefined);

  return (
    <div className="flex flex-col gap-4" data-testid="app-background">
      <AppBackgroundTabs
        slug={slug}
        active={active}
        counts={counts}
        onOpenLimits={() => (limitsActions ? setOpen(true) : router.push(appLimitsHref(slug)))}
      />
      {children}
      {limitsActions ? (
        <AppLimitsDrawer
          open={open}
          slug={slug}
          appName={appName}
          actions={limitsActions}
          onClose={() => setOpen(false)}
          onSaved={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
