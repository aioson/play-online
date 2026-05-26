import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getLocale } from 'next-intl/server';
import { ThemeProvider } from '../components/providers/ThemeProvider.js';
import { getTheme } from '../lib/theme.js';

import './globals.css';

export const metadata = {
  title: 'AIOSON',
  description: 'Plataforma integrada de apps',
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
