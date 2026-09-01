import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { randomBytes, createCipheriv, randomUUID } from 'node:crypto';
import { getSessionOptions, type PanelSessionData } from '../../lib/session.js';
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

  // Create OwnerSession row with dummy encrypted bearer
  const secret = process.env.INTERNAL_API_SECRET ?? 'dev-secret-32-bytes-base64url000';
  const iv = randomBytes(12);
  const key = Buffer.alloc(32);
  Buffer.from(secret).copy(key, 0, 0, Math.min(secret.length, 32));
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update('dev-bearer-token', 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Remove old dev sessions
  await prisma.ownerSession.deleteMany({
    where: { ownerUserId: DEV_USER_ID },
  });

  await prisma.ownerSession.create({
    data: {
      sessionId: DEV_SESSION_ID,
      ownerUserId: DEV_USER_ID,
      bearerEncrypted: encrypted.toString('base64'),
      bearerIv: iv.toString('hex'),
      bearerAuthTag: authTag.toString('hex'),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      userAgent: 'dev-login',
    },
  });

  // Set iron-session cookie
  const cookieStore = await cookies();
  const session = await getIronSession<PanelSessionData>(cookieStore, getSessionOptions());
  session.sessionId = DEV_SESSION_ID;
  await session.save();

  return NextResponse.redirect(new URL('/apps', 'http://localhost:3003'));
}
