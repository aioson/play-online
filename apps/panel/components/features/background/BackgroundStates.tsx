'use client';

import { useTranslations } from 'next-intl';
import { AlertTriangle, Inbox, Loader2, SearchX } from 'lucide-react';

import { Button } from '../../ui/button.js';

// play-vivo Phase 2 (CAP-pv-runs-screen) — the four states every background
// work screen shows (AC-pv-42): loading, empty, read error with "Try again",
// and no filter result. Each one says what to do next; the screen passes its
// own text when the general one does not fit.

export type BackgroundStateKind = 'loading' | 'empty' | 'error' | 'no_results';

type Translate = (key: string, values?: Record<string, string | number>) => string;

export interface BackgroundStateCopy {
  title: string;
  hint: string;
}

/** The general copy of each state; `background.states.<kind>.title|hint`. */
export function backgroundStateCopy(kind: BackgroundStateKind, t: Translate): BackgroundStateCopy {
  const key = kind === 'no_results' ? 'noResults' : kind;
  return { title: t(`${key}.title`), hint: t(`${key}.hint`) };
}

export interface BackgroundStateProps {
  kind: BackgroundStateKind;
  /** Overrides the general title. */
  title?: string;
  /** Overrides the general hint. */
  hint?: string;
  /** The core's message under a read error. */
  detail?: string;
  /** "Try again" on a read error. */
  onRetry?: () => void;
  /** "Clear filters" when the filters match nothing. */
  onClearFilters?: () => void;
}

const ICONS = {
  loading: Loader2,
  empty: Inbox,
  error: AlertTriangle,
  no_results: SearchX,
} as const;

export function BackgroundState({ kind, title, hint, detail, onRetry, onClearFilters }: BackgroundStateProps) {
  const t = useTranslations('background.states') as Translate;
  const copy = backgroundStateCopy(kind, t);
  const Icon = ICONS[kind];
  const isError = kind === 'error';

  return (
    <div
      data-testid="background-state"
      data-state={kind}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-busy={kind === 'loading' ? 'true' : undefined}
      className={
        isError
          ? 'flex flex-col items-start gap-2 rounded-md border border-danger/30 bg-danger/10 px-4 py-4 text-sm'
          : 'flex flex-col items-start gap-2 rounded-md border border-border bg-card px-4 py-4 text-sm'
      }
    >
      <p className={isError ? 'm-0 flex items-center gap-2 font-medium text-danger' : 'm-0 flex items-center gap-2 font-medium'}>
        <Icon className={kind === 'loading' ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />
        {title ?? copy.title}
      </p>
      <p className="m-0 text-secondary">{hint ?? copy.hint}</p>
      {detail ? <p className="m-0 font-mono text-xs text-muted">{detail}</p> : null}
      {isError && onRetry ? (
        <Button type="button" variant="secondary" size="sm" data-act="state-retry" onClick={onRetry}>
          {t('error.retry')}
        </Button>
      ) : null}
      {kind === 'no_results' && onClearFilters ? (
        <Button type="button" variant="ghost" size="sm" data-act="state-clear-filters" onClick={onClearFilters}>
          {t('noResults.clear')}
        </Button>
      ) : null}
    </div>
  );
}
