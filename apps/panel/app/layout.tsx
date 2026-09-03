import type { ReactNode } from 'react';
import {
  Fraunces,
  IBM_Plex_Mono,
  IBM_Plex_Sans,
  Inter,
  JetBrains_Mono,
  Manrope,
} from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getLocale } from 'next-intl/server';
import { ThemeProvider } from '../components/providers/ThemeProvider.js';
import { getAppearance } from '../lib/theme.js';

import './globals.css';

// Phase 3 (panel-ui-core, slice 27) — root layout.
// SSR contract:
//   1. Read theme cookie server-side → set `data-theme={theme}` on <html>
//      ANTES de hidration (architect D3-5 — zero-flash).
//   2. Read locale via next-intl getLocale() (cookie-based, architect D3-2).
//   3. Wrap children in NextIntlClientProvider so client components get
//      `useTranslations()`; ThemeProvider syncs next-themes state client-side.
//
// painel-peles (CAP-pp-skin-aioson, CAP-pp-voices-delivered): o mesmo render
// resolve também `data-skin`, e as faces da pele padrão são entregues aqui.

// CAP-pp-voices-delivered — as vozes do contrato, auto-hospedadas.
// Duas famílias eram declaradas no Tailwind e nenhuma face chegava ao
// navegador: o painel renderizava a fonte do sistema operacional, que é pior
// do que não nomear (AC-pp-11). `preload` fica verdadeiro só nas faces da pele
// padrão; as famílias exclusivas das outras peles entram com `preload: false`
// quando elas chegam, para a primeira carga não baixar o que ninguém está
// vendo (AC-pp-12).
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

// As famílias exclusivas das outras sete peles. `preload: false` mantém o
// orçamento da primeira carga na pele padrão: o navegador só busca estas faces
// quando um bloco de pele que as referencia entra em uso (AC-pp-12).
const plexSansFont = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-sans',
  display: 'swap',
  preload: false,
});

const plexMonoFont = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
  display: 'swap',
  preload: false,
});

const frauncesFont = Fraunces({
  subsets: ['latin'],
  weight: ['400', '600'],
  style: ['normal', 'italic'],
  variable: '--font-fraunces',
  display: 'swap',
  preload: false,
});

const manropeFont = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-manrope',
  display: 'swap',
  preload: false,
});

/** As seis famílias que as oito peles referenciam, publicadas no elemento raiz. */
const FONT_VARIABLES = [
  structureFont,
  machineFont,
  plexSansFont,
  plexMonoFont,
  frauncesFont,
  manropeFont,
]
  .map((font) => font.variable)
  .join(' ');

export const metadata = {
  title: 'AIOSON Play Online',
  description: 'Painel admin para publicar apps AIOSON em VPS',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [appearance, locale, messages] = await Promise.all([
    getAppearance(),
    getLocale(),
    getMessages(),
  ]);

  return (
    <html
      lang={locale}
      data-skin={appearance.skin}
      data-theme={appearance.theme}
      className={FONT_VARIABLES}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-bg text-fg antialiased" suppressHydrationWarning>
        <ThemeProvider
          skin={appearance.skin}
          theme={appearance.theme}
          themeChosen={appearance.themeChosen}
        >
          <NextIntlClientProvider locale={locale} messages={messages}>
            {children}
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
