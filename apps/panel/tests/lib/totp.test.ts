import { describe, expect, it } from 'vitest';
import { authenticator } from 'otplib';

import {
  RECOVERY_CODE_COUNT,
  buildOtpAuthUrl,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  matchRecoveryCode,
  normalizeRecoveryCode,
  verifyTotpCode,
} from '../../lib/totp.js';

// AC-refound-05 — 2FA TOTP opcional: código válido entra, inválido não;
// a janela tolera o desvio de relógio do celular mas não vale para sempre;
// o segredo nunca fica em claro no banco; e os códigos de recuperação são de
// uso único, guardados só como hash.

const ROOT_SECRET = 'test-internal-api-secret-for-totp';

describe('panel TOTP', () => {
  it('AC-refound-05: accepts the current code and rejects a wrong one', () => {
    const secret = generateTotpSecret();
    const valid = authenticator.generate(secret);

    expect(verifyTotpCode({ code: valid, secret })).toBe(true);
    expect(verifyTotpCode({ code: '000000', secret })).toBe(false);
    expect(verifyTotpCode({ code: valid, secret: generateTotpSecret() })).toBe(false);
  });

  it('AC-refound-05: tolerates one step of clock drift but not an old code', () => {
    const secret = generateTotpSecret();
    const step = 30_000;
    const now = Date.now();

    // `authenticator.generate(secret)` always uses the current time, so the
    // past codes are produced by a clone pinned to an earlier epoch.
    const codeAt = (epoch: number) => authenticator.clone({ epoch }).generate(secret);

    const previousStep = codeAt(now - step);
    const longExpired = codeAt(now - step * 10);

    expect(verifyTotpCode({ code: previousStep, secret })).toBe(true);
    expect(verifyTotpCode({ code: longExpired, secret })).toBe(false);
  });

  it('AC-refound-05: refuses malformed input instead of throwing', () => {
    const secret = generateTotpSecret();

    for (const code of ['', '   ', '12345', '1234567', 'abcdef', '<script>']) {
      expect(verifyTotpCode({ code, secret })).toBe(false);
    }
    expect(verifyTotpCode({ code: '123456', secret: 'not-a-valid-base32-secret!' })).toBe(false);
  });

  it('AC-refound-05: the secret is encrypted at rest and round-trips', () => {
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret, ROOT_SECRET);

    expect(encrypted.ciphertext).not.toContain(secret);
    expect(decryptTotpSecret(encrypted, ROOT_SECRET)).toBe(secret);
  });

  it('AC-refound-05: a database dump alone cannot decrypt the secret', () => {
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret, ROOT_SECRET);

    expect(() => decryptTotpSecret(encrypted, 'the-wrong-root-secret')).toThrow();
  });

  it('AC-refound-05: tampering with the stored ciphertext is detected', () => {
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret, ROOT_SECRET);
    const tampered = {
      ...encrypted,
      ciphertext: Buffer.from(
        Buffer.from(encrypted.ciphertext, 'base64').map((b, i) => (i === 0 ? b ^ 0xff : b)),
      ).toString('base64'),
    };

    expect(() => decryptTotpSecret(tampered, ROOT_SECRET)).toThrow();
  });

  it('builds an otpauth URL the authenticator app can read', () => {
    const secret = generateTotpSecret();
    const url = buildOtpAuthUrl({ secret, accountEmail: 'owner@example.com' });

    expect(url.startsWith('otpauth://totp/')).toBe(true);
    expect(url).toContain(encodeURIComponent('AIOSON Play Online'));
    expect(url).toContain('owner%40example.com');
    expect(url).toContain(`secret=${secret}`);
  });

  it('AC-refound-05: recovery codes are stored only as hashes', () => {
    const { plain, hashes } = generateRecoveryCodes();

    expect(plain).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(plain).size).toBe(RECOVERY_CODE_COUNT);
    expect(hashes).toHaveLength(RECOVERY_CODE_COUNT);
    for (const [i, code] of plain.entries()) {
      expect(hashes[i]).toBe(hashRecoveryCode(code));
      expect(hashes[i]).toMatch(/^[0-9a-f]{64}$/);
      expect(hashes[i]).not.toContain(code);
    }
  });

  it('AC-refound-05: a recovery code matches regardless of casing and spacing', () => {
    const { plain, hashes } = generateRecoveryCodes(3);
    const target = plain[1]!;

    expect(normalizeRecoveryCode(`  ${target.toLowerCase()} `)).toBe(target);
    expect(matchRecoveryCode(`  ${target.toLowerCase()} `, hashes)).toBe(hashes[1]);
  });

  it('AC-refound-05: an unknown recovery code matches nothing', () => {
    const { hashes } = generateRecoveryCodes(3);

    expect(matchRecoveryCode('ZZZZZ-ZZZZZ', hashes)).toBeNull();
    expect(matchRecoveryCode('', hashes)).toBeNull();
  });

  it('AC-refound-05: consuming a code removes exactly that one — single use', () => {
    const { plain, hashes } = generateRecoveryCodes(3);
    const used = matchRecoveryCode(plain[0]!, hashes);
    expect(used).not.toBeNull();

    const remaining = hashes.filter((h) => h !== used);
    expect(remaining).toHaveLength(2);
    expect(matchRecoveryCode(plain[0]!, remaining)).toBeNull();
    expect(matchRecoveryCode(plain[1]!, remaining)).toBe(hashes[1]);
  });

  it('tolerates a malformed stored hash instead of crashing the login', () => {
    const { plain, hashes } = generateRecoveryCodes(2);

    expect(matchRecoveryCode(plain[0]!, ['not-hex', 'zz', ...hashes])).toBe(hashes[0]);
  });
});
