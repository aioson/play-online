import { describe, expect, it } from 'vitest';

import { verifySharedSecret } from '../../src/api/middleware/shared-secret.js';

describe('verifySharedSecret', () => {
  it('returns true on exact match', () => {
    expect(verifySharedSecret('abc123', 'abc123')).toBe(true);
  });

  it('returns false on mismatch', () => {
    expect(verifySharedSecret('abc123', 'xyz789')).toBe(false);
  });

  it('returns false when header is missing', () => {
    expect(verifySharedSecret(undefined, 'abc123')).toBe(false);
    expect(verifySharedSecret('', 'abc123')).toBe(false);
  });

  it('returns false when secret is unset', () => {
    expect(verifySharedSecret('abc123', '')).toBe(false);
  });

  it('returns false when lengths differ (constant-time short-circuit)', () => {
    expect(verifySharedSecret('abc', 'abcd')).toBe(false);
    expect(verifySharedSecret('abcd', 'abc')).toBe(false);
  });
});
