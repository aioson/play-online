import { cookies } from 'next/headers';

// Phase 3 (panel-ui-core) — theme cookie helpers (server-only).
// Architect D3-5: RSC layout reads cookie before render and sets
// `data-theme={theme}` on <html>. `next-themes` ThemeProvider client-side
// syncs state but cannot cause a flash because the SSR HTML already
// carries the right theme.

export type Theme = 'light' | 'dark';

const THEME_COOKIE = 'aioson_theme';
const DEFAULT_THEME: Theme = 'light';

export async function getTheme(): Promise<Theme> {
  const store = await cookies();
  const value = store.get(THEME_COOKIE)?.value;
  return value === 'dark' ? 'dark' : DEFAULT_THEME;
}

/**
 * Server Action — writes the theme cookie. Caller must `revalidatePath` if
 * the same RSC tree needs to re-render with the new theme. Client-side
 * `next-themes` provider handles the live UI swap.
 */
export async function setThemeCookie(theme: Theme): Promise<void> {
  const store = await cookies();
  store.set(THEME_COOKIE, theme, {
    httpOnly: false, // readable by next-themes on the client
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365, // 1 year
  });
}
