import type { RetentionPolicy, RetentionResult } from './retention.js';

// BR-RC-09: cron diário às 03:00 UTC. We avoid pulling node-cron just for one
// schedule — a setTimeout-then-setInterval is plenty for "daily at HH:MM UTC".
//
// The scheduler is intentionally swap-able (`SchedulerLike`) so vitest's
// fake timers can drive it without subclassing.

const DAY_MS = 24 * 60 * 60 * 1_000;

export interface SchedulerLike {
  setTimeout(handler: () => void, ms: number): { ref: unknown };
  setInterval(handler: () => void, ms: number): { ref: unknown };
  clearTimeout(token: { ref: unknown }): void;
  clearInterval(token: { ref: unknown }): void;
}

const NODE_SCHEDULER: SchedulerLike = {
  setTimeout: (handler, ms) => ({ ref: setTimeout(handler, ms) }),
  setInterval: (handler, ms) => ({ ref: setInterval(handler, ms) }),
  clearTimeout: ({ ref }) => clearTimeout(ref as NodeJS.Timeout),
  clearInterval: ({ ref }) => clearInterval(ref as NodeJS.Timeout),
};

export interface RetentionCronOptions {
  policy: RetentionPolicy;
  /** UTC hour to fire (0-23). Default 3 (03:00 UTC per BR-RC-09). */
  hourUtc?: number;
  /** UTC minute to fire (0-59). Default 0. */
  minuteUtc?: number;
  now?: () => Date;
  scheduler?: SchedulerLike;
  onRun?: (result: RetentionResult) => void;
  onError?: (err: unknown) => void;
}

export class RetentionCron {
  private readonly policy: RetentionPolicy;
  private readonly hourUtc: number;
  private readonly minuteUtc: number;
  private readonly now: () => Date;
  private readonly scheduler: SchedulerLike;
  private readonly onRun?: (result: RetentionResult) => void;
  private readonly onError?: (err: unknown) => void;

  private startupTimer: { ref: unknown } | null = null;
  private dailyTimer: { ref: unknown } | null = null;

  constructor(opts: RetentionCronOptions) {
    this.policy = opts.policy;
    this.hourUtc = opts.hourUtc ?? 3;
    this.minuteUtc = opts.minuteUtc ?? 0;
    this.now = opts.now ?? (() => new Date());
    this.scheduler = opts.scheduler ?? NODE_SCHEDULER;
    this.onRun = opts.onRun;
    this.onError = opts.onError;
  }

  start(): void {
    if (this.startupTimer || this.dailyTimer) {
      throw new Error('RetentionCron already started — call stop() first');
    }
    const delay = msUntilNext(this.now(), this.hourUtc, this.minuteUtc);
    this.startupTimer = this.scheduler.setTimeout(() => {
      this.startupTimer = null;
      void this.fire();
      this.dailyTimer = this.scheduler.setInterval(() => void this.fire(), DAY_MS);
    }, delay);
  }

  stop(): void {
    if (this.startupTimer) {
      this.scheduler.clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.dailyTimer) {
      this.scheduler.clearInterval(this.dailyTimer);
      this.dailyTimer = null;
    }
  }

  /** Public so admin maintenance scripts can invoke retention immediately. */
  async runNow(): Promise<RetentionResult> {
    return this.fire();
  }

  private async fire(): Promise<RetentionResult> {
    try {
      const result = await this.policy.run(this.now());
      try {
        this.onRun?.(result);
      } catch {
        /* observer must not break the cron */
      }
      return result;
    } catch (err) {
      try {
        this.onError?.(err);
      } catch {
        /* ignore */
      }
      // Retention degrades silently like the logger — we'd rather skip a day
      // than crash the whole process.
      return { cutoff: this.now(), deleted: 0 };
    }
  }
}

export function msUntilNext(now: Date, hourUtc: number, minuteUtc: number): number {
  const target = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      hourUtc,
      minuteUtc,
      0,
      0,
    ),
  );
  if (target.getTime() <= now.getTime()) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  return target.getTime() - now.getTime();
}
