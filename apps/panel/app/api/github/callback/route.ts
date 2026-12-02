import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '../../../../lib/db.js';
import { resolveChannelConfig } from '../../../../lib/channel-config.js';
import { sealGitHubToken } from '../../../../lib/github-token.js';
import {
  clearOAuthStateCookie,
  githubCallbackUrl,
  githubOAuthStateCookie,
  hasActiveOwnerSession,
  oauthStateMatches,
  redirectWithinPanel,
} from '../../../../lib/github-oauth.js';

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? '';
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET ?? '';

export async function GET(request: NextRequest) {
  // AC-cloud-06 (RULE-cloud-04, BR-cloud-09) — com o canal Repositório
  // desligado nesta instalação a rota não existe: 404 antes de ler o `code`
  // ou trocar qualquer token, para o OAuth não religar o canal por fora.
  if (!resolveChannelConfig(process.env).repositoryEnabled) {
    return new NextResponse(null, { status: 404 });
  }

  // SF-canal-repositorio-04 — esta rota grava a conta GitHub ativa do Play, e o
  // middleware não autentica nada em /api. Sem sessão do dono, nenhum `code` é lido.
  if (!(await hasActiveOwnerSession())) {
    return redirectWithinPanel('/login');
  }

  const response = await completeOAuth(request);
  clearOAuthStateCookie(response);
  return response;
}

// Os destinos são /repository porque é lá que a conexão e o erro aparecem: desde a
// refundação (AC-refound-03) /install é o Catálogo, que ignora estes parâmetros.
async function completeOAuth(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;
  // SF-canal-repositorio-05 — antes do `code`: um retorno que este navegador não
  // iniciou não chega a trocar nada no GitHub.
  if (!oauthStateMatches(params.get('state'), request.cookies.get(githubOAuthStateCookie())?.value)) {
    return redirectWithinPanel('/repository?error=oauth_state_invalid');
  }

  const code = params.get('code');
  if (!code) {
    return redirectWithinPanel('/repository?error=no_code');
  }

  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    return redirectWithinPanel('/repository?error=oauth_not_configured');
  }

  try {
    const callbackUrl = await githubCallbackUrl(request.headers.get('host'));
    if (!callbackUrl) return redirectWithinPanel('/repository?error=oauth_not_configured');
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
        redirect_uri: callbackUrl,
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenData.access_token) {
      const msg = tokenData.error_description ?? tokenData.error ?? 'token_exchange_failed';
      return redirectWithinPanel(`/repository?error=${encodeURIComponent(msg)}`);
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

    const sealedToken = sealGitHubToken(tokenData.access_token);

    // Upsert by github_login (unique) — reconnect existing or add new account.
    // Set new account as active, deactivate others.
    await prisma.$transaction([
      prisma.gitHubConnection.updateMany({ data: { isActive: false } }),
      prisma.gitHubConnection.upsert({
        where: { githubLogin: login },
        create: {
          accessToken: sealedToken,
          githubLogin: login,
          avatarUrl: userData.avatar_url ?? null,
          isActive: true,
        },
        update: {
          accessToken: sealedToken,
          avatarUrl: userData.avatar_url ?? null,
          isActive: true,
        },
      }),
    ]);

    return redirectWithinPanel(`/repository?github=connected&account=${encodeURIComponent(login)}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown_error';
    return redirectWithinPanel(`/repository?error=${encodeURIComponent(msg)}`);
  }
}
