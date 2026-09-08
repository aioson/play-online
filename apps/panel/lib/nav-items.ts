// Refoundation Phase 1 (AC-refound-01) — a navegação curada da refundação.
// Duas entradas de publicação (Catálogo e Repositório) mais as superfícies de
// operação; nenhuma rota PaaS genérica (Projects/Environments saiu do
// produto — F2). Constante tipada em vez de lista inline no componente para
// que a curadoria seja verificável por teste.
//
// auth-servico-embarcado (AC-ase-01): "Serviços" volta como superfície curada
// de serviços de plataforma (o Auth embarcado) — não é a rota PaaS genérica
// retirada na refundação, que listava serviços por app.

import type { ChannelConfig } from './channel-config.js';

export type NavIconName =
  | 'apps'
  | 'catalog'
  | 'repository'
  | 'domains'
  | 'services'
  | 'settings'
  | 'logs';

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
  { href: '/services', labelKey: 'services', icon: 'services' },
  { href: '/settings', labelKey: 'settings', icon: 'settings' },
  { href: '/apps?view=logs', labelKey: 'logs', icon: 'logs' },
] as const;

/**
 * play-online-cloud Phase 2 (CAP-cloud-channel-config, AC-cloud-06) — a
 * navegação que a instalação realmente expõe. Com o canal Repositório
 * desligado a entrada some da barra; com a config default a lista é NAV_ITEMS
 * inteira (AC-refound-01 intacto). PUBLISH_CHANNELS segue inalterado: é o
 * vocabulário canônico dos dois canais do produto, não o que esta instalação
 * ligou.
 */
export function navItemsFor(config: ChannelConfig): readonly NavItem[] {
  if (config.repositoryEnabled) return NAV_ITEMS;
  return NAV_ITEMS.filter((item) => item.href !== PUBLISH_CHANNELS.repository);
}

/** As duas entradas de publicação apresentadas como CTAs no dashboard. */
export const PUBLISH_CHANNELS = {
  catalog: '/install',
  repository: '/repository',
} as const;
