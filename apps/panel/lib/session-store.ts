import type { PrismaClient } from '@prisma/client';

// Phase 3 (panel-ui-core, slice 28) — DB CRUD for owner_sessions.
//
// Architect Phase 3 round 2: no repository pattern (MEDIUM ainda não
// justifica). Just a thin store interface so tests can use an in-memory
// fake without touching Prisma. Real code wires PrismaClient directly.
//
// `last_seen` updates are throttled (BR-PUC-08): only when > 60s since
// the previous update. The throttle is enforced client-side here to
// avoid a write storm under polling pressure.

export interface OwnerSessionRecord {
  id: bigint;
  sessionId: string;
  ownerUserId: string;
  bearerEncrypted: string;
  bearerIv: string;
  bearerAuthTag: string;
  expiresAt: Date;
  lastSeen: Date | null;
  revokedAt: Date | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateSessionInput {
  sessionId: string;
  ownerUserId: string;
  bearerEncrypted: string;
  bearerIv: string;
  bearerAuthTag: string;
  expiresAt: Date;
  userAgent?: string;
  ipAddress?: string;
}

export interface CleanupResult {
  revokedDeleted: number;
  expiredDeleted: number;
}

/**
 * licenca-por-workspace (AC-lpw-14) — a sessão viva como o painel a mostra.
 * É deliberadamente um tipo à parte de `OwnerSessionRecord`: a listagem existe
 * para ser renderizada, e o Bearer cifrado não tem por que atravessar essa
 * fronteira. Sem os três campos aqui, nenhuma tela consegue vazá-los.
 */
export interface ActiveSessionSummary {
  id: bigint;
  sessionId: string;
  ownerUserId: string;
  expiresAt: Date;
  lastSeen: Date | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

export interface OwnerSessionStoreLike {
  create(input: CreateSessionInput): Promise<OwnerSessionRecord>;
  /** Active = revoked_at IS NULL AND expires_at > now. */
  findActiveBySessionId(sessionId: string, now: Date): Promise<OwnerSessionRecord | null>;
  /**
   * licenca-por-workspace (AC-lpw-14) — todas as sessões vivas, mais recente
   * primeiro, sem nenhum campo de Bearer. É a lista que o dono da instalação
   * enxerga para cortar o acesso de um co-administrador rebaixado antes de a
   * sessão vencer sozinha.
   */
  listActive(now: Date): Promise<ActiveSessionSummary[]>;
  /** Soft-delete via revoked_at (BR-PUC-06). */
  revoke(id: bigint): Promise<void>;
  /**
   * Throttled last_seen update (BR-PUC-08). Returns true when it actually
   * wrote, false when throttled. Throttle window = 60s by default.
   */
  touchLastSeen(id: bigint, now: Date, throttleMs?: number): Promise<boolean>;
  /**
   * Retention cleanup (BR-PUC-08):
   *   - delete WHERE revoked_at < now - 90d
   *   - delete WHERE expires_at < now - 30d
   * Returns counts for observability.
   */
  cleanup(now: Date): Promise<CleanupResult>;
}

const LAST_SEEN_THROTTLE_MS = 60_000; // 60s
const REVOKED_RETENTION_MS = 90 * 24 * 60 * 60 * 1_000; // 90 days
const EXPIRED_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000; // 30 days

type PrismaOwnerSessionModel = NonNullable<PrismaClient['ownerSession']>;

export class PrismaOwnerSessionStore implements OwnerSessionStoreLike {
  private readonly model: PrismaOwnerSessionModel;

  constructor(prisma: PrismaClient) {
    this.model = prisma.ownerSession;
  }

  async create(input: CreateSessionInput): Promise<OwnerSessionRecord> {
    const row = await this.model.create({
      data: {
        sessionId: input.sessionId,
        ownerUserId: input.ownerUserId,
        bearerEncrypted: input.bearerEncrypted,
        bearerIv: input.bearerIv,
        bearerAuthTag: input.bearerAuthTag,
        expiresAt: input.expiresAt,
        ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {}),
        ...(input.ipAddress !== undefined ? { ipAddress: input.ipAddress } : {}),
      },
    });
    return toRecord(row);
  }

  async findActiveBySessionId(
    sessionId: string,
    now: Date,
  ): Promise<OwnerSessionRecord | null> {
    const row = await this.model.findFirst({
      where: {
        sessionId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
    });
    return row ? toRecord(row) : null;
  }

  async listActive(now: Date): Promise<ActiveSessionSummary[]> {
    // `select` explícito, não `omit`: o que a query não pede não pode vazar
    // por descuido de quem consumir a lista depois.
    const rows = await this.model.findMany({
      where: { revokedAt: null, expiresAt: { gt: now } },
      select: {
        id: true,
        sessionId: true,
        ownerUserId: true,
        expiresAt: true,
        lastSeen: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows as ActiveSessionSummary[];
  }

  async revoke(id: bigint): Promise<void> {
    await this.model.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }

  async touchLastSeen(
    id: bigint,
    now: Date,
    throttleMs: number = LAST_SEEN_THROTTLE_MS,
  ): Promise<boolean> {
    // updateMany WHERE last_seen IS NULL OR last_seen < now - throttle
    // → write happens only if throttle window has elapsed.
    const cutoff = new Date(now.getTime() - throttleMs);
    const result = await this.model.updateMany({
      where: {
        id,
        OR: [{ lastSeen: null }, { lastSeen: { lt: cutoff } }],
      },
      data: { lastSeen: now },
    });
    return result.count > 0;
  }

  async cleanup(now: Date): Promise<CleanupResult> {
    const revokedCutoff = new Date(now.getTime() - REVOKED_RETENTION_MS);
    const expiredCutoff = new Date(now.getTime() - EXPIRED_RETENTION_MS);

    const revoked = await this.model.deleteMany({
      where: { revokedAt: { lt: revokedCutoff } },
    });
    const expired = await this.model.deleteMany({
      where: { revokedAt: null, expiresAt: { lt: expiredCutoff } },
    });

    return {
      revokedDeleted: revoked.count,
      expiredDeleted: expired.count,
    };
  }
}

function toRecord(row: unknown): OwnerSessionRecord {
  return row as OwnerSessionRecord;
}

export { LAST_SEEN_THROTTLE_MS, REVOKED_RETENTION_MS, EXPIRED_RETENTION_MS };
