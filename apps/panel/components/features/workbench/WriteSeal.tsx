'use client';

import { useTranslations } from 'next-intl';
import { Lock, LockOpen } from 'lucide-react';

import { cn } from '../../../lib/cn.js';
import type { CatalogDatabaseView } from '../../../lib/workbench-actions.js';
import { Button } from '../../ui/button.js';

// bancos-gerenciados (CAP-bgr-modo-protegido, AC-bgr-07, AC-bgr-08,
// RULE-bgr-03, RULE-bgr-04) — the write seal, the prototype's signature move:
// a band across the workspace with the identity's 2 px measure on its left
// edge. Protected is silver (`--neutro`) with a closed lock and "Liberar
// escrita": every database opens like this. Unlocked is gold — gold is a
// human decision — with the 10 minutes counting down on a five-line staff
// that drains, and "Voltar ao protegido". The measure turns gold as a state
// change only; under reduced motion it stops on a visible frame (globals.css).

export const WRITE_WINDOW_MS = 10 * 60 * 1000;

export type WriteState = { state: 'protected' } | { state: 'unlocked'; until: string };

const SEAL_BASE =
  "relative flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border py-3 pl-5 pr-4 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:origin-top before:transition-colors before:duration-500 before:content-[''] max-[899px]:pl-4";
export const SEAL_PROTECTED_CLASS = `${SEAL_BASE} bg-protected/[0.08] before:bg-protected`;
export const SEAL_UNLOCKED_CLASS = `${SEAL_BASE} bg-primary/[0.08] before:bg-primary`;

/** mm:ss left of the window, never negative. */
export function remainingLabel(until: string, now: number): string {
  const seconds = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** How much of the 10 minutes is left, for the staff (0 to 100). */
export function remainingPercent(until: string, now: number): number {
  return Math.max(0, Math.min(100, ((new Date(until).getTime() - now) / WRITE_WINDOW_MS) * 100));
}

export function WriteSeal({
  database,
  write,
  now,
  busy,
  onUnlock,
  onLock,
}: {
  database: CatalogDatabaseView;
  write: WriteState;
  now: number;
  busy: boolean;
  onUnlock: () => void;
  onLock: () => void;
}) {
  const t = useTranslations('workbench.seal');
  const tEngines = useTranslations('workbench.engines');
  const engine = tEngines(database.engine);
  const origin =
    database.origin === 'external' ? t('origin.external', { host: database.host ?? '?', engine }) : t(`origin.${database.origin}`, { engine });

  if (write.state === 'unlocked') {
    const percent = remainingPercent(write.until, now);
    return (
      <div className={SEAL_UNLOCKED_CLASS} data-write-seal="unlocked" data-database={database.key}>
        <span className="flex items-center gap-2 text-sm font-semibold text-primary-ink">
          <LockOpen className="h-4 w-4" aria-hidden="true" />
          {t('unlocked')}
        </span>
        <p className="min-w-0 flex-[1_1_280px] text-[13px] text-secondary">
          {t('unlockedText', { database: database.name })}
        </p>
        <span className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 font-mono text-xs text-primary-ink" title={t('remaining')}>
            <span className="relative h-[17px] w-[88px]" aria-hidden="true">
              <span className="absolute inset-0 bg-[repeating-linear-gradient(to_bottom,currentColor_0_1px,transparent_1px_4px)] opacity-30" />
              <span
                className="absolute inset-0 bg-[repeating-linear-gradient(to_bottom,currentColor_0_1px,transparent_1px_4px)] transition-[clip-path] duration-1000 ease-linear"
                style={{ clipPath: `inset(0 ${(100 - percent).toFixed(1)}% 0 0)` }}
                data-write-staff={Math.round(percent)}
              />
            </span>
            <span role="timer" aria-live="off" aria-label={t('remaining')} data-write-countdown>
              {remainingLabel(write.until, now)}
            </span>
          </span>
          <Button size="sm" variant="secondary" onClick={onLock} disabled={busy} className="gap-1.5 max-[899px]:min-h-11" data-workbench-action="lock">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('lock')}
          </Button>
        </span>
      </div>
    );
  }

  return (
    <div className={SEAL_PROTECTED_CLASS} data-write-seal="protected" data-database={database.key}>
      <span className="flex items-center gap-2 text-sm font-semibold text-protected">
        <Lock className="h-4 w-4" aria-hidden="true" />
        {t('protected')}
      </span>
      <p className="min-w-0 flex-[1_1_280px] text-[13px] text-secondary">
        {t('protectedText')} <span className="font-mono text-xs">{database.name}</span> · {origin}
      </p>
      <Button size="sm" variant="secondary" onClick={onUnlock} disabled={busy} className={cn('gap-1.5 max-[899px]:min-h-11')} data-workbench-action="unlock">
        <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
        {t('unlock')}
      </Button>
    </div>
  );
}
