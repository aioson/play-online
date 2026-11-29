import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { getIronSession, type IronSession, type SessionOptions } from 'iron-session';
import { redirect } from 'next/navigation';

// Phase 3 (panel-ui-core, slice 28) — iron-session config.
//
// Architect D3-1: cookie carries APENAS `session_id`; Bearer fica DB-side
// cifrado AES-256-GCM. Cookie is signed by iron-session (secret =
// INTERNAL_API_SECRET reused — 32B is sufficient for HMAC).
//
// Cookie flags:
//   httpOnly  — não acessível via JS (XSS proof)
//   sameSite=lax — Server Actions origin check + cross-tab navigation OK
//   secure    — HTTPS only em produção (NODE_ENV=production)
//   maxAge    — 30 days (renovado a cada login)
//   no domain — only the panel's host (plan decision 13). Installed apps are
//               served under the same apex: `Domain=.apex` handed the owner's
//               session to every app, on every visit (SF-canal-repositorio-19).

export interface PanelSessionData {
  /** Empty until login; set to OwnerSession.sessionId after auth-actions.ts loginAction. */
  sessionId?: string;
  /** D4-3: active wizard session tracking. Cleared on wizard completion. */
  installSessionId?: string;
}

const SESSION_COOKIE_NAME = 'aioson_panel_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function getSessionOptions(): SessionOptions {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      'INTERNAL_API_SECRET missing or shorter than 32 chars — refusing to start session. ' +
        'install.sh generates a 32-byte base64url secret; verify $ROOT/.env.',
    );
  }
  const secure = process.env.NODE_ENV === 'production';

  return {
    // `__Host-` makes the browser enforce it: no Domain, and no sibling can set it.
    cookieName: secure ? `__Host-${SESSION_COOKIE_NAME}` : SESSION_COOKIE_NAME,
    // Derived, so a cookie an app captured while it still received them opens nothing.
    password: createHash('sha256').update(`aioson-panel-session-v2:${secret}`).digest('hex'),
    cookieOptions: {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure,
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
    },
  };
}

/**
 * Read or initialize the iron-session for the current request.
 * Server Components / Server Actions / Route Handlers call this.
 */
export async function getSession(): Promise<IronSession<PanelSessionData>> {
  const cookieStore = await cookies();
  return getIronSession<PanelSessionData>(cookieStore, getSessionOptions());
}

/**
 * Read the session ID from the cookie, or throw a redirect to /login.
 * Used by the (panel)/layout.tsx RSC gate (slice 30).
 */
export async function requireSessionId(): Promise<string> {
  const session = await getSession();
  if (!session.sessionId) {
    redirect('/login');
  }
  return session.sessionId;
}

export { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS };
