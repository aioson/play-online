import { describe, expect, it } from 'vitest';

import { CrashPolicy } from '../../src/pm2-wrapper/crash-policy.js';

function fixedClock(start = 0) {
  let t = start;
  return {
    now: () => t,
    advance(ms: number) {
      t += ms;
    },
  };
}

describe('CrashPolicy (BR-RC-05)', () => {
  it('does not trip on 4 restarts inside the window', () => {
    const clock = fixedClock();
    const policy = new CrashPolicy({ now: clock.now });

    for (let i = 0; i < 4; i++) {
      const outcome = policy.recordRestart('app-x');
      expect(outcome.crashLoop).toBe(false);
      expect(outcome.restartCount60s).toBe(i + 1);
      clock.advance(1_000);
    }

    expect(policy.isInCrashLoop('app-x')).toBe(false);
  });

  it('trips on the 5th restart inside the 60s window (edge case)', () => {
    const clock = fixedClock();
    const policy = new CrashPolicy({ now: clock.now });

    let last;
    for (let i = 0; i < 5; i++) {
      last = policy.recordRestart('app-x');
      clock.advance(5_000); // 5 restarts in 20s — well under window
    }

    expect(last?.crashLoop).toBe(true);
    expect(last?.restartCount60s).toBe(5);
    expect(policy.isInCrashLoop('app-x')).toBe(true);
  });

  it('does not re-emit crashLoop transition once tripped', () => {
    const clock = fixedClock();
    const policy = new CrashPolicy({ now: clock.now });

    // trip
    for (let i = 0; i < 5; i++) policy.recordRestart('app-x');
    expect(policy.isInCrashLoop('app-x')).toBe(true);

    // further restarts do not re-emit the transition
    const next = policy.recordRestart('app-x');
    expect(next.crashLoop).toBe(false);
  });

  it('drops timestamps that fell out of the window', () => {
    const clock = fixedClock();
    const policy = new CrashPolicy({ now: clock.now });

    // 4 restarts close together
    for (let i = 0; i < 4; i++) {
      policy.recordRestart('app-x');
      clock.advance(1_000);
    }

    // Wait past window; old restarts age out
    clock.advance(120_000);

    const outcome = policy.recordRestart('app-x');
    expect(outcome.crashLoop).toBe(false);
    expect(outcome.restartCount60s).toBe(1);
  });

  it('isolates state per slug', () => {
    const clock = fixedClock();
    const policy = new CrashPolicy({ now: clock.now });

    for (let i = 0; i < 5; i++) policy.recordRestart('app-x');
    expect(policy.isInCrashLoop('app-x')).toBe(true);
    expect(policy.isInCrashLoop('app-y')).toBe(false);

    const yOutcome = policy.recordRestart('app-y');
    expect(yOutcome.crashLoop).toBe(false);
    expect(yOutcome.restartCount60s).toBe(1);
  });

  it('reset() clears history and trip state', () => {
    const policy = new CrashPolicy();
    for (let i = 0; i < 5; i++) policy.recordRestart('app-x');
    expect(policy.isInCrashLoop('app-x')).toBe(true);

    policy.reset('app-x');
    expect(policy.isInCrashLoop('app-x')).toBe(false);

    const outcome = policy.recordRestart('app-x');
    expect(outcome.crashLoop).toBe(false);
    expect(outcome.restartCount60s).toBe(1);
  });
});
