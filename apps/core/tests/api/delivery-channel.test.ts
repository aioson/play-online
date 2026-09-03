// project-deploy-channel Phase 1 — the delivery channel procedures on the
// internal tRPC API (IF-001) and the entry point the panel's public delivery
// route writes through (IF-002).
//
// Covers AC-pdc-01, AC-pdc-02, AC-pdc-16, RULE-pdc-10 and RULE-pdc-11, plus the
// router half of AC-pdc-03 and AC-pdc-04 — the store already owns those two at
// unit level in tests/delivery/pending-delivery-store.test.ts; here they are
// proved through the boundary the panel actually calls.
//
// The prisma double below is a table, not a canned answer: `apps` rows are
// mutated by `update`, `pending_deliveries` enforces the UNIQUE the migration
// declares, and the store runs unmocked on top. "Enabling twice does not
// duplicate" and "no row is born" are therefore properties of the router and
// the store, not of a stub.

import { TRPCError } from '@trpc/server';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';

type InstallSource = 'marketplace' | 'github';

interface AppRow {
  id: bigint;
  slug: string;
  installSource: InstallSource;
  gitRepoUrl: string | null;
  gitBranch: string | null;
  deliveryChannelEnabled: boolean;
  deliveryChannelEnabledAt: Date | null;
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

/** Installed from the Repository — the app AC-pdc-01 is about. */
const GITHUB_APP: AppRow = {
  id: 11n,
  slug: 'demo-app',
  installSource: 'github',
  gitRepoUrl: 'https://github.com/aioson/demo-app.git',
  gitBranch: 'main',
  deliveryChannelEnabled: false,
  deliveryChannelEnabledAt: null,
};

/** Installed from the Catalog — RULE-pdc-10 says the channel never reaches it. */
const CATALOG_APP: AppRow = {
  id: 12n,
  slug: 'catalog-app',
  installSource: 'marketplace',
  gitRepoUrl: null,
  gitBranch: null,
  deliveryChannelEnabled: false,
  deliveryChannelEnabledAt: null,
};

/** From the Repository, but the owner never turned the channel on (BR-pdc-13). */
const SILENT_APP: AppRow = {
  id: 13n,
  slug: 'silent-app',
  installSource: 'github',
  gitRepoUrl: 'https://github.com/aioson/silent-app.git',
  gitBranch: 'main',
  deliveryChannelEnabled: false,
  deliveryChannelEnabledAt: null,
};

interface Harness {
  services: AppServices;
  apps: AppRow[];
  deliveries: DeliveryRow[];
  audit: { log: ReturnType<typeof vi.fn>; logAwait: ReturnType<typeof vi.fn> };
  appUpdate: ReturnType<typeof vi.fn>;
  deployMock: ReturnType<typeof vi.fn>;
}

function makeHarness(seed: AppRow[] = [GITHUB_APP, CATALOG_APP, SILENT_APP]): Harness {
  const apps = seed.map((row) => ({ ...row }));
  const deliveries: DeliveryRow[] = [];
  let nextRowId = 1n;
  let clock = new Date('2026-09-03T10:00:00.000Z').getTime();

  const audit = { log: vi.fn(), logAwait: vi.fn().mockResolvedValue(undefined) };

  const appUpdate = vi.fn(
    async ({ where, data }: { where: { id: bigint }; data: Partial<AppRow> }) => {
      const row = apps.find((candidate) => candidate.id === where.id);
      if (!row) throw new Error(`app ${where.id} not found`);
      Object.assign(row, data);
      return { ...row };
    },
  );

  const prisma = {
    app: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => {
        const row = apps.find((candidate) => candidate.slug === where.slug);
        // A fresh object per read: the router must not be handed a live
        // reference it could mutate without going through `update`.
        return row ? { ...row } : null;
      }),
      findMany: vi.fn(async () =>
        apps.filter((row) => row.gitRepoUrl !== null).map((row) => ({ ...row })),
      ),
      update: appUpdate,
    },
    pendingDelivery: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { appId_deliveryId: { appId: bigint; deliveryId: string } };
        }) => {
          const key = where.appId_deliveryId;
          const found = deliveries.find(
            (row) => row.appId === key.appId && row.deliveryId === key.deliveryId,
          );
          return found ? { id: found.id } : null;
        },
      ),
      create: vi.fn(
        async ({ data }: { data: Omit<DeliveryRow, 'id' | 'receivedAt' | 'publishedAt'> }) => {
          const clash = deliveries.some(
            (row) => row.appId === data.appId && row.deliveryId === data.deliveryId,
          );
          if (clash) {
            throw Object.assign(
              new Error('Unique constraint failed on the fields: (`app_id`,`delivery_id`)'),
              { code: 'P2002' },
            );
          }
          const row: DeliveryRow = {
            ...data,
            id: nextRowId++,
            receivedAt: new Date(clock),
            publishedAt: null,
          };
          clock += 1_000;
          deliveries.push(row);
          return row;
        },
      ),
      findMany: vi.fn(async ({ where }: { where: { appId: bigint; publishedAt: null } }) =>
        deliveries
          .filter((row) => row.appId === where.appId && row.publishedAt === null)
          .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime() || Number(a.id - b.id)),
      ),
      count: vi.fn(async ({ where }: { where: { appId: bigint; publishedAt: null } }) =>
        deliveries.filter((row) => row.appId === where.appId && row.publishedAt === null).length,
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { appId: bigint; deliveryId: { in: string[] }; publishedAt: null };
          data: { publishedAt: Date };
        }) => {
          const targets = deliveries.filter(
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
        const published = deliveries
          .filter((row) => row.appId === where.appId && row.publishedAt !== null)
          .sort((a, b) => (b.publishedAt as Date).getTime() - (a.publishedAt as Date).getTime());
        return published[0] ? { publishedAt: published[0].publishedAt } : null;
      }),
    },
    gitHubConnection: { findFirst: vi.fn(async () => ({ accessToken: 'gho_token' })) },
  };

  const deployMock = vi.fn(async () => ({
    ok: true as const,
    slug: 'demo-app',
    commitHash: 'c0ffee1234567890c0ffee1234567890c0ffee12',
    commitMsg: 'feat: entrega publicada',
    durationMs: 4_200,
    changed: true,
  }));

  const services = {
    prisma,
    audit,
    deploy: { deploy: deployMock },
    sshKeyManager: null,
    installRoot: '/opt/aioson/play-online',
  } as unknown as AppServices;

  return { services, apps, deliveries, audit, appUpdate, deployMock };
}

