import type { PrismaClient } from '@prisma/client';

// Narrow store interface so the orchestrator can be unit-tested with an
// in-memory fake and reuse the same shape against the real Prisma client.
//
// Values here use the Prisma-facing identifiers (underscore form for enums
// that map to hyphenated DB values — `http_only_fallback`, `http_01`,
// `dns_01`). The orchestrator never sees raw DB strings.

export type AppDomainScheme = 'https' | 'http';
export type CertStatus =
  | 'pending'
  | 'issued'
  | 'failed'
  | 'http_only_fallback'
  | 'removed';
export type CertChallenge = 'http_01' | 'dns_01';

export interface AppDomainRecord {
  id: bigint;
  appId: bigint;
  hostname: string;
  scheme: AppDomainScheme;
  caddyRouteId: string | null;
  certStatus: CertStatus;
  certIssuer: string | null;
  certChallenge: CertChallenge | null;
  lastRenewAt: Date | null;
  expiresAt: Date | null;
  boundAt: Date;
  removedAt: Date | null;
  updatedAt: Date;
}

export interface CreateAppDomainInput {
  appId: bigint;
  hostname: string;
  scheme: AppDomainScheme;
  caddyRouteId: string;
}

export interface ListBySlugOptions {
  /** Include soft-removed rows (removed_at IS NOT NULL). Default false. */
  includeRemoved?: boolean;
}

export interface UpdateCertStatusPatch {
  /**
   * New cert status. Optional — `undefined` leaves the status untouched
   * (used by CertWatcher when recording a Caddy auto-renewal that doesn't
   * change status, only lastRenewAt/expiresAt). `'removed'` is excluded
   * because soft-delete is the sole owner of that transition.
   */
  certStatus?: Exclude<CertStatus, 'removed'>;
  certIssuer?: string | null;
  certChallenge?: CertChallenge | null;
  lastRenewAt?: Date | null;
  expiresAt?: Date | null;
}

export interface AppDomainStoreLike {
  createActive(input: CreateAppDomainInput): Promise<AppDomainRecord>;
  /** Active = removed_at IS NULL. Used for hostname collision check (BR-CP-08). */
  findActiveByHostname(hostname: string): Promise<AppDomainRecord | null>;
  /** Used by unbind() to locate the row to soft-remove. */
  findActiveBySlugAndHostname(
    slug: string,
    hostname: string,
  ): Promise<AppDomainRecord | null>;
  listBySlug(slug: string, opts?: ListBySlugOptions): Promise<AppDomainRecord[]>;
  /** Soft-delete: sets removed_at=now, cert_status='removed', caddy_route_id=null. */
  softRemove(id: bigint): Promise<void>;
  /**
   * Patches cert-related columns (consumed by CertJobScheduler — slice 18).
   * `certStatus='removed'` is reserved for softRemove and not accepted here.
   */
  updateCertStatus(id: bigint, patch: UpdateCertStatusPatch): Promise<void>;
}

type PrismaAppDomainModel = NonNullable<PrismaClient['appDomain']>;

export class PrismaAppDomainStore implements AppDomainStoreLike {
  private readonly model: PrismaAppDomainModel;

  constructor(prisma: PrismaClient) {
    this.model = prisma.appDomain;
  }

  async createActive(input: CreateAppDomainInput): Promise<AppDomainRecord> {
    const row = await this.model.create({
      data: {
        appId: input.appId,
        hostname: input.hostname.toLowerCase(),
        scheme: input.scheme,
        caddyRouteId: input.caddyRouteId,
      },
    });
    return toRecord(row);
  }

  async findActiveByHostname(hostname: string): Promise<AppDomainRecord | null> {
    const row = await this.model.findFirst({
      where: { hostname: hostname.toLowerCase(), removedAt: null },
    });
    return row ? toRecord(row) : null;
  }

  async findActiveBySlugAndHostname(
    slug: string,
    hostname: string,
  ): Promise<AppDomainRecord | null> {
    const row = await this.model.findFirst({
      where: {
        hostname: hostname.toLowerCase(),
        removedAt: null,
        app: { slug },
      },
    });
    return row ? toRecord(row) : null;
  }

  async listBySlug(
    slug: string,
    opts: ListBySlugOptions = {},
  ): Promise<AppDomainRecord[]> {
    const where: Record<string, unknown> = { app: { slug } };
    if (!opts.includeRemoved) where.removedAt = null;
    const rows = await this.model.findMany({
      where,
      orderBy: { boundAt: 'desc' },
    });
    return rows.map(toRecord);
  }

  async softRemove(id: bigint): Promise<void> {
    await this.model.update({
      where: { id },
      data: {
        removedAt: new Date(),
        certStatus: 'removed',
        caddyRouteId: null,
      },
    });
  }

  async updateCertStatus(id: bigint, patch: UpdateCertStatusPatch): Promise<void> {
    const data: Record<string, unknown> = {};
    if (patch.certStatus !== undefined) data.certStatus = patch.certStatus;
    if (patch.certIssuer !== undefined) data.certIssuer = patch.certIssuer;
    if (patch.certChallenge !== undefined) data.certChallenge = patch.certChallenge;
    if (patch.lastRenewAt !== undefined) data.lastRenewAt = patch.lastRenewAt;
    if (patch.expiresAt !== undefined) data.expiresAt = patch.expiresAt;
    if (Object.keys(data).length === 0) return;
    await this.model.update({ where: { id }, data });
  }
}

// Type-narrowing helper: Prisma returns enum unions that match our local
// types verbatim (since we control both via schema.prisma).
function toRecord(row: unknown): AppDomainRecord {
  return row as AppDomainRecord;
}
