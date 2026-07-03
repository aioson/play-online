// QA Gate D round 1 — regression tests for findings logged in
// .aioson/plans/aioson-play-online/corrections-2026-05-23.md
//
// Each test is initially marked `.fails` so the suite stays green while
// @dev applies the fix. @dev removes `.fails` after C-XX is implemented
// and the test runs as a real regression.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CaddyProxy,
  HostnameLock,
  type AppDomainRecord,
  type AppDomainStoreLike,
  type CreateAppDomainInput,
  type ListBySlugOptions,
  type UpdateCertStatusPatch,
} from '../../src/caddy/index.js';
import type {
  CaddyAdminClient,
  CaddyCertificate,
} from '../../src/caddy/admin-client.js';
import type { CaddyRoute } from '../../src/caddy/types.js';
import type { CertJobStoreLike } from '../../src/cert-jobs/prisma-adapter.js';
import type { AuditEvent } from '../../src/audit/types.js';

// ---- minimal harness ----------------------------------------------------

class StubAdmin implements CaddyAdminClient {
  async postRoute(route: CaddyRoute) {
    return { routeId: route['@id'] };
  }
  async deleteRoute(_: string): Promise<void> {}
  async getRoute(_: string): Promise<CaddyRoute | null> {
    return null;
  }
  async listCertificates(): Promise<CaddyCertificate[]> {
    return [];
  }
  async reloadConfig(_: unknown): Promise<void> {}
}

class InMemoryAppDomainStore implements AppDomainStoreLike {
  private rows = new Map<bigint, AppDomainRecord>();
  private nextId = 1n;
  async createActive(input: CreateAppDomainInput): Promise<AppDomainRecord> {
    const id = this.nextId++;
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
      boundAt: new Date(),
      removedAt: null,
      updatedAt: new Date(),
    };
    this.rows.set(id, row);
    return row;
  }
  async findActiveByHostname(hostname: string): Promise<AppDomainRecord | null> {
    for (const r of this.rows.values()) {
      if (r.hostname === hostname.toLowerCase() && r.removedAt === null) return r;
    }
    return null;
  }
  async findActiveBySlugAndHostname(
    _slug: string,
    hostname: string,
  ): Promise<AppDomainRecord | null> {
    for (const r of this.rows.values()) {
      if (r.hostname === hostname.toLowerCase() && r.removedAt === null) return r;
    }
    return null;
  }
  async listBySlug(_slug: string, _opts?: ListBySlugOptions): Promise<AppDomainRecord[]> {
    return [...this.rows.values()];
  }
  async softRemove(id: bigint): Promise<void> {
    const row = this.rows.get(id);
    if (row) {
      row.removedAt = new Date();
      row.certStatus = 'removed';
      row.caddyRouteId = null;
    }
  }
  async updateCertStatus(_: bigint, __: UpdateCertStatusPatch): Promise<void> {}
}

// Legacy Caddy proxy/domain regression suite — evidência de não-regressão pós-Docker (AC-dip-001, AC-dip-PM-01).
describe('QA regression — Phase 2 corrections plan 2026-05-23', () => {
  let lockDir: string;
  beforeEach(() => {
    lockDir = mkdtempSync(join(tmpdir(), 'qa-regression-proxy-'));
  });
  afterEach(() => rmSync(lockDir, { recursive: true, force: true }));

  // ----- H-01 — BR-CP-05: CaddyProxy.unbind must abandon pending cert-jobs.
  //
  // C-01 (slice 26): certJobStore added to CaddyProxyOptions + invoked
  // after softRemove. Regression runs for real (no `.fails`).
  it('H-01: CaddyProxy.unbind invokes certJobStore.abandonByDomain with the unbound app_domain_id', async () => {
    const audit = { log: (_: AuditEvent) => undefined };
    const store = new InMemoryAppDomainStore();
    const abandonSpy = vi.fn().mockResolvedValue(1);
    const certJobStore: Partial<CertJobStoreLike> = {
      abandonByDomain: abandonSpy,
    };

    const proxy = new CaddyProxy({
      admin: new StubAdmin(),
      store,
      appLookup: {
        async bySlug() {
          return { id: 10n, slug: 'demo' };
        },
      },
      hostnameLock: new HostnameLock({ lockDir, staleMs: 5_000 }),
      audit,
      certJobStore: certJobStore as CertJobStoreLike,
    });

    const bound = await proxy.bind({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      actorUserId: 'usr_e2e',
    });
    if (!bound.ok) throw new Error('precondition: bind must succeed');

    const result = await proxy.unbind({
      slug: 'demo',
      hostname: 'demo.example.com',
      actorUserId: 'usr_e2e',
    });
    expect(result.ok).toBe(true);

    // The fix: unbind must abandon pending CertJobs targeting this
    // app_domain row. The expected appDomainId is the one returned by
    // bind() (deterministic id since InMemoryAppDomainStore assigns 1n
    // to the first row).
    expect(abandonSpy).toHaveBeenCalledTimes(1);
    expect(abandonSpy).toHaveBeenCalledWith(
      bound.appDomainId,
      expect.any(String),
      expect.any(Date),
    );
  });
});
