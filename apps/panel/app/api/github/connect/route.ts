import { NextResponse } from 'next/server';
import { resolveChannelConfig } from '../../../../lib/channel-config.js';
import {
  githubAuthorizeUrl,
  hasActiveOwnerSession,
  newOAuthState,
  redirectWithinPanel,
  setOAuthStateCookie,
} from '../../../../lib/github-oauth.js';

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? '';

export const dynamic = 'force-dynamic';

// SF-canal-repositorio-05 — o início do OAuth. Uma página não grava cookie durante
// a renderização, então o link de conexão aponta para cá.
export async function GET() {
  if (!resolveChannelConfig(process.env).repositoryEnabled) {
    return new NextResponse(null, { status: 404 });
  }
  if (!(await hasActiveOwnerSession())) {
    return redirectWithinPanel('/login');
  }
  if (!GITHUB_CLIENT_ID) {
    return redirectWithinPanel('/repository?error=oauth_not_configured');
  }

  const state = newOAuthState();
  const response = NextResponse.redirect(githubAuthorizeUrl(GITHUB_CLIENT_ID, state));
  setOAuthStateCookie(response, state);
  return response;
}
