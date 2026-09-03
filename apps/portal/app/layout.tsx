import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getLocale } from 'next-intl/server';
import { ThemeProvider } from '../components/providers/ThemeProvider.js';
import { getTheme } from '../lib/theme.js';

import './globals.css';

// CAP-pp-portal-skin — as vozes da pele Aioson, entregues também aqui.
// O portal passou a usar o mesmo contrato de slots do painel, e uma pele é
// paleta **e** vozes: sem entregar as faces, o cliente veria a mesma paleta
// numa tipografia diferente da do produto.
const structureFont = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-structure',
  display: 'swap',
  preload: true,
});

const machineFont = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-machine',
  display: 'swap',
  preload: true,
});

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
    <html
      lang={locale}
      data-theme={theme}
      className={`${structureFont.variable} ${machineFont.variable}`}
      suppressHydrationWarning
    >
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
