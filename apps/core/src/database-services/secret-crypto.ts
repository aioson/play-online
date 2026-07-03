import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

export interface EncryptedSecret {
  secretEncrypted: string;
  secretIv: string;
  secretAuthTag: string;
}

export function encryptDatabaseSecret(secret: string, rootSecret = process.env.INTERNAL_API_SECRET): EncryptedSecret {
  if (!rootSecret) {
    throw new Error('INTERNAL_API_SECRET is required to encrypt managed database credentials');
  }

  const iv = randomBytes(12);
  const key = Buffer.from(
    hkdfSync('sha256', Buffer.from(rootSecret), Buffer.from('database_secret_v1'), Buffer.from('aioson-play-online/database-service/v1'), 32),
  );
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);

  return {
    secretEncrypted: encrypted.toString('base64url'),
    secretIv: iv.toString('base64url'),
    secretAuthTag: cipher.getAuthTag().toString('base64url'),
  };
}

export function decryptDatabaseSecret(secret: EncryptedSecret, rootSecret = process.env.INTERNAL_API_SECRET): string {
  if (!rootSecret) {
    throw new Error('INTERNAL_API_SECRET is required to decrypt managed database credentials');
  }

  const key = Buffer.from(
    hkdfSync('sha256', Buffer.from(rootSecret), Buffer.from('database_secret_v1'), Buffer.from('aioson-play-online/database-service/v1'), 32),
  );
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(secret.secretIv, 'base64url'));
  decipher.setAuthTag(Buffer.from(secret.secretAuthTag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(secret.secretEncrypted, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export function generateDatabasePassword(): string {
  return randomBytes(24).toString('base64url');
}
