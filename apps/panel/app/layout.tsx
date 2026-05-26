import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getLocale } from 'next-intl/server';
import { ThemeProvider } from '../components/providers/ThemeProvider.js';
import { getTheme } from '../lib/theme.js';

import './globals.css';

// Phase 3 (panel-ui-core, slice 27) — root layout.
// SSR contract:
//   1. Read theme cookie server-side → set `data-theme={theme}` on <html>
//      ANTES de hidration (architect D3-5 — zero-flash).
//   2. Read locale via next-intl getLocale() (cookie-based, architect D3-2).
//   3. Wrap children in NextIntlClientProvider so client components get
//      `useTranslations()`; ThemeProvider syncs next-themes state client-side.

export const metadata = {
  title: 'AIOSON Play Online',
  description: 'Painel admin para publicar apps AIOSON em VPS',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [theme, locale, messages] = await Promise.all([
    getTheme(),
    getLocale(),
    getMessages(),
  ]);

  return (
    <html lang={locale} data-theme={theme} suppressHydrationWarning>
      <body className="min-h-screen bg-bg text-fg antialiased" suppressHydrationWarning>
        <ThemeProvider defaultTheme={theme}>
          <NextIntlClientProvider locale={locale} messages={messages}>
            {children}
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
