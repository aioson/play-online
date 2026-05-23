import { describe, expect, it } from 'vitest';
import type { AuditEvent } from '../../src/audit/types.js';
import type {
  CaddyAdminClient,
  CaddyCertificate,
} from '../../src/caddy/admin-client.js';
import type { CaddyRoute } from '../../src/caddy/types.js';
import type {
  AppDomainRecord,
  AppDomainStoreLike,
  CreateAppDomainInput,
  ListBySlugOptions,
  UpdateCertStatusPatch,
} from '../../src/caddy/prisma-adapter.js';
import { CertWatcher } from '../../src/cert-jobs/cert-watcher.js';
import type { SchedulerLike } from '../../src/cert-jobs/scheduler.js';

// --- Fakes ---------------------------------------------------------------

class FakeScheduler implements SchedulerLike {
  timeouts: Array<{ ref: { id: number }; handler: () => void; ms: number }> = [];
  intervals: Array<{ ref: { id: number }; handler: () => void; ms: number }> = [];
  private nextId = 1;

  setTimeout(handler: () => void, ms: number) {
    const ref = { id: this.nextId++ };
    this.timeouts.push({ ref, handler, ms });
    return { ref };
  }
  setInterval(handler: () => void, ms: number) {
    const ref = { id: this.nextId++ };
    this.intervals.push({ ref, handler, ms });
    return { ref };
  }
  clearTimeout(token: { ref: unknown }) {
    this.timeouts = this.timeouts.filter((t) => t.ref !== token.ref);
  }
  clearInterval(token: { ref: unknown }) {
    this.intervals = this.intervals.filter((t) => t.ref !== token.ref);
  }
  async fireTimeout(): Promise<void> {
    const t = this.timeouts.shift();
    if (!t) throw new Error('no timeout to fire');
    t.handler();
    await Promise.resolve();
    await Promise.resolve();
  }
}

class FakeAdmin implements CaddyAdminClient {
  certs: CaddyCertificate[] = [];
  listThrows: unknown = undefined;
  async postRoute(): Promise<{ routeId: string }> {
    return { routeId: '' };
  }
  async deleteRoute(): Promise<void> {}
  async getRoute(): Promise<CaddyRoute | null> {
    return null;
  }
  async listCertificates(): Promise<CaddyCertificate[]> {
    if (this.listThrows) throw this.listThrows;
    return this.certs;
  }
  async reloadConfig(): Promise<void> {}
}

class InMemoryDomainStore implements AppDomainStoreLike {
  rows = new Map<bigint, AppDomainRecord>();
  private nextId = 1n;
  async createActive(input: CreateAppDomainInput): Promise<AppDomainRecord> {
    const id = this.nextId++;
    const row: AppDomainRecord = {
      id,
      appId: input.appId,
      hostname: input.hostname,
      scheme: input.scheme,
      caddyRouteId: input.caddyRouteId,
      certStatus: 'issued',
      certIssuer: null,
      certChallenge: null,
      lastRenewAt: null,
      expiresAt: null,
      boundAt: new Date(),
      removedAt: null,
      updatedAt: new Date(),
    };
    this.rows.set(id, row);
    return row;
  }
  async findActiveByHostname(hostname: string): Promise<AppDomainRecord | null> {
    for (const row of this.rows.values()) {
      if (row.hostname === hostname.toLowerCase() && row.removedAt === null) {
        return row;
      }
    }
    return null;
  }
  async findActiveBySlugAndHostname(): Promise<AppDomainRecord | null> {
    return null;
  }
  async listBySlug(
    _slug: string,
    _opts?: ListBySlugOptions,
  ): Promise<AppDomainRecord[]> {
    return [];
  }
  async softRemove(id: bigint): Promise<void> {
    const row = this.rows.get(id);
    if (row) row.removedAt = new Date();
  }
  async updateCertStatus(id: bigint, patch: UpdateCertStatusPatch): Promise<void> {
    const row = this.rows.get(id);
    if (!row) throw new Error(`AppDomain ${id} not found`);
    if (patch.certStatus !== undefined) row.certStatus = patch.certStatus;
    if (patch.certIssuer !== undefined) row.certIssuer = patch.certIssuer;
    if (patch.certChallenge !== undefined) row.certChallenge = patch.certChallenge;
    if (patch.lastRenewAt !== undefined) row.lastRenewAt = patch.lastRenewAt;
    if (patch.expiresAt !== undefined) row.expiresAt = patch.expiresAt;
    row.updatedAt = new Date();
  }
}

