import type { AuditEvent } from '../audit/types.js';
import type {
  AppDomainStoreLike,
  CertChallenge,
} from '../caddy/prisma-adapter.js';
import { DefaultRetryPolicy, type RetryPolicy } from './policy.js';
import type {
  CertJobRecord,
  CertJobStoreLike,
} from './prisma-adapter.js';

// CertJobScheduler — single-worker (v1) cron-style polling of cert_jobs.
// Mirrors the shape of audit/retention-cron.ts: a swap-able SchedulerLike so
// vitest's fake timers can drive it without subclassing; a Clock injection
// so tests can pin "now" deterministically.
//
// Tick algorithm (1 job per tick — back-off keeps the worker honest):
//   1. store.claimNextPending(now) atomically marks a row 'running'
//   2. executor(job) — the I/O boundary; callers wire it against the Caddy
//      admin (re-bind triggers Caddy re-issue) and report a typed outcome
//   3. switch outcome:
//        issued → store.markIssued + appDomain.updateCertStatus + audit cert_issued
//        failed → policy.nextDelay(attempts+1)
//                 abandon → store.markAbandoned + appDomain.updateCertStatus 'failed'
//                           + audit cert_abandoned
//                 retry   → store.markFailedRetry + audit cert_failed
//
// Errors thrown by the executor are treated as a `failed` outcome with the
// error message captured in `lastError`. The tick never throws to the
// caller — same fail-silently posture as AuditLogger.

const DEFAULT_INTERVAL_MS = 30_000;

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

export type CertIssueOutcome =
  | {
      kind: 'issued';
      certIssuer: string;
      expiresAt: Date;
      challenge?: CertChallenge;
    }
  | { kind: 'failed'; lastError: string };

export type CertJobExecutor = (job: CertJobRecord) => Promise<CertIssueOutcome>;

export interface AuditSink {
  log(event: AuditEvent): void;
}

export interface CertJobSchedulerOptions {
  store: CertJobStoreLike;
  appDomainStore: AppDomainStoreLike;
  executor: CertJobExecutor;
  audit: AuditSink;
  /** Defaults to DefaultRetryPolicy. */
  policy?: RetryPolicy;
  /** Polling interval in ms. Default 30_000 (BR-CP-04 dev note). */
  intervalMs?: number;
  now?: () => Date;
  scheduler?: SchedulerLike;
  /**
   * Resolver for `appSlug` given the appId snapshot we capture from the job.
   * Used purely to populate the audit `appSlug` field. Caller injects a
   * thin lookup against `apps`. If null is returned the audit row uses the
   * hostname as the slug fallback (the row still has appId for join).
   */
  slugForApp?: (appId: bigint | null) => Promise<string | null>;
  /** Observer fired after every tick — fires once even on no-op ticks. */
  onTick?: (info: TickInfo) => void;
  /** Fired when the tick implementation itself throws (defensive). */
  onError?: (err: unknown) => void;
}

export type TickOutcome = 'idle' | 'issued' | 'retry' | 'abandoned';

export interface TickInfo {
  outcome: TickOutcome;
  jobId: bigint | null;
}

export class CertJobScheduler {
  private readonly store: CertJobStoreLike;
  private readonly appDomainStore: AppDomainStoreLike;
  private readonly executor: CertJobExecutor;
  private readonly audit: AuditSink;
  private readonly policy: RetryPolicy;
  private readonly intervalMs: number;
  private readonly now: () => Date;
  private readonly scheduler: SchedulerLike;
  private readonly slugForApp: (appId: bigint | null) => Promise<string | null>;
  private readonly onTick?: (info: TickInfo) => void;
  private readonly onError?: (err: unknown) => void;

  private startupTimer: { ref: unknown } | null = null;
  private intervalTimer: { ref: unknown } | null = null;

  constructor(opts: CertJobSchedulerOptions) {
    this.store = opts.store;
    this.appDomainStore = opts.appDomainStore;
    this.executor = opts.executor;
    this.audit = opts.audit;
    this.policy = opts.policy ?? new DefaultRetryPolicy();
    this.intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS;
    this.now = opts.now ?? (() => new Date());
    this.scheduler = opts.scheduler ?? NODE_SCHEDULER;
    this.slugForApp = opts.slugForApp ?? (async () => null);
    if (opts.onTick) this.onTick = opts.onTick;
    if (opts.onError) this.onError = opts.onError;
  }

  start(): void {
    if (this.startupTimer || this.intervalTimer) {
      throw new Error('CertJobScheduler already started — call stop() first');
    }
    // Wait one full interval before the first tick so process startup
    // doesn't compete with API boot for DB cycles.
    this.startupTimer = this.scheduler.setTimeout(() => {
      this.startupTimer = null;
      void this.fire();
      this.intervalTimer = this.scheduler.setInterval(
        () => void this.fire(),
        this.intervalMs,
      );
    }, this.intervalMs);
  }

