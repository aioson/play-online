'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';

import { PrismaPanelAuditEmitter } from './audit-emit.js';
import { prisma } from './db.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';
import {
  buildOtpAuthUrl,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from './totp.js';

// Refoundation Phase 3 (AC-refound-05) — enrolamento do 2FA opcional.
//
// Ordem deliberada: `enroll` grava o segredo mas NÃO liga o 2FA. Só o
// `confirm`, com um código válido gerado pelo app do owner, preenche
// `totpEnabledAt`. Assim ninguém fica trancado fora do painel por ter escaneado
// um QR e fechado a página.

async function requireOwner(): Promise<{ ownerUserId: string; installationId: bigint }> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');

  const installation = await prisma.installation.findFirst({
    select: { id: true, ownerUserId: true },
  });
  if (!installation) redirect('/firstrun');
  if (installation.ownerUserId !== active.ownerUserId) {
    // Só o dono da instalação mexe no próprio segundo fator; um membro de
    // workspace com sessão válida não pode enrolar/desligar o 2FA do owner.
    redirect('/login/ownership-rejection');
  }

  return { ownerUserId: active.ownerUserId, installationId: installation.id };
}

function rootSecret(): string {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) throw new Error('INTERNAL_API_SECRET missing — refusing to handle TOTP secrets');
  return secret;
}

export interface EnrollState {
  ok: boolean;
  /** QR code como data URL, exibido uma única vez. */
  qrDataUrl?: string;
  /** Segredo em texto, para quem digita manualmente no app autenticador. */
  secret?: string;
  errorMessage?: string;
}

/** Gera um segredo novo e devolve o QR. Ainda NÃO habilita o 2FA. */
export async function enrollTotpAction(): Promise<EnrollState> {
  const { installationId } = await requireOwner();

  const installation = await prisma.installation.findUniqueOrThrow({
    where: { id: installationId },
    select: { ownerEmail: true, totpEnabledAt: true },
  });
  if (installation.totpEnabledAt) {
    return { ok: false, errorMessage: '2FA já está habilitado nesta instalação.' };
  }

  const secret = generateTotpSecret();
  const encrypted = encryptTotpSecret(secret, rootSecret());

  await prisma.installation.update({
    where: { id: installationId },
    data: {
      totpSecretEncrypted: encrypted.ciphertext,
      totpSecretIv: encrypted.iv,
      totpSecretAuthTag: encrypted.authTag,
      totpEnabledAt: null,
    },
  });

  const otpauth = buildOtpAuthUrl({ secret, accountEmail: installation.ownerEmail });
  const qrDataUrl = await QRCode.toDataURL(otpauth, { width: 220, margin: 1 });

  return { ok: true, qrDataUrl, secret };
}

export interface ConfirmState {
  ok: boolean;
  /** Exibidos UMA única vez — depois só existem como hash. */
  recoveryCodes?: string[];
  errorMessage?: string;
}

/** Confirma o primeiro código, liga o 2FA e emite os códigos de recuperação. */
export async function confirmTotpAction(code: string): Promise<ConfirmState> {
  const { ownerUserId, installationId } = await requireOwner();

  const installation = await prisma.installation.findUniqueOrThrow({
    where: { id: installationId },
    select: {
      totpSecretEncrypted: true,
      totpSecretIv: true,
      totpSecretAuthTag: true,
      totpEnabledAt: true,
    },
  });

  if (installation.totpEnabledAt) {
    return { ok: false, errorMessage: '2FA já está habilitado.' };
  }
  if (
    !installation.totpSecretEncrypted ||
    !installation.totpSecretIv ||
    !installation.totpSecretAuthTag
  ) {
    return { ok: false, errorMessage: 'Comece o enrolamento antes de confirmar o código.' };
  }

  let secret: string;
  try {
    secret = decryptTotpSecret(
      {
        ciphertext: installation.totpSecretEncrypted,
        iv: installation.totpSecretIv,
        authTag: installation.totpSecretAuthTag,
      },
      rootSecret(),
    );
  } catch {
    return { ok: false, errorMessage: 'Segredo ilegível — refaça o enrolamento.' };
  }

  if (!verifyTotpCode({ code, secret })) {
    return { ok: false, errorMessage: 'Código inválido. Confira o relógio do seu celular.' };
  }

  const recovery = generateRecoveryCodes();
  await prisma.$transaction([
    prisma.panelRecoveryCode.deleteMany({ where: { installationId } }),
    prisma.panelRecoveryCode.createMany({
      data: recovery.hashes.map((codeHash) => ({ installationId, codeHash })),
    }),
    prisma.installation.update({
      where: { id: installationId },
      data: { totpEnabledAt: new Date() },
    }),
  ]);

  await new PrismaPanelAuditEmitter(prisma).emit({
    action: 'panel_2fa_enrolled',
    actorUserId: ownerUserId,
    result: 'success',
    metadata: { recovery_codes: recovery.hashes.length },
  });

  revalidatePath('/settings');
  return { ok: true, recoveryCodes: recovery.plain };
}

export interface DisableState {
  ok: boolean;
  errorMessage?: string;
}

/** Desliga o 2FA — exige um código válido, para que uma sessão roubada não baste. */
export async function disableTotpAction(code: string): Promise<DisableState> {
  const { ownerUserId, installationId } = await requireOwner();

  const installation = await prisma.installation.findUniqueOrThrow({
    where: { id: installationId },
    select: {
      totpSecretEncrypted: true,
      totpSecretIv: true,
      totpSecretAuthTag: true,
      totpEnabledAt: true,
    },
  });

  if (!installation.totpEnabledAt) {
    return { ok: false, errorMessage: '2FA não está habilitado.' };
  }
  if (
    !installation.totpSecretEncrypted ||
    !installation.totpSecretIv ||
    !installation.totpSecretAuthTag
  ) {
    return { ok: false, errorMessage: 'Segredo ausente — contate o suporte.' };
  }

  let valid = false;
  try {
    const secret = decryptTotpSecret(
      {
        ciphertext: installation.totpSecretEncrypted,
        iv: installation.totpSecretIv,
        authTag: installation.totpSecretAuthTag,
      },
      rootSecret(),
    );
    valid = verifyTotpCode({ code, secret });
  } catch {
    valid = false;
  }

  if (!valid) {
    return { ok: false, errorMessage: 'Código inválido — o 2FA continua ativo.' };
  }

  await prisma.$transaction([
    prisma.panelRecoveryCode.deleteMany({ where: { installationId } }),
    prisma.installation.update({
      where: { id: installationId },
      data: {
        totpSecretEncrypted: null,
        totpSecretIv: null,
        totpSecretAuthTag: null,
        totpEnabledAt: null,
      },
    }),
  ]);

  await new PrismaPanelAuditEmitter(prisma).emit({
    action: 'panel_2fa_disabled',
    actorUserId: ownerUserId,
    result: 'success',
  });

  revalidatePath('/settings');
  return { ok: true };
}
