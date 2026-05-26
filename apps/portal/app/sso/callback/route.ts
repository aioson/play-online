import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get('token');
  const refresh = searchParams.get('refresh');
  const returnTo = searchParams.get('return_to') || '/dashboard';

  if (!token) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  const store = await cookies();
  const domain = process.env.PLAY_ONLINE_DOMAIN;

  store.set('aioson_sso_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24,
    ...(domain ? { domain: `.${domain}` } : {}),
  });

  if (refresh) {
    store.set('aioson_sso_refresh', refresh, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
      ...(domain ? { domain: `.${domain}` } : {}),
    });
  }

  return NextResponse.redirect(new URL(returnTo, request.url));
}
