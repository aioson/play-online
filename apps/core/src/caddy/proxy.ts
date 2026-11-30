import {
  CaddyApiError,
  CaddyUnreachableError,
  type CaddyAdminClient,
} from './admin-client.js';
import type { HostnameLock } from './hostname-lock.js';
import type {
  AppDomainRecord,
  AppDomainStoreLike,
  ListBySlugOptions,
} from './prisma-adapter.js';
import { buildReverseProxyRoute } from './route-builder.js';
import type { AuditEvent } from '../audit/types.js';
import type { CertJobStoreLike } from '../cert-jobs/prisma-adapter.js';

// CaddyProxy orchestrates the bind/unbind/status surface that consumers
// (CLI slice 20, tRPC router slice 20, lifecycle integration slice 21) use
// to attach hostnames to installed apps.
//
// What this slice (17) ships:
//   - bind/unbind/status with per-hostname locking + Caddy admin call +
//     `app_domains` row management + audit trail.
//   - Cert lifecycle stays `pending` on successful bind. CertJobScheduler
//     (slice 18) is what promotes pending → issued / http_only_fallback /
//     failed. CertWatcher (slice 19) detects auto-renews.
//
// Error reasons are typed so callers can render localized messages without
// inspecting strings.

export interface AppLookupLike {
  /** Returns `{ id }` if the slug is known, null otherwise. */
  bySlug(slug: string): Promise<{ id: bigint; slug: string } | null>;
}

export interface AuditLoggerLike {
  /** Fire-and-forget log entry — same contract as audit/logger.ts AuditLogger. */
  log(event: AuditEvent): void;
}

export type BindReason =
  | 'app_not_found'
  | 'invalid_hostname'
  | 'hostname_taken'
  | 'caddy_unreachable';

export type UnbindReason = 'domain_not_found' | 'caddy_unreachable';

export type BindResult =
  | {
      ok: true;
      appDomainId: bigint;
      caddyRouteId: string;
      certStatus: 'pending';
    }
  | { ok: false; reason: BindReason; errorMessage: string };

export type UnbindResult =
  | { ok: true; appDomainId: bigint }
  | { ok: false; reason: UnbindReason; errorMessage: string };

export interface BindInput {
  slug: string;
  hostname: string;
  port: number;
  scheme?: 'https' | 'http';
  disableHsts?: boolean;
  actorUserId: string;
}

export interface UnbindInput {
  slug: string;
  hostname: string;
  actorUserId: string;
}

export interface CaddyProxyOptions {
  admin: CaddyAdminClient;
  store: AppDomainStoreLike;
  appLookup: AppLookupLike;
  hostnameLock: HostnameLock;
  audit: AuditLoggerLike;
  /**
   * BR-CP-05: when present, `unbind()` cancels every pending/running
   * CertJob targeting the soft-removed domain so the queue does not keep
   * retrying against a hostname that no longer has a route in Caddy.
   * Optional for back-compat with pre-Phase-2 wiring and isolated tests.
   */
  certJobStore?: CertJobStoreLike;
  /**
   * play-desktop-vps-bridge (BR-pdvb-22, RULE-pdvb-15): the platform address
   * a host already is (panel, Auth, portal), or null. A site never takes it.
   */
  reservedHost?: (hostname: string) => Promise<string | null>;
}