  stop(): void {
    if (this.startupTimer) {
      this.scheduler.clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.intervalTimer) {
      this.scheduler.clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  /** Out-of-band run — exposed so admins can poke the queue immediately. */
  async runNow(): Promise<TickInfo> {
    return this.fire();
  }

  private async fire(): Promise<TickInfo> {
    let info: TickInfo = { outcome: 'idle', jobId: null };
    try {
      const job = await this.store.claimNextPending(this.now());
      if (!job) {
        return info;
      }
      info = { ...info, jobId: job.id };

      let outcome: CertIssueOutcome;
      try {
        outcome = await this.executor(job);
      } catch (err) {
        outcome = {
          kind: 'failed',
          lastError: err instanceof Error ? err.message : String(err),
        };
      }

      if (outcome.kind === 'issued') {
        info = { outcome: 'issued', jobId: job.id };
        await this.applyIssued(job, outcome);
        return info;
      }

      const nextAttempts = job.attempts + 1;
      const decision = this.policy.nextDelay(nextAttempts);
      if (decision.abandon) {
        info = { outcome: 'abandoned', jobId: job.id };
        await this.applyAbandoned(job, outcome.lastError, nextAttempts);
      } else {
        info = { outcome: 'retry', jobId: job.id };
        await this.applyRetry(job, outcome.lastError, nextAttempts, decision.delayMs);
      }
      return info;
    } catch (err) {
      try {
        this.onError?.(err);
      } catch {
        /* swallowed */
      }
      return info;
    } finally {
      try {
        this.onTick?.(info);
      } catch {
        /* swallowed */
      }
    }
  }

  private async applyIssued(
    job: CertJobRecord,
    outcome: Extract<CertIssueOutcome, { kind: 'issued' }>,
  ): Promise<void> {
    const completedAt = this.now();
    await this.store.markIssued(job.id, completedAt);
    if (job.appDomainId !== null) {
      const patch: Parameters<AppDomainStoreLike['updateCertStatus']>[1] = {
        certStatus: 'issued',
        certIssuer: outcome.certIssuer,
        expiresAt: outcome.expiresAt,
        lastRenewAt: completedAt,
      };
      if (outcome.challenge !== undefined) patch.certChallenge = outcome.challenge;
      await this.appDomainStore.updateCertStatus(job.appDomainId, patch);
    }
    const slug = await this.safeSlug(job.appId);
    this.audit.log({
      appId: job.appId,
      appSlug: slug ?? job.hostname,
      action: 'cert_issued',
      actorUserId: 'system',
      result: 'success',
      metadata: {
        cert_job_id: String(job.id),
        app_domain_id: job.appDomainId !== null ? String(job.appDomainId) : null,
        hostname: job.hostname,
        attempts: job.attempts + 1,
        cert_issuer: outcome.certIssuer,
        expires_at: outcome.expiresAt.toISOString(),
      },
    });
  }

  private async applyRetry(
    job: CertJobRecord,
    lastError: string,
    nextAttempts: number,
    delayMs: number,
  ): Promise<void> {
    const completedAt = this.now();
    const nextRetryAt = new Date(completedAt.getTime() + delayMs);
    await this.store.markFailedRetry({
      id: job.id,
      attempts: nextAttempts,
      nextRetryAt,
      lastError,
      lastAttemptAt: completedAt,
    });
    const slug = await this.safeSlug(job.appId);
    this.audit.log({
      appId: job.appId,
      appSlug: slug ?? job.hostname,
      action: 'cert_failed',
      actorUserId: 'system',
      result: 'fail',
      errorMessage: lastError,
      metadata: {
        cert_job_id: String(job.id),
        app_domain_id: job.appDomainId !== null ? String(job.appDomainId) : null,
        hostname: job.hostname,
        attempts: nextAttempts,
        next_retry_at: nextRetryAt.toISOString(),
        delay_ms: delayMs,
      },
    });
  }

  private async applyAbandoned(
    job: CertJobRecord,
    lastError: string,
    nextAttempts: number,
  ): Promise<void> {
    const completedAt = this.now();
    await this.store.markAbandoned({
      id: job.id,
      attempts: nextAttempts,
      lastError,
      lastAttemptAt: completedAt,
    });
    // Surface the abandonment on AppDomain.cert_status. We pick 'failed'
    // (not 'removed' which is reserved for soft-delete). Slice 17 contract:
    // updateCertStatus disallows 'removed'.
    if (job.appDomainId !== null) {
      await this.appDomainStore.updateCertStatus(job.appDomainId, {
        certStatus: 'failed',
      });
    }
    const slug = await this.safeSlug(job.appId);
    this.audit.log({
      appId: job.appId,
      appSlug: slug ?? job.hostname,
      action: 'cert_abandoned',
      actorUserId: 'system',
      result: 'fail',
      errorMessage: lastError,
      metadata: {
        cert_job_id: String(job.id),
        app_domain_id: job.appDomainId !== null ? String(job.appDomainId) : null,
        hostname: job.hostname,
        attempts: nextAttempts,
      },
    });
  }

  private async safeSlug(appId: bigint | null): Promise<string | null> {
    try {
      return await this.slugForApp(appId);
    } catch {
      return null;
    }
  }
}
