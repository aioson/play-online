import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { LayoutGrid, FolderKanban, Globe, Settings, ScrollText } from 'lucide-react';

// Phase 3 (panel-ui-core, slice 27) — left nav.
// Routes pintam stub paths que serão preenchidos nas slices 31 (apps), 33
// (logs), 35 (settings + domains).
export function Sidebar() {
  const t = useTranslations('shell.nav');

  const items = [
    { href: '/apps', label: t('apps'), icon: LayoutGrid },
    { href: '/projects', label: t('projects'), icon: FolderKanban },
    { href: '/domains', label: t('domains'), icon: Globe },
    { href: '/settings', label: t('settings'), icon: Settings },
    { href: '/apps?view=logs', label: t('logs'), icon: ScrollText },
  ];

  return (
    <nav
      className="flex h-full w-56 shrink-0 flex-col border-r border-border bg-card p-3"
      aria-label="Primary"
    >
      <ul className="space-y-1">
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex items-center gap-2 rounded-sm px-3 py-2 text-sm text-secondary hover:bg-card-hover hover:text-fg transition-colors"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
