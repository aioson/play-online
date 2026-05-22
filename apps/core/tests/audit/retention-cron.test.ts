import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RetentionCron, msUntilNext, type SchedulerLike } from '../../src/audit/retention-cron.js';
import { RetentionPolicy } from '../../src/audit/retention.js';
import type { AuditAdapter } from '../../src/audit/logger.js';

class FakeScheduler implements SchedulerLike {
  timers: Array<{ ms: number; handler: () => void; kind: 'timeout' | 'interval'; cleared: boolean }> = [];
  setTimeout(handler: () => void, ms: number) {
    const t = { ms, handler, kind: 'timeout' as const, cleared: false };
    this.timers.push(t);
    return { ref: t };
  }
  setInterval(handler: () => void, ms: number) {
    const t = { ms, handler, kind: 'interval' as const, cleared: false };
    this.timers.push(t);
    return { ref: t };
  }
  clearTimeout({ ref }: { ref: unknown }) {
    (ref as { cleared: boolean }).cleared = true;
  }
  clearInterval({ ref }: { ref: unknown }) {
    (ref as { cleared: boolean }).cleared = true;
  }
}

function makeAdapter(deleteCount = 0): AuditAdapter {
  return {
    write: vi.fn().mockResolvedValue(undefined),
    deleteOlderThan: vi.fn().mockResolvedValue(deleteCount),
  };
}

describe('msUntilNext', () => {
  it('returns ms until next 03:00 UTC when current time is before it', () => {
    const now = new Date('2026-05-21T02:00:00.000Z');
    expect(msUntilNext(now, 3, 0)).toBe(60 * 60 * 1_000);
  });

  it('jumps to tomorrow when target already passed today', () => {
    const now = new Date('2026-05-21T04:00:00.000Z');
    // next 03:00 UTC is 23h away
    expect(msUntilNext(now, 3, 0)).toBe(23 * 60 * 60 * 1_000);
  });

  it('rolls to tomorrow when called exactly at target time', () => {
    const now = new Date('2026-05-21T03:00:00.000Z');
    expect(msUntilNext(now, 3, 0)).toBe(24 * 60 * 60 * 1_000);
  });
});

describe('RetentionCron', () => {
  let fakeScheduler: FakeScheduler;

  beforeEach(() => {
    fakeScheduler = new FakeScheduler();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('schedules a setTimeout at next 03:00 UTC, then a 24h setInterval', async () => {
    const adapter = makeAdapter(5);
    const policy = new RetentionPolicy({ adapter });
    const onRun = vi.fn();
    const cron = new RetentionCron({
      policy,
      now: () => new Date('2026-05-21T01:30:00.000Z'),
      scheduler: fakeScheduler,
      onRun,
    });

    cron.start();

    // Only the startup setTimeout exists so far.
    expect(fakeScheduler.timers).toHaveLength(1);
    expect(fakeScheduler.timers[0]).toMatchObject({
      kind: 'timeout',
      ms: 90 * 60 * 1_000, // 90 minutes until 03:00 UTC
    });

    // Fire the startup timer — synchronously kicks off run + schedules interval.
    fakeScheduler.timers[0]!.handler();
    // Wait for the fire-and-forget promise the handler started.
    await vi.waitFor(() => expect(adapter.deleteOlderThan).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(onRun).toHaveBeenCalledTimes(1));

    // A daily interval is now in place.
    expect(fakeScheduler.timers.filter((t) => t.kind === 'interval')).toHaveLength(1);
    expect(fakeScheduler.timers.at(-1)!.ms).toBe(24 * 60 * 60 * 1_000);
  });

  it('stop() clears both startup and daily timers', () => {
    const adapter = makeAdapter();
    const policy = new RetentionPolicy({ adapter });
    const cron = new RetentionCron({
      policy,
      now: () => new Date('2026-05-21T01:30:00.000Z'),
      scheduler: fakeScheduler,
    });

    cron.start();
    cron.stop();

    expect(fakeScheduler.timers.every((t) => t.cleared)).toBe(true);
  });

  it('refuses double-start', () => {
    const cron = new RetentionCron({
      policy: new RetentionPolicy({ adapter: makeAdapter() }),
      scheduler: fakeScheduler,
    });
    cron.start();
    expect(() => cron.start()).toThrow(/already started/);
    cron.stop();
  });

  it('routes adapter errors to onError without crashing the cron', async () => {
    const adapter: AuditAdapter = {
      write: vi.fn().mockResolvedValue(undefined),
      deleteOlderThan: vi.fn().mockRejectedValue(new Error('db down')),
    };
    const policy = new RetentionPolicy({ adapter });
    const onError = vi.fn();
    const cron = new RetentionCron({
      policy,
      scheduler: fakeScheduler,
      onError,
    });

    cron.start();
    fakeScheduler.timers[0]!.handler();

    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect((onError.mock.calls[0]![0] as Error).message).toBe('db down');
    cron.stop();
  });

  it('runNow() executes immediately without scheduling', async () => {
    const adapter = makeAdapter(11);
    const policy = new RetentionPolicy({ adapter });
    const cron = new RetentionCron({ policy, scheduler: fakeScheduler });

    const result = await cron.runNow();
    expect(result.deleted).toBe(11);
    expect(fakeScheduler.timers).toHaveLength(0);
  });
});
