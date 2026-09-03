import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { randomUUID } from 'node:crypto';
import { getSessionOptions, type PanelSessionData } from '../../lib/session.js';
import { encryptBearer } from '../../lib/crypto.js';
import { prisma } from '../../lib/db.js';

// Atalho de desenvolvimento: cria a Installation e uma OwnerSession sem
// credencial nenhuma.
//
// Refoundation Phase 3 (CAP-refound-panel-security, PROM-12) — esta rota é
// FECHADA por padrão. Um GET não autenticado que reivindica a instalação e
// emite sessão de owner por 30 dias anula por completo o rate-limit e o 2FA
// que o login de verdade aplica: quem alcançasse `/dev-login` num VPS viraria
// dono do painel. Abrir exige `PANEL_DEV_LOGIN=1` explicitamente no ambiente,
// o que nenhum `.env` de produção tem.
export function isDevLoginEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PANEL_DEV_LOGIN === '1';
}

export async function GET() {
  if (!isDevLoginEnabled()) {
    // 404, não 403: a rota simplesmente não existe em produção.
    return new NextResponse('Not Found', { status: 404 });
  }

  const DEV_SESSION_ID = 'dev-session-local-' + randomUUID().slice(0, 20);
  const DEV_USER_ID = 'dev-user-local';
  const DEV_EMAIL = 'dev@localhost';

  // Ensure Installation exists
  const existing = await prisma.installation.findFirst();
  if (!existing) {
    await prisma.installation.create({
      data: {
        id: BigInt(1),
        aiosonPlayId: randomUUID(),
        ownerUserId: DEV_USER_ID,
        ownerEmail: DEV_EMAIL,
        vpsHostname: 'localhost',
        version: '0.0.0-dev',
      },
    });
  }

  // Create OwnerSession row with a dummy bearer, selado pelo MESMO esquema do
  // login real (`crypto.ts`: HKDF + AES-256-GCM, campos em base64). A rota
  // cifrava à mão com chave crua e campos em hex, o que gerava um registro que
  // `decryptBearer` não abre — invisível enquanto ninguém lia o Bearer numa
  // página, e visível agora que o Catálogo o resolve (RULE-refound-07).
  const secret = process.env.INTERNAL_API_SECRET ?? 'dev-secret-32-bytes-base64url000';
  const sealed = encryptBearer('dev-bearer-token', secret);

  // Remove old dev sessions
  await prisma.ownerSession.deleteMany({
    where: { ownerUserId: DEV_USER_ID },
  });

  await prisma.ownerSession.create({
    data: {
      sessionId: DEV_SESSION_ID,
      ownerUserId: DEV_USER_ID,
      bearerEncrypted: sealed.ciphertext,
      bearerIv: sealed.iv,
      bearerAuthTag: sealed.authTag,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      userAgent: 'dev-login',
    },
  });

  // Set iron-session cookie
  const cookieStore = await cookies();
  const session = await getIronSession<PanelSessionData>(cookieStore, getSessionOptions());
  session.sessionId = DEV_SESSION_ID;
  await session.save();

  // Location relativo, resolvido pelo navegador contra a URL corrente. O
  // destino fixo que estava aqui (`http://localhost:3003/apps`) só existia
  // quando o painel rodava direto na porta; atrás do Caddy, em qualquer
  // domínio, ele jogava o operador numa página offline logo depois de a
  // sessão ter sido criada com sucesso.
  //
  // Relativo, e não remontado a partir de `Host`/`X-Forwarded-*`: o navegador
  // preserva esquema e host sozinho, e nenhum header de entrada participa da
  // escolha do destino. O cookie é `Secure`, então o esquema importa — voltar
  // em HTTP devolveria o operador à tela de login.
  return new NextResponse(null, { status: 307, headers: { Location: '/apps' } });
}
