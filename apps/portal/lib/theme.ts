import { cookies } from 'next/headers';

// CAP-pp-portal-skin — o portal na pele Aioson, sem seletor de pele.
//
// O cookie de tema é lido, mas o de pele não existe aqui: o portal é a marca do
// dono, não a preferência de quem opera (RULE-pp-06). É por isso que o painel
// grava os dois cookies sem `domain` — com domínio compartilhado, este leitor
// receberia a escolha do operador, e este arquivo não conhece pele nenhuma.
export type Theme = 'light' | 'dark';

const THEME_COOKIE = 'aioson_theme';
/** Tinta, como o painel, o aioson.com e o Play do computador (decisão F1). */
const DEFAULT_THEME: Theme = 'dark';

export async function getTheme(): Promise<Theme> {
  const store = await cookies();
  const value = store.get(THEME_COOKIE)?.value;
  return value === 'dark' ? 'dark' : DEFAULT_THEME;
}
