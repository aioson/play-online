import { describe, expect, it } from 'vitest';

import { sessionKeyOf, WRITE_GRANT_TTL_MS, WriteGrants } from '../../src/sql-workbench/write-grants.js';

// bancos-gerenciados (RULE-bgr-04, AC-bgr-08) — the write seal belongs to the
// session that opened it, on that target only, for 10 minutes; "Voltar ao
// protegido" closes it at once.

interface Row {
  id: bigint;
  sessionHash: string;
  targetKind: string;
  targetKey: string;
  actorUserId: string;
  grantedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

type Where = Partial<Pick<Row, 'sessionHash' | 'targetKind' | 'targetKey'>> & { revokedAt?: null; expiresAt?: { gt: Date } };

function matches(row: Row, where: Where): boolean {
  if (where.sessionHash !== undefined && row.sessionHash !== where.sessionHash) return false;
  if (where.targetKind !== undefined && row.targetKind !== where.targetKind) return false;
  if (where.targetKey !== undefined && row.targetKey !== where.targetKey) return false;
  if (where.revokedAt === null && row.revokedAt !== null) return false;
  if (where.expiresAt && !(row.expiresAt > where.expiresAt.gt)) return false;
  return true;
}

function setup() {
  const rows: Row[] = [];
  let clock = new Date('2026-10-13T10:00:00Z');
  const prisma = {
    workbenchWriteGrant: {
      create: async ({ data }: { data: Omit<Row, 'id' | 'revokedAt'> }) => {
        const row = { id: BigInt(rows.length + 1), revokedAt: null, ...data };
        rows.push(row);
        return { id: row.id };
      },
      updateMany: async ({ where, data }: { where: Where; data: { revokedAt: Date } }) => {
        const hit = rows.filter((row) => matches(row, where));
        for (const row of hit) row.revokedAt = data.revokedAt;
        return { count: hit.length };
      },
      findFirst: async ({ where }: { where: Where }) => {
        const hit = rows.filter((row) => matches(row, where)).sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime());
        return hit[0] ? { expiresAt: hit[0].expiresAt } : null;
      },
      findMany: async ({ where }: { where: Where }) => rows.filter((row) => matches(row, where)).map((row) => ({ targetKey: row.targetKey, expiresAt: row.expiresAt })),
    },
  };
  const grants = new WriteGrants({ prisma: prisma as never, now: () => clock });
  return { grants, rows, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
}

const OWNER = sessionKeyOf('session:owner-1');
const OTHER = sessionKeyOf('session:coadmin-7');
const CRM = { kind: 'database' as const, key: 'app:crm' };

describe('the write seal (RULE-bgr-04, AC-bgr-08)', () => {
  it('opens for 10 minutes, for the session that asked, on that database only', async () => {
    const { grants, rows } = setup();
    const { until } = await grants.grant(OWNER, CRM, 'session:owner-1');
    expect(until.toISOString()).toBe('2026-10-13T10:10:00.000Z');
    expect(WRITE_GRANT_TTL_MS).toBe(600_000);
    expect(await grants.active(OWNER, CRM)).toEqual({ until });
    expect(await grants.active(OTHER, CRM)).toBeNull();
    expect(await grants.active(OWNER, { kind: 'database', key: 'app:flow-deck' })).toBeNull();
    expect(await grants.active(OWNER, { kind: 'server_view', key: 'app:crm' })).toBeNull();
    expect(rows[0]!.sessionHash).toBe(OWNER);
    expect(rows[0]!.sessionHash).not.toContain('session:');
  });

  it('closes by itself at the end of the 10 minutes', async () => {
    const { grants, advance } = setup();
    await grants.grant(OWNER, CRM, 'session:owner-1');
    advance(WRITE_GRANT_TTL_MS - 1);
    expect(await grants.active(OWNER, CRM)).not.toBeNull();
    advance(2);
    expect(await grants.active(OWNER, CRM)).toBeNull();
  });

  it('"Voltar ao protegido" closes it at once; another session is untouched', async () => {
    const { grants } = setup();
    await grants.grant(OWNER, CRM, 'session:owner-1');
    await grants.grant(OTHER, CRM, 'session:coadmin-7');
    await grants.revoke(OWNER, CRM);
    expect(await grants.active(OWNER, CRM)).toBeNull();
    expect(await grants.active(OTHER, CRM)).not.toBeNull();
  });

  it('opening again restarts the 10 minutes and keeps one open seal', async () => {
    const { grants, rows, advance } = setup();
    await grants.grant(OWNER, CRM, 'session:owner-1');
    advance(5 * 60_000);
    const { until } = await grants.grant(OWNER, CRM, 'session:owner-1');
    expect(until.toISOString()).toBe('2026-10-13T10:15:00.000Z');
    expect(rows.filter((row) => row.revokedAt === null)).toHaveLength(1);
  });

  it("lists the session's open seals by database for the tree", async () => {
    const { grants } = setup();
    await grants.grant(OWNER, CRM, 'session:owner-1');
    await grants.grant(OTHER, { kind: 'database', key: 'app:flow-deck' }, 'session:coadmin-7');
    expect([...(await grants.activeByKey(OWNER, 'database')).keys()]).toEqual(['app:crm']);
  });
});