class CapturingAudit {
  events: AuditEvent[] = [];
  log(event: AuditEvent) {
    this.events.push(event);
  }
}

interface Harness {
  watcher: CertWatcher;
  fake: FakeScheduler;
  admin: FakeAdmin;
  store: InMemoryDomainStore;
  audit: CapturingAudit;
  setNow: (d: Date) => void;
}

function makeHarness(initialNow = new Date('2026-05-23T09:00:00Z')): Harness {
  let nowRef = initialNow;
  const fake = new FakeScheduler();
  const admin = new FakeAdmin();
  const store = new InMemoryDomainStore();
  const audit = new CapturingAudit();
  const watcher = new CertWatcher({
    admin,
    appDomainStore: store,
    audit,
    intervalMs: 6 * 60 * 60 * 1_000,
    now: () => nowRef,
    scheduler: fake,
    slugForApp: async (appId) => (appId === 10n ? 'demo' : null),
  });
  return {
    watcher,
    fake,
    admin,
    store,
    audit,
    setNow: (d) => {
      nowRef = d;
    },
  };
}

async function seedDomain(
  h: Harness,
  hostname: string,
  expiresAt: Date | null,
): Promise<AppDomainRecord> {
  const row = await h.store.createActive({
    appId: 10n,
    hostname,
    scheme: 'https',
    caddyRouteId: `play-online-${hostname}`,
  });
  if (expiresAt !== null) {
    await h.store.updateCertStatus(row.id, { expiresAt });
  }
  return h.store.rows.get(row.id)!;
}

// --- Tests ----------------------------------------------------------------

describe('CertWatcher — start/stop', () => {
  it('start schedules setTimeout(intervalMs) → setInterval after first tick', async () => {
    const h = makeHarness();
    h.watcher.start();
    expect(h.fake.timeouts).toHaveLength(1);
    expect(h.fake.timeouts[0].ms).toBe(6 * 60 * 60 * 1_000);
    expect(h.fake.intervals).toHaveLength(0);

    await h.fake.fireTimeout();
    expect(h.fake.intervals).toHaveLength(1);
    expect(h.fake.intervals[0].ms).toBe(6 * 60 * 60 * 1_000);

    h.watcher.stop();
    expect(h.fake.intervals).toHaveLength(0);
  });

  it('double-start throws', () => {
    const h = makeHarness();
    h.watcher.start();
    expect(() => h.watcher.start()).toThrow(/already started/);
    h.watcher.stop();
  });
});

