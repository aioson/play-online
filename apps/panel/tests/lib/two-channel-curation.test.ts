import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { NAV_ITEMS, PUBLISH_CHANNELS } from '../../lib/nav-items.js';

// AC-refound-01 — o painel apresenta exatamente duas entradas de publicação
// ("Instalar do Catálogo" e "Conectar Repositório") e nenhuma superfície PaaS
// genérica responde. A verificação é estrutural (rotas e libs no disco) porque
// a ausência de uma rota é o comportamento observável: /projects dá 404.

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

  it('AC-refound-01: keeps no Projects/Environments/Services entry in the navigation', () => {
    for (const item of NAV_ITEMS) {
      expect(item.href).not.toMatch(/\/(projects|environments|services)\b/);
      expect(item.labelKey).not.toMatch(/^(projects|environments|services)$/);
    }
  });

  it('AC-refound-01: serves no generic PaaS route in the panel route group', () => {
    const routes = readdirSync(ROUTE_GROUP, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

    expect(routes).not.toContain('projects');
    expect(routes).not.toContain('environments');
    expect(routes).not.toContain('services');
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
