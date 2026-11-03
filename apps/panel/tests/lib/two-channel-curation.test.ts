import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { resolveChannelConfig } from '../../lib/channel-config.js';
import {
  NAV_ITEMS,
  PUBLISH_CHANNELS,
  navGroupLabelKey,
  navItemsFor,
} from '../../lib/nav-items.js';

// AC-refound-01 — o painel apresenta exatamente duas entradas de publicação
// ("Instalar do Catálogo" e "Conectar Repositório") e nenhuma superfície PaaS
// genérica responde. A verificação é estrutural (rotas e libs no disco) porque
// a ausência de uma rota é o comportamento observável: /projects dá 404.
//
// AC-ase-01 (auth-servico-embarcado) — "Serviços" entra como superfície curada
// de serviços de plataforma. Não é a rota PaaS genérica retirada na refundação
// (aquela listava serviços por app); a curadoria segue proibindo Projects e
// Environments.

const PANEL_ROOT = join(__dirname, '..', '..');
const ROUTE_GROUP = join(PANEL_ROOT, 'app', '(panel)');

function messages(locale: 'pt-BR' | 'en'): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'),
  ) as Record<string, unknown>;
}

function lookup(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (typeof acc !== 'object' || acc === null) return undefined;
    return (acc as Record<string, unknown>)[key];
  }, source);
}

