import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CaddyApiError,
  CaddyUnreachableError,
  type CaddyAdminClient,
  type CaddyCertificate,
} from '../../src/caddy/admin-client.js';
import type { CaddyRoute } from '../../src/caddy/types.js';
import { CaddyProxy } from '../../src/caddy/proxy.js';
import { HostnameLock } from '../../src/caddy/hostname-lock.js';
import type {
  AppDomainRecord,
  AppDomainStoreLike,
  CreateAppDomainInput,
  ListBySlugOptions,
  UpdateCertStatusPatch,
} from '../../src/caddy/prisma-adapter.js';
import type { AppLookupLike } from '../../src/caddy/proxy.js';
import type { AuditEvent } from '../../src/audit/types.js';

// --- Test doubles ---------------------------------------------------------

class CapturingAdmin implements CaddyAdminClient {
  posted: CaddyRoute[] = [];
  deleted: string[] = [];
  postThrows: unknown = undefined;
  deleteThrows: unknown = undefined;
  async postRoute(route: CaddyRoute): Promise<{ routeId: string }> {
    if (this.postThrows) throw this.postThrows;
    this.posted.push(route);
    return { routeId: route['@id'] };
  }
  async deleteRoute(routeId: string): Promise<void> {
    if (this.deleteThrows) throw this.deleteThrows;
    this.deleted.push(routeId);
  }
  async getRoute(_: string): Promise<CaddyRoute | null> {
    return null;
  }
  async listCertificates(): Promise<CaddyCertificate[]> {
    return [];
  }
  async reloadConfig(_: unknown): Promise<void> {}
}

class InMemoryStore implements AppDomainStoreLike {
  private rows = new Map<bigint, AppDomainRecord>();
  private nextId = 1n;
  constructor(private readonly slugById: Map<bigint, string>) {}

  async createActive(input: CreateAppDomainInput): Promise<AppDomainRecord> {
    const id = this.nextId++;
    const now = new Date();
    const row: AppDomainRecord = {
      id,
      appId: input.appId,
      hostname: input.hostname,
      scheme: input.scheme,
      caddyRouteId: input.caddyRouteId,
      certStatus: 'pending',
      certIssuer: null,
      certChallenge: null,
      lastRenewAt: null,
      expiresAt: null,
      boundAt: now,
      removedAt: null,
      updatedAt: now,
    };
    this.rows.set(id, row);
    return row;
  }

  async findActiveByHostname(hostname: string): Promise<AppDomainRecord | null> {
    const h = hostname.toLowerCase();
    for (const row of this.rows.values()) {
      if (row.hostname === h && row.removedAt === null) return row;
    }
    return null;
  }

  async findActiveBySlugAndHostname(
    slug: string,
    hostname: string,
  ): Promise<AppDomainRecord | null> {
    const h = hostname.toLowerCase();
    for (const row of this.rows.values()) {
      if (
        row.hostname === h &&
        row.removedAt === null &&
        this.slugById.get(row.appId) === slug
      ) {
        return row;
      }
    }
    return null;
  }

  async listBySlug(
    slug: string,
    opts: ListBySlugOptions = {},
  ): Promise<AppDomainRecord[]> {
    const out: AppDomainRecord[] = [];
    for (const row of this.rows.values()) {
      if (this.slugById.get(row.appId) !== slug) continue;
      if (!opts.includeRemoved && row.removedAt !== null) continue;
      out.push(row);
    }
    return out.sort((a, b) => b.boundAt.getTime() - a.boundAt.getTime());
  }

  async softRemove(id: bigint): Promise<void> {
    const row = this.rows.get(id);
    if (!row) throw new Error(`row not found: ${id}`);
    row.removedAt = new Date();
    row.certStatus = 'removed';
    row.caddyRouteId = null;
    row.updatedAt = new Date();
  }

  async updateCertStatus(id: bigint, patch: UpdateCertStatusPatch): Promise<void> {
    const row = this.rows.get(id);
    if (!row) throw new Error(`row not found: ${id}`);
    if (patch.certStatus !== undefined) row.certStatus = patch.certStatus;
    if (patch.certIssuer !== undefined) row.certIssuer = patch.certIssuer;
    if (patch.certChallenge !== undefined) row.certChallenge = patch.certChallenge;
    if (patch.lastRenewAt !== undefined) row.lastRenewAt = patch.lastRenewAt;
    if (patch.expiresAt !== undefined) row.expiresAt = patch.expiresAt;
    row.updatedAt = new Date();
  }

  /** Test helper. */
  snapshot(): AppDomainRecord[] {
    return [...this.rows.values()];
  }
}

class StaticAppLookup implements AppLookupLike {
  constructor(private readonly bySlugMap: Map<string, bigint>) {}
  async bySlug(slug: string) {
    const id = this.bySlugMap.get(slug);
    return id !== undefined ? { id, slug } : null;
  }
}

