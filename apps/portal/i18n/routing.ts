import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['pt-BR', 'en'] as const,
  defaultLocale: 'pt-BR',
  localePrefix: 'never',
  localeCookie: { name: 'aioson_locale' },
});

export type Locale = (typeof routing.locales)[number];
