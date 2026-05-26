import { cookies } from 'next/headers';

export type Theme = 'light' | 'dark';

const THEME_COOKIE = 'aioson_theme';
const DEFAULT_THEME: Theme = 'light';

export async function getTheme(): Promise<Theme> {
  const store = await cookies();
  const value = store.get(THEME_COOKIE)?.value;
  return value === 'dark' ? 'dark' : DEFAULT_THEME;
}
