import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// SF-canal-repositorio-09 — o token do GitHub do dono, com escopo `repo` na conta
// inteira, em repouso em `github_connections.access_token`. Um dump do banco sozinho
// não o entrega mais: a chave vem do INTERNAL_API_SECRET, no `.env` raiz. O core abre
// com o mesmo formato (`apps/core/src/lifecycle/github-token-crypto.ts`), e um teste
// de cada lado abre a mesma fixture.

const PREFIX = 'v1.';

function tokenKey(rootSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(rootSecret), Buffer.from('github_token_v1'), Buffer.from('aioson-play-online'), 32));
}

function rootSecret(): string {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) throw new Error('INTERNAL_API_SECRET ausente: não dá para guardar o token do GitHub.');
  return secret;
}

export function sealGitHubToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey(rootSecret()), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * O token, ou `null` quando não abre (segredo trocado): o dono conecta a conta de
 * novo. Um valor anterior a este formato é o próprio token, até o próximo boot do
 * core cifrá-lo.
 */
export function openGitHubToken(stored: string): string | null {
  if (!stored.startsWith(PREFIX)) return stored;
  try {
    const [iv, tag, encrypted] = stored.slice(PREFIX.length).split('.');
    const decipher = createDecipheriv('aes-256-gcm', tokenKey(rootSecret()), Buffer.from(iv ?? '', 'base64url'));
    decipher.setAuthTag(Buffer.from(tag ?? '', 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted ?? '', 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
