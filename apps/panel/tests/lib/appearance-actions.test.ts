import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// CAP-pp-preference-persistence — AC-pp-11, AC-pp-13, AC-pp-14, AC-pp-15,
// AC-pp-16, AC-pp-19, AC-pp-21 and AC-pp-29, with RULE-pp-05 and RULE-pp-09.
//
// A preferência de aparência é a promessa que o painel descumpria: o cookie
// nunca era gravado, então o tema escuro piscava claro em todo render de
// servidor. Estas asserções medem o cookie que a server action grava — os
// atributos, e sobretudo a ausência de `domain` — e a resolução que o layout
// raiz consome, que é o que faz o primeiro HTML já sair certo.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

const mocks = vi.hoisted(() => {
  interface CookieWrite {
    name: string;
    value: string;
    options: Record<string, unknown>;
  }

  const state: {
    jar: Map<string, string>;
    writes: CookieWrite[];
    revalidated: Array<[string, string | undefined]>;
    /** Liga o caminho de erro de BR-pp-08 sem inventar um transporte falso. */
    failOnWrite: boolean;
  } = { jar: new Map(), writes: [], revalidated: [], failOnWrite: false };

  return {
    state,
    cookies: vi.fn(async () => ({
      get: (name: string) => {
        const value = state.jar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: (name: string, value: string, options: Record<string, unknown>) => {
        if (state.failOnWrite) throw new Error('cookie store is read-only in this render');
        state.writes.push({ name, value, options });
        state.jar.set(name, value);
      },
    })),
    revalidatePath: vi.fn((path: string, type?: string) => {
      state.revalidated.push([path, type]);
    }),
  };
});

vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));

const {
  setSkinAction,
  setThemeAction,
  restoreDefaultAppearanceAction,
  promoteStoredThemeAction,
} = await import('../../lib/appearance-actions.js');
const { getAppearance } = await import('../../lib/theme.js');
const { DEFAULT_SKIN, DEFAULT_THEME, SKIN_COOKIE, SKINS, THEME_COOKIE, resolveAppearance } =
  await import('../../lib/skins.js');

beforeEach(() => {
  mocks.state.jar.clear();
  mocks.state.writes = [];
  mocks.state.revalidated = [];
  mocks.state.failOnWrite = false;
  vi.clearAllMocks();
});

const lastWrite = (name: string) =>
  [...mocks.state.writes].reverse().find((write) => write.name === name);

describe('appearance cookie attributes (AC-pp-29, RULE-pp-09)', () => {
  it('writes skin and theme without a shared domain', async () => {
    await setSkinAction(DEFAULT_SKIN);
    await setThemeAction('light');

    expect(mocks.state.writes).toHaveLength(2);
    for (const write of mocks.state.writes) {
      // O portal do cliente lê um cookie de nome idêntico, `aioson_theme`, e
      // não conhece as peles: com `domain` compartilhado a escolha de quem
      // opera atravessaria para o portal e violaria RULE-pp-06.
      expect(Object.keys(write.options), `${write.name} must not scope a domain`).not.toContain(
        'domain',
      );
      expect(write.options.domain).toBeUndefined();
    }
  });

  it('keeps the attributes the locale preference already established', async () => {
    await setSkinAction(DEFAULT_SKIN);

    const write = lastWrite(SKIN_COOKIE);
    expect(write?.options).toMatchObject({
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });
  });

  it('revalidates the layout so the RSC tree comes back in the new skin', async () => {
    await setSkinAction(DEFAULT_SKIN);
    expect(mocks.state.revalidated).toContainEqual(['/', 'layout']);
  });
});

