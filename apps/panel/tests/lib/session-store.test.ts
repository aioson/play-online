import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import {
  PrismaOwnerSessionStore,
  type OwnerSessionRecord,
  type CreateSessionInput,
} from '../../lib/session-store.js';

// Slice 28 — DB CRUD for owner_sessions via fake prisma.ownerSession.
// Mocks only the methods PrismaOwnerSessionStore actually uses: create,
// findFirst, update, updateMany, deleteMany.

interface Row extends OwnerSessionRecord {}

function makeFake() {
  const rows = new Map<bigint, Row>();
  let nextId = 1n;

  const matchesActive = (row: Row, sessionId: string, now: Date): boolean =>
    row.sessionId === sessionId &&
    row.revokedAt === null &&
    row.expiresAt.getTime() > now.getTime();

  const fakeModel = {
    create: async ({ data }: { data: CreateSessionInput }) => {
      const id = nextId++;
      const now = new Date();
      const row: Row = {
        id,
        sessionId: data.sessionId,
        ownerUserId: data.ownerUserId,
        bearerEncrypted: data.bearerEncrypted,
        bearerIv: data.bearerIv,
        bearerAuthTag: data.bearerAuthTag,
        expiresAt: data.expiresAt,
        lastSeen: null,
        revokedAt: null,
        userAgent: data.userAgent ?? null,
        ipAddress: data.ipAddress ?? null,
        createdAt: now,
        updatedAt: now,
      };
      rows.set(id, row);
      return row;
    },
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      const sessionId = where.sessionId as string | undefined;
      const expiresFilter = where.expiresAt as { gt?: Date } | undefined;
      if (!sessionId || !expiresFilter?.gt) return null;
      for (const row of rows.values()) {
        if (matchesActive(row, sessionId, expiresFilter.gt)) return row;
      }
      return null;
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: bigint };
      data: Partial<Row>;
    }) => {
      const row = rows.get(where.id);
      if (!row) throw new Error(`row ${where.id} not found`);
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Partial<Row>;
    }) => {
      let count = 0;
      const id = where.id as bigint | undefined;
      const or = where.OR as
        | Array<{ lastSeen: null | { lt: Date } }>
        | undefined;
      for (const row of rows.values()) {
        if (id !== undefined && row.id !== id) continue;
        if (or) {
          const passes = or.some((cond) => {
            if (cond.lastSeen === null) return row.lastSeen === null;
            if (cond.lastSeen?.lt) {
              return row.lastSeen !== null && row.lastSeen.getTime() < cond.lastSeen.lt.getTime();
            }
            return false;
          });
          if (!passes) continue;
        }
        Object.assign(row, data, { updatedAt: new Date() });
        count++;
      }
      return { count };
    },
    // licenca-por-workspace (AC-lpw-14) — `listActive` pede um `select`
    // explícito; o fake respeita a projeção para o teste poder provar que o
    // Bearer nem sai do banco.
    findMany: async ({
      where,
      select,
      orderBy,
    }: {
      where: { revokedAt: null; expiresAt: { gt: Date } };
      select: Record<string, boolean>;
      orderBy?: { createdAt?: 'asc' | 'desc' };
    }) => {
      const matched = [...rows.values()].filter(
        (row) =>
          row.revokedAt === null && row.expiresAt.getTime() > where.expiresAt.gt.getTime(),
      );
      if (orderBy?.createdAt === 'desc') {
        matched.sort((a, b) => Number(b.id - a.id));
      }
      return matched.map((row) =>
        Object.fromEntries(
          Object.keys(select).map((key) => [key, row[key as keyof Row]]),
        ),
      );
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      let count = 0;
      const revokedFilter = where.revokedAt as { lt?: Date } | null | undefined;
      const expiresFilter = where.expiresAt as { lt?: Date } | undefined;
      const expectsRevokedNull = revokedFilter === null;

      for (const [id, row] of rows) {
        let match = false;
        if (revokedFilter && typeof revokedFilter === 'object' && 'lt' in revokedFilter && revokedFilter.lt) {
          if (row.revokedAt !== null && row.revokedAt.getTime() < revokedFilter.lt.getTime()) match = true;
        }
        if (expectsRevokedNull && expiresFilter?.lt) {
          if (row.revokedAt === null && row.expiresAt.getTime() < expiresFilter.lt.getTime()) match = true;
        }
        if (match) {
          rows.delete(id);
          count++;
        }
      }
      return { count };
    },
  };

  return {
    prisma: { ownerSession: fakeModel } as unknown as PrismaClient,
    rows,
  };
}

