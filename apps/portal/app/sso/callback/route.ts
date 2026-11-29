import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { PORTAL_REFRESH_COOKIE, PORTAL_TOKEN_COOKIE } from '../../../lib/sso-cookies.js';

/**
 * Where the owner goes after signing in: a path of this portal, and nowhere else.
 * The guard sends an absolute URL on the portal's domain; anything off that host
 * would make this route an open redirect. Relative on purpose: in the Next standalone
 * server, request.url is the bind address (QA-CRP-F1).
 */
function returnPath(returnTo: string | null, request: NextRequest): string {
  const fallback = '/dashboard';
  if (!returnTo) return fallback;
  let path = returnTo;
  if (!returnTo.startsWith('/')) {
    try {
      const url = new URL(returnTo);
      const domain = process.env.PLAY_ONLINE_DOMAIN;
      const ours = domain ? url.protocol === 'https:' && url.host === domain : url.origin === request.nextUrl.origin;
      if (!ours) return fallback;
      path = `${url.pathname}${url.search}`;
    } catch {
      return fallback;
    }
  }
  // A browser strips tabs and line breaks and reads \ as /, so `/<tab>/evil` and
  // `/\evil` would both leave the portal. Only plain path characters pass.
  return /^\/(?!\/)[A-Za-z0-9._~\/-]*(\?[A-Za-z0-9._~%&=+-]*)?$/.test(path) ? path : fallback;
}

function redirectWithinPortal(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get('token');
  const refresh = searchParams.get('refresh');
  const returnTo = returnPath(searchParams.get('return_to'), request);

  if (!token) {
    return redirectWithinPortal('/dashboard');
  }

  const store = await cookies();

  // Without Domain (plan decision 13, SF-canal-repositorio-19): with Domain=.<apex>
  // these reached every app served under the same domain.
  store.set(PORTAL_TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24,
  });

  if (refresh) {
    store.set(PORTAL_REFRESH_COOKIE, refresh, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
  }

  return redirectWithinPortal(returnTo);
}