describe('applying and restoring a skin (AC-pp-19, AC-pp-21)', () => {
  it('persists the applied skin so a reload keeps it', async () => {
    await expect(setSkinAction(DEFAULT_SKIN)).resolves.toEqual({ ok: true, skin: DEFAULT_SKIN });
    expect(lastWrite(SKIN_COOKIE)?.value).toBe(DEFAULT_SKIN);
    await expect(getAppearance()).resolves.toMatchObject({ skin: DEFAULT_SKIN });
  });

  it('restores the product default as skin and theme in one write', async () => {
    mocks.state.jar.set(THEME_COOKIE, 'light');

    await expect(restoreDefaultAppearanceAction()).resolves.toEqual({
      ok: true,
      skin: DEFAULT_SKIN,
      theme: DEFAULT_THEME,
    });
    await expect(getAppearance()).resolves.toEqual({
      skin: DEFAULT_SKIN,
      theme: DEFAULT_THEME,
      themeChosen: true,
    });
  });

  it('reports a failed write instead of throwing, so the applied skin survives', async () => {
    mocks.state.failOnWrite = true;

    await expect(setSkinAction(DEFAULT_SKIN)).resolves.toEqual({ ok: false });
    expect(mocks.state.writes).toHaveLength(0);
    expect(mocks.state.revalidated).toHaveLength(0);
  });

  it('refuses a skin that is not in the registry, writing nothing', async () => {
    await expect(setSkinAction('nao-existe')).resolves.toEqual({ ok: false });
    await expect(setThemeAction('sepia')).resolves.toEqual({ ok: false });
    expect(mocks.state.writes).toHaveLength(0);
  });
});

describe('resolving the appearance the server renders (AC-pp-15, AC-pp-16)', () => {
  it('falls back to the product default with no cookie at all', () => {
    expect(resolveAppearance({})).toEqual({
      skin: DEFAULT_SKIN,
      theme: DEFAULT_THEME,
      themeChosen: false,
    });
  });

  it('drops a cookie that names a skin which does not exist, without an error', () => {
    expect(resolveAppearance({ skin: 'grafite-de-outro-painel' })).toMatchObject({
      skin: DEFAULT_SKIN,
    });
    expect(resolveAppearance({ skin: '' })).toMatchObject({ skin: DEFAULT_SKIN });
    expect(resolveAppearance({ theme: 'sepia' })).toMatchObject({ theme: DEFAULT_THEME });
  });

  it('opens every skin in its declared theme while nobody has chosen one', () => {
    for (const skin of SKINS) {
      expect(resolveAppearance({ skin: skin.id })).toEqual({
        skin: skin.id,
        theme: skin.declaredTheme,
        themeChosen: false,
      });
    }
  });

  it('keeps the chosen theme in any skin once it exists (RULE-pp-05)', () => {
    for (const skin of SKINS) {
      expect(resolveAppearance({ skin: skin.id, theme: 'light' })).toEqual({
        skin: skin.id,
        theme: 'light',
        themeChosen: true,
      });
      expect(resolveAppearance({ skin: skin.id, theme: 'dark' })).toEqual({
        skin: skin.id,
        theme: 'dark',
        themeChosen: true,
      });
    }
  });

  it('reads both cookies through the same resolution the layout consumes', async () => {
    mocks.state.jar.set(SKIN_COOKIE, DEFAULT_SKIN);
    mocks.state.jar.set(THEME_COOKIE, 'light');

    await expect(getAppearance()).resolves.toEqual({
      skin: DEFAULT_SKIN,
      theme: 'light',
      themeChosen: true,
    });
  });
});

describe('promoting the theme the browser already stored (AC-pp-14, BR-pp-03)', () => {
  it('turns the inherited value into a cookie without asking again', async () => {
    await expect(promoteStoredThemeAction('light')).resolves.toEqual({ ok: true, theme: 'light' });
    expect(lastWrite(THEME_COOKIE)?.value).toBe('light');
    await expect(getAppearance()).resolves.toMatchObject({ theme: 'light' });
  });

  it('never overwrites a preference the person already chose', async () => {
    mocks.state.jar.set(THEME_COOKIE, 'dark');

    await expect(promoteStoredThemeAction('light')).resolves.toEqual({ ok: true });
    expect(lastWrite(THEME_COOKIE)).toBeUndefined();
    await expect(getAppearance()).resolves.toMatchObject({ theme: 'dark' });
  });

  it('ignores a stored value that is not a theme', async () => {
    await expect(promoteStoredThemeAction('system')).resolves.toEqual({ ok: false });
    expect(mocks.state.writes).toHaveLength(0);
  });
});

