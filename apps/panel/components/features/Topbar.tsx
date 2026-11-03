import { useTranslations } from 'next-intl';
import { UserMenu, type UserMenuProps } from './UserMenu.js';

// Phase 3 (panel-ui-core, slice 27) — topbar.
// hostname é injetado pelo (panel)/layout.tsx via Installation row na
// slice 30. Por enquanto recebe via prop (default "Play Online" stub).
export interface TopbarProps {
  hostname?: string;
  ownerEmail?: string;
}

export function Topbar({ hostname, ownerEmail }: TopbarProps) {
  const t = useTranslations('common');

  return (
    <header
      className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-2"
      role="banner"
    >
      {/* At 360 px nothing may widen the page (play-vivo AC-pv-43): the hostname is
          cut with an ellipsis and the user menu wraps under the brand when it does not fit. */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 font-semibold">{t('appName')}</span>
        {hostname && (
          <span className="min-w-0 truncate text-sm text-muted" aria-label="VPS hostname" title={hostname}>
            · {hostname}
          </span>
        )}
      </div>
      <UserMenu {...(ownerEmail !== undefined ? { ownerEmail } : {})} />
    </header>
  );
}
