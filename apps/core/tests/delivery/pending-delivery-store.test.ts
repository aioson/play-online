import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import type { AuditLogger } from '../../src/audit/index.js';
import {
  PendingDeliveryStore,
  normalizeRepoUrl,
  type DeliverySignal,
} from '../../src/delivery/pending-delivery-store.js';

// project-deploy-channel Phase 1 (CAP-pdc-push-signal) — AC-pdc-02, AC-pdc-03,
// AC-pdc-04, RULE-pdc-01, RULE-pdc-02, RULE-pdc-11.
//
// The double below is a table, not a canned answer: it holds rows, enforces the
// UNIQUE (app_id, delivery_id) the migration declares, filters on
// `published_at IS NULL` and honours the ordering the store asks for. Stubbing
// `findMany` with a fixed array would make "three deliveries accumulate in
// arrival order" a property of the stub instead of a property of the store.

const here = dirname(fileURLToPath(import.meta.url));
const migrationsRoot = join(here, '../../prisma/migrations');

type InstallSource = 'marketplace' | 'github';

interface AppRow {
  id: bigint;
  slug: string;
  gitRepoUrl: string | null;
  gitBranch: string | null;
  installSource: InstallSource;
  deliveryChannelEnabled: boolean;
}

interface DeliveryRow {
  id: bigint;
  appId: bigint;
  deliveryId: string;
  commitHash: string;
  commitMsg: string | null;
  commitAuthor: string;
  branch: string;
  requiresMigrate: boolean;
  artifactUrl: string | null;
  artifactSha256: string | null;
  receivedAt: Date;
  publishedAt: Date | null;
}

interface Harness {
  store: PendingDeliveryStore;
  rows: DeliveryRow[];
  audit: { log: ReturnType<typeof vi.fn>; logAwait: ReturnType<typeof vi.fn> };
  /** Simulates the race window in which two redeliveries both miss the read. */
  setBlindFindUnique: (blind: boolean) => void;
  /** Milliseconds every insert advances `received_at`. Zero pins the clock. */
  setClockStepMs: (stepMs: number) => void;
}

const CHANNEL_APP: AppRow = {
  id: 7n,
  slug: 'demo-app',
  gitRepoUrl: 'https://github.com/aioson/demo-app.git',
  gitBranch: 'main',
  installSource: 'github',
  deliveryChannelEnabled: true,
};

const SILENT_APP: AppRow = {
  id: 8n,
  slug: 'silent-app',
  gitRepoUrl: 'https://github.com/aioson/silent-app.git',
  gitBranch: 'main',
  installSource: 'github',
  deliveryChannelEnabled: false,
};

function makeHarness(apps: AppRow[] = [CHANNEL_APP, SILENT_APP]): Harness {
  const rows: DeliveryRow[] = [];
  let nextId = 1n;
  let blindFindUnique = false;
  let clockStepMs = 1_000;
  let clock = new Date('2026-09-03T10:00:00.000Z').getTime();

  const audit = { log: vi.fn(), logAwait: vi.fn().mockResolvedValue(undefined) };

  const pendingDelivery = {
    findUnique: vi.fn(
      async ({ where }: { where: { appId_deliveryId: { appId: bigint; deliveryId: string } } }) => {
        if (blindFindUnique) return null;
        const key = where.appId_deliveryId;
        const found = rows.find(
          (row) => row.appId === key.appId && row.deliveryId === key.deliveryId,
        );
        return found ? { id: found.id } : null;
      },
    ),
    create: vi.fn(
      async ({ data }: { data: Omit<DeliveryRow, 'id' | 'receivedAt' | 'publishedAt'> }) => {
        const clash = rows.some(
          (row) => row.appId === data.appId && row.deliveryId === data.deliveryId,
        );
        if (clash) {
          throw Object.assign(
            new Error('Unique constraint failed on the fields: (`app_id`,`delivery_id`)'),
            { code: 'P2002' },
          );
        }
        const row: DeliveryRow = { ...data, id: nextId++, receivedAt: new Date(clock), publishedAt: null };
        clock += clockStepMs;
        rows.push(row);
        return row;
      },
    ),
    findMany: vi.fn(async ({ where }: { where: { appId: bigint; publishedAt: null } }) =>
      rows
        .filter((row) => row.appId === where.appId && row.publishedAt === null)
        // The order the store asks for: received_at, then id as the tiebreak.
        .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime() || Number(a.id - b.id)),
    ),
    count: vi.fn(async ({ where }: { where: { appId: bigint; publishedAt: null } }) =>
      rows.filter((row) => row.appId === where.appId && row.publishedAt === null).length,
    ),
    updateMany: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { appId: bigint; deliveryId: { in: string[] }; publishedAt: null };
        data: { publishedAt: Date };
      }) => {
        const targets = rows.filter(
          (row) =>
            row.appId === where.appId &&
            where.deliveryId.in.includes(row.deliveryId) &&
            row.publishedAt === null,
        );
        for (const row of targets) row.publishedAt = data.publishedAt;
        return { count: targets.length };
      },
    ),
    findFirst: vi.fn(async ({ where }: { where: { appId: bigint } }) => {
      const published = rows
        .filter((row) => row.appId === where.appId && row.publishedAt !== null)
        .sort((a, b) => (b.publishedAt as Date).getTime() - (a.publishedAt as Date).getTime());
      return published[0] ? { publishedAt: published[0].publishedAt } : null;
    }),
  };

  const prisma = {
    app: { findMany: vi.fn(async () => apps.filter((app) => app.gitRepoUrl !== null)) },
    pendingDelivery,
  };

  return {
    store: new PendingDeliveryStore({
      prisma: prisma as never,
      audit: audit as unknown as AuditLogger,
    }),
    rows,
    audit,
    setBlindFindUnique: (blind: boolean) => {
      blindFindUnique = blind;
    },
    setClockStepMs: (stepMs: number) => {
      clockStepMs = stepMs;
    },
  };
}

