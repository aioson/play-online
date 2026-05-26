import { NextResponse, type NextRequest } from 'next/server';

const SUPPORTED_LOCALES = ['pt-BR', 'en'];
const DEFAULT_LOCALE = 'pt-BR';

export default function middleware(request: NextRequest) {
  const response = NextResponse.next();
  const cookie = request.cookies.get('aioson_locale');
  if (!cookie || !SUPPORTED_LOCALES.includes(cookie.value)) {
    const domain = process.env.PLAY_ONLINE_DOMAIN;
    response.cookies.set('aioson_locale', DEFAULT_LOCALE, {
      path: '/',
      sameSite: 'lax',
      ...(domain ? { domain: `.${domain}` } : {}),
    });
  }
  return response;
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