function makeCtx(authenticated: boolean, services: AppServices): Context {
  // SF-04: the actor comes from the transport — the panel with a session.
  return { services, auth: { authenticated }, actor: { kind: 'panel', userId: 'usr_1' } };
}

function callerFor(h: Harness, authenticated = true) {
  return appRouter.createCaller(makeCtx(authenticated, h.services));
}

function deliverySignal(overrides: Record<string, unknown> = {}) {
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

describe('deploy channel — enabling is the owner act (CAP-pdc-project-registration, IF-001)', () => {
  it('AC-pdc-01: enabling on a github app records the marker, and the app starts receiving deliveries from the repository the installation stored', async () => {
    const h = makeHarness();
    const caller = callerFor(h);

    const enabled = await caller.deploy.channelEnable({ slug: 'demo-app' });

    expect(enabled).toMatchObject({ ok: true, slug: 'demo-app', alreadyEnabled: false });
    if (!enabled.ok) throw new Error('expected ok');
    expect(Date.parse(enabled.enabledAt)).not.toBeNaN();

    // The marker is on the App row, with the date it was turned on.
    const row = h.apps.find((app) => app.slug === 'demo-app');
    expect(row?.deliveryChannelEnabled).toBe(true);
    expect(row?.deliveryChannelEnabledAt).toBeInstanceOf(Date);

    // From here on the app is a channel app, reading the repository and branch
    // the installation already recorded — nothing new is asked of the owner.
    const status = await caller.deploy.channelStatus({ slug: 'demo-app' });
    expect(status).toMatchObject({
      ok: true,
      eligible: true,
      enabled: true,
      installSource: 'github',
      repoUrl: 'https://github.com/aioson/demo-app.git',
      branch: 'main',
      pendingCount: 0,
      lastPublishedAt: null,
    });

    // And it now accepts deliveries for that repository — the half of AC-pdc-01
    // that enabling is worth anything for.
    const recorded = await caller.deploy.recordDelivery(deliverySignal());
    expect(recorded).toMatchObject({ ok: true, slug: 'demo-app', deduplicated: false });
    expect(h.deliveries).toHaveLength(1);
  });

  it('AC-pdc-01: enabling leaves an auditable record attributed to the owner, never to a push', async () => {
    const h = makeHarness();

    await callerFor(h).deploy.channelEnable({ slug: 'demo-app' });

    // RULE-pdc-11: the act has an author, and the author is the panel session.
    expect(h.audit.log).toHaveBeenCalledTimes(1);
    expect(h.audit.log.mock.calls[0][0]).toMatchObject({
      appId: GITHUB_APP.id,
      appSlug: 'demo-app',
      action: 'status_change',
      actorUserId: 'usr_1',
      result: 'success',
      metadata: { change: 'delivery_channel_enabled' },
    });
  });

  it('BR-pdc-13: before the owner enables it, the app is eligible but the channel is off and there is no pendency', async () => {
    const h = makeHarness();

    const status = await callerFor(h).deploy.channelStatus({ slug: 'demo-app' });

    expect(status).toMatchObject({
      ok: true,
      // The offer to enable exists...
      eligible: true,
      // ...and nothing else does.
      enabled: false,
      enabledAt: null,
      pendingCount: 0,
      lastPublishedAt: null,
    });
  });

  it('AC-pdc-16 / RULE-pdc-10: a marketplace app is refused with its own cause and never gets the marker', async () => {
    const h = makeHarness();

    const refused = await callerFor(h).deploy.channelEnable({ slug: 'catalog-app' });

    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error('expected refusal');
    // Not a generic failure: the cause names the channel the app came from.
    expect(refused.errorMessage).toMatch(/catalog/i);
    expect(refused.errorMessage).toContain('catalog-app');

    expect(h.appUpdate).not.toHaveBeenCalled();
    expect(h.apps.find((app) => app.slug === 'catalog-app')?.deliveryChannelEnabled).toBe(false);
  });

  it('AC-pdc-16: channelStatus reports a marketplace app as not eligible, so the panel never offers the channel', async () => {
    const h = makeHarness();

    const status = await callerFor(h).deploy.channelStatus({ slug: 'catalog-app' });

    expect(status).toMatchObject({
      ok: true,
      installSource: 'marketplace',
      eligible: false,
      enabled: false,
      enabledAt: null,
      pendingCount: 0,
    });
  });

  it('enabling twice is the same channel, not a second one: the date of the first act is kept', async () => {
    const h = makeHarness();
    const caller = callerFor(h);

    const first = await caller.deploy.channelEnable({ slug: 'demo-app' });
    const second = await caller.deploy.channelEnable({ slug: 'demo-app' });

    if (!first.ok || !second.ok) throw new Error('expected ok');
    expect(first.alreadyEnabled).toBe(false);
    expect(second.alreadyEnabled).toBe(true);
    expect(second.enabledAt).toBe(first.enabledAt);

    // One act, one write: the second call does not re-stamp the marker.
    expect(h.appUpdate).toHaveBeenCalledTimes(1);
  });

  it('an app the installation recorded no repository for cannot carry the channel', async () => {
    const h = makeHarness([{ ...GITHUB_APP, gitRepoUrl: null }]);

    const refused = await callerFor(h).deploy.channelEnable({ slug: 'demo-app' });

    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error('expected refusal');
    expect(refused.errorMessage).toContain('git_repo_url');
    expect(h.appUpdate).not.toHaveBeenCalled();
  });

  it('RULE-pdc-11: enabling an unknown slug is refused, and no app is created on the way', async () => {
    const h = makeHarness();

    const refused = await callerFor(h).deploy.channelEnable({ slug: 'ghost' });

    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error('expected refusal');
    expect(refused.errorMessage).toContain('ghost');
    expect(h.apps).toHaveLength(3);
    expect(h.appUpdate).not.toHaveBeenCalled();
  });
});

describe('deploy channel — the push signal writes only through the internal API (CAP-pdc-push-signal, IF-002)', () => {
  it('AC-pdc-02: a delivery for a repository whose channel was never enabled writes no row', async () => {
    const h = makeHarness();

    const refused = await callerFor(h).deploy.recordDelivery(
      deliverySignal({ repoUrl: 'https://github.com/aioson/silent-app.git' }),
    );

    expect(refused).toMatchObject({ ok: false, reason: 'channel_not_enabled' });
    // Nothing is born: no pendency, and the push registers no app and no link.
    expect(h.deliveries).toHaveLength(0);
    expect(h.apps).toHaveLength(3);
    expect(h.apps.find((app) => app.slug === 'silent-app')?.deliveryChannelEnabled).toBe(false);
    expect(h.appUpdate).not.toHaveBeenCalled();
  });

  it('AC-pdc-02: the discarded delivery leaves an auditable record before the push is answered', async () => {
    const h = makeHarness();

    await callerFor(h).deploy.recordDelivery(
      deliverySignal({ repoUrl: 'https://github.com/aioson/silent-app.git' }),
    );

    expect(h.audit.logAwait).toHaveBeenCalledTimes(1);
    expect(h.audit.logAwait.mock.calls[0][0]).toMatchObject({
      appSlug: 'silent-app',
      result: 'fail',
      metadata: { reason: 'channel_not_enabled', delivery_id: 'gh-delivery-1' },
    });
  });

  it('AC-pdc-02: a delivery for a repository no installed app serves writes no row', async () => {
    const h = makeHarness();

    const refused = await callerFor(h).deploy.recordDelivery(
      deliverySignal({ repoUrl: 'https://github.com/stranger/unknown.git' }),
    );

    expect(refused).toMatchObject({ ok: false, reason: 'app_not_found' });
    expect(h.deliveries).toHaveLength(0);
  });

  it('AC-pdc-03: three deliveries without an intermediate publication come back as three, in arrival order', async () => {
    const h = makeHarness();
    const caller = callerFor(h);
    await caller.deploy.channelEnable({ slug: 'demo-app' });

    for (const [index, deliveryId] of ['gh-1', 'gh-2', 'gh-3'].entries()) {
      const recorded = await caller.deploy.recordDelivery(
        deliverySignal({ deliveryId, commitHash: `commit-${index + 1}` }),
      );
      expect(recorded).toMatchObject({ ok: true, pendingCount: index + 1 });
    }

    const pending = await caller.deploy.pendingList({ slug: 'demo-app' });

    if (!pending.ok) throw new Error('expected ok');
    // RULE-pdc-02: the third did not replace the first two.
    expect(pending.total).toBe(3);
    expect(pending.items.map((item) => item.deliveryId)).toEqual(['gh-1', 'gh-2', 'gh-3']);
    expect(pending.items.map((item) => item.commitHash)).toEqual([
      'commit-1',
      'commit-2',
      'commit-3',
    ]);
    expect(pending.requiresMigrate).toBe(false);
  });

  it('AC-pdc-03: pendingList carries the commit, the author, the message, the date and the migrate requirement', async () => {
    const h = makeHarness();
    const caller = callerFor(h);
    await caller.deploy.channelEnable({ slug: 'demo-app' });

    await caller.deploy.recordDelivery(
      deliverySignal({ commitAuthor: 'ana@example.com', requiresMigrate: true }),
    );

    const pending = await caller.deploy.pendingList({ slug: 'demo-app' });
    if (!pending.ok) throw new Error('expected ok');
    expect(pending.items[0]).toMatchObject({
      commitHash: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
      commitAuthor: 'ana@example.com',
      commitMsg: 'feat: primeira entrega',
      branch: 'main',
      // RULE-pdc-03: declared by the dev with the push, never inferred.
      requiresMigrate: true,
    });
    expect(pending.items[0]!.receivedAt).toBe('2026-09-03T10:00:00.000Z');
    expect(pending.requiresMigrate).toBe(true);
  });

  it('AC-pdc-04: a redelivery of the same deliveryId does not duplicate the pendency', async () => {
    const h = makeHarness();
    const caller = callerFor(h);
    await caller.deploy.channelEnable({ slug: 'demo-app' });

    const first = await caller.deploy.recordDelivery(deliverySignal({ deliveryId: 'gh-1' }));
    const repeat = await caller.deploy.recordDelivery(deliverySignal({ deliveryId: 'gh-1' }));

    expect(first).toMatchObject({ ok: true, deduplicated: false, pendingCount: 1 });
    expect(repeat).toMatchObject({ ok: true, deduplicated: true, pendingCount: 1 });
    expect(h.deliveries).toHaveLength(1);

    const pending = await caller.deploy.pendingList({ slug: 'demo-app' });
    if (!pending.ok) throw new Error('expected ok');
    expect(pending.total).toBe(1);
  });
});

describe('deploy channel — reading the pendency requires the channel (IF-001)', () => {
  it('pendingList refuses an app without the channel instead of answering an empty list', async () => {
    const h = makeHarness();

    const refused = await callerFor(h).deploy.pendingList({ slug: 'silent-app' });

    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error('expected refusal');
    // "Not enabled" and "nothing waiting" are different answers.
    expect(refused.errorMessage).toContain('silent-app');
    expect(refused.errorMessage).toMatch(/not enabled/i);
  });

  it('publishPending refuses an app without the channel and never reaches the pipeline', async () => {
    const h = makeHarness();

    const refused = await callerFor(h).deploy.publishPending({ slug: 'silent-app' });

    expect(refused.ok).toBe(false);
    expect(h.deployMock).not.toHaveBeenCalled();
  });

  it('publishPending on a channel app with nothing waiting is refused, not a silent success', async () => {
    const h = makeHarness();
    const caller = callerFor(h);
    await caller.deploy.channelEnable({ slug: 'demo-app' });

    const refused = await caller.deploy.publishPending({ slug: 'demo-app' });

    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error('expected refusal');
    expect(refused.errorMessage).toMatch(/no pending delivery/i);
    expect(h.deployMock).not.toHaveBeenCalled();
  });

  it('RULE-pdc-09: publishPending publishes the artifact and hands the pipeline no repository credential', async () => {
    const h = makeHarness();
    const caller = callerFor(h);
    await caller.deploy.channelEnable({ slug: 'demo-app' });
    await caller.deploy.recordDelivery(
      deliverySignal({
        deliveryId: 'gh-1',
        commitHash: 'aaa1111',
        artifactUrl: 'https://aioson.com/artifacts/gh-1.tgz',
        artifactSha256: 'a'.repeat(64),
      }),
    );
    // The head of the pendency is the version production ends up serving.
    await caller.deploy.recordDelivery(
      deliverySignal({
        deliveryId: 'gh-2',
        commitHash: 'bbb2222',
        commitMsg: 'feat: segunda entrega',
        artifactUrl: 'https://aioson.com/artifacts/gh-2.tgz',
        artifactSha256: 'b'.repeat(64),
      }),
    );

    const published = await caller.deploy.publishPending({ slug: 'demo-app' });

    expect(published.ok).toBe(true);
    expect(h.deployMock).toHaveBeenCalledTimes(1);
    const passed = h.deployMock.mock.calls[0][0] as Record<string, unknown>;

    expect(passed.artifact).toMatchObject({
      deliveryId: 'gh-2',
      artifactUrl: 'https://aioson.com/artifacts/gh-2.tgz',
      artifactSha256: 'b'.repeat(64),
      commitHash: 'bbb2222',
    });
    // The VPS holds no credential for the dev's repository, so the branch is
    // never pulled on this channel.
    expect(passed.sshKeyPath).toBeUndefined();
    expect(passed.accessToken).toBeUndefined();
  });

  it('AC-pdc-07: a pipeline that published nothing does not consume the pendency', async () => {
    const h = makeHarness();
    const caller = callerFor(h);
    await caller.deploy.channelEnable({ slug: 'demo-app' });
    await caller.deploy.recordDelivery(
      deliverySignal({
        deliveryId: 'gh-1',
        artifactUrl: 'https://aioson.com/artifacts/gh-1.tgz',
        artifactSha256: 'a'.repeat(64),
      }),
    );

    // `ok: true, changed: false` is the shape a no-op reports. Stamping the
    // deliveries here would lose the whole pendency without publishing.
    h.deployMock.mockResolvedValueOnce({
      ok: true as const,
      slug: 'demo-app',
      commitHash: 'aaa1111',
      commitMsg: 'feat: primeira entrega',
      durationMs: 10,
      changed: false,
    });

    const refused = await caller.deploy.publishPending({ slug: 'demo-app' });

    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error('expected refusal');
    expect(refused.errorMessage).toMatch(/no change/i);
    expect(refused.pendingCount).toBe(1);

    // The delivery is still there to be published, which is the whole point.
    const still = await caller.deploy.pendingList({ slug: 'demo-app' });
    expect(still.ok).toBe(true);
    if (!still.ok) throw new Error('expected ok');
    expect(still.total).toBe(1);
  });
});

describe('deploy channel — auth gating', () => {
  it('every channel procedure rejects an unauthenticated caller', async () => {
    const h = makeHarness();
    const caller = callerFor(h, false);

    await expect(caller.deploy.channelEnable({ slug: 'demo-app' })).rejects.toBeInstanceOf(
      TRPCError,
    );
    await expect(caller.deploy.channelStatus({ slug: 'demo-app' })).rejects.toBeInstanceOf(
      TRPCError,
    );
    await expect(caller.deploy.pendingList({ slug: 'demo-app' })).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.deploy.publishPending({ slug: 'demo-app' })).rejects.toBeInstanceOf(
      TRPCError,
    );
    // IF-002: the panel's public delivery route is not a way around the
    // internal auth — it still has to present the shared secret.
    await expect(caller.deploy.recordDelivery(deliverySignal())).rejects.toBeInstanceOf(TRPCError);

    expect(h.appUpdate).not.toHaveBeenCalled();
    expect(h.deliveries).toHaveLength(0);
  });
});
