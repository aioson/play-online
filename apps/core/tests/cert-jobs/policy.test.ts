import { describe, expect, it } from 'vitest';
import {
  DefaultRetryPolicy,
  MAX_ATTEMPTS,
  RETRY_SCHEDULE_MS,
} from '../../src/cert-jobs/policy.js';

describe('DefaultRetryPolicy.nextDelay', () => {
  const policy = new DefaultRetryPolicy();

  it('schedule matches the BR-CP-04 table exactly', () => {
    expect(RETRY_SCHEDULE_MS).toEqual([
      60_000, //  1 min
      300_000, // 5 min
      1_800_000, // 30 min
      3_600_000, // 1 h
      21_600_000, // 6 h
      86_400_000, // 24 h
    ]);
    expect(MAX_ATTEMPTS).toBe(6);
  });

  it('returns each slot in order for attempts 0..5', () => {
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      const d = policy.nextDelay(i);
      expect(d.abandon).toBe(false);
      expect(d.delayMs).toBe(RETRY_SCHEDULE_MS[i]);
    }
  });

  it('abandons at attempts >= 6', () => {
    expect(policy.nextDelay(6)).toEqual({ delayMs: 0, abandon: true });
    expect(policy.nextDelay(100)).toEqual({ delayMs: 0, abandon: true });
  });

  it('rejects negative or non-integer attempts', () => {
    expect(() => policy.nextDelay(-1)).toThrow(RangeError);
    expect(() => policy.nextDelay(1.5)).toThrow(RangeError);
    expect(() => policy.nextDelay(Number.NaN)).toThrow(RangeError);
  });

  it('RETRY_SCHEDULE_MS is frozen (cannot be mutated by callers)', () => {
    expect(Object.isFrozen(RETRY_SCHEDULE_MS)).toBe(true);
  });
});
