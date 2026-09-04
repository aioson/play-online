'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { promoteStoredThemeAction } from '../../lib/appearance-actions.js';
import {
  DEFAULT_SKIN,
  DEFAULT_THEME,
  isTheme,
  THEME_COOKIE,
  type Appearance,
  type SkinId,
  type Theme,
} from '../../lib/skins.js';

// Phase 3 (panel-ui-core, slice 27) — wraps next-themes ThemeProvider.
//
// painel-peles (CAP-pp-preference-persistence): o servidor passou a ser a
// verdade. Antes o `next-themes` guardava a escolha só em `localStorage` e a
// reaplicava depois da hidratação, o que é exatamente a piscada que AC-pp-13
// proíbe: o HTML chegava num tema e o navegador trocava para outro. Agora o
// layout raiz resolve pele e tema do cookie, escreve os dois atributos no
// elemento raiz, e este provider entrega esse valor como `forcedTheme` — o
// `next-themes` continua montado, com a chave de armazenamento intacta, mas
// não decide mais nada.

const AppearanceContext = createContext<Appearance>({
  skin: DEFAULT_SKIN,
  theme: DEFAULT_THEME,
  themeChosen: false,
});

/** A aparência que o servidor resolveu para esta requisição. */
export function useAppearance(): Appearance {
  return useContext(AppearanceContext);
}

export function ThemeProvider({
  children,
  skin,
  theme,
  themeChosen,
}: {
  children: ReactNode;
  skin: SkinId;
  theme: Theme;
  themeChosen: boolean;
}) {
  useStoredThemeOnScreen(theme);

  return (
    <AppearanceContext.Provider value={{ skin, theme, themeChosen }}>
      <NextThemesProvider
        attribute="data-theme"
        defaultTheme={theme}
        forcedTheme={theme}
        enableSystem={false}
        storageKey="aioson_theme"
      >
        {children}
      </NextThemesProvider>
    </AppearanceContext.Provider>
  );
}

/**
 * Põe na tela o tema que a preferência já diz (BR-pp-03, AC-pp-14).
 *
 * Quem já usava o painel tem a escolha em `localStorage`, que o servidor não
 * enxerga. Sem cookie de tema, esse valor é entregue à server action e vira
 * cookie sem pedir nova escolha — uma vez na vida da instalação de cada
 * navegador. Gravar, porém, não basta: quem decide o tema é o servidor, e o
 * HTML que a pessoa está vendo foi renderizado antes de o cookie existir. Sem
 * pedir o re-render, o tema herdado só apareceria na carga seguinte, que é
 * exatamente o que AC-pp-14 proíbe.
 *
 * São dois casos, e os dois terminam no mesmo `router.refresh()`:
 *
 * 1. **este** render promoveu o cookie — a action devolve o tema promovido;
 * 2. o cookie já existia e **este** render não o enxergou. Acontece quando a
 *    gravação chega depois de o pedido sair (outra aba, ou uma promoção em
 *    voo na navegação anterior): a preferência está guardada e a tela mostra
 *    outro tema, e só uma recarga manual corrigiria.
 *
 * A guarda de AC-pp-13 fica intacta: o valor vem sempre do servidor, com o
 * cookie no pedido. Uma preferência que o render já honrou não dispara nada, e
 * o `localStorage` nunca vence o cookie.
 */
function useStoredThemeOnScreen(theme: Theme) {
  const router = useRouter();

  useEffect(() => {
    const chosen = readThemeCookie();

    if (chosen) {
      if (chosen !== theme) router.refresh();
      return;
    }

    let inherited: string | null = null;
    try {
      inherited = window.localStorage.getItem('aioson_theme');
    } catch {
      // Armazenamento bloqueado pelo navegador: não há valor herdado a promover.
      return;
    }

    if (!isTheme(inherited)) return;

    let active = true;
    void promoteStoredThemeAction(inherited).then((result) => {
      // `theme` só volta quando a promoção gravou o cookie de fato; com uma
      // preferência já gravada a action devolve `{ ok: true }` seco.
      if (active && result.ok && result.theme) router.refresh();
    });

    return () => {
      active = false;
    };
  }, [router, theme]);
}

/** A preferência de tema já gravada, ou `null` quando não há uma válida. */
function readThemeCookie(): Theme | null {
  const entry = document.cookie
    .split('; ')
    .find((item) => item.startsWith(`${THEME_COOKIE}=`));

  if (!entry) return null;

  const value = decodeURIComponent(entry.slice(THEME_COOKIE.length + 1));
  return isTheme(value) ? value : null;
}
