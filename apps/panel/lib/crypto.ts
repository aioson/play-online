import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

// Phase 3 (panel-ui-core, slice 28) — Bearer at-rest encryption.
//
// Architect D3-4 (key derivation):
//   key = HKDF-SHA256(
//     secret = INTERNAL_API_SECRET,
//     salt   = bearer_iv,                              // reuse 12B GCM nonce
//     info   = "aioson-play-online/owner-session/v1",  // versioned for rotation
//     length = 32 bytes
//   )
//
// Cipher: AES-256-GCM. IV: 12 bytes random per session. Auth tag: 16 bytes.
// Every output field is base64-encoded for safe DB storage.
//
// DB dump alone does NOT leak Bearer — attacker also needs INTERNAL_API_SECRET
// from `/opt/aioson/play-online/.env` (mode 0600, owned by aioson user).

const HKDF_INFO = Buffer.from('aioson-play-online/owner-session/v1', 'utf8');
const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export interface BearerCiphertext {
  /** Base64-encoded ciphertext. */
  ciphertext: string;
  /** Base64-encoded 12-byte AES-GCM nonce (also used as HKDF salt). */
  iv: string;
  /** Base64-encoded 16-byte GCM authentication tag. */
  authTag: string;
}

export function encryptBearer(plaintext: string, secret: string): BearerCiphertext {
  if (!plaintext) throw new TypeError('encryptBearer: plaintext must be a non-empty string');
  if (!secret) throw new TypeError('encryptBearer: secret must be a non-empty string');

  const iv = randomBytes(IV_LENGTH);
  const key = deriveKey(secret, iv);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  if (authTag.length !== AUTH_TAG_LENGTH) {
    // Defensive — AES-GCM always emits 16B tag, but document the invariant.
    throw new Error(`encryptBearer: unexpected auth tag length ${authTag.length}`);
  }

  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptBearer(input: BearerCiphertext, secret: string): string {
  if (!secret) throw new TypeError('decryptBearer: secret must be a non-empty string');

  const iv = Buffer.from(input.iv, 'base64');
  const authTag = Buffer.from(input.authTag, 'base64');
  const ciphertext = Buffer.from(input.ciphertext, 'base64');

  if (iv.length !== IV_LENGTH) {
    throw new Error(`decryptBearer: invalid iv length ${iv.length} (expected ${IV_LENGTH})`);
  }
  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error(`decryptBearer: invalid authTag length ${authTag.length} (expected ${AUTH_TAG_LENGTH})`);
  }

  const key = deriveKey(secret, iv);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  // `decipher.final()` throws if the auth tag does not match — tamper detection.
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

function deriveKey(secret: string, iv: Buffer): Buffer {
  const derived = hkdfSync('sha256', Buffer.from(secret, 'utf8'), iv, HKDF_INFO, KEY_LENGTH);
  // Node 22 returns ArrayBuffer; normalize to Buffer for crypto.createCipheriv.
  return Buffer.from(derived as ArrayBuffer);
}
