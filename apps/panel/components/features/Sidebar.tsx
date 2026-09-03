import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  LayoutGrid,
  Store,
  GitBranch,
  Globe,
  Settings,
  ScrollText,
  type LucideIcon,
} from 'lucide-react';

import { NAV_ITEMS, type NavIconName } from '../../lib/nav-items.js';

// Refoundation Phase 1 (AC-refound-01) — nav curada dos dois canais.
// Os itens vivem em lib/nav-items.ts para serem verificáveis por teste.
const ICONS: Record<NavIconName, LucideIcon> = {
  apps: LayoutGrid,
  catalog: Store,
  repository: GitBranch,
  domains: Globe,
  settings: Settings,
  logs: ScrollText,
};

export function Sidebar() {
  const t = useTranslations('shell.nav');

  return (
    // Sem `h-full`: o pai é `min-h-screen`, altura mínima e não definida, então
    // `height: 100%` resolvia para a altura do conteúdo — a barra terminava
    // logo abaixo do último item e deixava um degrau no fundo da tela. Como
    // item de um flex row, o `stretch` padrão já a leva até o fim da linha.
    <nav
      className="flex w-56 shrink-0 flex-col border-r border-border bg-card p-3"
      aria-label="Primary"
    >
      <ul className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = ICONS[item.icon];
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className="flex items-center gap-2 rounded-sm px-3 py-2 text-sm text-secondary hover:bg-card-hover hover:text-fg transition-colors"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
