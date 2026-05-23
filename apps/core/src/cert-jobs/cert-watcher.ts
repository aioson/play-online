import type { AuditEvent } from '../audit/types.js';
import type {
  CaddyAdminClient,
  CaddyCertificate,
} from '../caddy/admin-client.js';
import type { AppDomainStoreLike } from '../caddy/prisma-adapter.js';
import type { SchedulerLike } from './scheduler.js';

/**
 * Source of live cert metadata. Defaults to `admin.listCertificates()`
 * but that endpoint returns config-shape (not live state) — services.ts
 * swaps in a filesystem-backed reader when CADDY_STATE_DIR is set.
 * See docs/installation.md § Cert detection (C-02, slice 26).
 */
export type CertLister = () => Promise<CaddyCertificate[]>;

// CertWatcher — Caddy auto-renew detector (BR-CP-04 / D2-3).
//
// Caddy handles cert renewal itself (≤ 30 days before notAfter). Play Online
// polls `admin.listCertificates()` every 6h and reconciles the live cert
// metadata into `app_domains.{lastRenewAt, expiresAt, certIssuer}` so the
// panel can render expiry alerts + an `audit.cert_renewed` row marks the
// transition.
//
// Polling 6h (D2-3 deferred decision): Caddy events API is still maturing in
// v2.7 and webhook delivery would require UDS/long-poll + restart-safe state.
// 6h cadence is acceptable because expiry alerts run D-30 (~720h margin).
// Operators can poke the queue with `runNow()` if they know a renewal
// happened (e.g. they bumped the cert manually).
//
// Detection heuristic per cert/subject:
//   - lookup `findActiveByHostname(subject)` — soft-removed rows are ignored.
//   - if missing → skip silently (Caddy may serve external configs not owned by us)
//   - if `row.expiresAt === null` or `cert.notAfter > row.expiresAt` → record
//     renewal: patch lastRenewAt + expiresAt + optionally certIssuer; audit.
//
// The watcher never mutates `cert_status` — issuance flips that, not renewal.

const SIX_HOURS_MS = 6 * 60 * 60 * 1_000;

const NODE_SCHEDULER: SchedulerLike = {
  setTimeout: (handler, ms) => ({ ref: setTimeout(handler, ms) }),
  setInterval: (handler, ms) => ({ ref: setInterval(handler, ms) }),
  clearTimeout: ({ ref }) => clearTimeout(ref as NodeJS.Timeout),
  clearInterval: ({ ref }) => clearInterval(ref as NodeJS.Timeout),
};

export interface CertWatcherAuditSink {
  log(event: AuditEvent): void;
}

export interface CertWatcherOptions {
  admin: CaddyAdminClient;
  appDomainStore: AppDomainStoreLike;
  audit: CertWatcherAuditSink;
  /** Polling cadence in ms. Default 6h (BR-CP-04 / D2-3). */
  intervalMs?: number;
  now?: () => Date;
  scheduler?: SchedulerLike;
  /**
   * Resolve `appSlug` from `appId` for audit rows. When null is returned the
   * watcher falls back to the cert subject as the slug — same posture as
   * CertJobScheduler.
   */
  slugForApp?: (appId: bigint | null) => Promise<string | null>;
  /**
   * Override the cert source. Default: `admin.listCertificates()`. Production
   * (services.ts) injects a filesystem reader when CADDY_STATE_DIR is set,
   * because the admin endpoint returns config-shape, not live state.
   */
  certLister?: CertLister;
  onTick?: (info: TickInfo) => void;
  onError?: (err: unknown) => void;
}

export interface TickInfo {
  certsSeen: number;
  rowsUpdated: number;
}

export class CertWatcher {
  private readonly store: AppDomainStoreLike;
  private readonly audit: CertWatcherAuditSink;
  private readonly intervalMs: number;
  private readonly now: () => Date;
  private readonly scheduler: SchedulerLike;
  private readonly slugForApp: (appId: bigint | null) => Promise<string | null>;
  private readonly certLister: CertLister;
  private readonly onTick?: (info: TickInfo) => void;
  private readonly onError?: (err: unknown) => void;

  private startupTimer: { ref: unknown } | null = null;
  private intervalTimer: { ref: unknown } | null = null;

  constructor(opts: CertWatcherOptions) {
    this.store = opts.appDomainStore;
    this.audit = opts.audit;
    this.intervalMs = opts.intervalMs ?? SIX_HOURS_MS;
    this.now = opts.now ?? (() => new Date());
    this.scheduler = opts.scheduler ?? NODE_SCHEDULER;
    this.slugForApp = opts.slugForApp ?? (async () => null);
    this.certLister = opts.certLister ?? (() => opts.admin.listCertificates());
    if (opts.onTick) this.onTick = opts.onTick;
    if (opts.onError) this.onError = opts.onError;
  }

  start(): void {
    if (this.startupTimer || this.intervalTimer) {
      throw new Error('CertWatcher already started — call stop() first');
    }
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

  async runNow(): Promise<TickInfo> {
    return this.fire();
  }

  private async fire(): Promise<TickInfo> {
    let info: TickInfo = { certsSeen: 0, rowsUpdated: 0 };
    try {
      let certs: CaddyCertificate[];
      try {
        certs = await this.certLister();
      } catch (err) {
        try {
          this.onError?.(err);
        } catch {
          /* swallowed */
        }
        return info;
      }

      info = { ...info, certsSeen: certs.length };

      for (const cert of certs) {
        for (const subject of cert.subjects) {
          const updated = await this.reconcileSubject(cert, subject);
          if (updated) info = { ...info, rowsUpdated: info.rowsUpdated + 1 };
        }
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

  private async reconcileSubject(
    cert: CaddyCertificate,
    subject: string,
  ): Promise<boolean> {
    const row = await this.store.findActiveByHostname(subject);
    if (!row) return false;

    const previousExpiresAt = row.expiresAt;
    const isNew =
      previousExpiresAt === null ||
      cert.notAfter.getTime() > previousExpiresAt.getTime();
    if (!isNew) return false;

    const at = this.now();
    const patch: Parameters<AppDomainStoreLike['updateCertStatus']>[1] = {
      lastRenewAt: at,
      expiresAt: cert.notAfter,
    };
    if (cert.issuer !== undefined) patch.certIssuer = cert.issuer;

    await this.store.updateCertStatus(row.id, patch);

    const slug = await this.safeSlug(row.appId);
    this.audit.log({
      appId: row.appId,
      appSlug: slug ?? row.hostname,
      action: 'cert_renewed',
      actorUserId: 'system',
      result: 'success',
      metadata: {
        app_domain_id: String(row.id),
        hostname: row.hostname,
        subject,
        previous_expires_at:
          previousExpiresAt !== null ? previousExpiresAt.toISOString() : null,
        new_expires_at: cert.notAfter.toISOString(),
        ...(cert.issuer !== undefined ? { cert_issuer: cert.issuer } : {}),
      },
    });

    return true;
  }

  private async safeSlug(appId: bigint | null): Promise<string | null> {
    try {
      return await this.slugForApp(appId);
    } catch {
      return null;
    }
  }
}
