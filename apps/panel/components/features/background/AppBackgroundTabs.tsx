'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { SlidersHorizontal } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import { Button } from '../../ui/button.js';

// play-vivo Phase 3 (CAP-pv-app-schedules) — the tab strip of an app's
// background work: Schedules, Queues, Workers and Runs, each with its count
// when known, the current one marked with `aria-current="page"`, and the
// "Limits" button beside them. The pages mount it on the app detail and on
// the `schedules` and `runs` sub-routes.

export const APP_BACKGROUND_TABS = ['schedules', 'queues', 'workers', 'runs'] as const;
export type AppBackgroundTab = (typeof APP_BACKGROUND_TABS)[number];

export type AppBackgroundCounts = Partial<Record<Exclude<AppBackgroundTab, 'runs'>, number>>;

export function appBackgroundTabHref(slug: string, tab: AppBackgroundTab): string {
  return `/apps/${encodeURIComponent(slug)}/${tab}`;
}

export interface AppBackgroundTabsProps {
  slug: string;
  active: AppBackgroundTab;
  counts?: AppBackgroundCounts;
  /** Opens the Limits drawer; without it the button is not shown. */
  onOpenLimits?: () => void;
  className?: string;
}

export function AppBackgroundTabs({ slug, active, counts = {}, onOpenLimits, className }: AppBackgroundTabsProps) {
  const t = useTranslations('background.tabs');

  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-3 border-b border-border', className)}>
      <nav aria-label={t('label')} className="flex flex-wrap gap-1" data-testid="app-background-tabs">
        {APP_BACKGROUND_TABS.map((tab) => {
          const current = tab === active;
          const count = tab === 'runs' ? undefined : counts[tab];
          return (
            <Link
              key={tab}
              href={appBackgroundTabHref(slug, tab)}
              data-tab={tab}
              aria-current={current ? 'page' : undefined}
              className={cn(
                '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm',
                current ? 'border-primary font-semibold text-fg' : 'border-transparent text-secondary hover:text-fg',
              )}
            >
              {t(tab)}
              {count !== undefined ? (
                <span className="rounded-sm bg-card px-1.5 font-mono text-xs text-muted" data-field="count">
                  {count}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      {onOpenLimits ? (
        <Button type="button" variant="secondary" size="sm" className="mb-2" data-act="open-limits" onClick={onOpenLimits}>
          <SlidersHorizontal className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t('limits')}
        </Button>
      ) : null}
    </div>
  );
}
