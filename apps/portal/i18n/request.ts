import { getRequestConfig } from 'next-intl/server';
import { cookies } from 'next/headers';
import { routing, type Locale } from './routing.js';

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get('aioson_locale')?.value;
  const locale: Locale = isSupported(cookieLocale)
    ? cookieLocale
    : routing.defaultLocale;

  const messages = (await import(`./messages/${locale}.json`)).default;

  return { locale, messages };
});

function isSupported(value: string | undefined): value is Locale {
  return value !== undefined && (routing.locales as readonly string[]).includes(value);
}
