import { cookies } from 'next/headers';
import { PORTAL_TOKEN_COOKIE } from './sso-cookies.js';

export interface SsoUser {
  name: string;
  email?: string;
  authenticated: boolean;
}

export async function getSsoUser(): Promise<SsoUser> {
  const store = await cookies();
  const token = store.get(PORTAL_TOKEN_COOKIE)?.value;

  if (!token) {
    return { name: 'Admin', authenticated: false };
  }

  try {
    const parts = token.split('.');
    if (parts.length !== 3) return { name: 'Admin', authenticated: true };
    const payloadPart = parts[1];
    if (!payloadPart) return { name: 'Admin', authenticated: true };
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString());
    return {
      name: payload.name || payload.email?.split('@')[0] || 'User',
      email: payload.email,
      authenticated: true,
    };
  } catch {
    return { name: 'User', authenticated: true };
  }
}