describe('two-channel curation', () => {
  it('AC-refound-01: exposes exactly the two publication channels as nav entries', () => {
    expect(PUBLISH_CHANNELS).toEqual({ catalog: '/install', repository: '/repository' });

    const hrefs = NAV_ITEMS.map((item) => item.href);
    expect(hrefs).toContain(PUBLISH_CHANNELS.catalog);
    expect(hrefs).toContain(PUBLISH_CHANNELS.repository);
    expect(hrefs.filter((href) => href === PUBLISH_CHANNELS.catalog)).toHaveLength(1);
    expect(hrefs.filter((href) => href === PUBLISH_CHANNELS.repository)).toHaveLength(1);
  });

  it('AC-refound-01: keeps no Projects/Environments entry in the navigation', () => {
    for (const item of NAV_ITEMS) {
      expect(item.href).not.toMatch(/\/(projects|environments)\b/);
      expect(item.labelKey).not.toMatch(/^(projects|environments)$/);
    }
  });

  it('AC-ase-01: exposes Serviços as its own curated entry, exactly once, among twelve', () => {
    // play-vivo Phase 1 (CAP-pv-heartbeat): o Marca-passo é a oitava entrada;
    // Phase 2 (CAP-pv-runs-screen): Execuções, a nona; bancos-gerenciados
    // Phase 1 (CAP-bgr-bancada-sql): a Bancada, a décima; Phase 3
    // (CAP-bgr-visao-servidor): a Visão do servidor, a décima primeira; Phase 7
    // (CAP-bgr-bancada-redis): o Redis, a décima segunda.
    expect(NAV_ITEMS).toHaveLength(12);

    const services = NAV_ITEMS.filter((item) => item.href === '/services');
    expect(services).toHaveLength(1);
    expect(services[0]).toEqual({ href: '/services', labelKey: 'services', icon: 'services' });
  });

  it('CAP-pv-heartbeat: groups Marca-passo under "Trabalho de fundo", once and last', () => {
    const heartbeat = NAV_ITEMS.filter((item) => item.href === '/heartbeat');
    expect(heartbeat).toEqual([
      { href: '/heartbeat', labelKey: 'heartbeat', icon: 'heartbeat', group: 'background' },
    ]);
    expect(navGroupLabelKey('background')).toBe('groups.background');

    // O título do grupo aparece uma vez só: os itens agrupados ficam contíguos
    // no fim, e nenhum item sem grupo vem depois deles. O "Trabalho de fundo"
    // é o último grupo.
    const firstGrouped = NAV_ITEMS.findIndex((item) => item.group !== undefined);
    expect(firstGrouped).toBeGreaterThan(-1);
    expect(NAV_ITEMS.slice(firstGrouped).every((item) => item.group !== undefined)).toBe(true);
    expect(NAV_ITEMS.at(-1)?.group).toBe('background');
    const groups = NAV_ITEMS.slice(firstGrouped).map((item) => item.group);
    expect(groups.filter((group, i) => group !== groups[i - 1])).toEqual(['data', 'background']);
  });

  it('CAP-pv-runs-screen: opens the background group with Execuções, before Marca-passo', () => {
    const runs = NAV_ITEMS.findIndex((item) => item.href === '/runs');
    const heartbeat = NAV_ITEMS.findIndex((item) => item.href === '/heartbeat');
    expect(NAV_ITEMS[runs]).toEqual({ href: '/runs', labelKey: 'runs', icon: 'logs', group: 'background' });
    expect(runs).toBe(NAV_ITEMS.findIndex((item) => item.group === 'background'));
    expect(runs).toBeLessThan(heartbeat);
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(lookup(messages(locale), 'shell.nav.runs')).toBeTruthy();
    }
  });

  it('AC-bgr-41: opens the "Dados" group with the Bancada, before the background group, in both languages', () => {
    const workbench = NAV_ITEMS.findIndex((item) => item.href === '/workbench');
    const runs = NAV_ITEMS.findIndex((item) => item.href === '/runs');
    expect(NAV_ITEMS[workbench]).toEqual({ href: '/workbench', labelKey: 'workbench', icon: 'database', group: 'data' });
    expect(workbench).toBe(NAV_ITEMS.findIndex((item) => item.group !== undefined));
    expect(workbench).toBeLessThan(runs);
    expect(navGroupLabelKey('data')).toBe('groups.data');
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(lookup(messages(locale), 'shell.nav.workbench')).toBeTruthy();
      expect(lookup(messages(locale), 'shell.nav.groups.data')).toBeTruthy();
    }
    const sidebar = readFileSync(join(PANEL_ROOT, 'components', 'features', 'Sidebar.tsx'), 'utf8');
    expect(sidebar).toContain('database: Database');
  });

  it('AC-bgr-41: the server view follows the Bancada in the "Dados" group, in both languages', () => {
    const workbench = NAV_ITEMS.findIndex((item) => item.href === '/workbench');
    const server = NAV_ITEMS.findIndex((item) => item.href === '/workbench/server');
    expect(NAV_ITEMS[server]).toEqual({ href: '/workbench/server', labelKey: 'serverView', icon: 'serverView', group: 'data' });
    expect(server).toBe(workbench + 1);
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(lookup(messages(locale), 'shell.nav.serverView')).toBeTruthy();
    }
    const sidebar = readFileSync(join(PANEL_ROOT, 'components', 'features', 'Sidebar.tsx'), 'utf8');
    expect(sidebar).toContain('serverView: DatabaseZap');
  });

  it('AC-bgr-41: Redis follows the server view in the "Dados" group, in both languages', () => {
    const server = NAV_ITEMS.findIndex((item) => item.href === '/workbench/server');
    const redis = NAV_ITEMS.findIndex((item) => item.href === '/workbench/redis');
    expect(NAV_ITEMS[redis]).toEqual({ href: '/workbench/redis', labelKey: 'redis', icon: 'redis', group: 'data' });
    expect(redis).toBe(server + 1);
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(lookup(messages(locale), 'shell.nav.redis')).toBeTruthy();
    }
    const sidebar = readFileSync(join(PANEL_ROOT, 'components', 'features', 'Sidebar.tsx'), 'utf8');
    expect(sidebar).toContain('redis: Layers');
  });

  it('CAP-pv-heartbeat: keeps the operator LLM entry above the background group', () => {
    const items = navItemsFor(resolveChannelConfig({}), { llmAdmin: true });
    const llm = items.findIndex((item) => item.href === '/settings/llm');
    const firstGrouped = items.findIndex((item) => item.group !== undefined);

    expect(llm).toBeGreaterThan(-1);
    expect(llm).toBeLessThan(firstGrouped);
    expect(items.slice(firstGrouped).every((item) => item.group !== undefined)).toBe(true);
  });

  it('CAP-pv-heartbeat: the sidebar draws the group title and the heartbeat icon', () => {
    const sidebar = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'Sidebar.tsx'),
      'utf8',
    );
    expect(sidebar).toContain('heartbeat: Activity');
    expect(sidebar).toContain('t(navGroupLabelKey(item.group))');
  });

  it('AC-refound-01: serves no generic PaaS route in the panel route group', () => {
    const routes = readdirSync(ROUTE_GROUP, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

    expect(routes).not.toContain('projects');
    expect(routes).not.toContain('environments');
    // The curated surfaces stay: apps + both channels + domains + settings.
    expect(routes).toEqual(expect.arrayContaining(['apps', 'install', 'repository', 'domains', 'settings']));
  });

  it('AC-refound-01: ships no PaaS server actions or data helpers in the panel', () => {
    expect(existsSync(join(PANEL_ROOT, 'lib', 'paas-actions.ts'))).toBe(false);
    expect(existsSync(join(PANEL_ROOT, 'lib', 'paas-data.ts'))).toBe(false);
    expect(existsSync(join(PANEL_ROOT, 'tests', 'lib', 'paas-actions.test.ts'))).toBe(false);
  });

  it('AC-refound-01: keeps the managed-database boundary reachable from the core API', () => {
    // RULE: a retirada da PaaS genérica não pode levar junto o banco
    // gerenciado — ele serve os apps dos dois canais (CAP-refound-managed-db).
    const coreRouters = join(PANEL_ROOT, '..', 'core', 'src', 'api', 'routers');
    expect(existsSync(join(coreRouters, 'databases.ts'))).toBe(true);
  });

  it('AC-refound-01: names both channels with the canonical vocabulary in every locale', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);
      expect(lookup(dict, 'shell.nav.catalog')).toBeTruthy();
      expect(lookup(dict, 'shell.nav.repository')).toBeTruthy();
      expect(lookup(dict, 'apps.channels.catalog.cta')).toBeTruthy();
      expect(lookup(dict, 'apps.channels.repository.cta')).toBeTruthy();
      expect(lookup(dict, 'shell.nav.projects')).toBeUndefined();
      expect(dict.projects).toBeUndefined();
    }
  });

  it('AC-ase-01: keeps the shell.nav bundles in key parity across pt-BR and en', () => {
    // A entrada Serviços precisa existir nos dois locales ao mesmo tempo — um
    // locale com a chave e o outro sem quebraria a navegação de metade das
    // pessoas. A paridade cobre isso sem fixar aqui o texto de cada rótulo.
    const navKeys = (locale: 'pt-BR' | 'en') =>
      Object.keys((lookup(messages(locale), 'shell.nav') ?? {}) as Record<string, unknown>).sort();

    expect(navKeys('pt-BR')).toEqual(navKeys('en'));
  });

  it('AC-refound-01: makes both channels the primary CTAs of the empty dashboard', () => {
    const page = readFileSync(join(ROUTE_GROUP, 'apps', 'page.tsx'), 'utf8');
    const emptyBranch = page.slice(page.indexOf('apps.length === 0'));

    expect(emptyBranch).toContain('PUBLISH_CHANNELS.catalog');
    expect(emptyBranch).toContain('PUBLISH_CHANNELS.repository');
    expect(emptyBranch).toContain('apps.channels.catalog.title'.split('.').pop());
  });

  it('AC-refound-01: embeds no IDE or terminal surface in the panel (RULE-refound-04)', () => {
    const routes = readdirSync(ROUTE_GROUP, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

    expect(routes).not.toContain('terminal');
    expect(routes).not.toContain('studio');
    expect(routes).not.toContain('editor');
  });
});

