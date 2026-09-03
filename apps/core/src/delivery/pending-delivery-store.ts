import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';

// project-deploy-channel (CAP-pdc-push-signal) — the accumulated state of what
// the dev delivered and the owner has not published yet.
//
// Deliberately not built on `apps/core/src/deploy-queue/`: that queue is the
// PaaS path (Service/DeploymentJob), which the plan for this feature does not
// inhabit. This store speaks the App the panel already shows.
//
// Three invariants live here, and nowhere else:
//   RULE-pdc-11 — the store never creates an App. A push that does not match an
//                 app with the channel already enabled is refused; no row is
//                 born and no workspace link is made.
//   RULE-pdc-02 — deliveries accumulate. There is no operation that replaces or
//                 discards an unpublished delivery.
//   RULE-pdc-01 — only `consume()` resolves a pendency, and callers must invoke
//                 it at the deploy outcome, never at the trigger.

export interface DeliverySignal {
  /** Provider delivery identifier — the dedupe key (AC-pdc-04). */
  deliveryId: string;
  repoUrl: string;
  branch: string;
  commitHash: string;
  commitMsg?: string | null;
  commitAuthor: string;
  /** Declared by the dev with the push, never inferred (RULE-pdc-03). */
  requiresMigrate?: boolean;
  artifactUrl?: string | null;
  artifactSha256?: string | null;
}

export type DeliveryRejectionReason =
  /** No installed app matches this repository and branch. */
  | 'app_not_found'
  /** The app exists, but the owner never turned the channel on (RULE-pdc-11). */
  | 'channel_not_enabled';

export interface DeliveryRecorded {
  ok: true;
  slug: string;
  deliveryId: string;
  /** True when the same deliveryId had already been recorded (AC-pdc-04). */
  deduplicated: boolean;
  pendingCount: number;
}

export interface DeliveryRefused {
  ok: false;
  reason: DeliveryRejectionReason;
  errorMessage: string;
}

export type DeliveryRecordResult = DeliveryRecorded | DeliveryRefused;

export interface PendingDeliveryView {
  id: string;
  deliveryId: string;
  commitHash: string;
  commitMsg: string | null;
  commitAuthor: string;
  branch: string;
  requiresMigrate: boolean;
  artifactUrl: string | null;
  artifactSha256: string | null;
  receivedAt: string;
}

export interface PendingDeliveryStoreDeps {
  prisma: PrismaClient;
  audit: AuditLogger;
}

export class PendingDeliveryStore {
  constructor(private readonly deps: PendingDeliveryStoreDeps) {}

  /**
   * Records an incoming push signal against the app whose channel is enabled
   * for that repository and branch. Never registers an app: a repository the
   * owner never opted into is refused with an auditable record (AC-pdc-02).
   */
  async record(signal: DeliverySignal): Promise<DeliveryRecordResult> {
    const app = await this.findAppForRepo(signal.repoUrl, signal.branch);

    if (!app) {
      return this.refuse(signal, 'app_not_found', null, 'unknown');
    }
    if (!app.deliveryChannelEnabled || app.installSource !== 'github') {
      return this.refuse(signal, 'channel_not_enabled', app.id, app.slug);
    }

    const existing = await this.deps.prisma.pendingDelivery.findUnique({
      where: { appId_deliveryId: { appId: app.id, deliveryId: signal.deliveryId } },
      select: { id: true },
    });
    if (existing) {
      return {
        ok: true,
        slug: app.slug,
        deliveryId: signal.deliveryId,
        deduplicated: true,
        pendingCount: await this.countPending(app.id),
      };
    }

    try {
      await this.deps.prisma.pendingDelivery.create({
        data: {
          appId: app.id,
          deliveryId: signal.deliveryId,
          commitHash: signal.commitHash,
          commitMsg: signal.commitMsg ?? null,
          commitAuthor: signal.commitAuthor,
          branch: signal.branch,
          requiresMigrate: signal.requiresMigrate ?? false,
          artifactUrl: signal.artifactUrl ?? null,
          artifactSha256: signal.artifactSha256 ?? null,
        },
      });
    } catch (err) {
      // The dedupe is the database's, not a comparison in memory: two
      // concurrent redeliveries of the same push race here and the UNIQUE
      // decides (AC-pdc-04).
      if (!isUniqueViolation(err)) throw err;
      return {
        ok: true,
        slug: app.slug,
        deliveryId: signal.deliveryId,
        deduplicated: true,
        pendingCount: await this.countPending(app.id),
      };
    }

    this.deps.audit.log({
      appId: app.id,
      appSlug: app.slug,
      action: 'deploy_triggered',
      actorUserId: deliveryActor(signal.deliveryId),
      result: 'success',
      metadata: {
        actor_kind: 'webhook',
        actor_transport: 'http',
        delivery_id: signal.deliveryId,
        commit_hash: signal.commitHash,
        branch: signal.branch,
        requires_migrate: signal.requiresMigrate ?? false,
      },
    });

    return {
      ok: true,
      slug: app.slug,
      deliveryId: signal.deliveryId,
      deduplicated: false,
      pendingCount: await this.countPending(app.id),
    };
  }

