'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { routing, type Locale } from '../i18n/routing.js';

// Phase 3 (panel-ui-core, slice 27) — locale switch Server Action.
// Writes `aioson_locale` cookie + revalidates the current path so RSC
// re-renders with the new messages bundle. Falls back silently to default
// when the requested locale is not in the routing config (defensive).
export async function setLocaleCookieAction(locale: string): Promise<void> {
  const safe = isSupported(locale) ? locale : routing.defaultLocale;
  const store = await cookies();
  store.set('aioson_locale', safe, {
    httpOnly: false,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath('/', 'layout');
}

function isSupported(value: string): value is Locale {
  return (routing.locales as readonly string[]).includes(value);
}
