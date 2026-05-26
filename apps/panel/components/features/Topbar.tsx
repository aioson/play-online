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
      className="flex h-14 items-center justify-between border-b border-border bg-card px-4"
      role="banner"
    >
      <div className="flex items-center gap-2">
        <span className="font-semibold">{t('appName')}</span>
        {hostname && (
          <span className="text-sm text-muted" aria-label="VPS hostname">
            · {hostname}
          </span>
        )}
      </div>
      <UserMenu {...(ownerEmail !== undefined ? { ownerEmail } : {})} />
    </header>
  );
}
