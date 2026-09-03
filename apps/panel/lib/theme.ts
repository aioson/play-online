import { cookies } from 'next/headers';
import {
  resolveAppearance,
  SKIN_COOKIE,
  THEME_COOKIE,
  type Appearance,
  type Theme,
} from './skins.js';

// CAP-pp-preference-persistence — a leitura da preferência de aparência.
//
// Architect D3-5 e AC-pp-13: o layout RSC lê os cookies antes de renderizar e
// escreve `data-skin` e `data-theme` no elemento raiz, então o HTML que sai do
// servidor já vem na pele e no tema certos e nada troca depois da hidratação.
// Quem grava é a server action de `appearance-actions.ts`, a única escritora.

export { SKIN_COOKIE, THEME_COOKIE };
export type { Appearance, Theme };

export async function getAppearance(): Promise<Appearance> {
  const store = await cookies();
  return resolveAppearance({
    skin: store.get(SKIN_COOKIE)?.value,
    theme: store.get(THEME_COOKIE)?.value,
  });
}
