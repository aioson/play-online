import { describe, expect, it } from 'vitest';

import { POOLS, poolSize } from '../../src/port-allocator/pools.js';

describe('pools', () => {
  it('declares marketplace range 3300–3499 (200 ports — BR-RC-07)', () => {
    expect(POOLS.marketplace.start).toBe(3300);
    expect(POOLS.marketplace.end).toBe(3499);
    expect(poolSize('marketplace')).toBe(200);
  });
});