// AC-cloud-06 (CAP-cloud-channel-config) — a curadoria acima é o produto; o
// que segue é o que UMA instalação expõe, decidido por `PLAY_CHANNELS`
// (RULE-cloud-04). Com a config default nada muda (AC-refound-01 intacto);
// com `PLAY_CHANNELS=catalog` a navegação e o estado vazio mostram só o
// Catálogo e a rota /repository responde "canal indisponível" (BR-cloud-09).
describe('per-installation channel configuration (AC-cloud-06)', () => {
  it('keeps the full curated nav under the default config (AC-refound-01 intact)', () => {
    const items = navItemsFor(resolveChannelConfig({}));
    expect(items).toEqual(NAV_ITEMS);
    expect(items.map((item) => item.href)).toContain(PUBLISH_CHANNELS.repository);
  });

  it('drops only the Repository entry from the nav with PLAY_CHANNELS=catalog', () => {
    const items = navItemsFor(resolveChannelConfig({ PLAY_CHANNELS: 'catalog' }));
    const hrefs = items.map((item) => item.href);

    expect(hrefs).not.toContain(PUBLISH_CHANNELS.repository);
    expect(hrefs).toContain(PUBLISH_CHANNELS.catalog);
    expect(items).toHaveLength(NAV_ITEMS.length - 1);
    // A curadoria do produto não muda: PUBLISH_CHANNELS segue os dois canais.
    expect(PUBLISH_CHANNELS).toEqual({ catalog: '/install', repository: '/repository' });
  });

  it('gates the empty dashboard and header CTAs on the channel config', () => {
    const page = readFileSync(join(ROUTE_GROUP, 'apps', 'page.tsx'), 'utf8');

    // O header e o estado vazio só mostram o CTA do Repositório com o canal
    // ligado; o CTA do Catálogo permanece incondicional.
    expect(page).toContain('resolveChannelConfig');
    expect(page).toMatch(/repositoryEnabled && \(/);
    expect(page).toContain('<ChannelPicker repositoryEnabled={channelConfig.repositoryEnabled} />');
  });

  it('answers "channel unavailable" on /repository before any OAuth work', () => {
    const page = readFileSync(join(ROUTE_GROUP, 'repository', 'page.tsx'), 'utf8');

    const gate = page.indexOf('repositoryEnabled');
    // O call site, não o import do topo do arquivo.
    const oauth = page.indexOf('await getGitHubConnections()');
    expect(gate).toBeGreaterThan(-1);
    expect(oauth).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(oauth);
    expect(page).toContain("getTranslations('repository.unavailable')");
  });

  it('ships the unavailable-channel copy in both locales', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);
      expect(lookup(dict, 'repository.unavailable.title')).toBeTruthy();
      expect(lookup(dict, 'repository.unavailable.body')).toBeTruthy();
    }
  });

  it('adds no duplicate key to the message bundles', () => {
    // Duas unidades escrevem os mesmos arquivos de mensagem nesta fase, e um
    // bloco novo com o nome de um bloco que já existe é JSON válido: o
    // `JSON.parse` fica com o último e o outro some sem erro. Foi o que
    // aconteceu com `settings.installation` — as linhas de canais e borda
    // eram sombreadas pelas linhas do FirstRun. A varredura é por indentação
    // porque os bundles são impressos com 2 espaços e chave por linha.
    for (const locale of ['pt-BR', 'en'] as const) {
      const raw = readFileSync(
        join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`),
        'utf8',
      );
      const seen: Set<string>[] = [new Set()];
      const path: string[] = [];
      const duplicates: string[] = [];

      for (const line of raw.split(/\r?\n/)) {
        const entry = /^\s*"([^"]+)":/.exec(line);
        if (entry) {
          const key = entry[1] as string;
          const scope = seen[seen.length - 1] as Set<string>;
          if (scope.has(key)) duplicates.push([...path, key].join('.'));
          scope.add(key);
          if (/\{\s*$/.test(line)) {
            seen.push(new Set());
            path.push(key);
          }
          continue;
        }
        if (/^\s*[}\]],?\s*$/.test(line) && seen.length > 1) {
          seen.pop();
          path.pop();
        }
      }

      expect(duplicates, `duplicate keys in ${locale}.json`).toEqual([]);
    }
  });

  it('ships the installation config rows in both locales (AC-cloud-06)', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const dict = messages(locale);
      for (const key of ['channelsLabel', 'channelCatalog', 'channelRepository']) {
        expect(lookup(dict, `settings.installation.${key}`)).toBeTruthy();
      }
      // As linhas pré-existentes do bloco continuam de pé.
      expect(lookup(dict, 'settings.installation.vpsHostname')).toBeTruthy();
    }
  });
});
