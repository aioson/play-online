import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '../../../../lib/db.js';
import { resolveChannelConfig } from '../../../../lib/channel-config.js';

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? '';
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET ?? '';

export async function GET(request: NextRequest) {
  // AC-cloud-06 (RULE-cloud-04, BR-cloud-09) — com o canal Repositório
  // desligado nesta instalação a rota não existe: 404 antes de ler o `code`
  // ou trocar qualquer token, para o OAuth não religar o canal por fora.
  if (!resolveChannelConfig(process.env).repositoryEnabled) {
    return new NextResponse(null, { status: 404 });
  }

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

    const login = userData.login ?? 'unknown';

    // Upsert by github_login (unique) — reconnect existing or add new account.
    // Set new account as active, deactivate others.
    await prisma.$transaction([
      prisma.gitHubConnection.updateMany({ data: { isActive: false } }),
      prisma.gitHubConnection.upsert({
        where: { githubLogin: login },
        create: {
          accessToken: tokenData.access_token,
          githubLogin: login,
          avatarUrl: userData.avatar_url ?? null,
          isActive: true,
        },
        update: {
          accessToken: tokenData.access_token,
          avatarUrl: userData.avatar_url ?? null,
          isActive: true,
        },
      }),
    ]);

    return NextResponse.redirect(new URL(`/install?github=connected&account=${login}`, request.url));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown_error';
    return NextResponse.redirect(new URL(`/install?error=${encodeURIComponent(msg)}`, request.url));
  }
}
