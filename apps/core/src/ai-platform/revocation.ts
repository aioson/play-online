// gateway-ia-central Phase 2 (CAP-gic-revocation, RULE-gic-09, AC-gic-16,
// BR-gic-12, BR-gic-14) — the platform AI credential of an app does not
// outlive the app.
//
// Uninstalling, and failing or cancelling an install after the credential was
// issued, revokes it by presenting the credential itself: the gateway revokes
// what it is shown, and nothing else — there is no tenant to suspend on a VPS,
// so the credential is the operator's only lever. "Unknown" and "already
// revoked" are confirmations. When the gateway does not answer, the operation
// that asked still completes (an uninstall must never hang on the operator);
// the revocation becomes a row in `pending_ai_revocations`, retried every 10
// minutes, and given up after 24 hours with an audit trail — the same ceiling
// the project already uses for the HTTPS fallback retry.

import type { AuditLogger } from '../audit/index.js';
import type { SchedulerLike } from '../audit/retention-cron.js';
import { decryptWizardFormData, encryptWizardFormData } from '../install-wizard/install-runner.js';
import { revokeCredential, type CallOptions, type CredentialRevokeOutcome } from './credential-client.js';

export const REVOCATION_RETRY_INTERVAL_MS = 10 * 60_000;
export const REVOCATION_GIVE_UP_AFTER_MS = 24 * 60 * 60_000;

/** The actor of what the worker does on its own, as the cert jobs already use. */
const SYSTEM_ACTOR = 'system';

export type RevocationReason = 'uninstall' | 'install_failed' | 'install_cancelled';

export interface PendingAiRevocationRow {
  id: bigint;
  appSlug: string;
  gatewayUrl: string;
  credentialEncrypted: string;
  credentialIv: string;
  credentialAuthTag: string;
  attempts: number;
  firstFailedAt: Date;
  nextAttemptAt: Date;
  lastError: string | null;
}

export interface PendingAiRevocationStore {
  enqueue(row: Omit<PendingAiRevocationRow, 'id'>): Promise<void>;
  listDue(now: Date, limit: number): Promise<PendingAiRevocationRow[]>;
  reschedule(id: bigint, patch: { attempts: number; nextAttemptAt: Date; lastError: string }): Promise<void>;
  remove(id: bigint): Promise<void>;
}

type RevokeFn = (input: { gatewayUrl: string; credential: string }, options?: CallOptions) => Promise<CredentialRevokeOutcome>;

export interface AiCredentialRevokerDeps {
  store: PendingAiRevocationStore;
  audit: Pick<AuditLogger, 'log'>;
  revoke?: RevokeFn;
  now?: () => Date;
}

export type RevokeOrEnqueueResult =
  | { outcome: 'revoked' }
  | { outcome: 'queued'; error: string };

/** The gateway said the credential is gone, or never knew it: stop asking. */
function confirmed(result: CredentialRevokeOutcome): boolean {
  return result.outcome === 'revoked' || result.outcome === 'already_revoked' || result.outcome === 'rejected';
}

export class AiCredentialRevoker {
  private readonly deps: AiCredentialRevokerDeps;
  private readonly now: () => Date;

