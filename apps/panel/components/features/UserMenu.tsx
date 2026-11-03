import { useTranslations } from 'next-intl';
import { LocaleSwitcher } from './LocaleSwitcher.js';
import { ThemeToggle } from './ThemeToggle.js';
import { LogoutButton } from './LogoutButton.js';

// Phase 3 (panel-ui-core, slice 30) — UserMenu.
// Renderiza owner email + LocaleSwitcher + ThemeToggle + Logout. Quando
// ownerEmail é absent (slice 27 stub flow / unauth pages) esconde logout.
export interface UserMenuProps {
  ownerEmail?: string;
}

export function UserMenu({ ownerEmail }: UserMenuProps) {
  const t = useTranslations('shell.user');

  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-3"
      role="region"
      aria-label={t('menu')}
    >
      {ownerEmail && <span className="min-w-0 max-w-[14rem] truncate text-sm text-muted" title={ownerEmail}>{ownerEmail}</span>}
      <LocaleSwitcher />
      <ThemeToggle />
      {ownerEmail && <LogoutButton />}
    </div>
  );
}
