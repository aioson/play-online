import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { currentHref, isCurrent } from '../../components/features/Sidebar.js';
import { NAV_ITEMS } from '../../lib/nav-items.js';

// CAP-pp-nav-active-state — AC-pp-17, e CAP-pp-portal-skin — AC-pp-23, com
// RULE-pp-06 e RULE-pp-09.
//
// Duas coisas que o painel devia e o protótipo já carregava: a navegação não
// dizia onde a pessoa estava, e o link de administrar de cada app só aparecia
// sob o ponteiro — num celular, nunca. E o portal do cliente, que copia os
// tokens do painel, não podia herdar a pele que o operador escolhe.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const PORTAL_ROOT = join(PANEL_ROOT, '..', 'portal');

describe('the navigation says where the person is (AC-pp-17)', () => {
  it('bancos-gerenciados: the deepest matching item is the current one — the server view, not the Bancada too', () => {
    expect(currentHref('/workbench/server', NAV_ITEMS)).toBe('/workbench/server');
    expect(currentHref('/workbench/redis', NAV_ITEMS)).toBe('/workbench/redis');
    expect(currentHref('/workbench', NAV_ITEMS)).toBe('/workbench');
    expect(currentHref('/apps/flow-deck/logs', NAV_ITEMS)).toBe('/apps');
    expect(currentHref('/nowhere', NAV_ITEMS)).toBeNull();
  });

  it('marks the section that owns the current route, not only its exact path', () => {
    expect(isCurrent('/apps', '/apps')).toBe(true);
    // Uma rota mais funda continua dentro da seção.
    expect(isCurrent('/apps/flow-deck', '/apps')).toBe(true);
    expect(isCurrent('/apps/flow-deck/logs', '/apps')).toBe(true);
    expect(isCurrent('/domains/connect', '/domains')).toBe(true);
    // AC-ase-01 (auth-servico-embarcado): Serviços é seção própria e se marca
    // como atual quando aberta.
    expect(isCurrent('/services', '/services')).toBe(true);
    // play-vivo (CAP-pv-runs-screen): Execuções e Marca-passo são seções do
    // grupo "Trabalho de fundo" e se marcam sozinhas.
    expect(isCurrent('/runs', '/runs')).toBe(true);
    expect(isCurrent('/heartbeat', '/heartbeat')).toBe(true);
    expect(isCurrent('/runs', '/heartbeat')).toBe(false);
  });

  it('never marks two sections at once', () => {
    for (const pathname of ['/apps', '/apps/flow-deck', '/install', '/install/wizard', '/domains', '/services', '/settings', '/repository', '/runs', '/heartbeat']) {
      const marked = NAV_ITEMS.filter((item) => isCurrent(pathname, item.href));
      expect(marked.length, `${pathname} marks ${marked.map((i) => i.href).join(', ')}`).toBe(1);
    }
  });

  it('does not let a prefix of another route steal the mark', () => {
    // `/apps?view=logs` carrega a própria consulta: marcá-lo pelo caminho
    // acenderia Apps e Logs juntos em toda rota de app.
    expect(isCurrent('/apps', '/apps?view=logs')).toBe(false);
    expect(isCurrent('/repository', '/repo')).toBe(false);
    expect(isCurrent(null, '/apps')).toBe(false);
  });

  it('announces the current section and draws it, not one or the other', () => {
    const sidebar = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'Sidebar.tsx'),
      'utf8',
    );
    expect(sidebar).toContain("aria-current={current ? 'page' : undefined}");
    expect(sidebar, 'the current section needs a visible mark, not only the role').toMatch(
      /before:w-0\.5[^'"]*before:bg-info|before:bg-info[^'"]*before:w-0\.5/,
    );
  });

  it('keeps the admin link of each app reachable without a pointer', () => {
    const tile = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'AppLauncherTile.tsx'),
      'utf8',
    );
    const link = tile.match(/<Link[\s\S]*?href=\{`\/apps\/\$\{slug\}`\}[\s\S]*?\/Link>/)?.[0] ?? '';
    expect(link, 'the admin link is missing from the tile').toBeTruthy();
    expect(link, 'the admin link must not be hidden until hover').not.toMatch(
      /opacity-0|group-hover:opacity/,
    );
    // 44px de alvo no toque, com o ícone continuando pequeno.
    expect(link).toMatch(/h-11 w-11/);
  });
});

describe('the portal never inherits the operator preference (AC-pp-23, RULE-pp-06)', () => {
  const portalGlobals = readFileSync(join(PORTAL_ROOT, 'app', 'globals.css'), 'utf8');
  const panelGlobals = readFileSync(join(PANEL_ROOT, 'app', 'globals.css'), 'utf8');

  it('declares no skin selector at all', () => {
    // Os comentários do arquivo explicam por que a pele não atravessa, então a
    // palavra aparece em prosa; o que não pode existir é o seletor.
    const rules = portalGlobals.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).not.toContain('data-skin');
    expect(readFileSync(join(PORTAL_ROOT, 'app', 'layout.tsx'), 'utf8')).not.toContain('data-skin=');
    expect(readFileSync(join(PORTAL_ROOT, 'lib', 'theme.ts'), 'utf8')).not.toContain('aioson_skin');
  });

  it('carries the same Aioson values the panel ships, in both themes', () => {
    const slotsOf = (css: string, selector: string) => {
      const at = css.indexOf(selector);
      expect(at, `${selector} is missing`).toBeGreaterThan(-1);
      const open = css.indexOf('{', at);
      const body = css.slice(open + 1, css.indexOf('}', open)).replace(/\/\*[\s\S]*?\*\//g, '');
      return Object.fromEntries(
        [...body.matchAll(/--([\w-]+):\s*(\d+\s+\d+\s+\d+);/g)].map(([, slot, value]) => [
          slot as string,
          (value ?? '').trim(),
        ]),
      );
    };

    for (const [portalSelector, panelTheme] of [
      [':root,', 'dark'],
      ["[data-theme='light']", 'light'],
    ] as const) {
      expect(slotsOf(portalGlobals, portalSelector)).toEqual(
        slotsOf(panelGlobals, `[data-skin='aioson'][data-theme='${panelTheme}']`),
      );
    }
  });

  it('keeps the appearance cookies host-only, which is what fences the portal off', () => {
    // O portal lê um cookie de nome idêntico, `aioson_theme`. É por isso que a
    // server action de aparência grava sem `domain`: com domínio compartilhado
    // a escolha de quem opera chegaria ao cliente (RULE-pp-09).
    const actions = readFileSync(join(PANEL_ROOT, 'lib', 'appearance-actions.ts'), 'utf8');
    const options = actions.slice(actions.indexOf('const COOKIE_OPTIONS'), actions.indexOf('} as const'));
    expect(options).not.toContain('domain');
    expect(readFileSync(join(PORTAL_ROOT, 'lib', 'theme.ts'), 'utf8')).toContain('aioson_theme');
  });
});
