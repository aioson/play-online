import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// CAP-pp-appearance-surface — AC-pp-04, AC-pp-18, AC-pp-20, AC-pp-22, AC-pp-25
// and AC-pp-28, with RULE-pp-07.
//
// O card é renderizado pelo próprio renderer de servidor do React, então as
// asserções caem no markup que o painel entrega e não num equivalente. A cópia
// vem do bundle de pt-BR de verdade: uma chave que o componente pede e o bundle
// não declara falha aqui em vez de renderizar o caminho da chave na tela.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

const bundle = (locale: string) =>
  JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8')) as Record<
    string,
    unknown
  >;

const messages = bundle('pt-BR');

function lookup(namespace: string, key: string): string {
  const path = `${namespace}.${key}`.split('.');
  let node: unknown = messages;
  for (const segment of path) {
    if (typeof node !== 'object' || node === null) break;
    node = (node as Record<string, unknown>)[segment];
  }
  if (typeof node !== 'string') throw new Error(`missing message: ${namespace}.${key}`);
  return node;
}

vi.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) =>
    Object.entries(values ?? {}).reduce(
      (message, [name, value]) => message.replace(`{${name}}`, String(value)),
      lookup(namespace, key),
    ),
}));

vi.mock('../../lib/appearance-actions.js', () => ({
  setSkinAction: vi.fn(),
  setThemeAction: vi.fn(),
  restoreDefaultAppearanceAction: vi.fn(),
}));

let AppearanceCard: typeof import('../../components/features/AppearanceCard.js').AppearanceCard;
let SKINS: typeof import('../../lib/skins.js').SKINS;
let DEFAULT_SKIN: typeof import('../../lib/skins.js').DEFAULT_SKIN;

beforeAll(async () => {
  AppearanceCard = (await import('../../components/features/AppearanceCard.js')).AppearanceCard;
  ({ SKINS, DEFAULT_SKIN } = await import('../../lib/skins.js'));
});

const render = (overrides: Partial<Parameters<typeof AppearanceCard>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(AppearanceCard, {
      skin: DEFAULT_SKIN,
      theme: 'dark',
      themeChosen: false,
      ...overrides,
    }),
  );

describe('the skin grid (AC-pp-04)', () => {
  it('offers every registered skin as a choice, grouped', () => {
    const markup = render();

    expect(markup).toContain('role="radiogroup"');
    expect([...markup.matchAll(/role="radio"/g)]).toHaveLength(SKINS.length);

    for (const skin of SKINS) {
      expect(markup, `${skin.id} is missing from the grid`).toContain(
        lookup('settings.appearance', `skins.${skin.id}.name`),
      );
      expect(markup).toContain(lookup('settings.appearance', `skins.${skin.id}.thesis`));
    }
    expect(markup).toContain(lookup('settings.appearance', 'groups.signature'));
    expect(markup).toContain(lookup('settings.appearance', 'groups.classic'));
  });

  it('paints each thumbnail with the real values of the skin it represents', () => {
    // A miniatura declara o par `data-skin`/`data-theme` da pele que mostra, e
    // o bloco daquela pele vive num seletor de atributo: o cartão herda os
    // slots de verdade em vez de repetir hexa à mão, que seria uma cópia com
    // prazo de validade e uma cor literal fora dos blocos (RULE-pp-07).
    const markup = render();
    for (const skin of SKINS) {
      expect(markup).toContain(`data-skin="${skin.id}"`);
    }
    expect(markup).not.toMatch(/style="[^"]*#[0-9a-fA-F]{3,6}/);
  });

  it('marks which skin is applied and which one is being shown', () => {
    const markup = render({ skin: 'legado' });

    expect(markup).toContain(lookup('settings.appearance', 'appliedTag'));
    // Em repouso, a pele exibida é a aplicada: o rádio marcado é o dela.
    const radios = [...markup.matchAll(/aria-checked="(true|false)"/g)].map(([, value]) => value);
    expect(radios.filter((value) => value === 'true')).toHaveLength(1);
  });
});

describe('the preview bar at rest (AC-pp-18, AC-pp-20, AC-pp-25)', () => {
  it('teaches the mechanism before any click, with both actions disabled', () => {
    const markup = render();

    expect(markup).toContain(lookup('settings.appearance', 'preview.label'));
    expect(markup).toContain(lookup('settings.appearance', 'preview.hint'));
    expect(markup).toContain(lookup('settings.appearance', 'preview.none'));

    // Aplicar e Cancelar existem em repouso, desabilitados: o protótipo os
    // criava só depois do primeiro toque e o agente de primeiro contato não
    // descobria como uma pele em pré-visualização virava a aplicada.
    for (const label of ['actions.apply', 'actions.cancel']) {
      const text = lookup('settings.appearance', label);
      const button = markup.match(new RegExp(`<button[^>]*>${text}</button>`));
      expect(button?.[0], `${label} must be present at rest`).toBeTruthy();
      expect(button?.[0], `${label} must be disabled at rest`).toContain('disabled');
    }
  });

  it('offers restoring the product default without arming it', () => {
    const markup = render();
    expect(markup).toContain(lookup('settings.appearance', 'actions.restore'));
    expect(markup).toContain(lookup('settings.appearance', 'actions.restoreTitle'));
  });

  it('never renders a saved-state message before a write happens', () => {
    const markup = render();
    for (const key of ['result.applied', 'result.restored', 'result.failed']) {
      const text = lookup('settings.appearance', key).split('{')[0] ?? '';
      expect(markup, `${key} must not be shown at rest`).not.toContain(text.trim());
    }
  });
});

