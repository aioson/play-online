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
  Cpu,
  Activity,
  Database,
  DatabaseZap,
  Layers,
  type LucideIcon,
} from 'lucide-react';

import {
  NAV_ITEMS,
  navGroupLabelKey,
  type NavIconName,
  type NavItem,
} from '../../lib/nav-items.js';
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
  // play-online-service Phase 3 (CAP-04): Conexoes LLM, so no administrativo.
  llm: Cpu,
  // play-vivo Phase 1 (CAP-pv-heartbeat): o pulso do protótipo.
  heartbeat: Activity,
  // bancos-gerenciados (CAP-bgr-bancada-sql): Dados › Bancada.
  database: Database,
  // bancos-gerenciados (CAP-bgr-visao-servidor): Dados › Visão do servidor.
  serverView: DatabaseZap,
  // bancos-gerenciados (CAP-bgr-bancada-redis): Dados › Redis.
  redis: Layers,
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

// play-vivo Phase 2 (CAP-pv-runs-screen, AC-pv-43): abaixo de 900 px a barra
// vira faixa — itens em linha com quebra, sem título de grupo, a marca de
// seção atual passa a sublinhar — e todo item mede 44 px, como no protótipo.
// Celular é recomposição, não desktop encolhido. As classes ficam exportadas
// para o teste verificar o contrato sem um navegador.
export const SIDEBAR_NAV_CLASS =
  'flex w-56 shrink-0 flex-col border-r border-border bg-card p-3 max-[899px]:w-auto max-[899px]:border-b max-[899px]:border-r-0 max-[899px]:px-3 max-[899px]:py-2';

export const SIDEBAR_LIST_CLASS =
  'space-y-1 max-[899px]:flex max-[899px]:flex-wrap max-[899px]:gap-1 max-[899px]:space-y-0';

export const SIDEBAR_GROUP_TITLE_CLASS =
  'px-3 pb-1 pt-4 font-mono text-xs uppercase tracking-wider text-muted max-[899px]:hidden';

export const SIDEBAR_LINK_CLASS =
  'relative flex items-center gap-2 rounded-sm px-3 py-2 text-sm transition-colors max-[899px]:min-h-11';

export const SIDEBAR_CURRENT_CLASS =
  "bg-info/10 text-fg before:absolute before:bottom-2 before:left-0 before:top-2 before:w-0.5 before:rounded-sm before:bg-info before:content-[''] max-[899px]:before:bottom-1 max-[899px]:before:left-2 max-[899px]:before:right-2 max-[899px]:before:top-auto max-[899px]:before:h-0.5 max-[899px]:before:w-auto";

export function Sidebar() {
  const t = useTranslations('shell.nav');
  const pathname = usePathname();
  const items = useContext(NavItemsContext);

  return (
    // Sem `h-full`: o pai é `min-h-screen`, altura mínima e não definida, então
    // `height: 100%` resolvia para a altura do conteúdo — a barra terminava
    // logo abaixo do último item e deixava um degrau no fundo da tela. Como
    // item de um flex row, o `stretch` padrão já a leva até o fim da linha.
    <nav className={SIDEBAR_NAV_CLASS} aria-label="Primary">
      <ul className={SIDEBAR_LIST_CLASS}>
        {items.map((item, index) => {
          const Icon = ICONS[item.icon];
          const current = item.href === currentHref(pathname, items);
          // play-vivo Phase 1 (CAP-pv-heartbeat): o título do grupo entra
          // antes do primeiro item dele, como o "Trabalho de fundo" do
          // protótipo — na voz de máquina, em caixa alta e apagado.
          const opensGroup =
            item.group !== undefined && items[index - 1]?.group !== item.group;
          return (
            <li key={item.href}>
              {opensGroup && item.group ? (
                <p className={SIDEBAR_GROUP_TITLE_CLASS}>
                  {t(navGroupLabelKey(item.group))}
                </p>
              ) : null}
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  SIDEBAR_LINK_CLASS,
                  'hover:bg-card-hover hover:text-fg',
                  current ? SIDEBAR_CURRENT_CLASS : 'text-secondary',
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

/**
 * bancos-gerenciados Phase 3: o item atual é o de prefixo mais longo — em
 * `/workbench/server` a Visão do servidor acende, e a Bancada não.
 */
export function currentHref(pathname: string | null, items: readonly Pick<NavItem, 'href'>[]): string | null {
  let best: string | null = null;
  for (const item of items) {
    if (isCurrent(pathname, item.href) && (best === null || item.href.length > best.length)) best = item.href;
  }
  return best;
}
