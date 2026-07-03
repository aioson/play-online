import { describe, expect, it } from 'vitest';

import { PAAS_CERTIFICATE_STATUSES, paasCertificateStatusSchema } from '../../src/paas/index.js';

describe('PaaS status vocabulary', () => {
  it('uses http_only as the certificate fallback status (AC-dip-022, AC-dip-PM-07)', () => {
    expect(PAAS_CERTIFICATE_STATUSES).toEqual(['pending', 'active', 'failed', 'retrying', 'http_only']);
    expect(paasCertificateStatusSchema.parse('http_only')).toBe('http_only');
    expect(paasCertificateStatusSchema.safeParse('removed').success).toBe(false);
  });
});
