import { prisma } from './db.js';
import { decryptTotpSecret, matchRecoveryCode, verifyTotpCode } from './totp.js';

// Refoundation Phase 3 (AC-refound-05) — the second factor of the panel: the
// current TOTP code, or a recovery code not used yet. Moved out of
// `auth-actions.ts` by bancos-gerenciados Phase 2 (RULE-bgr-04, AC-bgr-36):
// the write-unlock reauthentication checks the same factor, and a function
// exported from a 'use server' file would be a Server Action anyone could
// call. The login keeps calling it exactly as before.

export interface SecondFactorInstallation {
  id: bigint;
  totpSecretEncrypted: string | null;
  totpSecretIv: string | null;
  totpSecretAuthTag: string | null;
}

/**
 * Checks the second factor. A recovery code is consumed (single use) in the
 * same call, inside a conditional update, so two simultaneous submissions
 * never spend the same code twice.
 */
export async function consumeSecondFactor(input: { installation: SecondFactorInstallation; code: string }): Promise<boolean> {
  const rootSecret = process.env.INTERNAL_API_SECRET;
  if (!rootSecret) return false;

  const { installation, code } = input;
  if (installation.totpSecretEncrypted && installation.totpSecretIv && installation.totpSecretAuthTag) {
    try {
      const secret = decryptTotpSecret(
        {
          ciphertext: installation.totpSecretEncrypted,
          iv: installation.totpSecretIv,
          authTag: installation.totpSecretAuthTag,
        },
        rootSecret,
      );
      if (verifyTotpCode({ code, secret })) return true;
    } catch {
      // An unreadable secret falls through to the recovery codes.
    }
  }

  const unused = await prisma.panelRecoveryCode.findMany({
    where: { installationId: installation.id, usedAt: null },
    select: { codeHash: true },
  });
  const matched = matchRecoveryCode(code, unused.map((row) => row.codeHash));
  if (!matched) return false;

  const consumed = await prisma.panelRecoveryCode.updateMany({
    where: { installationId: installation.id, codeHash: matched, usedAt: null },
    data: { usedAt: new Date() },
  });
  return consumed.count === 1;
}
