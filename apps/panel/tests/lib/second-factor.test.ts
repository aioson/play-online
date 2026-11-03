import { authenticator } from 'otplib';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados Phase 2 (RULE-bgr-04) — the second factor moved out of
// the login's 'use server' file so the write-unlock reauthentication can check
// it too: the current TOTP code, or an unused recovery code spent once.

const mocks = vi.hoisted(() => ({
  codes: [] as Array<{ codeHash: string; usedAt: Date | null }>,
}));

vi.mock('../../lib/db.js', () => ({
  prisma: {
    panelRecoveryCode: {
      findMany: vi.fn(async () => mocks.codes.filter((row) => row.usedAt === null).map((row) => ({ codeHash: row.codeHash }))),
      updateMany: vi.fn(async ({ where }: { where: { codeHash: string } }) => {
        const row = mocks.codes.find((item) => item.codeHash === where.codeHash && item.usedAt === null);
        if (!row) return { count: 0 };
        row.usedAt = new Date();
        return { count: 1 };
      }),
    },
  },
}));

import { consumeSecondFactor } from '../../lib/second-factor.js';
import { encryptTotpSecret, generateRecoveryCodes, generateTotpSecret } from '../../lib/totp.js';

const ROOT = 'internal-secret-for-tests-0123456789';

function installationWith(secret: string) {
  const encrypted = encryptTotpSecret(secret, ROOT);
  return { id: 1n, totpSecretEncrypted: encrypted.ciphertext, totpSecretIv: encrypted.iv, totpSecretAuthTag: encrypted.authTag };
}

beforeEach(() => {
  process.env.INTERNAL_API_SECRET = ROOT;
  mocks.codes = [];
});

describe('the second factor', () => {
  it('accepts the current TOTP code and refuses another', async () => {
    const secret = generateTotpSecret();
    const installation = installationWith(secret);
    expect(await consumeSecondFactor({ installation, code: authenticator.generate(secret) })).toBe(true);
    expect(await consumeSecondFactor({ installation, code: '000000' })).toBe(false);
  });

  it('accepts an unused recovery code once, and never twice', async () => {
    const set = generateRecoveryCodes(2);
    mocks.codes = set.hashes.map((codeHash) => ({ codeHash, usedAt: null }));
    const installation = installationWith(generateTotpSecret());
    expect(await consumeSecondFactor({ installation, code: set.plain[0]! })).toBe(true);
    expect(await consumeSecondFactor({ installation, code: set.plain[0]! })).toBe(false);
    expect(await consumeSecondFactor({ installation, code: set.plain[1]!.toLowerCase() })).toBe(true);
  });

  it('without the internal secret nothing is accepted', async () => {
    const secret = generateTotpSecret();
    const installation = installationWith(secret);
    delete process.env.INTERNAL_API_SECRET;
    expect(await consumeSecondFactor({ installation, code: authenticator.generate(secret) })).toBe(false);
  });

  it('is not exported from a Server Action file anymore', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const source = readFileSync(join(import.meta.dirname, '..', '..', 'lib', 'second-factor.ts'), 'utf8');
    expect(source).not.toMatch(/^'use server'/m);
    const login = readFileSync(join(import.meta.dirname, '..', '..', 'lib', 'auth-actions.ts'), 'utf8');
    expect(login).toContain("import { consumeSecondFactor } from './second-factor.js';");
    expect(login).not.toMatch(/function consumeSecondFactor/);
  });
});
