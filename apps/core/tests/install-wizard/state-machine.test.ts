import { describe, expect, it } from 'vitest';

import {
  allowedActions,
  canTransition,
  isTerminal,
  type WizardAction,
  type WizardStep,
} from '../../src/install-wizard/state-machine.js';

describe('WizardStateMachine', () => {
  it('advances through the happy path (with auth)', () => {
    const steps: WizardStep[] = ['url'];
    let current: WizardStep = 'url';

    current = canTransition(current, 'advance')!;
    steps.push(current);
    expect(current).toBe('envs');

    current = canTransition(current, 'advance')!;
    steps.push(current);
    expect(current).toBe('auth');

    current = canTransition(current, 'advance')!;
    steps.push(current);
    expect(current).toBe('review');

    current = canTransition(current, 'start_install')!;
    steps.push(current);
    expect(current).toBe('installing');

    current = canTransition(current, 'complete')!;
    steps.push(current);
    expect(current).toBe('done');

    expect(steps).toEqual(['url', 'envs', 'auth', 'review', 'installing', 'done']);
  });

  it('skips auth step when requires_auth_embedded is false', () => {
    let current: WizardStep = 'envs';
    current = canTransition(current, 'skip_auth')!;
    expect(current).toBe('review');
  });

  it('allows cancel from any pre-terminal step', () => {
    const cancellable: WizardStep[] = ['url', 'envs', 'auth', 'review', 'installing', 'error'];
    for (const step of cancellable) {
      expect(canTransition(step, 'cancel')).toBe('cancelled');
    }
  });

  it('returns null for invalid transitions', () => {
    expect(canTransition('done', 'advance')).toBeNull();
    expect(canTransition('cancelled', 'retry')).toBeNull();
    expect(canTransition('url', 'complete')).toBeNull();
    expect(canTransition('review', 'advance')).toBeNull();
    expect(canTransition('installing', 'advance')).toBeNull();
  });

  it('error state allows retry back to installing', () => {
    expect(canTransition('error', 'retry')).toBe('installing');
  });

  it('terminal states have no allowed actions', () => {
    expect(allowedActions('done')).toEqual([]);
    expect(allowedActions('cancelled')).toEqual([]);
  });

  it('isTerminal identifies done and cancelled only', () => {
    expect(isTerminal('done')).toBe(true);
    expect(isTerminal('cancelled')).toBe(true);
    expect(isTerminal('url')).toBe(false);
    expect(isTerminal('installing')).toBe(false);
    expect(isTerminal('error')).toBe(false);
  });

  it('allowedActions returns all valid actions for a step', () => {
    const urlActions = allowedActions('url');
    expect(urlActions).toContain('advance');
    expect(urlActions).toContain('cancel');
    expect(urlActions).toHaveLength(2);

    const errorActions = allowedActions('error');
    expect(errorActions).toContain('retry');
    expect(errorActions).toContain('cancel');
    expect(errorActions).toHaveLength(2);
  });

  it('installing step transitions to done, error, or cancelled only', () => {
    const actions = allowedActions('installing');
    expect(actions.sort()).toEqual(['cancel', 'complete', 'fail']);
  });
});