function signal(overrides: Partial<DeliverySignal> = {}): DeliverySignal {
  return {
    deliveryId: 'gh-delivery-1',
    repoUrl: 'https://github.com/aioson/demo-app.git',
    branch: 'main',
    commitHash: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
    commitMsg: 'feat: primeira entrega',
    commitAuthor: 'dev@example.com',
    requiresMigrate: false,
    ...overrides,
  };
}

describe('PendingDeliveryStore — accumulated pendency (CAP-pdc-push-signal)', () => {
  it('AC-pdc-03: three pushes without an intermediate publication list all three, in arrival order', async () => {
    const h = makeHarness();

    for (const [index, deliveryId] of ['gh-1', 'gh-2', 'gh-3'].entries()) {
      const recorded = await h.store.record(
        signal({ deliveryId, commitHash: `commit-${index + 1}`, commitMsg: `entrega ${index + 1}` }),
      );
      expect(recorded).toMatchObject({ ok: true, deduplicated: false, pendingCount: index + 1 });
    }

    const pending = await h.store.listPending(CHANNEL_APP.id);

    // RULE-pdc-02: the third push did not replace the first two.
    expect(pending).toHaveLength(3);
    expect(pending.map((item) => item.deliveryId)).toEqual(['gh-1', 'gh-2', 'gh-3']);
    expect(pending.map((item) => item.commitHash)).toEqual(['commit-1', 'commit-2', 'commit-3']);
    expect(await h.store.countPending(CHANNEL_APP.id)).toBe(3);
  });

  it('AC-pdc-03: arrivals inside the same millisecond still come back in arrival order', async () => {
    const h = makeHarness();
    h.setClockStepMs(0);

    await h.store.record(signal({ deliveryId: 'gh-1' }));
    await h.store.record(signal({ deliveryId: 'gh-2' }));
    await h.store.record(signal({ deliveryId: 'gh-3' }));

    const pending = await h.store.listPending(CHANNEL_APP.id);
    expect(pending.map((item) => item.deliveryId)).toEqual(['gh-1', 'gh-2', 'gh-3']);
  });

  it('AC-pdc-03: every delivery carries the author, the message and the migrate requirement', async () => {
    const h = makeHarness();

    await h.store.record(
      signal({ deliveryId: 'gh-1', commitAuthor: 'ana@example.com', requiresMigrate: true }),
    );

    const [item] = await h.store.listPending(CHANNEL_APP.id);
    expect(item).toMatchObject({
      commitAuthor: 'ana@example.com',
      commitMsg: 'feat: primeira entrega',
      // RULE-pdc-03: declared by the dev with the push, never inferred.
      requiresMigrate: true,
      branch: 'main',
    });
    expect(item.receivedAt).toBe(new Date('2026-09-03T10:00:00.000Z').toISOString());
  });
});

