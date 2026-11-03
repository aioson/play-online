import { createHash } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

// bancos-gerenciados (RULE-bgr-04, AC-bgr-08, AC-bgr-14, AC-bgr-33) — the
// write seal. After the panel reauthenticated the person (2FA code checked in
// the Play, or the password checked at aioson.com), it asks the core to open
// the seal for one target: a database, a Redis prefix, or the server view.
//
// The seal belongs to the panel session that asked — the sha256 of the
// `x-actor-user` header the core received, never anything from the body — and
// to that target only. Another session, even of another administrator, stays
// protected. It lasts 10 minutes and closes by itself; "Voltar ao protegido"
// closes it at once. Every write the core runs checks it first.

export const WRITE_GRANT_TTL_MS = 10 * 60 * 1000;

export type GrantKind = 'database' | 'redis_prefix' | 'server_view';

export interface GrantTarget {
  kind: GrantKind;
  key: string;
}

/** The owner key of a session: the `x-actor-user` header, hashed. */
export function sessionKeyOf(actor: string): string {
  return createHash('sha256').update(actor).digest('hex');
}

export interface WriteGrantsDeps {
  prisma: Pick<PrismaClient, 'workbenchWriteGrant'>;
  now?: () => Date;
  ttlMs?: number;
}

export class WriteGrants {
  private readonly now: () => Date;
  private readonly ttlMs: number;

  constructor(private readonly deps: WriteGrantsDeps) {
    this.now = deps.now ?? (() => new Date());
    this.ttlMs = deps.ttlMs ?? WRITE_GRANT_TTL_MS;
  }

  /** Opens the seal for 10 minutes, replacing any open one of the same session on the same target. */
  async grant(sessionKey: string, target: GrantTarget, actorUserId: string): Promise<{ until: Date }> {
    const now = this.now();
    await this.revoke(sessionKey, target);
    const until = new Date(now.getTime() + this.ttlMs);
    await this.deps.prisma.workbenchWriteGrant.create({
      data: { sessionHash: sessionKey, targetKind: target.kind, targetKey: target.key, actorUserId, grantedAt: now, expiresAt: until },
      select: { id: true },
    });
    return { until };
  }

  /** "Voltar ao protegido": closes the session's open seal on that target, now. */
  async revoke(sessionKey: string, target: GrantTarget): Promise<void> {
    await this.deps.prisma.workbenchWriteGrant.updateMany({
      where: { sessionHash: sessionKey, targetKind: target.kind, targetKey: target.key, revokedAt: null, expiresAt: { gt: this.now() } },
      data: { revokedAt: this.now() },
    });
  }

  /** The seal open for this session on this target, or `null` (protected). */
  async active(sessionKey: string, target: GrantTarget): Promise<{ until: Date } | null> {
    const row = await this.deps.prisma.workbenchWriteGrant.findFirst({
      where: { sessionHash: sessionKey, targetKind: target.kind, targetKey: target.key, revokedAt: null, expiresAt: { gt: this.now() } },
      orderBy: { expiresAt: 'desc' },
      select: { expiresAt: true },
    });
    return row ? { until: row.expiresAt } : null;
  }

  /** Every open seal of this session for one kind of target, by key (the tree's locks). */
  async activeByKey(sessionKey: string, kind: GrantKind): Promise<Map<string, Date>> {
    const rows = await this.deps.prisma.workbenchWriteGrant.findMany({
      where: { sessionHash: sessionKey, targetKind: kind, revokedAt: null, expiresAt: { gt: this.now() } },
      select: { targetKey: true, expiresAt: true },
    });
    const byKey = new Map<string, Date>();
    for (const row of rows) {
      const current = byKey.get(row.targetKey);
      if (!current || row.expiresAt > current) byKey.set(row.targetKey, row.expiresAt);
    }
    return byKey;
  }
}
