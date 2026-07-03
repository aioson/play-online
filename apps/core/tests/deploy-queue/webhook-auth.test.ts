import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encryptDatabaseSecret } from '../../src/database-services/secret-crypto.js';
import { verifyWebhookSignature } from '../../src/deploy-queue/webhook-auth.js';

const ROOT_SECRET = '12345678901234567890123456789012';

function sign(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

describe('verifyWebhookSignature (AC-dip-012)', () => {
  beforeEach(() => {
    vi.stubEnv('INTERNAL_API_SECRET', ROOT_SECRET);
  });

  it('accepts a valid sha256 HMAC signature using the encrypted endpoint secret', () => {
    const body = JSON.stringify({ commitSha: 'abcdef1234567890' });
    const secret = encryptDatabaseSecret('webhook-secret');

    expect(
      verifyWebhookSignature({
        body,
        signature: sign(body, 'webhook-secret'),
        secret,
      }),
    ).toBe(true);
  });

  it('rejects signatures for a different body', () => {
    const secret = encryptDatabaseSecret('webhook-secret');

    expect(
      verifyWebhookSignature({
        body: JSON.stringify({ commitSha: 'abcdef1234567890' }),
        signature: sign(JSON.stringify({ commitSha: 'fedcba9876543210' }), 'webhook-secret'),
        secret,
      }),
    ).toBe(false);
  });

  it('rejects signatures with the wrong secret', () => {
    const body = JSON.stringify({ commitSha: 'abcdef1234567890' });
    const secret = encryptDatabaseSecret('webhook-secret');

    expect(
      verifyWebhookSignature({
        body,
        signature: sign(body, 'wrong-secret'),
        secret,
      }),
    ).toBe(false);
  });

  it('rejects malformed signatures without throwing', () => {
    const body = JSON.stringify({ commitSha: 'abcdef1234567890' });
    const secret = encryptDatabaseSecret('webhook-secret');

    expect(
      verifyWebhookSignature({
        body,
        signature: 'not-a-signature',
        secret,
      }),
    ).toBe(false);
  });
});
