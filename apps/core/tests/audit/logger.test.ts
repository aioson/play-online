import { describe, expect, it, vi } from 'vitest';

import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';

function makeEvent(overrides: Partial<AuditEvent> = {}): AuditEvent {
  return {
    appId: 1n,
    appSlug: 'demo',
    action: 'install',
    actorUserId: 'usr_1',
    result: 'success',
    ...overrides,
  };
}

function makeAdapter(overrides: Partial<AuditAdapter> = {}): AuditAdapter {
  return {
    write: vi.fn().mockResolvedValue(undefined),
    deleteOlderThan: vi.fn().mockResolvedValue(0),
    ...overrides,
  };
}

describe('AuditLogger.log (fire-and-forget)', () => {
  it('writes the event through the adapter without awaiting the caller', async () => {
    const adapter = makeAdapter();
    const logger = new AuditLogger({ adapter });

    logger.log(makeEvent());
    expect(adapter.write).toHaveBeenCalledTimes(1);

    await logger.flush();
  });

  it('swallows adapter errors and routes them to onError', async () => {
    const onError = vi.fn();
    const adapter = makeAdapter({
      write: vi.fn().mockRejectedValue(new Error('db down')),
    });
    const logger = new AuditLogger({ adapter, onError });

    expect(() => logger.log(makeEvent({ action: 'start' }))).not.toThrow();
    await logger.flush();

    expect(onError).toHaveBeenCalledTimes(1);
    const [err, event] = onError.mock.calls[0]!;
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('db down');
    expect(event.action).toBe('start');
  });

  it('does not leak when onError itself throws (last-resort sink)', async () => {
    const adapter = makeAdapter({
      write: vi.fn().mockRejectedValue(new Error('db down')),
    });
    const onError = vi.fn(() => {
      throw new Error('sink boom');
    });
    const logger = new AuditLogger({ adapter, onError });

    expect(() => logger.log(makeEvent())).not.toThrow();
    await logger.flush();
  });

  it('flush() resolves only after all in-flight writes settle', async () => {
    let resolveWrite!: () => void;
    const adapter = makeAdapter({
      write: vi.fn().mockImplementation(() => new Promise<void>((r) => (resolveWrite = r))),
    });
    const logger = new AuditLogger({ adapter });

    logger.log(makeEvent());
    let flushed = false;
    const p = logger.flush().then(() => (flushed = true));

    // microtask wait — flush should still be pending
    await Promise.resolve();
    expect(flushed).toBe(false);

    resolveWrite();
    await p;
    expect(flushed).toBe(true);
  });
});

describe('AuditLogger.logAwait', () => {
  it('propagates adapter errors to the caller', async () => {
    const adapter = makeAdapter({
      write: vi.fn().mockRejectedValue(new Error('db down')),
    });
    const logger = new AuditLogger({ adapter });

    await expect(logger.logAwait(makeEvent())).rejects.toThrow('db down');
  });
});