describe('CertWatcher — tick reconciliation', () => {
  it('records a renewal when notAfter > current expiresAt', async () => {
    const now = new Date('2026-05-23T09:00:00Z');
    const h = makeHarness(now);
    const row = await seedDomain(
      h,
      'demo.example.com',
      new Date('2026-07-23T09:00:00Z'),
    );
    h.admin.certs = [
      {
        subjects: ['demo.example.com'],
        notAfter: new Date('2026-08-23T09:00:00Z'),
        issuer: 'lets-encrypt',
      },
    ];

    const info = await h.watcher.runNow();
    expect(info).toEqual({ certsSeen: 1, rowsUpdated: 1 });

    const updated = h.store.rows.get(row.id)!;
    expect(updated.expiresAt?.toISOString()).toBe('2026-08-23T09:00:00.000Z');
    expect(updated.lastRenewAt?.toISOString()).toBe(now.toISOString());
    expect(updated.certIssuer).toBe('lets-encrypt');
    // certStatus is left untouched by the watcher.
    expect(updated.certStatus).toBe('issued');

    const audit = h.audit.events.at(-1)!;
    expect(audit).toMatchObject({
      action: 'cert_renewed',
      appSlug: 'demo',
      result: 'success',
      metadata: expect.objectContaining({
        previous_expires_at: '2026-07-23T09:00:00.000Z',
        new_expires_at: '2026-08-23T09:00:00.000Z',
        cert_issuer: 'lets-encrypt',
      }),
    });
  });

  it('records the initial issuance when row had no expiresAt', async () => {
    const h = makeHarness();
    const row = await seedDomain(h, 'fresh.example.com', null);
    h.admin.certs = [
      {
        subjects: ['fresh.example.com'],
        notAfter: new Date('2026-08-23T09:00:00Z'),
      },
    ];

    const info = await h.watcher.runNow();
    expect(info.rowsUpdated).toBe(1);

    const updated = h.store.rows.get(row.id)!;
    expect(updated.expiresAt?.toISOString()).toBe('2026-08-23T09:00:00.000Z');

    // No issuer in the cert → patch omits the field, row stays null.
    expect(updated.certIssuer).toBeNull();

    expect(h.audit.events.at(-1)).toMatchObject({
      action: 'cert_renewed',
      metadata: expect.objectContaining({
        previous_expires_at: null,
      }),
    });
  });

  it('no-op when notAfter equals current expiresAt', async () => {
    const sameExpiry = new Date('2026-07-23T09:00:00Z');
    const h = makeHarness();
    await seedDomain(h, 'stable.example.com', sameExpiry);
    h.admin.certs = [
      { subjects: ['stable.example.com'], notAfter: sameExpiry, issuer: 'le' },
    ];

    const info = await h.watcher.runNow();
    expect(info).toEqual({ certsSeen: 1, rowsUpdated: 0 });
    expect(h.audit.events).toHaveLength(0);
  });

  it('no-op when notAfter is older than current expiresAt (defensive)', async () => {
    const h = makeHarness();
    await seedDomain(
      h,
      'demo.example.com',
      new Date('2026-09-01T00:00:00Z'),
    );
    h.admin.certs = [
      {
        subjects: ['demo.example.com'],
        notAfter: new Date('2026-07-01T00:00:00Z'),
      },
    ];
    const info = await h.watcher.runNow();
    expect(info.rowsUpdated).toBe(0);
    expect(h.audit.events).toHaveLength(0);
  });

  it('reconciles every subject of a SAN/wildcard cert independently', async () => {
    const h = makeHarness();
    const a = await seedDomain(
      h,
      'a.example.com',
      new Date('2026-07-23T09:00:00Z'),
    );
    const b = await seedDomain(
      h,
      'b.example.com',
      new Date('2026-07-23T09:00:00Z'),
    );
    h.admin.certs = [
      {
        subjects: ['a.example.com', 'b.example.com'],
        notAfter: new Date('2026-08-23T09:00:00Z'),
        issuer: 'lets-encrypt',
      },
    ];

    const info = await h.watcher.runNow();
    expect(info.rowsUpdated).toBe(2);

    expect(h.store.rows.get(a.id)!.expiresAt?.toISOString()).toBe(
      '2026-08-23T09:00:00.000Z',
    );
    expect(h.store.rows.get(b.id)!.expiresAt?.toISOString()).toBe(
      '2026-08-23T09:00:00.000Z',
    );
    expect(h.audit.events).toHaveLength(2);
  });

  it('skips subjects that have no active AppDomain row', async () => {
    const h = makeHarness();
    h.admin.certs = [
      {
        subjects: ['unknown.example.com'],
        notAfter: new Date('2026-08-23T09:00:00Z'),
      },
    ];
    const info = await h.watcher.runNow();
    expect(info).toEqual({ certsSeen: 1, rowsUpdated: 0 });
    expect(h.audit.events).toHaveLength(0);
  });

  it('matches subjects case-insensitively (findActiveByHostname lowercases)', async () => {
    const h = makeHarness();
    const row = await seedDomain(
      h,
      'demo.example.com',
      new Date('2026-07-23T09:00:00Z'),
    );
    h.admin.certs = [
      {
        subjects: ['Demo.Example.COM'],
        notAfter: new Date('2026-08-23T09:00:00Z'),
      },
    ];
    const info = await h.watcher.runNow();
    expect(info.rowsUpdated).toBe(1);
    expect(h.store.rows.get(row.id)!.expiresAt?.toISOString()).toBe(
      '2026-08-23T09:00:00.000Z',
    );
  });

  it('listCertificates throw routes to onError and tick returns idle', async () => {
    const errors: unknown[] = [];
    const h = makeHarness();
    const watcher = new CertWatcher({
      admin: h.admin,
      appDomainStore: h.store,
      audit: h.audit,
      intervalMs: 6 * 60 * 60 * 1_000,
      now: () => new Date('2026-05-23T09:00:00Z'),
      scheduler: h.fake,
      onError: (err) => errors.push(err),
    });
    h.admin.listThrows = new Error('caddy unreachable');
    const info = await watcher.runNow();
    expect(info).toEqual({ certsSeen: 0, rowsUpdated: 0 });
    expect(errors).toHaveLength(1);
    expect(h.audit.events).toHaveLength(0);
  });
});