// FQDN regex (RFC 1035, lowercase). Mirrors the requirements doc:
//   ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$
const FQDN_REGEX = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export class CaddyProxy {
  private readonly admin: CaddyAdminClient;
  private readonly store: AppDomainStoreLike;
  private readonly appLookup: AppLookupLike;
  private readonly hostnameLock: HostnameLock;
  private readonly audit: AuditLoggerLike;
  private readonly certJobStore: CertJobStoreLike | null;
  private readonly reservedHost: ((hostname: string) => Promise<string | null>) | null;

  constructor(opts: CaddyProxyOptions) {
    this.admin = opts.admin;
    this.store = opts.store;
    this.appLookup = opts.appLookup;
    this.hostnameLock = opts.hostnameLock;
    this.audit = opts.audit;
    this.certJobStore = opts.certJobStore ?? null;
    this.reservedHost = opts.reservedHost ?? null;
  }

  async bind(input: BindInput): Promise<BindResult> {
    const hostname = input.hostname.toLowerCase();

    if (!FQDN_REGEX.test(hostname)) {
      const errorMessage = `invalid hostname: must match FQDN regex (RFC 1035, lowercase)`;
      this.audit.log({
        appId: null,
        appSlug: input.slug,
        action: 'domain_bind',
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage,
        metadata: { reason: 'invalid_hostname', hostname },
      });
      return { ok: false, reason: 'invalid_hostname', errorMessage };
    }

    const app = await this.appLookup.bySlug(input.slug);
    if (!app) {
      const errorMessage = `app not found: ${input.slug}`;
      this.audit.log({
        appId: null,
        appSlug: input.slug,
        action: 'domain_bind',
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage,
        metadata: { reason: 'app_not_found', hostname },
      });
      return { ok: false, reason: 'app_not_found', errorMessage };
    }

    return this.hostnameLock.withLock(hostname, async () => {
      // Collision check (BR-CP-08): a hostname can only be active for one
      // app at a time. Soft-removed rows don't count.
      const existing = await this.store.findActiveByHostname(hostname);
      if (existing) {
        const sameApp = existing.appId === app.id;
        const errorMessage = sameApp
          ? `hostname '${hostname}' is already bound to '${input.slug}'`
          : `hostname '${hostname}' is already bound to another app`;
        this.audit.log({
          appId: app.id,
          appSlug: input.slug,
          action: 'domain_bind',
          actorUserId: input.actorUserId,
          result: 'fail',
          errorMessage,
          metadata: {
            reason: 'hostname_taken',
            hostname,
            existing_app_domain_id: String(existing.id),
            same_app: sameApp,
          },
        });
        return { ok: false, reason: 'hostname_taken', errorMessage };
      }

      const platform = this.reservedHost ? await this.reservedHost(hostname) : null;
      if (platform) {
        const errorMessage = `hostname '${hostname}' is the address of the platform's ${platform}`;
        this.audit.log({
          appId: app.id,
          appSlug: input.slug,
          action: 'domain_bind',
          actorUserId: input.actorUserId,
          result: 'fail',
          errorMessage,
          metadata: { reason: 'hostname_taken', hostname, platform },
        });
        return { ok: false, reason: 'hostname_taken', errorMessage };
      }

      const route = buildReverseProxyRoute({
        slug: input.slug,
        hostname,
        port: input.port,
        ...(input.scheme !== undefined ? { scheme: input.scheme } : {}),
        ...(input.disableHsts !== undefined
          ? { disableHsts: input.disableHsts }
          : {}),
      });

      let caddyRouteId: string;
      try {
        const result = await this.admin.postRoute(route);
        caddyRouteId = result.routeId;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        const kind =
          err instanceof CaddyUnreachableError
            ? err.reason
            : err instanceof CaddyApiError
              ? 'api_error'
              : 'unknown';
        this.audit.log({
          appId: app.id,
          appSlug: input.slug,
          action: 'domain_bind',
          actorUserId: input.actorUserId,
          result: 'fail',
          errorMessage,
          metadata: { reason: 'caddy_unreachable', hostname, kind },
        });
        return { ok: false, reason: 'caddy_unreachable', errorMessage };
      }

      const row = await this.store.createActive({
        appId: app.id,
        hostname,
        scheme: input.scheme ?? 'https',
        caddyRouteId,
      });

      this.audit.log({
        appId: app.id,
        appSlug: input.slug,
        action: 'domain_bind',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: {
          hostname,
          caddy_route_id: caddyRouteId,
          app_domain_id: String(row.id),
          scheme: row.scheme,
        },
      });

      return {
        ok: true,
        appDomainId: row.id,
        caddyRouteId,
        certStatus: 'pending',
      };
    });
  }

  async unbind(input: UnbindInput): Promise<UnbindResult> {
    const hostname = input.hostname.toLowerCase();
    return this.hostnameLock.withLock(hostname, async () => {
      const existing = await this.store.findActiveBySlugAndHostname(
        input.slug,
        hostname,
      );
      if (!existing) {
        const errorMessage = `no active domain found for slug='${input.slug}' hostname='${hostname}'`;
        this.audit.log({
          appId: null,
          appSlug: input.slug,
          action: 'domain_unbind',
          actorUserId: input.actorUserId,
          result: 'fail',
          errorMessage,
          metadata: { reason: 'domain_not_found', hostname },
        });
        return { ok: false, reason: 'domain_not_found', errorMessage };
      }

      // Best-effort delete from Caddy. 404 is swallowed by admin-client
      // (idempotent). Other errors degrade to `partial` audit but still
      // soft-remove the row — operator can retry the route cleanup later.
      let caddyDeleteError: string | undefined;
      if (existing.caddyRouteId) {
        try {
          await this.admin.deleteRoute(existing.caddyRouteId);
        } catch (err) {
          caddyDeleteError = err instanceof Error ? err.message : String(err);
        }
      }

      await this.store.softRemove(existing.id);

      // BR-CP-05 — abandon any pending/running CertJob for this domain so
      // the queue does not retry forever against a hostname that no longer
      // has a route. Best-effort: a store throw is captured in audit but
      // does not regress the unbind outcome.
      let abandonError: string | undefined;
      let abandonedCount: number | undefined;
      if (this.certJobStore) {
        try {
          abandonedCount = await this.certJobStore.abandonByDomain(
            existing.id,
            'unbound via proxy',
            new Date(),
          );
        } catch (err) {
          abandonError = err instanceof Error ? err.message : String(err);
        }
      }

      const baseMeta: Record<string, unknown> = {
        hostname,
        app_domain_id: String(existing.id),
        caddy_route_id: existing.caddyRouteId,
      };
      if (abandonedCount !== undefined) {
        baseMeta.cert_jobs_abandoned = abandonedCount;
      }
      if (abandonError !== undefined) {
        baseMeta.cert_jobs_abandon_error = abandonError;
      }

      if (caddyDeleteError !== undefined) {
        this.audit.log({
          appId: existing.appId,
          appSlug: input.slug,
          action: 'domain_unbind',
          actorUserId: input.actorUserId,
          result: 'partial',
          errorMessage: caddyDeleteError,
          metadata: { ...baseMeta, stage: 'caddy_delete' },
        });
      } else if (abandonError !== undefined) {
        // Caddy delete OK + cert-jobs abandon failed → partial too.
        this.audit.log({
          appId: existing.appId,
          appSlug: input.slug,
          action: 'domain_unbind',
          actorUserId: input.actorUserId,
          result: 'partial',
          errorMessage: abandonError,
          metadata: { ...baseMeta, stage: 'cert_jobs_abandon' },
        });
      } else {
        this.audit.log({
          appId: existing.appId,
          appSlug: input.slug,
          action: 'domain_unbind',
          actorUserId: input.actorUserId,
          result: 'success',
          metadata: baseMeta,
        });
      }

      return { ok: true, appDomainId: existing.id };
    });
  }

  async status(
    slug: string,
    opts: ListBySlugOptions = {},
  ): Promise<AppDomainRecord[]> {
    return this.store.listBySlug(slug, opts);
  }
}
