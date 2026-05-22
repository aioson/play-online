import type { AuditAdapter } from './logger.js';

// BR-RC-09: rolling 90-day retention. Anything with timestamp older than the
// cutoff is dropped. The cron schedules this daily at 03:00 UTC; on-demand
// callers (admin maintenance) can invoke `run(now)` directly.

const DAY_MS = 24 * 60 * 60 * 1_000;
const DEFAULT_RETENTION_DAYS = 90;

export interface RetentionPolicyOptions {
  adapter: AuditAdapter;
  retentionDays?: number;
}

export interface RetentionResult {
  cutoff: Date;
  deleted: number;
}

export class RetentionPolicy {
  private readonly adapter: AuditAdapter;
  private readonly retentionDays: number;

  constructor(opts: RetentionPolicyOptions) {
    this.adapter = opts.adapter;
    this.retentionDays = opts.retentionDays ?? DEFAULT_RETENTION_DAYS;
  }

  get cutoffMs(): number {
    return this.retentionDays * DAY_MS;
  }

  async run(now: Date = new Date()): Promise<RetentionResult> {
    const cutoff = new Date(now.getTime() - this.cutoffMs);
    const deleted = await this.adapter.deleteOlderThan(cutoff);
    return { cutoff, deleted };
  }
}