const SECRET_FIELDS = {
  bearerEncrypted: 'ct',
  bearerIv: 'iv',
  bearerAuthTag: 'tag',
};

describe('PrismaOwnerSessionStore', () => {
  it('create persists a row with all required fields + optional UA/IP', async () => {
    const { prisma } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    const row = await store.create({
      sessionId: 'sess-1',
      ownerUserId: 'usr_owner',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-06-01T00:00:00Z'),
      userAgent: 'Mozilla/5.0',
      ipAddress: '192.0.2.1',
    });
    expect(row.sessionId).toBe('sess-1');
    expect(row.ownerUserId).toBe('usr_owner');
    expect(row.userAgent).toBe('Mozilla/5.0');
    expect(row.ipAddress).toBe('192.0.2.1');
    expect(row.revokedAt).toBeNull();
    expect(row.lastSeen).toBeNull();
  });

  it('findActiveBySessionId returns the row when not revoked and not expired', async () => {
    const { prisma } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    await store.create({
      sessionId: 'sess-1',
      ownerUserId: 'usr_owner',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-06-01T00:00:00Z'),
    });
    const found = await store.findActiveBySessionId('sess-1', new Date('2026-05-23T10:00:00Z'));
    expect(found?.sessionId).toBe('sess-1');
  });

  it('findActiveBySessionId returns null when expired', async () => {
    const { prisma } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    await store.create({
      sessionId: 'sess-1',
      ownerUserId: 'usr_owner',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-05-22T00:00:00Z'),
    });
    const found = await store.findActiveBySessionId('sess-1', new Date('2026-05-23T10:00:00Z'));
    expect(found).toBeNull();
  });

  it('findActiveBySessionId returns null when revoked', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    const created = await store.create({
      sessionId: 'sess-1',
      ownerUserId: 'usr_owner',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-06-01T00:00:00Z'),
    });
    await store.revoke(created.id);
    expect(rows.get(created.id)!.revokedAt).not.toBeNull();
    const found = await store.findActiveBySessionId('sess-1', new Date('2026-05-23T10:00:00Z'));
    expect(found).toBeNull();
  });

  it('touchLastSeen writes when lastSeen is null', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    const row = await store.create({
      sessionId: 'sess-1',
      ownerUserId: 'usr_owner',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-06-01T00:00:00Z'),
    });
    const wrote = await store.touchLastSeen(row.id, new Date('2026-05-23T10:00:00Z'));
    expect(wrote).toBe(true);
    expect(rows.get(row.id)!.lastSeen?.toISOString()).toBe('2026-05-23T10:00:00.000Z');
  });

  it('touchLastSeen throttles writes within the window', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    const row = await store.create({
      sessionId: 'sess-1',
      ownerUserId: 'usr_owner',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-06-01T00:00:00Z'),
    });
    await store.touchLastSeen(row.id, new Date('2026-05-23T10:00:00Z'));
    const wrote = await store.touchLastSeen(
      row.id,
      new Date('2026-05-23T10:00:30Z'), // 30s later — under default 60s throttle
    );
    expect(wrote).toBe(false);
    expect(rows.get(row.id)!.lastSeen?.toISOString()).toBe('2026-05-23T10:00:00.000Z');
  });

  it('touchLastSeen writes again after the throttle window', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    const row = await store.create({
      sessionId: 'sess-1',
      ownerUserId: 'usr_owner',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-06-01T00:00:00Z'),
    });
    await store.touchLastSeen(row.id, new Date('2026-05-23T10:00:00Z'));
    const wrote = await store.touchLastSeen(
      row.id,
      new Date('2026-05-23T10:01:30Z'), // 90s later — past 60s throttle
    );
    expect(wrote).toBe(true);
    expect(rows.get(row.id)!.lastSeen?.toISOString()).toBe('2026-05-23T10:01:30.000Z');
  });

  it('cleanup deletes revoked rows older than 90 days', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    const old = await store.create({
      sessionId: 'old',
      ownerUserId: 'usr',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-12-01T00:00:00Z'),
    });
    const recent = await store.create({
      sessionId: 'recent',
      ownerUserId: 'usr',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-12-01T00:00:00Z'),
    });

    // Backdate the revoke timestamp manually (test-only).
    rows.get(old.id)!.revokedAt = new Date('2026-01-01T00:00:00Z'); // 4+ months back
    rows.get(recent.id)!.revokedAt = new Date('2026-05-01T00:00:00Z'); // 22 days back

    const result = await store.cleanup(new Date('2026-05-23T00:00:00Z'));
    expect(result.revokedDeleted).toBe(1);
    expect(rows.has(old.id)).toBe(false);
    expect(rows.has(recent.id)).toBe(true);
  });

  it('cleanup deletes expired rows older than 30 days (revoked_at IS NULL)', async () => {
    const { prisma, rows } = makeFake();
    const store = new PrismaOwnerSessionStore(prisma);
    const old = await store.create({
      sessionId: 'old',
      ownerUserId: 'usr',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-04-01T00:00:00Z'), // 52 days past now
    });
    const recent = await store.create({
      sessionId: 'recent',
      ownerUserId: 'usr',
      ...SECRET_FIELDS,
      expiresAt: new Date('2026-05-10T00:00:00Z'), // 13 days past now
    });

    const result = await store.cleanup(new Date('2026-05-23T00:00:00Z'));
    expect(result.expiredDeleted).toBe(1);
    expect(rows.has(old.id)).toBe(false);
    expect(rows.has(recent.id)).toBe(true);
  });

  // licenca-por-workspace (AC-lpw-14) — a lista que o dono da instalação lê
  // para cortar a sessão de um co-administrador rebaixado.
  describe('listActive', () => {
    const NOW = new Date('2026-05-23T00:00:00Z');

    async function seed(store: PrismaOwnerSessionStore) {
      const live = await store.create({
        sessionId: 'sess-live',
        ownerUserId: 'usr_owner',
        ...SECRET_FIELDS,
        expiresAt: new Date('2026-06-01T00:00:00Z'),
        userAgent: 'Mozilla/5.0',
        ipAddress: '192.0.2.1',
      });
      const coadmin = await store.create({
        sessionId: 'sess-coadmin',
        ownerUserId: 'usr_admin',
        ...SECRET_FIELDS,
        expiresAt: new Date('2026-06-02T00:00:00Z'),
      });
      const expired = await store.create({
        sessionId: 'sess-expired',
        ownerUserId: 'usr_old',
        ...SECRET_FIELDS,
        expiresAt: new Date('2026-05-01T00:00:00Z'),
      });
      return { live, coadmin, expired };
    }

    it('returns only live sessions — revoked and expired are out', async () => {
      const { prisma } = makeFake();
      const store = new PrismaOwnerSessionStore(prisma);
      const { live, coadmin } = await seed(store);

      expect((await store.listActive(NOW)).map((s) => s.sessionId).sort()).toEqual([
        'sess-coadmin',
        'sess-live',
      ]);

      await store.revoke(coadmin.id);

      expect((await store.listActive(NOW)).map((s) => s.sessionId)).toEqual(['sess-live']);
      expect((await store.listActive(NOW))[0]!.id).toBe(live.id);
    });

    it('never carries a bearer field out of the store', async () => {
      const { prisma } = makeFake();
      const store = new PrismaOwnerSessionStore(prisma);
      await seed(store);

      const listed = await store.listActive(NOW);

      expect(listed.length).toBeGreaterThan(0);
      for (const session of listed) {
        for (const field of ['bearerEncrypted', 'bearerIv', 'bearerAuthTag']) {
          expect(session, field).not.toHaveProperty(field);
        }
      }
      const flat = listed.flatMap((session) => Object.values(session).map(String));
      expect(flat).not.toContain('ct');
    });

    it('carries what the panel shows: user, timestamps, agent and IP', async () => {
      const { prisma } = makeFake();
      const store = new PrismaOwnerSessionStore(prisma);
      await seed(store);

      const owner = (await store.listActive(NOW)).find((s) => s.sessionId === 'sess-live');

      expect(owner).toMatchObject({
        ownerUserId: 'usr_owner',
        userAgent: 'Mozilla/5.0',
        ipAddress: '192.0.2.1',
        lastSeen: null,
      });
      expect(owner?.createdAt).toBeInstanceOf(Date);
      expect(owner?.expiresAt).toBeInstanceOf(Date);
    });
  });
});
