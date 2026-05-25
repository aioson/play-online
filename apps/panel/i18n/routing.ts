import { defineRouting } from 'next-intl/routing';

// Phase 3 (panel-ui-core) — i18n routing. Architect D3-2 decision:
// cookie-based locale (URL stays /apps for both pt-BR and en), so
// `localePrefix: 'never'`. Cookie name `aioson_locale` is set by the
// LocaleSwitcher component via Server Action.
//
// Locales: pt-BR (default, B2B Brasil-first per PRD) + en (parity with
// Play desktop).
export const routing = defineRouting({
  locales: ['pt-BR', 'en'] as const,
  defaultLocale: 'pt-BR',
  localePrefix: 'never',
  localeCookie: { name: 'aioson_locale' },
});

export type Locale = (typeof routing.locales)[number];
