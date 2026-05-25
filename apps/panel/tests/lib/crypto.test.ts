import { describe, expect, it } from 'vitest';
import { encryptBearer, decryptBearer } from '../../lib/crypto.js';

// Slice 28 — AES-256-GCM Bearer encryption tests.
// Secret matches the production format: 32-byte base64url string (same shape
// as install.sh INTERNAL_API_SECRET generation).
const SECRET = 'q'.repeat(32);

describe('encryptBearer / decryptBearer', () => {
  it('round-trips a Bearer JWT-style string', () => {
    const plaintext =
      'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoidXNyXzEyMyJ9.signature-bytes';
    const enc = encryptBearer(plaintext, SECRET);
    expect(typeof enc.ciphertext).toBe('string');
    expect(typeof enc.iv).toBe('string');
    expect(typeof enc.authTag).toBe('string');

    // IV must be 12 bytes (16 base64 chars without padding); authTag 16 bytes.
    expect(Buffer.from(enc.iv, 'base64')).toHaveLength(12);
    expect(Buffer.from(enc.authTag, 'base64')).toHaveLength(16);

    const decrypted = decryptBearer(enc, SECRET);
    expect(decrypted).toBe(plaintext);
  });

  it('produces a fresh IV (and thus different ciphertext) per call', () => {
    const plaintext = 'same-bearer-value';
    const a = encryptBearer(plaintext, SECRET);
    const b = encryptBearer(plaintext, SECRET);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    // But both decrypt to the same plaintext.
    expect(decryptBearer(a, SECRET)).toBe(plaintext);
    expect(decryptBearer(b, SECRET)).toBe(plaintext);
  });

  it('decryption fails when the secret is wrong (tamper detection via auth tag)', () => {
    const enc = encryptBearer('Bearer-X', SECRET);
    expect(() => decryptBearer(enc, 'd'.repeat(32))).toThrow();
  });

  it('decryption fails when the ciphertext is tampered (1 byte flip)', () => {
    const enc = encryptBearer('Bearer-X', SECRET);
    const tampered = Buffer.from(enc.ciphertext, 'base64');
    tampered[0] = tampered[0]! ^ 0x01;
    expect(() =>
      decryptBearer(
        { ...enc, ciphertext: tampered.toString('base64') },
        SECRET,
      ),
    ).toThrow();
  });

  it('decryption fails when the authTag is tampered', () => {
    const enc = encryptBearer('Bearer-X', SECRET);
    const tampered = Buffer.from(enc.authTag, 'base64');
    tampered[0] = tampered[0]! ^ 0x01;
    expect(() =>
      decryptBearer({ ...enc, authTag: tampered.toString('base64') }, SECRET),
    ).toThrow();
  });

  it('rejects an empty plaintext', () => {
    expect(() => encryptBearer('', SECRET)).toThrow(TypeError);
  });

  it('rejects an empty secret', () => {
    expect(() => encryptBearer('Bearer', '')).toThrow(TypeError);
  });

  it('rejects an iv of wrong length on decrypt', () => {
    const enc = encryptBearer('Bearer', SECRET);
    const shortIv = Buffer.from(enc.iv, 'base64').slice(0, 8).toString('base64');
    expect(() => decryptBearer({ ...enc, iv: shortIv }, SECRET)).toThrow(/iv length/);
  });

  it('rejects an authTag of wrong length on decrypt', () => {
    const enc = encryptBearer('Bearer', SECRET);
    const shortTag = Buffer.from(enc.authTag, 'base64')
      .slice(0, 8)
      .toString('base64');
    expect(() => decryptBearer({ ...enc, authTag: shortTag }, SECRET)).toThrow(
      /authTag length/,
    );
  });

  it('round-trips multi-byte UTF-8 content (e.g. JSON payloads with accents)', () => {
    const plaintext = JSON.stringify({
      email: 'açúcar@example.com',
      name: 'João da Silva',
      exp: 1234567890,
    });
    const enc = encryptBearer(plaintext, SECRET);
    expect(decryptBearer(enc, SECRET)).toBe(plaintext);
  });
});
