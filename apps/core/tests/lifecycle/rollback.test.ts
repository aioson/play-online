import { describe, expect, it, vi } from 'vitest';

import { RollbackStack } from '../../src/lifecycle/rollback.js';

describe('RollbackStack', () => {
  it('runs handlers in reverse order', async () => {
    const order: string[] = [];
    const stack = new RollbackStack();
    stack.push('first', async () => void order.push('first'));
    stack.push('second', async () => void order.push('second'));
    stack.push('third', async () => void order.push('third'));

    const result = await stack.rollback();
    expect(order).toEqual(['third', 'second', 'first']);
    expect(result.ran).toEqual(['third', 'second', 'first']);
    expect(result.errors).toEqual([]);
  });

  it('captures handler errors without aborting subsequent handlers (best-effort)', async () => {
    const order: string[] = [];
    const stack = new RollbackStack();
    stack.push('a', async () => void order.push('a'));
    stack.push('boom', async () => {
      throw new Error('mid failure');
    });
    stack.push('c', async () => void order.push('c'));

    const result = await stack.rollback();
    expect(order).toEqual(['c', 'a']);
    expect(result.ran).toEqual(['c', 'boom', 'a']);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.name).toBe('boom');
  });

  it('commit() empties the stack so subsequent rollback is a noop', async () => {
    const handler = vi.fn();
    const stack = new RollbackStack();
    stack.push('x', handler);
    stack.commit();
    const result = await stack.rollback();
    expect(handler).not.toHaveBeenCalled();
    expect(result.ran).toEqual([]);
  });

  it('push() after rollback() throws (defensive)', async () => {
    const stack = new RollbackStack();
    stack.push('a', async () => undefined);
    await stack.rollback();
    expect(() => stack.push('b', async () => undefined)).toThrow(/already executed/);
  });

  it('drop() removes a named handler', async () => {
    const handler = vi.fn();
    const stack = new RollbackStack();
    stack.push('keep', async () => undefined);
    stack.push('drop_me', handler);
    stack.drop('drop_me');
    await stack.rollback();
    expect(handler).not.toHaveBeenCalled();
    expect(stack.size).toBe(0);
  });
});
