import { NextResponse, type NextRequest } from 'next/server';

const SUPPORTED_LOCALES = ['pt-BR', 'en'];
const DEFAULT_LOCALE = 'pt-BR';
// SF-canal-repositorio-19 — the session cookie this panel used to write with
// Domain=.<apex>. It holds nothing valid now, but the browser would keep sending
// it to every app until it expires.
const LEGACY_SESSION_COOKIE = 'aioson_session';

export default function middleware(request: NextRequest) {
  const response = NextResponse.next();
  const domain = process.env.PLAY_ONLINE_DOMAIN;
  if (request.cookies.has(LEGACY_SESSION_COOKIE)) {
    response.cookies.set(LEGACY_SESSION_COOKIE, '', {
      path: '/',
      maxAge: 0,
      ...(domain ? { domain: `.${domain}` } : {}),
    });
  }
  const cookie = request.cookies.get('aioson_locale');
  if (!cookie || !SUPPORTED_LOCALES.includes(cookie.value)) {
    response.cookies.set('aioson_locale', DEFAULT_LOCALE, {
      path: '/',
      sameSite: 'lax',
      ...(domain && process.env.AIOSON_RUNTIME_ENGINE !== 'docker' ? { domain: `.${domain}` } : {}),
    });
  }
  return response;
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