  constructor(deps: AiCredentialRevokerDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => new Date());
  }

  /** Revoke now, or queue the revocation. Never throws; never logs the credential. */
  async revokeOrEnqueue(input: {
    appSlug: string;
    gatewayUrl: string;
    credential: string;
    reason: RevocationReason;
    actorUserId?: string | null;
  }): Promise<RevokeOrEnqueueResult> {
    const revoke = this.deps.revoke ?? revokeCredential;
    const result = await revoke({ gatewayUrl: input.gatewayUrl, credential: input.credential });

    if (confirmed(result)) {
      this.deps.audit.log({
        appSlug: input.appSlug,
        action: 'ai_credential_revoked',
        result: 'success',
        actorUserId: input.actorUserId ?? SYSTEM_ACTOR,
        metadata: { reason: input.reason, gateway_outcome: result.outcome },
      });
      return { outcome: 'revoked' };
    }

    const error = result.outcome === 'unavailable' ? result.reason : 'unexpected';
    const now = this.now();
    try {
      const sealed = encryptWizardFormData({ credential: input.credential });
      await this.deps.store.enqueue({
        appSlug: input.appSlug,
        gatewayUrl: input.gatewayUrl,
        credentialEncrypted: sealed.formDataEncrypted,
        credentialIv: sealed.formDataIv,
        credentialAuthTag: sealed.formDataAuthTag,
        attempts: 1,
        firstFailedAt: now,
        nextAttemptAt: new Date(now.getTime() + REVOCATION_RETRY_INTERVAL_MS),
        lastError: error,
      });
    } catch (enqueueError) {
      // Without the queue the credential can no longer be revoked by the Play;
      // the audit row is what tells the owner (and the operator can still
      // pause the account and app).
      this.deps.audit.log({
        appSlug: input.appSlug,
        action: 'ai_credential_revoke_abandoned',
        result: 'fail',
        actorUserId: input.actorUserId ?? SYSTEM_ACTOR,
        errorMessage: 'the pending revocation could not be queued',
        metadata: { reason: input.reason, gateway_error: error, queue_error: describe(enqueueError) },
      });
      return { outcome: 'queued', error };
    }

    this.deps.audit.log({
      appSlug: input.appSlug,
      action: 'ai_credential_revoke_failed',
      result: 'partial',
      actorUserId: input.actorUserId ?? SYSTEM_ACTOR,
      errorMessage: `gateway did not confirm the revocation (${error}); queued for retry`,
      metadata: { reason: input.reason, gateway_error: error },
    });
    return { outcome: 'queued', error };
  }
}

// ---- Worker -------------------------------------------------------------------

const NODE_SCHEDULER: SchedulerLike = {
  setTimeout: (handler, ms) => ({ ref: setTimeout(handler, ms).unref() }),
  setInterval: (handler, ms) => ({ ref: setInterval(handler, ms).unref() }),
  clearTimeout: ({ ref }) => clearTimeout(ref as NodeJS.Timeout),
  clearInterval: ({ ref }) => clearInterval(ref as NodeJS.Timeout),
};

export interface PendingAiRevocationWorkerOptions {
  store: PendingAiRevocationStore;
  audit: Pick<AuditLogger, 'log'>;
  revoke?: RevokeFn;
  now?: () => Date;
  scheduler?: SchedulerLike;
  intervalMs?: number;
  giveUpAfterMs?: number;
  /** Rows per pass. The queue is tiny in practice; the cap keeps a pass short. */
  batchSize?: number;
  /** First pass after boot; the queue may hold revocations from before a restart. */
  initialDelayMs?: number;
}

export interface RevocationPassReport {
  confirmed: number;
  retried: number;
  abandoned: number;
}

export class PendingAiRevocationWorker {
  private readonly options: PendingAiRevocationWorkerOptions;
  private readonly now: () => Date;
  private readonly scheduler: SchedulerLike;
  private startupTimer: { ref: unknown } | null = null;
  private intervalTimer: { ref: unknown } | null = null;
  private running = false;

  constructor(options: PendingAiRevocationWorkerOptions) {
    this.options = options;
    this.now = options.now ?? (() => new Date());
    this.scheduler = options.scheduler ?? NODE_SCHEDULER;
  }

  start(): void {
    if (this.startupTimer || this.intervalTimer) return;
    this.startupTimer = this.scheduler.setTimeout(() => {
      this.startupTimer = null;
      void this.runNow();
      this.intervalTimer = this.scheduler.setInterval(
        () => void this.runNow(),
        this.options.intervalMs ?? REVOCATION_RETRY_INTERVAL_MS,
      );
    }, this.options.initialDelayMs ?? 5_000);
  }

  stop(): void {
    if (this.startupTimer) this.scheduler.clearTimeout(this.startupTimer);
    if (this.intervalTimer) this.scheduler.clearInterval(this.intervalTimer);
    this.startupTimer = null;
    this.intervalTimer = null;
  }

