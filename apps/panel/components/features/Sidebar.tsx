'use client';

import { createContext, useContext, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  LayoutGrid,
  Store,
  GitBranch,
  Globe,
  Server,
  Settings,
  ScrollText,
  type LucideIcon,
} from 'lucide-react';

import { NAV_ITEMS, type NavIconName, type NavItem } from '../../lib/nav-items.js';
import { cn } from '../../lib/cn.js';

// Refoundation Phase 1 (AC-refound-01) — nav curada dos dois canais.
// Os itens vivem em lib/nav-items.ts para serem verificáveis por teste.
//
// painel-peles (CAP-pp-nav-active-state, AC-pp-17): a barra marca a seção
// atual. Ela não marcava nenhuma — quem navegava perdia o lugar, e um leitor
// de tela não tinha como saber onde estava. `aria-current` anuncia, e a barra
// no metal do produto mostra; as duas coisas, porque uma sem a outra deixa
// alguém de fora.
const ICONS: Record<NavIconName, LucideIcon> = {
  apps: LayoutGrid,
  catalog: Store,
  repository: GitBranch,
  domains: Globe,
  services: Server,
  settings: Settings,
  logs: ScrollText,
};

// play-online-cloud Phase 2 (CAP-cloud-channel-config, AC-cloud-06): a barra
// recebe do layout os itens que a instalação expõe — com `PLAY_CHANNELS`
// desligando o Repositório, a entrada não é renderizada. O contexto (em vez de
// prop direta) atravessa o ShellLayout sem acoplá-lo à config de canais; o
// fallback NAV_ITEMS mantém a nav completa fora do route group autenticado.
const NavItemsContext = createContext<readonly NavItem[]>(NAV_ITEMS);

export function NavItemsProvider({
  items,
  children,
}: {
  items: readonly NavItem[];
  children: ReactNode;
}) {
  return <NavItemsContext.Provider value={items}>{children}</NavItemsContext.Provider>;
}

export function Sidebar() {
  const t = useTranslations('shell.nav');
  const pathname = usePathname();
  const items = useContext(NavItemsContext);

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
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const current = isCurrent(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'relative flex items-center gap-2 rounded-sm px-3 py-2 text-sm transition-colors',
                  'hover:bg-card-hover hover:text-fg',
                  current
                    ? "bg-info/10 text-fg before:absolute before:bottom-2 before:left-0 before:top-2 before:w-0.5 before:rounded-sm before:bg-info before:content-['']"
                    : 'text-secondary',
                )}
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

/**
 * Se um item da navegação é a seção em que a pessoa está.
 *
 * A rota atual pode ser mais funda que o item — `/apps/flow-deck/logs` continua
 * dentro de Apps — então o prefixo conta, e não a igualdade. `/apps?view=logs`
 * carrega a própria consulta e só é atual quando ela está na URL, senão Apps e
 * Logs se marcariam juntos.
 */
export function isCurrent(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  const [path, query] = href.split('?');
  if (query) return false;
  if (path === undefined) return false;
  return pathname === path || pathname.startsWith(`${path}/`);
}
