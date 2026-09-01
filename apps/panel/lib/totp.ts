import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { authenticator } from 'otplib';

import { decryptBearer, encryptBearer, type BearerCiphertext } from './crypto.js';

// Refoundation Phase 3 (AC-refound-05) — 2FA TOTP opcional do owner.
//
// O segredo TOTP tem o mesmo valor de um Bearer: quem o obtém gera códigos
// válidos para sempre. Por isso reusa exatamente o envelope AES-256-GCM de
// `crypto.ts` (chave derivada do INTERNAL_API_SECRET), em vez de guardar o
// segredo em claro no banco.
//
// Janela ±1 (30s antes/depois) absorve o desvio de relógio do celular sem
// alargar demais a superfície de replay.

authenticator.options = { window: 1 };

export const RECOVERY_CODE_COUNT = 10;
const RECOVERY_CODE_BYTES = 5; // 10 caracteres em base32-ish

export type EncryptedTotpSecret = BearerCiphertext;

export function generateTotpSecret(): string {
  return authenticator.generateSecret();
}

export function encryptTotpSecret(secret: string, rootSecret: string): EncryptedTotpSecret {
  return encryptBearer(secret, rootSecret);
}

export function decryptTotpSecret(encrypted: EncryptedTotpSecret, rootSecret: string): string {
  return decryptBearer(encrypted, rootSecret);
}

/** URL `otpauth://` que vira o QR code lido pelo app autenticador. */
export function buildOtpAuthUrl(input: {
  secret: string;
  accountEmail: string;
  issuer?: string;
}): string {
  return authenticator.keyuri(
    input.accountEmail,
    input.issuer ?? 'AIOSON Play Online',
    input.secret,
  );
}

/** Verifica o código de 6 dígitos com janela ±1. Nunca lança. */
export function verifyTotpCode(input: { code: string; secret: string }): boolean {
  const code = input.code.replace(/\D/g, '');
  if (code.length !== 6) return false;
  try {
    return authenticator.verify({ token: code, secret: input.secret });
  } catch {
    return false;
  }
}

export interface RecoveryCodeSet {
  /** Exibidos UMA única vez ao owner. */
  plain: string[];
  /** O que vai para o banco. */
  hashes: string[];
}

/**
 * Gera os códigos de recuperação. Guardamos só o SHA-256: um dump do banco não
 * permite entrar no painel. São de uso único (a linha ganha `usedAt`).
 */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): RecoveryCodeSet {
  const plain: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = randomBytes(RECOVERY_CODE_BYTES).toString('hex').toUpperCase();
    plain.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return { plain, hashes: plain.map(hashRecoveryCode) };
}

export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Compara um código de recuperação com os hashes armazenados em tempo
 * constante, para não vazar por timing qual prefixo estava certo.
 */
export function matchRecoveryCode(code: string, storedHashes: string[]): string | null {
  const candidate = Buffer.from(hashRecoveryCode(code), 'hex');
  for (const stored of storedHashes) {
    let storedBuf: Buffer;
    try {
      storedBuf = Buffer.from(stored, 'hex');
    } catch {
      continue;
    }
    if (storedBuf.length === candidate.length && timingSafeEqual(storedBuf, candidate)) {
      return stored;
    }
  }
  return null;
}
