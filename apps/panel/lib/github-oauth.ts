import { randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { prisma } from './db.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// SF-canal-repositorio-05 — sem `state`, um link preparado em outro site com o
// `code` de outra conta entrava como a conta ativa do Play na sessão do dono. O
// valor nasce em /api/github/connect e fica num cookie só deste host; o callback
// recusa o retorno que não trouxer o mesmo valor. Em produção leva o prefixo
// `__Host-`: um app sob o mesmo domínio não consegue gravar um valor conhecido.
const STATE_TTL_SECONDS = 10 * 60;

export function githubOAuthStateCookie(): string {
  const name = 'aioson_github_oauth_state';
  return process.env.NODE_ENV === 'production' ? `__Host-${name}` : name;
}

export async function githubCallbackUrl(requestHost?: string | null): Promise<string | null> {
  const playDomain = process.env.PLAY_ONLINE_DOMAIN;
  if (process.env.AIOSON_RUNTIME_ENGINE !== 'docker') {
    const origin = playDomain ? `https://play.${playDomain}` : 'http://localhost:3003';
    return `${origin}/api/github/callback`;
  }
  const host = requestHost?.toLowerCase();
  if (host && /^(?:(?:[a-z0-9-]+\.)*localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host)) {
    return `http://${host}/api/github/callback`;
  }
  const installation = await prisma.installation.findFirst({ select: { panelHost: true } });
  return installation?.panelHost && host === installation.panelHost
    ? `https://${installation.panelHost}/api/github/callback`
    : null;
}

export function githubAuthorizeUrl(clientId: string, state: string, callbackUrl: string): string {
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('scope', 'repo');
  url.searchParams.set('redirect_uri', callbackUrl);
  url.searchParams.set('state', state);
  return url.toString();
}

export function newOAuthState(): string {
  return randomBytes(32).toString('hex');
}

export function oauthStateMatches(received: string | null, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function setOAuthStateCookie(response: NextResponse, state: string): void {
  response.cookies.set(githubOAuthStateCookie(), state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: STATE_TTL_SECONDS,
  });
}

/** O `state` serve uma vez, aceito ou recusado. */
export function clearOAuthStateCookie(response: NextResponse): void {
  response.cookies.set(githubOAuthStateCookie(), '', {
    path: '/',
    maxAge: 0,
    secure: process.env.NODE_ENV === 'production',
  });
}

export async function hasActiveOwnerSession(): Promise<boolean> {
  const session = await getSession();
  if (!session.sessionId) return false;
  return (await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date())) !== null;
}

/**
 * QA-CRP-F1 — relativo de propósito. No Next standalone `request.url` vem do
 * endereço de bind (`0.0.0.0:3003`), e o navegador resolve este caminho contra o
 * host público em que já está, sem depender de cabeçalho de proxy nem de configuração.
 */
export function redirectWithinPanel(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}