describe('PendingDeliveryStore — deduplication (AC-pdc-04)', () => {
  it('a redelivery of the same deliveryId does not duplicate the pendency', async () => {
    const h = makeHarness();

    const first = await h.store.record(signal({ deliveryId: 'gh-1' }));
    const repeat = await h.store.record(signal({ deliveryId: 'gh-1' }));

    expect(first).toMatchObject({ ok: true, deduplicated: false, pendingCount: 1 });
    expect(repeat).toMatchObject({ ok: true, deduplicated: true, pendingCount: 1 });
    expect(h.rows).toHaveLength(1);
    expect(await h.store.listPending(CHANNEL_APP.id)).toHaveLength(1);
  });

  it('the dedupe is the database UNIQUE, not a comparison in memory', async () => {
    const h = makeHarness();
    await h.store.record(signal({ deliveryId: 'gh-1' }));

    // Two concurrent redeliveries of the same push both read before either
    // writes: the UNIQUE decides, and the store answers ok instead of throwing.
    h.setBlindFindUnique(true);
    const racing = await h.store.record(signal({ deliveryId: 'gh-1' }));

    expect(racing).toMatchObject({ ok: true, deduplicated: true, pendingCount: 1 });
    expect(h.rows).toHaveLength(1);
  });

  it('the UNIQUE mirrors the one webhook_events already uses', () => {
    const pendingDeliveries = readFileSync(
      join(migrationsRoot, '0018_pending_delivery/migration.sql'),
      'utf8',
    );
    const webhookEvents = readFileSync(
      join(migrationsRoot, '0012_dokploy_webhook_deploy_queue/migration.sql'),
      'utf8',
    );

    expect(webhookEvents).toMatch(
      /CREATE UNIQUE INDEX .*ON `webhook_events`\(`webhook_endpoint_id`, `delivery_id`\)/,
    );
    expect(pendingDeliveries).toMatch(
      /CREATE UNIQUE INDEX .*ON `pending_deliveries`\(`app_id`, `delivery_id`\)/,
    );
  });
});

describe('PendingDeliveryStore — refusal (AC-pdc-02, RULE-pdc-11)', () => {
  it('a push for an app whose owner never enabled the channel writes no row', async () => {
    const h = makeHarness();

    const refused = await h.store.record(
      signal({ deliveryId: 'gh-1', repoUrl: 'https://github.com/aioson/silent-app.git' }),
    );

    expect(refused).toMatchObject({ ok: false, reason: 'channel_not_enabled' });
    expect(refused).not.toHaveProperty('pendingCount');
    // Nothing is born: no pendency, and the store never registers an App.
    expect(h.rows).toHaveLength(0);
    expect(await h.store.countPending(SILENT_APP.id)).toBe(0);
  });

  it('a push for a repository no installed app serves writes no row', async () => {
    const h = makeHarness();

    const refused = await h.store.record(
      signal({ deliveryId: 'gh-1', repoUrl: 'https://github.com/stranger/unknown.git' }),
    );

    expect(refused).toMatchObject({ ok: false, reason: 'app_not_found' });
    expect(h.rows).toHaveLength(0);
  });

  it('a push on a branch the installation does not track writes no row', async () => {
    const h = makeHarness();

    const refused = await h.store.record(signal({ deliveryId: 'gh-1', branch: 'feature/x' }));

    expect(refused).toMatchObject({ ok: false, reason: 'app_not_found' });
    expect(h.rows).toHaveLength(0);
  });

  it('the discarded delivery leaves an auditable record before the push is answered', async () => {
    const h = makeHarness();

    await h.store.record(
      signal({ deliveryId: 'gh-1', repoUrl: 'https://github.com/aioson/silent-app.git' }),
    );

    // `logAwait`, not `log`: the record is written before the answer, so the
    // discard is provable and not merely fire-and-forget.
    expect(h.audit.logAwait).toHaveBeenCalledTimes(1);
    expect(h.audit.logAwait.mock.calls[0][0]).toMatchObject({
      appId: SILENT_APP.id,
      appSlug: SILENT_APP.slug,
      action: 'deploy_triggered',
      result: 'fail',
      metadata: { reason: 'channel_not_enabled', delivery_id: 'gh-1' },
    });
  });
});