  /** One pass over the due rows. Overlapping passes are skipped, not stacked. */
  async runNow(): Promise<RevocationPassReport> {
    const report: RevocationPassReport = { confirmed: 0, retried: 0, abandoned: 0 };
    if (this.running) return report;
    this.running = true;
    try {
      const now = this.now();
      const due = await this.options.store.listDue(now, this.options.batchSize ?? 50);
      for (const row of due) {
        const outcome = await this.attempt(row, now);
        report[outcome] += 1;
      }
    } catch {
      // A queue that cannot be read this pass is read on the next one.
    } finally {
      this.running = false;
    }
    return report;
  }

  private async attempt(row: PendingAiRevocationRow, now: Date): Promise<keyof RevocationPassReport> {
    const revoke = this.options.revoke ?? revokeCredential;
    let result: CredentialRevokeOutcome;
    try {
      const { credential = '' } = decryptWizardFormData({
        formDataEncrypted: row.credentialEncrypted,
        formDataIv: row.credentialIv,
        formDataAuthTag: row.credentialAuthTag,
      });
      result = await revoke({ gatewayUrl: row.gatewayUrl, credential });
    } catch {
      // The core's secret changed: this row can never be read again.
      result = { outcome: 'unavailable', reason: 'undecryptable' };
    }

    if (confirmed(result)) {
      await this.options.store.remove(row.id);
      this.options.audit.log({
        appSlug: row.appSlug,
        action: 'ai_credential_revoked',
        result: 'success',
        actorUserId: SYSTEM_ACTOR,
        metadata: { gateway_outcome: result.outcome, attempts: row.attempts + 1, from_queue: true },
      });
      return 'confirmed';
    }

    const error = result.outcome === 'unavailable' ? result.reason : 'unexpected';
    const giveUpAfter = this.options.giveUpAfterMs ?? REVOCATION_GIVE_UP_AFTER_MS;
    if (now.getTime() - row.firstFailedAt.getTime() >= giveUpAfter || error === 'undecryptable') {
      await this.options.store.remove(row.id);
      this.options.audit.log({
        appSlug: row.appSlug,
        action: 'ai_credential_revoke_abandoned',
        result: 'fail',
        actorUserId: SYSTEM_ACTOR,
        errorMessage: `no confirmation from the gateway after ${row.attempts + 1} attempts; the operator can still pause this account and app`,
        metadata: { last_error: error, first_failed_at: row.firstFailedAt.toISOString() },
      });
      return 'abandoned';
    }

    await this.options.store.reschedule(row.id, {
      attempts: row.attempts + 1,
      nextAttemptAt: new Date(now.getTime() + (this.options.intervalMs ?? REVOCATION_RETRY_INTERVAL_MS)),
      lastError: error,
    });
    return 'retried';
  }
}

// ---- Prisma store ------------------------------------------------------------------

interface PendingAiRevocationDelegate {
  create(args: { data: Omit<PendingAiRevocationRow, 'id'> }): PromiseLike<unknown>;
  findMany(args: {
    where: { nextAttemptAt: { lte: Date } };
    orderBy: { nextAttemptAt: 'asc' };
    take: number;
  }): PromiseLike<PendingAiRevocationRow[]>;
  update(args: {
    where: { id: bigint };
    data: { attempts: number; nextAttemptAt: Date; lastError: string };
  }): PromiseLike<unknown>;
  deleteMany(args: { where: { id: bigint } }): PromiseLike<unknown>;
}

export class PrismaPendingAiRevocationStore implements PendingAiRevocationStore {
  constructor(private readonly prisma: { pendingAiRevocation: PendingAiRevocationDelegate }) {}

  async enqueue(row: Omit<PendingAiRevocationRow, 'id'>): Promise<void> {
    await this.prisma.pendingAiRevocation.create({ data: row });
  }

  async listDue(now: Date, limit: number): Promise<PendingAiRevocationRow[]> {
    return Promise.resolve(
      this.prisma.pendingAiRevocation.findMany({
        where: { nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: 'asc' },
        take: limit,
      }),
    );
  }

  async reschedule(id: bigint, patch: { attempts: number; nextAttemptAt: Date; lastError: string }): Promise<void> {
    await this.prisma.pendingAiRevocation.update({ where: { id }, data: patch });
  }

  async remove(id: bigint): Promise<void> {
    // `deleteMany` so a row another pass already removed is not an error.
    await this.prisma.pendingAiRevocation.deleteMany({ where: { id } });
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