class CapturingAudit {
  events: AuditEvent[] = [];
  log(event: AuditEvent) {
    this.events.push(event);
  }
}

interface Harness {
  proxy: CaddyProxy;
  admin: CapturingAdmin;
  store: InMemoryStore;
  audit: CapturingAudit;
  cleanup: () => void;
}

function makeHarness(opts: { apps?: Array<[string, bigint]>; reserved?: Record<string, string> } = {}): Harness {
  const apps = opts.apps ?? [['demo', 10n]];
  const slugById = new Map<bigint, string>(apps.map(([s, i]) => [i, s]));
  const slugMap = new Map<string, bigint>(apps);
  const dir = mkdtempSync(join(tmpdir(), 'play-online-proxy-test-'));
  const admin = new CapturingAdmin();
  const store = new InMemoryStore(slugById);
  const audit = new CapturingAudit();
  const proxy = new CaddyProxy({
    admin,
    store,
    appLookup: new StaticAppLookup(slugMap),
    hostnameLock: new HostnameLock({ lockDir: dir, staleMs: 5_000 }),
    audit,
    ...(opts.reserved ? { reservedHost: async (hostname: string) => opts.reserved![hostname] ?? null } : {}),
  });
  return {
    proxy,
    admin,
    store,
    audit,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

// --- Tests ----------------------------------------------------------------

describe('CaddyProxy.bind', () => {
  let h: Harness;
  beforeEach(() => {
    h = makeHarness();
  });
  afterEach(() => h.cleanup());

  it('happy path: posts a route, persists app_domain, emits success audit', async () => {
    const result = await h.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });

    expect(result).toMatchObject({
      ok: true,
      certStatus: 'pending',
    });
    expect(h.admin.posted).toHaveLength(1);
    expect(h.admin.posted[0].match?.[0]?.host).toEqual(['demo.example.com']);
    const snap = h.store.snapshot();
    expect(snap).toHaveLength(1);
    expect(snap[0]).toMatchObject({
      hostname: 'demo.example.com',
      scheme: 'https',
    });
    const audit = h.audit.events.at(-1)!;
    expect(audit).toMatchObject({
      action: 'domain_bind',
      result: 'success',
      appSlug: 'demo',
      actorUserId: 'usr_owner',
    });
  });

  it('rejects invalid hostnames before acquiring the lock or hitting Caddy', async () => {
    const result = await h.proxy.bind({
      slug: 'demo',
      hostname: 'NOT A HOSTNAME',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    expect(result).toEqual({
      ok: false,
      reason: 'invalid_hostname',
      errorMessage: expect.stringContaining('FQDN regex'),
    });
    expect(h.admin.posted).toHaveLength(0);
    expect(h.store.snapshot()).toHaveLength(0);
    expect(h.audit.events.at(-1)).toMatchObject({
      result: 'fail',
      metadata: expect.objectContaining({ reason: 'invalid_hostname' }),
    });
  });

  it('returns app_not_found when slug is unknown', async () => {
    const result = await h.proxy.bind({
      slug: 'ghost',
      hostname: 'ghost.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    expect(result).toMatchObject({ ok: false, reason: 'app_not_found' });
    expect(h.admin.posted).toHaveLength(0);
    expect(h.store.snapshot()).toHaveLength(0);
    expect(h.audit.events.at(-1)).toMatchObject({
      appId: null,
      appSlug: 'ghost',
      result: 'fail',
    });
  });

  it('rejects hostname_taken when an active row already maps it', async () => {
    await h.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    const second = await h.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3301,
      actorUserId: 'usr_owner',
    });
    expect(second).toMatchObject({ ok: false, reason: 'hostname_taken' });
    expect(h.admin.posted).toHaveLength(1); // only the first bind reached Caddy
    expect(h.audit.events.at(-1)).toMatchObject({
      result: 'fail',
      metadata: expect.objectContaining({ reason: 'hostname_taken' }),
    });
  });

  it('BR-pdvb-22: the address of the platform (panel, Auth, portal) is hostname_taken for a site', async () => {
    const reserved = makeHarness({ reserved: { 'auth.example.com': 'auth' } });
    try {
      const result = await reserved.proxy.bind({ slug: 'demo', hostname: 'auth.example.com', port: 3300, actorUserId: 'usr_owner' });
      expect(result).toMatchObject({ ok: false, reason: 'hostname_taken' });
      expect(reserved.admin.posted).toHaveLength(0);
      expect(reserved.store.snapshot()).toHaveLength(0);
      expect(reserved.audit.events.at(-1)).toMatchObject({ result: 'fail', metadata: expect.objectContaining({ reason: 'hostname_taken', platform: 'auth' }) });
    } finally {
      reserved.cleanup();
    }
  });

  it('wraps CaddyUnreachableError as caddy_unreachable and does not persist a row', async () => {
    h.admin.postThrows = new CaddyUnreachableError(
      'http://127.0.0.1:2019/config/...',
      'network',
      new Error('ECONNREFUSED'),
    );
    const result = await h.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    expect(result).toMatchObject({ ok: false, reason: 'caddy_unreachable' });
    expect(h.store.snapshot()).toHaveLength(0);
    expect(h.audit.events.at(-1)).toMatchObject({
      result: 'fail',
      metadata: expect.objectContaining({ kind: 'network' }),
    });
  });

  it('wraps CaddyApiError as caddy_unreachable with kind=api_error', async () => {
    h.admin.postThrows = new CaddyApiError(
      'POST',
      'http://127.0.0.1:2019/config/...',
      400,
      'bad route',
    );
    const result = await h.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    expect(result).toMatchObject({ ok: false, reason: 'caddy_unreachable' });
    expect(h.audit.events.at(-1)).toMatchObject({
      result: 'fail',
      metadata: expect.objectContaining({ kind: 'api_error' }),
    });
  });

  it('lowercases the hostname before sending to Caddy and persisting', async () => {
    const result = await h.proxy.bind({
      slug: 'demo',
      hostname: 'Demo.Example.COM',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    expect(result.ok).toBe(true);
    expect(h.admin.posted[0].match?.[0]?.host).toEqual(['demo.example.com']);
    expect(h.store.snapshot()[0].hostname).toBe('demo.example.com');
  });
});

describe('CaddyProxy.unbind', () => {
  let h: Harness;
  beforeEach(() => {
    h = makeHarness();
  });
  afterEach(() => h.cleanup());

  it('happy path: deletes route from Caddy and soft-removes the row', async () => {
    const bound = await h.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    if (!bound.ok) throw new Error('precondition failed');

    const result = await h.proxy.unbind({
      slug: 'demo',
      hostname: 'demo.example.com',
      actorUserId: 'usr_owner',
    });

    expect(result).toEqual({ ok: true, appDomainId: bound.appDomainId });
    expect(h.admin.deleted).toEqual([bound.caddyRouteId]);
    const row = h.store.snapshot()[0];
    expect(row.removedAt).not.toBeNull();
    expect(row.certStatus).toBe('removed');
    expect(row.caddyRouteId).toBeNull();
    expect(h.audit.events.at(-1)).toMatchObject({
      action: 'domain_unbind',
      result: 'success',
    });
  });

  it('returns domain_not_found when no active row matches', async () => {
    const result = await h.proxy.unbind({
      slug: 'demo',
      hostname: 'nope.example.com',
      actorUserId: 'usr_owner',
    });
    expect(result).toMatchObject({ ok: false, reason: 'domain_not_found' });
    expect(h.admin.deleted).toHaveLength(0);
  });

  it('emits partial audit + still soft-removes when Caddy delete throws', async () => {
    const bound = await h.proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    if (!bound.ok) throw new Error('precondition failed');

    h.admin.deleteThrows = new CaddyApiError(
      'DELETE',
      'http://127.0.0.1:2019/id/...',
      500,
      'caddy reloading',
    );

    const result = await h.proxy.unbind({
      slug: 'demo',
      hostname: 'demo.example.com',
      actorUserId: 'usr_owner',
    });

    expect(result).toMatchObject({ ok: true });
    expect(h.store.snapshot()[0].removedAt).not.toBeNull();
    expect(h.audit.events.at(-1)).toMatchObject({
      action: 'domain_unbind',
      result: 'partial',
      metadata: expect.objectContaining({ stage: 'caddy_delete' }),
    });
  });
});

describe('CaddyProxy.status', () => {
  let h: Harness;
  beforeEach(() => {
    h = makeHarness();
  });
  afterEach(() => h.cleanup());

  it('returns only active rows by default and includes removed when asked', async () => {
    const a = await h.proxy.bind({
      slug: 'demo',
      hostname: 'a.example.com',
      port: 3300,
      actorUserId: 'usr_owner',
    });
    await h.proxy.bind({
      slug: 'demo',
      hostname: 'b.example.com',
      port: 3301,
      actorUserId: 'usr_owner',
    });
    if (!a.ok) throw new Error('precondition failed');
    await h.proxy.unbind({
      slug: 'demo',
      hostname: 'a.example.com',
      actorUserId: 'usr_owner',
    });

    const active = await h.proxy.status('demo');
    expect(active.map((r) => r.hostname)).toEqual(['b.example.com']);

    const all = await h.proxy.status('demo', { includeRemoved: true });
    expect(all.map((r) => r.hostname).sort()).toEqual(
      ['a.example.com', 'b.example.com'].sort(),
    );
  });
});
