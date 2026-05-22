import { timingSafeEqual } from 'node:crypto';

// Constant-time comparison so the secret check doesn't leak timing info.
// Both inputs must be UTF-8 strings of identical byte length to be equal;
// any length mismatch returns false without invoking timingSafeEqual.
export function verifySharedSecret(header: string | undefined, expected: string): boolean {
  if (typeof header !== 'string' || header.length === 0) return false;
  if (typeof expected !== 'string' || expected.length === 0) return false;

  const a = Buffer.from(header, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const SHARED_SECRET_HEADER = 'x-internal-auth';
