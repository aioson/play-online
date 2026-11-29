import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// SF-canal-repositorio-09 — the owner's GitHub token, with `repo` scope on the whole
// account, at rest in `github_connections.access_token`. A database dump alone no
// longer gives it: the key comes from INTERNAL_API_SECRET, in the root `.env`. The
// panel seals on connect and reads with the same format
// (`apps/panel/lib/github-token.ts`); a test on each side opens the same fixture.

const PREFIX = 'v1.';

function tokenKey(rootSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(rootSecret), Buffer.from('github_token_v1'), Buffer.from('aioson-play-online'), 32));
}

export function isSealedGitHubToken(stored: string): boolean {
  return stored.startsWith(PREFIX);
}

export function sealGitHubToken(token: string, rootSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey(rootSecret), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * The token, or `null` when it cannot be opened (a rotated secret): the owner
 * connects the account again. A value from before this format is the token itself,
 * until the next boot seals it.
 */
export function openGitHubToken(stored: string, rootSecret: string | undefined): string | null {
  if (!isSealedGitHubToken(stored)) return stored;
  if (!rootSecret) return null;
  try {
    const [iv, tag, encrypted] = stored.slice(PREFIX.length).split('.');
    const decipher = createDecipheriv('aes-256-gcm', tokenKey(rootSecret), Buffer.from(iv ?? '', 'base64url'));
    decipher.setAuthTag(Buffer.from(tag ?? '', 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted ?? '', 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
