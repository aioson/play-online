import type { PrismaClient } from '@prisma/client';
import type { CertChallenge } from '../caddy/prisma-adapter.js';

// CertJob queue persistence (BR-CP-04). Single-worker v1 — `claimNextPending`
// still uses a row-locking UPDATE so a future multi-worker variant only needs
// to drop the assumption, no schema change.

export type CertJobStatus =
  | 'pending'
  | 'running'
  | 'issued'
  | 'failed'
  | 'abandoned';

export interface CertJobRecord {
  id: bigint;
  appId: bigint | null;
  appDomainId: bigint | null;
  hostname: string;
  status: CertJobStatus;
  challenge: CertChallenge;
  attempts: number;
  maxAttempts: number;
  lastAttemptAt: Date | null;
  nextRetryAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface EnqueueInput {
  appId: bigint;
  appDomainId: bigint;
  hostname: string;
  challenge: CertChallenge;
  /** First scheduled attempt — typically `now + policy.nextDelay(0).delayMs`. */
  nextRetryAt: Date;
}

export interface MarkFailedRetryInput {
  id: bigint;
  /** New attempts count (= attempts at claim time + 1). */
  attempts: number;
  /** Computed by RetryPolicy. */
  nextRetryAt: Date;
  /** stderr / message excerpt — truncated upstream to ~4KB per spec. */
  lastError: string;
  /** When the attempt that just failed completed. */
  lastAttemptAt: Date;
}

export interface MarkAbandonedInput {
  id: bigint;
  attempts: number;
  lastError: string;
  lastAttemptAt: Date;
}

export interface CertJobStoreLike {
  enqueue(input: EnqueueInput): Promise<CertJobRecord>;
  /**
   * Atomically claim the oldest pending job whose `next_retry_at <= now`.
   * Marks it `running` so a concurrent claim cannot pick it up. Returns null
   * when the queue is empty or no job is due.
   */
  claimNextPending(now: Date): Promise<CertJobRecord | null>;
  markIssued(id: bigint, completedAt: Date): Promise<void>;
  markFailedRetry(input: MarkFailedRetryInput): Promise<void>;
  markAbandoned(input: MarkAbandonedInput): Promise<void>;
  /** Bulk-abandon every pending/running job tied to a domain (BR-CP-05). */
  abandonByDomain(appDomainId: bigint, reason: string, at: Date): Promise<number>;
  /** Test/debug helper — read by id. */
  findById(id: bigint): Promise<CertJobRecord | null>;
}

/** What the `cert_retry` system task needs besides the scheduler's store. */
export interface CertJobMaintenanceLike {
  /**
   * play-vivo (CAP-pv-system-tasks): jobs left `running` since before
   * `olderThan` were cut by a restart; they go back to `pending` keeping
   * `attempts` and `next_retry_at`, so the retry clock does not restart.
   */
  releaseStale(olderThan: Date): Promise<number>;
  /** Pending jobs whose `next_retry_at` has come (the `cert_retry` probe). */
  countDuePending(now: Date): Promise<number>;
}

type PrismaCertJobModel = NonNullable<PrismaClient['certJob']>;

export class PrismaCertJobStore implements CertJobStoreLike, CertJobMaintenanceLike {
  private readonly model: PrismaCertJobModel;

  constructor(prisma: PrismaClient) {
    this.model = prisma.certJob;
  }

  async enqueue(input: EnqueueInput): Promise<CertJobRecord> {
    const row = await this.model.create({
      data: {
        appId: input.appId,
        appDomainId: input.appDomainId,
        hostname: input.hostname.toLowerCase(),
        status: 'pending',
        challenge: input.challenge,
        attempts: 0,
        nextRetryAt: input.nextRetryAt,
      },
    });
    return toRecord(row);
  }

  async claimNextPending(now: Date): Promise<CertJobRecord | null> {
    // 1. Find a candidate ordered by next_retry_at ASC (oldest due first).
    const candidate = await this.model.findFirst({
      where: { status: 'pending', nextRetryAt: { lte: now } },
      orderBy: { nextRetryAt: 'asc' },
    });
    if (!candidate) return null;

    // 2. Try to claim it: only succeeds if the row is still 'pending'.
    // updateMany returns { count } — 1 = we won the race, 0 = someone else
    // claimed it between (1) and (2).
    const result = await this.model.updateMany({
      where: { id: candidate.id, status: 'pending' },
      data: { status: 'running' },
    });
    if (result.count === 0) return null;

    // 3. Re-read to capture the updatedAt + final shape.
    const row = await this.model.findFirst({ where: { id: candidate.id } });
    return row ? toRecord(row) : null;
  }

  async markIssued(id: bigint, completedAt: Date): Promise<void> {
    await this.model.update({
      where: { id },
      data: { status: 'issued', lastAttemptAt: completedAt, lastError: null },
    });
  }

  async markFailedRetry(input: MarkFailedRetryInput): Promise<void> {
    await this.model.update({
      where: { id: input.id },
      data: {
        status: 'pending',
        attempts: input.attempts,
        nextRetryAt: input.nextRetryAt,
        lastError: input.lastError,
        lastAttemptAt: input.lastAttemptAt,
      },
    });
  }

  async markAbandoned(input: MarkAbandonedInput): Promise<void> {
    await this.model.update({
      where: { id: input.id },
      data: {
        status: 'abandoned',
        attempts: input.attempts,
        lastError: input.lastError,
        lastAttemptAt: input.lastAttemptAt,
      },
    });
  }

  async abandonByDomain(
    appDomainId: bigint,
    reason: string,
    at: Date,
  ): Promise<number> {
    const result = await this.model.updateMany({
      where: {
        appDomainId,
        status: { in: ['pending', 'running'] },
      },
      data: {
        status: 'abandoned',
        lastError: reason,
        lastAttemptAt: at,
      },
    });
    return result.count;
  }

  async findById(id: bigint): Promise<CertJobRecord | null> {
    const row = await this.model.findFirst({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async releaseStale(olderThan: Date): Promise<number> {
    // `updated_at` moves when the job is claimed, so it is the claim time.
    const result = await this.model.updateMany({
      where: { status: 'running', updatedAt: { lt: olderThan } },
      data: { status: 'pending' },
    });
    return result.count;
  }

  async countDuePending(now: Date): Promise<number> {
    return this.model.count({ where: { status: 'pending', nextRetryAt: { lte: now } } });
  }
}

function toRecord(row: unknown): CertJobRecord {
  return row as CertJobRecord;
}
