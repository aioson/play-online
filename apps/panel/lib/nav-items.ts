// Refoundation Phase 1 (AC-refound-01) — a navegação curada da refundação.
// Duas entradas de publicação (Catálogo e Repositório) mais as superfícies de
// operação; nenhuma rota PaaS genérica (Projects/Environments/Services saiu do
// produto — F2). Constante tipada em vez de lista inline no componente para
// que a curadoria seja verificável por teste.

export type NavIconName = 'apps' | 'catalog' | 'repository' | 'domains' | 'settings' | 'logs';

export interface NavItem {
  href: string;
  /** Chave sob o namespace i18n `shell.nav`. */
  labelKey: string;
  icon: NavIconName;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/apps', labelKey: 'apps', icon: 'apps' },
  { href: '/install', labelKey: 'catalog', icon: 'catalog' },
  { href: '/repository', labelKey: 'repository', icon: 'repository' },
  { href: '/domains', labelKey: 'domains', icon: 'domains' },
  { href: '/settings', labelKey: 'settings', icon: 'settings' },
  { href: '/apps?view=logs', labelKey: 'logs', icon: 'logs' },
] as const;

/** As duas entradas de publicação apresentadas como CTAs no dashboard. */
export const PUBLISH_CHANNELS = {
  catalog: '/install',
  repository: '/repository',
} as const;
