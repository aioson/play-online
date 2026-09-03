'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import {
  DEFAULT_SKIN,
  DEFAULT_THEME,
  isSkinId,
  isTheme,
  SKIN_COOKIE,
  THEME_COOKIE,
  type SkinId,
  type Theme,
} from './skins.js';

// CAP-pp-preference-persistence — a escrita da preferência de aparência.
//
// Molde de `locale-actions.ts`: server action grava o cookie e revalida o
// layout, para o RSC voltar já com a aparência nova. É a única escritora da
// preferência, e é o que faz o primeiro render do servidor chegar certo em vez
// de o navegador corrigir a tela depois da hidratação (AC-pp-13).
//
// O cookie vai **sem `domain`** (RULE-pp-09, AC-pp-29). `apps/portal` lê um
// cookie de nome idêntico, `aioson_theme`, e não conhece as peles: com domínio
// compartilhado a escolha de quem opera atravessaria para o portal do cliente.
// A sessão e o locale têm outra regra; a aparência nunca ganha `domain`.
const COOKIE_OPTIONS = {
  httpOnly: false, // lido pelo cliente para saber se a preferência já existe
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
} as const;

/**
 * O resultado que a tela de Aparência lê.
 *
 * Uma gravação que falha não derruba a página: devolve `ok: false`, a pele
 * anterior permanece e a tela informa que a escolha não foi salva (BR-pp-08,
 * AC-pp-21).
 */
export type AppearanceResult =
  | { ok: true; skin?: SkinId; theme?: Theme }
  | { ok: false };

export async function setSkinAction(skin: string): Promise<AppearanceResult> {
  if (!isSkinId(skin)) return { ok: false };
  return write(async (store) => {
    store.set(SKIN_COOKIE, skin, COOKIE_OPTIONS);
    return { ok: true, skin };
  });
}

export async function setThemeAction(theme: string): Promise<AppearanceResult> {
  if (!isTheme(theme)) return { ok: false };
  return write(async (store) => {
    store.set(THEME_COOKIE, theme, COOKIE_OPTIONS);
    return { ok: true, theme };
  });
}

/** Restaurar o padrão do produto: a pele Aioson no tema tinta (AC-pp-21). */
export async function restoreDefaultAppearanceAction(): Promise<AppearanceResult> {
  return write(async (store) => {
    store.set(SKIN_COOKIE, DEFAULT_SKIN, COOKIE_OPTIONS);
    store.set(THEME_COOKIE, DEFAULT_THEME, COOKIE_OPTIONS);
    return { ok: true, skin: DEFAULT_SKIN, theme: DEFAULT_THEME };
  });
}

/**
 * Promove uma vez o tema que o navegador já guardava (BR-pp-03, AC-pp-14).
 *
 * Quem já usava o painel tinha a escolha só em `localStorage`, que o servidor
 * não enxerga — é a razão de o tema escuro piscar claro em todo render. O
 * cliente entrega esse valor herdado na primeira visita sem cookie e ele vira
 * cookie sem pedir nova escolha. Uma preferência já gravada nunca é
 * sobrescrita, então a promoção acontece uma vez só.
 */
export async function promoteStoredThemeAction(theme: string): Promise<AppearanceResult> {
  if (!isTheme(theme)) return { ok: false };
  return write(async (store) => {
    if (store.get(THEME_COOKIE)) return { ok: true };
    store.set(THEME_COOKIE, theme, COOKIE_OPTIONS);
    return { ok: true, theme };
  });
}

async function write(
  mutate: (store: Awaited<ReturnType<typeof cookies>>) => Promise<AppearanceResult>,
): Promise<AppearanceResult> {
  try {
    const store = await cookies();
    const result = await mutate(store);
    revalidatePath('/', 'layout');
    return result;
  } catch {
    return { ok: false };
  }
}
