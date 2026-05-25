'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';

// Phase 3 (panel-ui-core, slice 27) — wraps next-themes ThemeProvider.
// Server-side cookie SSR (architect D3-5) já injetou data-theme no <html>;
// este provider mantém o state client-side em sync com cookie quando o
// toggle muda (ThemeToggle component).
export function ThemeProvider({
  children,
  defaultTheme,
}: {
  children: ReactNode;
  defaultTheme: 'light' | 'dark';
}) {
  return (
    <NextThemesProvider
      attribute="data-theme"
      defaultTheme={defaultTheme}
      enableSystem={false}
      storageKey="aioson_theme"
    >
      {children}
    </NextThemesProvider>
  );
}
