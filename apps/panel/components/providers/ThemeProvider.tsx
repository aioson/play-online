'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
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
  usePromoteStoredTheme();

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
 * Promove uma vez o tema herdado do navegador (BR-pp-03, AC-pp-14).
 *
 * Quem já usava o painel tem a escolha em `localStorage`, que o servidor não
 * enxerga. Sem cookie de tema, esse valor é entregue à server action e vira
 * cookie sem pedir nova escolha. Com cookie já gravado nada acontece, então a
 * promoção roda uma vez na vida da instalação de cada navegador.
 */
function usePromoteStoredTheme() {
  useEffect(() => {
    if (document.cookie.split('; ').some((entry) => entry.startsWith(`${THEME_COOKIE}=`))) return;

    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem('aioson_theme');
    } catch {
      // Armazenamento bloqueado pelo navegador: não há valor herdado a promover.
      return;
    }

    if (!isTheme(stored)) return;
    void promoteStoredThemeAction(stored);
  }, []);
}