describe('the first paint carries the resolved appearance (AC-pp-13)', () => {
  const layout = readFileSync(join(PANEL_ROOT, 'app', 'layout.tsx'), 'utf8');
  const provider = readFileSync(
    join(PANEL_ROOT, 'components', 'providers', 'ThemeProvider.tsx'),
    'utf8',
  );

  it('writes both attributes on the root element during the server render', () => {
    expect(layout).toContain('data-skin={appearance.skin}');
    expect(layout).toContain('data-theme={appearance.theme}');
    expect(layout).toContain('getAppearance()');
  });

  it('does not let the client provider decide the theme again after hydration', () => {
    // A piscada era exatamente isto: o `next-themes` relia `localStorage` na
    // hidratação e trocava o tema que o HTML já trazia. Com o valor do
    // servidor forçado, o provider continua montado e não decide mais nada.
    expect(provider).toContain('forcedTheme={theme}');
  });

  it('asks the server for the corrected render instead of waiting for the next load (AC-pp-14)', () => {
    // Gravar o cookie não basta: o HTML que está na tela foi renderizado antes
    // de ele existir, e sem pedir o re-render o tema herdado só apareceria na
    // carga seguinte. Era o defeito que a superfície real mostrava e que o
    // teste de unidade da action, sozinho, não pegava.
    const hook = provider.slice(provider.indexOf('function useStoredThemeOnScreen'));

    // Dois caminhos, um pedido cada: a promoção que este render efetivou e o
    // render que não enxergou a preferência já gravada.
    expect(hook.match(/router\.refresh\(\)/g)).toHaveLength(2);

    // O resultado da action é lido — descartá-lo era metade do defeito.
    expect(hook).toContain('promoteStoredThemeAction(inherited).then(');

    // E quem decide o tema continua sendo o servidor: o provider não escreve o
    // atributo por conta própria (AC-pp-13).
    expect(hook).not.toContain('setAttribute');
  });

  it('delivers the faces of the default skin instead of naming them (AC-pp-11)', () => {
    expect(layout).toContain("from 'next/font/google'");
    expect(layout).toContain("variable: '--font-structure'");
    expect(layout).toContain("variable: '--font-machine'");

    const globals = readFileSync(join(PANEL_ROOT, 'app', 'globals.css'), 'utf8');
    expect(globals).toContain('--voz-estrutura: var(--font-structure)');
    expect(globals).toContain('--voz-maquina: var(--font-machine)');
  });

  it('preloads only what the default skin uses (AC-pp-12)', () => {
    // Seis famílias entram no elemento raiz porque as oito peles as
    // referenciam. Só as duas da pele padrão são pré-carregadas: as outras
    // quatro não podem custar rede a quem nunca trocou de pele.
    const declarations = [...layout.matchAll(/const (\w+Font) = (\w+)\(\{([\s\S]*?)\}\);/g)].map(
      ([, name, family, body]) => ({
        name: name as string,
        family: family as string,
        preload: /preload:\s*true/.test(body ?? ''),
        variable: (body ?? '').match(/variable: '([^']+)'/)?.[1],
      }),
    );

    expect(declarations.length).toBe(6);
    expect(declarations.filter((font) => font.preload).map((font) => font.variable).sort()).toEqual([
      '--font-machine',
      '--font-structure',
    ]);
    const optional = declarations.filter((entry) => !entry.preload);
    expect(optional).toHaveLength(4);
    for (const font of optional) {
      const declaration = layout.slice(layout.indexOf(`const ${font.name} = `));
      expect(
        declaration.slice(0, declaration.indexOf('});')),
        `${font.family} must say preload: false out loud`,
      ).toContain('preload: false');
    }
  });

  it('stops motion at a visible frame instead of removing it (AC-pp-24)', () => {
    const globals = readFileSync(join(PANEL_ROOT, 'app', 'globals.css'), 'utf8');
    const at = globals.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(at, 'the panel declares no reduced-motion coverage').toBeGreaterThan(-1);
    const rule = globals.slice(at, globals.indexOf('}', globals.indexOf('}', at) + 1));

    // O estado continua legível parado: o badge que pulsa fica opaco e o
    // spinner para com a borda inteira visível. `animation: none` apagaria o
    // quadro e levaria o estado junto.
    expect(rule).toContain('animation-duration: 0.01ms !important');
    expect(rule).toContain('animation-iteration-count: 1 !important');
    expect(rule).not.toMatch(/animation:\s*none/);
    expect(rule).not.toMatch(/display:\s*none/);

    // E nenhuma pele traz dispositivo animado próprio para escapar da regra.
    expect(globals, 'a skin introduced an animation of its own').not.toContain('@keyframes');
  });
});