describe('the theme segment (AC-pp-16)', () => {
  it('presses the theme in use and offers the other one', () => {
    const markup = render({ theme: 'dark' });
    const dark = lookup('settings.appearance', 'theme.dark');
    const light = lookup('settings.appearance', 'theme.light');

    expect(markup).toMatch(new RegExp(`aria-pressed="true"[^>]*>${dark}<`));
    expect(markup).toMatch(new RegExp(`aria-pressed="false"[^>]*>${light}<`));
  });
});

describe('touch targets on a narrow screen (AC-pp-28)', () => {
  it('gives every control of the card at least 44px of height', () => {
    const source = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'AppearanceCard.tsx'),
      'utf8',
    );
    // O cartão de pele mede muito mais que 44px por conta da miniatura; os
    // controles menores são os que precisam da declaração explícita.
    const controls = [...source.matchAll(/min-h-\[44px\]/g)];
    expect(controls.length).toBeGreaterThanOrEqual(4);

    const markup = render();
    expect(markup, 'the grid must be fluid, not a fixed column count').toContain(
      'minmax(min(210px,100%),1fr)',
    );
  });
});

describe('Appearance sits behind the session gate (AC-pp-26)', () => {
  it('lives in the authenticated route group, and that group turns strangers away', () => {
    // A tela não inventa gate próprio: ela é um card de `/settings`, que vive
    // no grupo `(panel)`, e o layout desse grupo devolve o login antes de
    // renderizar qualquer filho.
    const settings = readFileSync(
      join(PANEL_ROOT, 'app', '(panel)', 'settings', 'page.tsx'),
      'utf8',
    );
    expect(settings).toContain('<AppearanceCard');

    const groupLayout = readFileSync(join(PANEL_ROOT, 'app', '(panel)', 'layout.tsx'), 'utf8');
    expect(groupLayout).toContain("redirect('/login')");
    // Sessão ausente e sessão expirada são dois caminhos, e os dois redirecionam.
    expect([...groupLayout.matchAll(/redirect\('\/login'\)/g)]).toHaveLength(2);
    expect(groupLayout).toContain('findActiveBySessionId');
  });

  it('never exposes an appearance write outside a server action', () => {
    // Gravar aparência é escrita no servidor; se virasse rota aberta, o gate do
    // grupo não cobriria mais nada.
    const actions = readFileSync(join(PANEL_ROOT, 'lib', 'appearance-actions.ts'), 'utf8');
    expect(actions.trimStart().startsWith("'use server';")).toBe(true);
  });
});

describe('the appearance copy exists in both locales (AC-pp-22)', () => {
  const flatten = (node: unknown, prefix = ''): string[] => {
    if (typeof node !== 'object' || node === null) return [prefix];
    return Object.entries(node).flatMap(([key, value]) =>
      flatten(value, prefix ? `${prefix}.${key}` : key),
    );
  };

  const appearanceOf = (locale: string) => {
    const settings = bundle(locale).settings as Record<string, unknown>;
    const appearance = settings.appearance;
    expect(appearance, `${locale} declares no settings.appearance`).toBeTruthy();
    return appearance;
  };

  it('declares the same keys in pt-BR and en', () => {
    expect(flatten(appearanceOf('en')).sort()).toEqual(flatten(appearanceOf('pt-BR')).sort());
  });

  it('names and explains every registered skin in both bundles', () => {
    for (const locale of ['pt-BR', 'en']) {
      const skins = (appearanceOf(locale) as Record<string, unknown>).skins as Record<
        string,
        { name?: string; thesis?: string }
      >;
      for (const skin of SKINS) {
        expect(skins[skin.id]?.name, `${locale} misses the name of ${skin.id}`).toBeTruthy();
        expect(skins[skin.id]?.thesis, `${locale} misses the thesis of ${skin.id}`).toBeTruthy();
      }
    }
  });

  it('leaves no visible text of the card outside the message bundle', () => {
    // Mede o que a tela entrega, e não o que o arquivo parece dizer: cada nó de
    // texto do markup tem de nascer de uma mensagem declarada. Um rótulo
    // digitado direto no componente aparece aqui como texto sem origem.
    const declared = flatten(appearanceOf('pt-BR'))
      .map((key) => lookup('settings.appearance', key))
      .map((message) => new RegExp(`^${message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\w+\\\}/g, '.+')}$`));

    const rendered = render()
      .replace(/<[^>]*>/g, '\n')
      .split('\n')
      .map((text) => text.trim())
      .filter((text) => text.length > 0);

    const orphans = rendered.filter((text) => !declared.some((message) => message.test(text)));
    expect(orphans).toEqual([]);
  });
});
