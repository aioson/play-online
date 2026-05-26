import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '../../../../lib/db.js';

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? '';
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET ?? '';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (!code) {
    return NextResponse.redirect(new URL('/install?error=no_code', request.url));
  }

  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    return NextResponse.redirect(new URL('/install?error=oauth_not_configured', request.url));
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        code,
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenData.access_token) {
      const msg = tokenData.error_description ?? tokenData.error ?? 'token_exchange_failed';
      return NextResponse.redirect(new URL(`/install?error=${encodeURIComponent(msg)}`, request.url));
    }

    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/vnd.github+json',
      },
    });
    const userData = (await userRes.json()) as {
      login?: string;
      avatar_url?: string;
    };

    await prisma.gitHubConnection.upsert({
      where: { id: BigInt(1) },
      create: {
        accessToken: tokenData.access_token,
        githubLogin: userData.login ?? 'unknown',
        avatarUrl: userData.avatar_url ?? null,
      },
      update: {
        accessToken: tokenData.access_token,
        githubLogin: userData.login ?? 'unknown',
        avatarUrl: userData.avatar_url ?? null,
      },
    });

    return NextResponse.redirect(new URL('/install?github=connected', request.url));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown_error';
    return NextResponse.redirect(new URL(`/install?error=${encodeURIComponent(msg)}`, request.url));
  }
}
