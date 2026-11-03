'use client';

import type { HTMLAttributes, KeyboardEvent, ReactNode } from 'react';

import { cn } from '../../lib/cn.js';

// bancos-gerenciados (AC-bgr-40, AC-bgr-14) — the panel's tab primitive.
// The WAI-ARIA tabs pattern with automatic activation: one tab in the tab
// order (the selected one), the arrows move between tabs and select, Home and
// End go to the ends. Anything else inside the list (a close button, a "+")
// stays reachable with Tab, outside the roving set.

/**
 * The look of a row of tabs (the server view, Dados › Redis): side by side,
 * the selected one underlined in the product metal. Passed explicitly, so a
 * tab strip that draws its own (the workbench's query tabs) keeps it.
 */
export const TAB_LIST_CLASS = 'flex flex-wrap items-end gap-1';
export const TAB_CLASS =
  'inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm font-medium text-secondary hover:text-fg aria-selected:border-product aria-selected:text-fg max-[899px]:min-h-11';

export interface TabListProps extends Omit<HTMLAttributes<HTMLDivElement>, 'role'> {
  /** What the tabs are about, for screen readers. */
  label: string;
  children: ReactNode;
}

export function TabList({ label, children, className, onKeyDown, ...rest }: TabListProps) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={className}
      onKeyDown={(event) => {
        moveBetweenTabs(event);
        onKeyDown?.(event);
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface TabProps extends Omit<HTMLAttributes<HTMLButtonElement>, 'role' | 'onSelect'> {
  id: string;
  /** The `id` of the panel this tab shows. */
  controls: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}

export function Tab({ id, controls, selected, onSelect, children, className, ...rest }: TabProps) {
  return (
    <button
      type="button"
      role="tab"
      id={id}
      aria-controls={controls}
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      onClick={onSelect}
      className={cn('focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface TabPanelProps extends Omit<HTMLAttributes<HTMLDivElement>, 'role'> {
  id: string;
  /** The `id` of the tab that names this panel. */
  labelledBy: string;
  children: ReactNode;
}

export function TabPanel({ id, labelledBy, children, ...rest }: TabPanelProps) {
  return (
    <div role="tabpanel" id={id} aria-labelledby={labelledBy} tabIndex={0} {...rest}>
      {children}
    </div>
  );
}

/** The keys of the pattern: arrows, Home and End move focus and select. Exported for the test. */
export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

function moveBetweenTabs(event: KeyboardEvent<HTMLDivElement>): void {
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const current = tabs.indexOf(event.target as HTMLButtonElement);
  if (current === -1) return;
  const next = nextTabIndex(event.key, current, tabs.length);
  if (next === null) return;
  event.preventDefault();
  tabs[next]!.focus();
  tabs[next]!.click();
}
