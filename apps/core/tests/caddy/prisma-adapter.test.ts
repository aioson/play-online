import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import {
  PrismaAppDomainStore,
  type AppDomainRecord,
  type CreateAppDomainInput,
} from '../../src/caddy/prisma-adapter.js';

// In-memory fake of `prisma.appDomain` that the store hits. We only mock the
// methods the adapter actually uses: create, findFirst, findMany, update.
//
// To find rows joined by `app.slug`, we keep a parallel map `appSlugById`
// fed by the test, then evaluate `where.app.slug` against it.

interface FakeRow {
  id: bigint;
  appId: bigint;
  hostname: string;
  scheme: 'https' | 'http';
  caddyRouteId: string | null;
  certStatus:
    | 'pending'
    | 'issued'
    | 'failed'
    | 'http_only_fallback'
    | 'removed';
  certIssuer: string | null;
  certChallenge: 'http_01' | 'dns_01' | null;
  lastRenewAt: Date | null;
  expiresAt: Date | null;
  boundAt: Date;
  removedAt: Date | null;
  updatedAt: Date;
}

function makeFake(appSlugById: Map<bigint, string>) {
  const rows = new Map<bigint, FakeRow>();
  let nextId = 1n;

  const matches = (row: FakeRow, where: Record<string, unknown>): boolean => {
    if (where.removedAt === null && row.removedAt !== null) return false;
    if (
      typeof where.hostname === 'string' &&
      row.hostname !== where.hostname
    ) {
      return false;
    }
    const app = where.app as { slug?: string } | undefined;
    if (app?.slug !== undefined && appSlugById.get(row.appId) !== app.slug) {
      return false;
    }
    return true;
  };

  const fakeModel = {
    create: async ({ data }: { data: CreateAppDomainInput }) => {
      const id = nextId++;
      const now = new Date();
      const row: FakeRow = {
        id,
        appId: data.appId,
        hostname: data.hostname,
        scheme: data.scheme,
        caddyRouteId: data.caddyRouteId,
        certStatus: 'pending',
        certIssuer: null,
        certChallenge: null,
        lastRenewAt: null,
        expiresAt: null,
        boundAt: now,
        removedAt: null,
        updatedAt: now,
      };
      rows.set(id, row);
      return row;
    },
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      for (const row of rows.values()) {
        if (matches(row, where)) return row;
      }
      return null;
    },
    findMany: async ({
      where,
      orderBy: _orderBy,
    }: {
      where: Record<string, unknown>;
      orderBy?: unknown;
    }) => {
      const out: FakeRow[] = [];
      for (const row of rows.values()) {
        if (matches(row, where)) out.push(row);
      }
      // Mirror Prisma's `boundAt desc` ordering.
      return out.sort((a, b) => b.boundAt.getTime() - a.boundAt.getTime());
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: bigint };
      data: Partial<FakeRow>;
    }) => {
      const row = rows.get(where.id);
      if (!row) throw new Error(`row not found: ${where.id}`);
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    },
  };

  return {
    prisma: { appDomain: fakeModel } as unknown as PrismaClient,
    rows,
  };
}

describe('PrismaAppDomainStore', () => {
  it('createActive inserts a row with lowercased hostname and defaults', async () => {
    const slugById = new Map<bigint, string>([[10n, 'demo']]);
    const { prisma, rows } = makeFake(slugById);
    const store = new PrismaAppDomainStore(prisma);

    const created = await store.createActive({
      appId: 10n,
      hostname: 'Demo.Example.COM',
      scheme: 'https',
      caddyRouteId: 'play-online-demo-abc123',
    });

    expect(created.hostname).toBe('demo.example.com');
    expect(created.scheme).toBe('https');
    expect(created.caddyRouteId).toBe('play-online-demo-abc123');
    expect(created.removedAt).toBeNull();
    expect(rows.size).toBe(1);
  });

  it('findActiveByHostname filters out soft-removed rows', async () => {
    const slugById = new Map<bigint, string>([[10n, 'demo']]);
    const { prisma } = makeFake(slugById);
    const store = new PrismaAppDomainStore(prisma);
    const created = await store.createActive({
      appId: 10n,
      hostname: 'demo.example.com',
      scheme: 'https',
      caddyRouteId: 'rt-1',
    });

    expect(
      (await store.findActiveByHostname('Demo.Example.com'))?.id,
    ).toBe(created.id);

    await store.softRemove(created.id);
    expect(await store.findActiveByHostname('demo.example.com')).toBeNull();
  });

  it('findActiveBySlugAndHostname joins app.slug', async () => {
    const slugById = new Map<bigint, string>([
      [10n, 'demo'],
      [20n, 'other'],
    ]);
    const { prisma } = makeFake(slugById);
    const store = new PrismaAppDomainStore(prisma);

    await store.createActive({
      appId: 10n,
      hostname: 'demo.example.com',
      scheme: 'https',
      caddyRouteId: 'rt-1',
    });
    await store.createActive({
      appId: 20n,
      hostname: 'other.example.com',
      scheme: 'https',
      caddyRouteId: 'rt-2',
    });

    const hit = await store.findActiveBySlugAndHostname(
      'demo',
      'Demo.Example.com',
    );
    expect(hit?.appId).toBe(10n);

    const miss = await store.findActiveBySlugAndHostname(
      'demo',
      'other.example.com',
    );
    expect(miss).toBeNull();
  });

  it('listBySlug returns only active by default; includeRemoved opens history', async () => {
    const slugById = new Map<bigint, string>([[10n, 'demo']]);
    const { prisma } = makeFake(slugById);
    const store = new PrismaAppDomainStore(prisma);

    const a = await store.createActive({
      appId: 10n,
      hostname: 'a.example.com',
      scheme: 'https',
      caddyRouteId: 'rt-a',
    });
    const b = await store.createActive({
      appId: 10n,
      hostname: 'b.example.com',
      scheme: 'https',
      caddyRouteId: 'rt-b',
    });

    await store.softRemove(a.id);

    const active = await store.listBySlug('demo');
    expect(active.map((r) => r.id)).toEqual([b.id]);

    const all = await store.listBySlug('demo', { includeRemoved: true });
    expect(all.map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('softRemove sets removedAt + certStatus=removed + clears caddyRouteId', async () => {
    const slugById = new Map<bigint, string>([[10n, 'demo']]);
    const { prisma, rows } = makeFake(slugById);
    const store = new PrismaAppDomainStore(prisma);
    const created = await store.createActive({
      appId: 10n,
      hostname: 'demo.example.com',
      scheme: 'https',
      caddyRouteId: 'rt-1',
    });

    await store.softRemove(created.id);
    const after = rows.get(created.id) as AppDomainRecord;
    expect(after.removedAt).not.toBeNull();
    expect(after.certStatus).toBe('removed');
    expect(after.caddyRouteId).toBeNull();
  });
});
