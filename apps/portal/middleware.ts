import { NextResponse, type NextRequest } from 'next/server';
import { LEGACY_SSO_COOKIES, PORTAL_TOKEN_COOKIE } from './lib/sso-cookies.js';

const SUPPORTED_LOCALES = ['pt-BR', 'en'];
const DEFAULT_LOCALE = 'pt-BR';

const PUBLIC_PATHS = ['/', '/sso/callback', '/api/portal/widgets'];

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const response = NextResponse.next();

  // Locale cookie
  const localeCookie = request.cookies.get('aioson_locale');
  if (!localeCookie || !SUPPORTED_LOCALES.includes(localeCookie.value)) {
    const domain = process.env.PLAY_ONLINE_DOMAIN;
    response.cookies.set('aioson_locale', DEFAULT_LOCALE, {
      path: '/',
      sameSite: 'lax',
      ...(domain ? { domain: `.${domain}` } : {}),
    });
  }

  // SF-canal-repositorio-19 — the browser would keep sending these to every app.
  for (const legacy of LEGACY_SSO_COOKIES) {
    if (!request.cookies.has(legacy)) continue;
    const domain = process.env.PLAY_ONLINE_DOMAIN;
    response.cookies.set(legacy, '', { path: '/', maxAge: 0, ...(domain ? { domain: `.${domain}` } : {}) });
  }

  // Auth guard — protect /dashboard and portal routes
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith('/api/'));
  if (isPublic) return response;

  const authUrl = process.env.AIOSON_AUTH_URL;
  const portalBindingId = process.env.PORTAL_BINDING_ID || 'portal';

  // In dev without auth service, skip guard
  if (!authUrl) return response;

  const ssoToken = request.cookies.get(PORTAL_TOKEN_COOKIE);
  if (ssoToken?.value) return response;

  // No SSO token → redirect to auth
  // In the Next standalone server, nextUrl.origin is the bind address (QA-CRP-F1):
  // the Auth would send the owner back to https://0.0.0.0:3100.
  const domain = process.env.PLAY_ONLINE_DOMAIN;
  const origin = domain ? `https://${domain}` : request.nextUrl.origin;
  const returnTo = `${origin}${pathname}`;

  const ssoUrl = `${authUrl}/sso/authorize?binding_id=${portalBindingId}&redirect_uri=${encodeURIComponent(`${origin}/sso/callback?return_to=${encodeURIComponent(returnTo)}`)}`;

  return NextResponse.redirect(ssoUrl);
}

export const config = {
  matcher: ['/((?!_next|_vercel|.*\\..*).*)'],
};
