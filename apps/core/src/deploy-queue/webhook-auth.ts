import { createHmac, timingSafeEqual } from 'node:crypto';

import { decryptDatabaseSecret } from '../database-services/index.js';

export interface EncryptedWebhookSecret {
  secretEncrypted: string;
  secretIv: string;
  secretAuthTag: string;
}

export function verifyWebhookSignature(input: {
  body: string;
  signature: string;
  secret: EncryptedWebhookSecret;
}): boolean {
  const sharedSecret = decryptDatabaseSecret(input.secret);
  const expected = `sha256=${createHmac('sha256', sharedSecret).update(input.body).digest('hex')}`;
  const received = input.signature.trim();
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  if (expectedBuffer.length !== receivedBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, receivedBuffer);
}