describe('PendingDeliveryStore — the audit record fits the column it is written to', () => {
  it('AC-pdc-02: an actor built from the longest accepted deliveryId still fits actor_user_id', async () => {
    // `install_audit_log.actor_user_id` is VARCHAR(64) while a delivery id is
    // accepted up to 128 (`deliverySignalInput`, `pending_deliveries.delivery_id`).
    // Over the column width the write throws, and on the refusal path the throw
    // is swallowed — AC-pdc-02 would silently lose the record it requires.
    const init = readFileSync(join(migrationsRoot, '0001_init/migration.sql'), 'utf8');
    expect(init).toMatch(/`actor_user_id` VARCHAR\(64\) NOT NULL/);

    const h = makeHarness();
    const deliveryId = 'd'.repeat(128);

    await h.store.record(signal({ deliveryId }));
    await h.store.record(
      signal({ deliveryId, repoUrl: 'https://github.com/aioson/silent-app.git' }),
    );

    const recorded = h.audit.log.mock.calls[0][0];
    const discarded = h.audit.logAwait.mock.calls[0][0];
    expect(recorded.actorUserId.length).toBeLessThanOrEqual(64);
    expect(discarded.actorUserId.length).toBeLessThanOrEqual(64);

    // The label gives way, not the evidence: the full id stays in the JSON
    // metadata on both paths.
    expect(recorded.metadata.delivery_id).toBe(deliveryId);
    expect(discarded.metadata.delivery_id).toBe(deliveryId);
  });
});

describe('PendingDeliveryStore — consumption at the outcome only (RULE-pdc-01)', () => {
  it('recording, listing and counting never resolve a pendency', async () => {
    const h = makeHarness();

    await h.store.record(signal({ deliveryId: 'gh-1' }));
    await h.store.record(signal({ deliveryId: 'gh-2' }));
    await h.store.listPending(CHANNEL_APP.id);
    await h.store.countPending(CHANNEL_APP.id);

    expect(h.rows.every((row) => row.publishedAt === null)).toBe(true);
    expect(await h.store.lastPublishedAt(CHANNEL_APP.id)).toBeNull();
  });

  it('consume stamps the published deliveries instead of deleting them', async () => {
    const h = makeHarness();
    await h.store.record(signal({ deliveryId: 'gh-1' }));
    await h.store.record(signal({ deliveryId: 'gh-2' }));

    const publishedAt = new Date('2026-09-03T12:00:00.000Z');
    const consumed = await h.store.consume({
      appId: CHANNEL_APP.id,
      deliveryIds: ['gh-1', 'gh-2'],
      publishedAt,
    });

    expect(consumed).toBe(2);
    expect(h.rows).toHaveLength(2);
    expect(await h.store.listPending(CHANNEL_APP.id)).toHaveLength(0);
    expect(await h.store.lastPublishedAt(CHANNEL_APP.id)).toEqual(publishedAt);
  });

  it('consuming again is a no-op, and a delivery that arrived after stays pending', async () => {
    const h = makeHarness();
    await h.store.record(signal({ deliveryId: 'gh-1' }));
    await h.store.consume({ appId: CHANNEL_APP.id, deliveryIds: ['gh-1'] });

    await h.store.record(signal({ deliveryId: 'gh-2' }));

    expect(await h.store.consume({ appId: CHANNEL_APP.id, deliveryIds: ['gh-1'] })).toBe(0);
    expect((await h.store.listPending(CHANNEL_APP.id)).map((item) => item.deliveryId)).toEqual([
      'gh-2',
    ]);
  });

  it('consuming nothing touches nothing', async () => {
    const h = makeHarness();
    await h.store.record(signal({ deliveryId: 'gh-1' }));

    expect(await h.store.consume({ appId: CHANNEL_APP.id, deliveryIds: [] })).toBe(0);
    expect(await h.store.countPending(CHANNEL_APP.id)).toBe(1);
  });
});

describe('normalizeRepoUrl — AC-pdc-01: the delivery matches the repository the installation stored', () => {
  it('matches the same repository written the ways a provider sends it', () => {
    const stored = normalizeRepoUrl('https://github.com/aioson/demo-app.git');

    expect(normalizeRepoUrl('https://github.com/aioson/demo-app')).toBe(stored);
    expect(normalizeRepoUrl('git@github.com:aioson/demo-app.git')).toBe(stored);
    expect(normalizeRepoUrl('ssh://git@github.com/aioson/demo-app.git')).toBe(stored);
    expect(normalizeRepoUrl('https://ghp_token@github.com/aioson/demo-app.git/')).toBe(stored);
    expect(normalizeRepoUrl('https://GitHub.com/AIOSON/Demo-App.git')).toBe(stored);
  });

  it('does not match a different repository on the same host', () => {
    expect(normalizeRepoUrl('https://github.com/aioson/other-app.git')).not.toBe(
      normalizeRepoUrl('https://github.com/aioson/demo-app.git'),
    );
  });
});
