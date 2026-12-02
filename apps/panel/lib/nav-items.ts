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
  | 'logs'
  | 'llm'
  | 'heartbeat'
  | 'database'
  | 'serverView'
  | 'redis';

/**
 * play-vivo Phase 1 (CAP-pv-heartbeat) — grupos da barra. Um item sem grupo
 * pertence ao bloco de topo; um item com grupo aparece sob o título
 * `shell.nav.groups.<grupo>`. Os itens de um grupo ficam contíguos no fim da
 * lista para que o título apareça uma vez só.
 */
export type NavGroupKey = 'data' | 'background';

export interface NavItem {
  href: string;
  /** Chave sob o namespace i18n `shell.nav`. */
  labelKey: string;
  icon: NavIconName;
  group?: NavGroupKey;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/apps', labelKey: 'apps', icon: 'apps' },
  { href: '/install', labelKey: 'catalog', icon: 'catalog' },
  { href: '/repository', labelKey: 'repository', icon: 'repository' },
  { href: '/domains', labelKey: 'domains', icon: 'domains' },
  { href: '/services', labelKey: 'services', icon: 'services' },
  { href: '/settings', labelKey: 'settings', icon: 'settings' },
  { href: '/apps?view=logs', labelKey: 'logs', icon: 'logs' },
  // bancos-gerenciados (CAP-bgr-bancada-sql, AC-bgr-41): o grupo "Dados" vem
  // antes do "Trabalho de fundo". A Bancada abre o grupo; a Visão do servidor
  // e o Redis entram nas fases que entregam as telas deles.
  { href: '/workbench', labelKey: 'workbench', icon: 'database', group: 'data' },
  // bancos-gerenciados Phase 3 (CAP-bgr-visao-servidor): Dados › Visão do servidor.
  { href: '/workbench/server', labelKey: 'serverView', icon: 'serverView', group: 'data' },
  // bancos-gerenciados Phase 7 (CAP-bgr-bancada-redis, AC-bgr-41): Dados › Redis,
  // always shown; without Redis it opens the empty state with the reason.
  { href: '/workbench/redis', labelKey: 'redis', icon: 'redis', group: 'data' },
  // play-vivo Phase 2 (CAP-pv-runs-screen): "Trabalho de fundo › Execuções"
  // abre o grupo, antes do Marca-passo. Usa o ícone de logs: é uma lista do
  // que rodou, com a saída de cada vez.
  { href: '/runs', labelKey: 'runs', icon: 'logs', group: 'background' },
  // play-vivo Phase 1 (CAP-pv-heartbeat): "Trabalho de fundo › Marca-passo".
  { href: '/heartbeat', labelKey: 'heartbeat', icon: 'heartbeat', group: 'background' },
] as const;

/** Título de grupo sob o namespace i18n `shell.nav`. */
export function navGroupLabelKey(group: NavGroupKey): string {
  return `groups.${group}`;
}

/**
 * play-online-cloud Phase 2 (CAP-cloud-channel-config, AC-cloud-06) — a
 * navegação que a instalação realmente expõe. Com o canal Repositório
 * desligado a entrada some da barra; com a config default a lista é NAV_ITEMS
 * inteira (AC-refound-01 intacto). PUBLISH_CHANNELS segue inalterado: é o
 * vocabulário canônico dos dois canais do produto, não o que esta instalação
 * ligou.
 */
export function navItemsFor(
  config: ChannelConfig,
  options: { llmAdmin?: boolean; docker?: boolean } = {},
): readonly NavItem[] {
  const channels = config.repositoryEnabled
    ? NAV_ITEMS
    : NAV_ITEMS.filter((item) => item.href !== PUBLISH_CHANNELS.repository);

  // play-online-service Phase 3 (CAP-04, AC-11) - Conexoes LLM e superficie do
  // operador. A entrada so aparece no deployment administrativo; num Play de
  // cliente ela nao existe, e a rota tambem nao (a pagina responde 404).
  // A entrada fica no bloco de topo, antes dos grupos: no fim da lista ela
  // cairia sob o título "Trabalho de fundo".
  const base = options.docker ? channels.flatMap(item => item.href === '/workbench'
    ? [item, { href: '/workbench/removed', labelKey: 'removedCopies', icon: 'database' as const, group: 'data' as const }] : [item]) : channels;
  if (!options.llmAdmin) return base;
  const firstGrouped = base.findIndex((item) => item.group !== undefined);
  const at = firstGrouped === -1 ? base.length : firstGrouped;
  return [...base.slice(0, at), LLM_ADMIN_ITEM, ...base.slice(at)];
}

/** Entrada administrativa. Fora do NAV_ITEMS de proposito: nao e do cliente. */
export const LLM_ADMIN_ITEM: NavItem = {
  href: '/settings/llm',
  labelKey: 'llm',
  icon: 'llm',
};

/** As duas entradas de publicação apresentadas como CTAs no dashboard. */
export const PUBLISH_CHANNELS = {
  catalog: '/install',
  repository: '/repository',
} as const;