  /**
   * Everything waiting for publication, oldest first — the arrival order the
   * owner reads (AC-pdc-03). A new delivery is appended; it never replaces the
   * ones already here (RULE-pdc-02).
   */
  async listPending(appId: bigint): Promise<PendingDeliveryView[]> {
    const rows = await this.deps.prisma.pendingDelivery.findMany({
      where: { appId, publishedAt: null },
      // `id` breaks the tie: three pushes can land inside the same millisecond
      // and `received_at` alone would not preserve arrival order.
      orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toView);
  }

  async countPending(appId: bigint): Promise<number> {
    return this.deps.prisma.pendingDelivery.count({
      where: { appId, publishedAt: null },
    });
  }

  /**
   * Marks the given deliveries as published. RULE-pdc-01: this is the only
   * operation that resolves a pendency, and callers must run it at the deploy
   * outcome — triggering does not consume, and failing does not consume.
   *
   * Rows are stamped, not deleted, so "what entered since the last production
   * publication" stays derivable.
   */
  async consume(input: {
    appId: bigint;
    deliveryIds: string[];
    publishedAt?: Date;
  }): Promise<number> {
    if (input.deliveryIds.length === 0) return 0;
    const { count } = await this.deps.prisma.pendingDelivery.updateMany({
      where: {
        appId: input.appId,
        deliveryId: { in: input.deliveryIds },
        publishedAt: null,
      },
      data: { publishedAt: input.publishedAt ?? new Date() },
    });
    return count;
  }

  /** When the last production publication happened, or null if there was none. */
  async lastPublishedAt(appId: bigint): Promise<Date | null> {
    const row = await this.deps.prisma.pendingDelivery.findFirst({
      where: { appId, publishedAt: { not: null } },
      orderBy: { publishedAt: 'desc' },
      select: { publishedAt: true },
    });
    return row?.publishedAt ?? null;
  }

  private async findAppForRepo(repoUrl: string, branch: string) {
    const wanted = normalizeRepoUrl(repoUrl);
    if (!wanted) return null;
    // The candidate set is the installed apps with a repository — dozens of
    // rows on a single-tenant VPS. Matching happens in memory because the same
    // repository is stored in more than one written form.
    const candidates = await this.deps.prisma.app.findMany({
      where: { gitRepoUrl: { not: null } },
      select: {
        id: true,
        slug: true,
        gitRepoUrl: true,
        gitBranch: true,
        installSource: true,
        deliveryChannelEnabled: true,
      },
    });
    return (
      candidates.find(
        (app) =>
          normalizeRepoUrl(app.gitRepoUrl ?? '') === wanted &&
          (app.gitBranch ?? 'main') === branch,
      ) ?? null
    );
  }

  private async refuse(
    signal: DeliverySignal,
    reason: DeliveryRejectionReason,
    appId: bigint | null,
    appSlug: string,
  ): Promise<DeliveryRefused> {
    const errorMessage =
      reason === 'app_not_found'
        ? `no installed app serves '${signal.repoUrl}' on branch '${signal.branch}'`
        : `delivery channel is not enabled for app '${appSlug}'`;

    // AC-pdc-02: the delivery is discarded with an auditable record, and no row
    // is born anywhere else. `logAwait` rather than `log`, so the caller can
    // prove the record was written before it answers the push.
    await this.deps.audit
      .logAwait({
        appId,
        appSlug,
        action: 'deploy_triggered',
        actorUserId: deliveryActor(signal.deliveryId),
        result: 'fail',
        errorMessage,
        metadata: {
          actor_kind: 'webhook',
          actor_transport: 'http',
          reason,
          delivery_id: signal.deliveryId,
          repo_url: signal.repoUrl,
          branch: signal.branch,
        },
      })
      .catch(() => undefined);

    return { ok: false, reason, errorMessage };
  }
}

/**
 * The same repository written three ways — `https://host/owner/repo.git`,
 * `git@host:owner/repo` and `https://token@host/owner/repo` — has to match the
 * one string the installation stored in `git_repo_url`.
 */
export function normalizeRepoUrl(raw: string): string {
  let value = raw.trim().toLowerCase();
  if (!value) return '';
  value = value.replace(/^ssh:\/\//, '');
  const scpLike = /^[^/@]+@([^:]+):(.+)$/.exec(value);
  if (scpLike) {
    value = `${scpLike[1]}/${scpLike[2]}`;
  } else {
    value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
    value = value.replace(/^[^/@]*@/, '');
  }
  // Trailing slash first: `git_repo_url` keeps whatever the owner pasted at
  // install time, and `.../repo.git/` would otherwise keep its `.git` and never
  // match the `.../repo.git` the provider sends.
  value = value.replace(/\/+$/, '');
  value = value.replace(/\.git$/, '');
  return value.replace(/\/+$/, '');
}

/**
 * `install_audit_log.actor_user_id` is VARCHAR(64) (schema.prisma), while a
 * delivery identifier is allowed up to 128 characters here and in
 * `pending_deliveries.delivery_id`. Over that width the audit write fails, and
 * on the refusal path the failure is swallowed — AC-pdc-02 would lose exactly
 * the record it demands. The label gives way, not the evidence: the full
 * identifier stays in `metadata.delivery_id`, which is a JSON column.
 */
const AUDIT_ACTOR_MAX_LENGTH = 64;

function deliveryActor(deliveryId: string): string {
  return `delivery:${deliveryId}`.slice(0, AUDIT_ACTOR_MAX_LENGTH);
}

function toView(row: {
  id: bigint;
  deliveryId: string;
  commitHash: string;
  commitMsg: string | null;
  commitAuthor: string;
  branch: string;
  requiresMigrate: boolean;
  artifactUrl: string | null;
  artifactSha256: string | null;
  receivedAt: Date;
}): PendingDeliveryView {
  return {
    id: row.id.toString(),
    deliveryId: row.deliveryId,
    commitHash: row.commitHash,
    commitMsg: row.commitMsg,
    commitAuthor: row.commitAuthor,
    branch: row.branch,
    requiresMigrate: row.requiresMigrate,
    artifactUrl: row.artifactUrl,
    artifactSha256: row.artifactSha256,
    receivedAt: row.receivedAt.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  return (err as { code?: string }).code === 'P2002'; // Prisma "Unique constraint failed".
}
