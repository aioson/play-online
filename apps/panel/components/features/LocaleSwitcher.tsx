'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { setLocaleCookieAction } from '../../lib/locale-actions.js';
import { routing } from '../../i18n/routing.js';

// Phase 3 (panel-ui-core, slice 27) — locale switcher.
// Architect D3-2: cookie-based locale (URL stays the same). Server Action
// writes cookie + `router.refresh()` re-renders RSC tree with new messages.
export function LocaleSwitcher() {
  const current = useLocale();
  const t = useTranslations('shell.user.locale');
  const [isPending, startTransition] = useTransition();

  return (
    <select
      aria-label={t('switch')}
      disabled={isPending}
      defaultValue={current}
      onChange={(e) => {
        const next = e.target.value;
        startTransition(async () => {
          await setLocaleCookieAction(next);
        });
      }}
      className="rounded border border-border bg-bg px-2 py-1 text-sm"
    >
      {routing.locales.map((locale) => (
        <option key={locale} value={locale}>
          {t(locale)}
        </option>
      ))}
    </select>
  );
}
