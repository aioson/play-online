import { describe, expect, it } from 'vitest';

import { estimateResources } from '../../src/install-wizard/resource-estimator.js';

describe('estimateResources', () => {
  it('returns base estimate with defaults (1 process, no auth)', () => {
    const est = estimateResources();
    expect(est.ramMb).toBe(512 + 128);
    expect(est.cores).toBe(1);
    expect(est.diskMb).toBe(500);
  });

  it('adds 128MB per additional process', () => {
    const est = estimateResources({ processes: 3 });
    expect(est.ramMb).toBe(512 + 128 * 3);
  });

  it('adds 256MB for auth embedded', () => {
    const est = estimateResources({ requiresAuthEmbedded: true });
    expect(est.ramMb).toBe(512 + 128 + 256);
  });

  it('combines processes and auth overhead', () => {
    const est = estimateResources({ processes: 2, requiresAuthEmbedded: true });
    expect(est.ramMb).toBe(512 + 128 * 2 + 256);
    expect(est.cores).toBe(1);
    expect(est.diskMb).toBe(500);
  });
});
