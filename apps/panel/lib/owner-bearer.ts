// Refoundation Phase 6 (RULE-refound-07) — resolver único do Bearer do dono.
//
// `settings/page.tsx` e `app/api/workspaces/route.ts` já repetem a sequência
// `getSession` → `findActiveBySessionId` → `decryptBearer`, e colapsam as
// quatro causas de falha num `catch` único. As duas superfícies do Catálogo
// precisam distinguí-las: sem sessão e sessão expirada mandam reautenticar,
// enquanto uma configuração incompleta é outro problema — por isso o resultado
// é tipado por causa em vez de `string | null`.
//
// Egress de credencial: o Bearer é decifrado no ponto de uso e devolvido sem
// persistir nem logar; nenhum ramo de falha carrega o segredo.

import { decryptBearer } from './crypto.js';
import { prisma } from './db.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

export type OwnerBearerFailure =
  /** Cookie sem `session_id` — visitante nunca autenticado nesta instalação. */
  | 'no_session'
  /** Cookie aponta para uma sessão revogada ou vencida no banco do painel. */
  | 'expired'
  /** `INTERNAL_API_SECRET` ausente ou trocado — o Bearer em repouso não abre. */
  | 'misconfigured';

export type OwnerBearerResult =
  | { ok: true; bearer: string; ownerUserId: string }
  | { ok: false; reason: OwnerBearerFailure };

export async function resolveOwnerBearer(): Promise<OwnerBearerResult> {
  const session = await getSession();
  if (!session.sessionId) {
    return { ok: false, reason: 'no_session' };
  }

  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  if (!active) {
    return { ok: false, reason: 'expired' };
  }

  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    return { ok: false, reason: 'misconfigured' };
  }

  try {
    const bearer = decryptBearer(
      {
        ciphertext: active.bearerEncrypted,
        iv: active.bearerIv,
        authTag: active.bearerAuthTag,
      },
      secret,
    );
    return { ok: true, bearer, ownerUserId: active.ownerUserId };
  } catch {
    // Tag GCM não confere: segredo rotacionado ou registro adulterado. O texto
    // do erro pode carregar material do ciphertext — nunca sai daqui.
    return { ok: false, reason: 'misconfigured' };
  }
}

/** Base do aioson.com que o painel consulta (`AIOSON_COM_URL` é configurável). */
export function aiosonComBaseUrl(): string {
  return process.env.AIOSON_COM_URL ?? 'https://aioson.com';
}
