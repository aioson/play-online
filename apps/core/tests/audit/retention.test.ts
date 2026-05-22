import { describe, expect, it, vi } from 'vitest';

import { RetentionPolicy } from '../../src/audit/retention.js';
import type { AuditAdapter } from '../../src/audit/logger.js';

function makeAdapter(deleteCount = 0): AuditAdapter {
  return {
    write: vi.fn().mockResolvedValue(undefined),
    deleteOlderThan: vi.fn().mockResolvedValue(deleteCount),
  };
}

describe('RetentionPolicy (BR-RC-09)', () => {
  it('defaults to a 90-day cutoff and delegates the delete to the adapter', async () => {
    const adapter = makeAdapter(42);
    const policy = new RetentionPolicy({ adapter });

    const now = new Date('2026-05-21T10:00:00.000Z');
    const result = await policy.run(now);

    expect(adapter.deleteOlderThan).toHaveBeenCalledTimes(1);
    const cutoff = (adapter.deleteOlderThan as ReturnType<typeof vi.fn>).mock
      .calls[0]![0] as Date;
    // 90 days = 7_776_000_000 ms
    expect(now.getTime() - cutoff.getTime()).toBe(90 * 24 * 60 * 60 * 1_000);
    expect(result.deleted).toBe(42);
    expect(result.cutoff.toISOString()).toBe(cutoff.toISOString());
  });

  it('honors custom retentionDays override', async () => {
    const adapter = makeAdapter(0);
    const policy = new RetentionPolicy({ adapter, retentionDays: 7 });

    const now = new Date('2026-05-21T10:00:00.000Z');
    await policy.run(now);

    const cutoff = (adapter.deleteOlderThan as ReturnType<typeof vi.fn>).mock
      .calls[0]![0] as Date;
    expect(now.getTime() - cutoff.getTime()).toBe(7 * 24 * 60 * 60 * 1_000);
  });
});
