// Harness criterion C4 — Fallback HTTPS fail → HTTP-only + CertJob retry.
//
// Skipped unless E2E_DB is set. CI runs this against the same MariaDB
// service as cli-install.test.ts (slice 12). Locally:
//   E2E_DB=1 DATABASE_URL='mysql://...' pnpm --filter @aioson-play-online/core \
//     test tests/e2e/caddy-fallback.test.ts
//
// Strategy: Caddy admin is mocked (no Caddy process required) — the
// "cert not issued in 90s" condition is simulated by the mock returning
// zero certs initially, then "publishing" the cert by returning it on a
// later call. We exercise the cert-job promotion lifecycle end-to-end
// against real MariaDB:
//   1. proxy.bind succeeds → app_domains row + initial cert-job enqueued
//   2. CertJobScheduler.runNow (cert absent) → job stays pending,
//      attempts=1, next_retry_at = now + policy[1] (5 min);
//      AppDomain.cert_status stays 'pending'; audit cert_failed emitted
//   3. Mock starts returning the cert + we advance the scheduler clock to
//      "now + 5min" → runNow promotes the job to issued; AppDomain flips
//      to cert_status=issued; audit cert_issued emitted

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { HostnameLock } from '../../src/caddy/hostname-lock.js';
import {
  PrismaAppDomainStore,
  type AppDomainStoreLike,
} from '../../src/caddy/prisma-adapter.js';
import { CaddyProxy } from '../../src/caddy/proxy.js';
import type {
  CaddyAdminClient,
  CaddyCertificate,
} from '../../src/caddy/admin-client.js';
import type { CaddyRoute } from '../../src/caddy/types.js';
import {
  CertJobScheduler,
  DefaultRetryPolicy,
  PrismaCertJobStore,
  RETRY_SCHEDULE_MS,
  type CertIssueOutcome,
  type CertJobRecord,
} from '../../src/cert-jobs/index.js';
import { AuditLogger, PrismaAuditAdapter } from '../../src/audit/index.js';
import { describeResult } from '../helpers/describe-result.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ENABLED = process.env.E2E_DB === '1';
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const SLUG = `e2e-fallback-${Date.now()}`;
const HOSTNAME = `${SLUG}.example.com`;

// Mock admin client that exposes a settable list of certs. Used by both the
// CertJobScheduler executor (slice 20 buildCaddyProbeExecutor) and by the
// proxy.bind path (postRoute is recorded but no Caddy is contacted).
class MockAdmin implements CaddyAdminClient {
  certs: CaddyCertificate[] = [];
  routes = new Map<string, CaddyRoute>();
  async postRoute(route: CaddyRoute): Promise<{ routeId: string }> {
    this.routes.set(route['@id'], route);
    return { routeId: route['@id'] };
  }
  async deleteRoute(routeId: string): Promise<void> {
    this.routes.delete(routeId);
  }
  async getRoute(routeId: string): Promise<CaddyRoute | null> {
    return this.routes.get(routeId) ?? null;
  }
  async listCertificates(): Promise<CaddyCertificate[]> {
    return [...this.certs];
  }
  async reloadConfig(_: unknown): Promise<void> {}
}

// Probe executor mirrors services.ts buildCaddyProbeExecutor but exposed
// here so the test can inject its own clock-aware version.
function buildProbeExecutor(admin: CaddyAdminClient) {
  return async (job: CertJobRecord): Promise<CertIssueOutcome> => {
    const target = job.hostname.toLowerCase();
    const certs = await admin.listCertificates();
    for (const cert of certs) {
      if (cert.subjects.some((s) => s.toLowerCase() === target)) {
        return {
          kind: 'issued',
          certIssuer: cert.issuer ?? 'unknown',
          expiresAt: cert.notAfter,
          challenge: job.challenge,
        };
      }
    }
    return { kind: 'failed', lastError: 'cert not yet present in Caddy' };
  };
}

describe.skipIf(!ENABLED)('E2E — Caddy fallback + cert-job retry (C4)', () => {
  let prisma: PrismaClient;
  let lockDir: string;
  let appId: bigint;
  let admin: MockAdmin;
  let appDomainStore: AppDomainStoreLike;
  let proxy: CaddyProxy;
  let scheduler: CertJobScheduler;
  let audit: AuditLogger;
  let nowRef = new Date();

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });
    lockDir = mkdtempSync(join(tmpdir(), 'caddy-e2e-fallback-'));

    // Clean state for re-runs.
    await prisma.app.deleteMany({ where: { slug: { startsWith: 'e2e-fallback-' } } });

    audit = new AuditLogger({ adapter: new PrismaAuditAdapter(prisma) });
    admin = new MockAdmin();
    appDomainStore = new PrismaAppDomainStore(prisma);
    proxy = new CaddyProxy({
      admin,
      store: appDomainStore,
      appLookup: {
        async bySlug(slug) {
          const row = await prisma.app.findUnique({
            where: { slug },
            select: { id: true, slug: true },
          });
          return row ? { id: row.id, slug: row.slug } : null;
        },
      },
      hostnameLock: new HostnameLock({ lockDir, staleMs: 5_000 }),
      audit,
    });

    // Persist a fixture App row so proxy.bind can resolve it.
    const app = await prisma.app.create({
      data: {
        slug: SLUG,
        version: '1.0.0',
        manifestSchemaVersion: '1.0',
        installDir: `/tmp/${SLUG}`,
        manifestSnapshot: { slug: SLUG, version: '1.0.0' } as object,
        status: 'running',
      },
    });
    appId = app.id;

    scheduler = new CertJobScheduler({
      store: new PrismaCertJobStore(prisma),
      appDomainStore,
      executor: buildProbeExecutor(admin),
      audit,
      policy: new DefaultRetryPolicy(),
      now: () => nowRef,
      slugForApp: async () => SLUG,
    });
  }, 60_000);

  afterAll(async () => {
    try {
      await prisma.certJob.deleteMany({ where: { hostname: HOSTNAME } });
      await prisma.appDomain.deleteMany({ where: { hostname: HOSTNAME } });
      await prisma.installAuditLog.deleteMany({ where: { appSlug: SLUG } });
      await prisma.app.delete({ where: { id: appId } }).catch(() => undefined);
    } finally {
      await prisma.$disconnect();
      rmSync(lockDir, { recursive: true, force: true });
    }
  }, 60_000);

  it('bind → CertJobScheduler retries on cert absence, then promotes when cert appears', async () => {
    // ----------- Step 1: bind succeeds (route in Caddy mock + DB row) -----------
    const bindResult = await proxy.bind({
      slug: SLUG,
      hostname: HOSTNAME,
      port: 3300,
      actorUserId: 'usr_e2e',
    });
    expect(bindResult.ok, describeResult(bindResult)).toBe(true);
    if (!bindResult.ok) return;
    expect(bindResult.certStatus).toBe('pending');

    const domainRow = await prisma.appDomain.findFirst({
      where: { hostname: HOSTNAME },
    });
    expect(domainRow).not.toBeNull();
    expect(domainRow!.certStatus).toBe('pending');

    // Manually enqueue the initial CertJob the way LifecycleInstall (slice 21)
    // would. We're testing the cert-job lifecycle in isolation, not the full
    // install path (slice 12 covers that).
    nowRef = new Date('2026-05-23T10:00:00Z');
    await prisma.certJob.create({
      data: {
        appId,
        appDomainId: domainRow!.id,
        hostname: HOSTNAME,
        status: 'pending',
        challenge: 'http_01',
        attempts: 0,
        nextRetryAt: new Date(nowRef.getTime() - 1_000), // already due
      },
    });

    // ----------- Step 2: tick #1, cert absent → retry scheduled -----------
    admin.certs = []; // simulate "Caddy hasn't issued yet (DNS not propagated)"
    const tick1 = await scheduler.runNow();
    expect(tick1.outcome).toBe('retry');

    const jobAfterTick1 = await prisma.certJob.findFirst({
      where: { hostname: HOSTNAME },
    });
    expect(jobAfterTick1).not.toBeNull();
    expect(jobAfterTick1!.status).toBe('pending');
    expect(jobAfterTick1!.attempts).toBe(1);
    // policy[1] = 5min after attempts becomes 1
    const expectedNext = nowRef.getTime() + RETRY_SCHEDULE_MS[1]!;
    expect(jobAfterTick1!.nextRetryAt?.getTime()).toBe(expectedNext);
    expect(jobAfterTick1!.lastError).toMatch(/cert not yet/);

    // AppDomain remains pending (BR: retry doesn't mutate cert_status).
    const domainAfterTick1 = await prisma.appDomain.findFirst({
      where: { hostname: HOSTNAME },
    });
    expect(domainAfterTick1!.certStatus).toBe('pending');

    // ----------- Step 3: cert appears + advance clock → promote to issued -----------
    nowRef = new Date(expectedNext + 1_000); // past nextRetryAt
    admin.certs = [
      {
        subjects: [HOSTNAME],
        notAfter: new Date('2026-08-23T10:00:00Z'),
        issuer: 'lets-encrypt-staging',
      },
    ];

    const tick2 = await scheduler.runNow();
    expect(tick2.outcome).toBe('issued');

    const jobAfterTick2 = await prisma.certJob.findFirst({
      where: { hostname: HOSTNAME },
    });
    expect(jobAfterTick2!.status).toBe('issued');
    expect(jobAfterTick2!.lastError).toBeNull();

    const domainAfterTick2 = await prisma.appDomain.findFirst({
      where: { hostname: HOSTNAME },
    });
    expect(domainAfterTick2!.certStatus).toBe('issued');
    expect(domainAfterTick2!.certIssuer).toBe('lets-encrypt-staging');
    expect(domainAfterTick2!.expiresAt?.toISOString()).toBe(
      '2026-08-23T10:00:00.000Z',
    );
    expect(domainAfterTick2!.lastRenewAt).not.toBeNull();

    // ----------- Audit chain has cert_failed (tick 1) + cert_issued (tick 2) -----------
    // `AuditLogger.log()` is fire-and-forget by spec ("audit fail silently se
    // DB cair"), so the cert_issued row from tick 2 is still in flight when we
    // query — tick 1's row only landed in time because a dozen awaits followed
    // it. Flush is the API the logger exposes for exactly this. QA-FINDING-06.
    await audit.flush();
    const auditRows = await prisma.installAuditLog.findMany({
      where: { appSlug: SLUG, action: { in: ['cert_failed', 'cert_issued'] } },
      orderBy: { timestamp: 'asc' },
    });
    expect(auditRows.some((r) => r.action === 'cert_failed' && r.result === 'fail')).toBe(true);
    expect(auditRows.some((r) => r.action === 'cert_issued' && r.result === 'success')).toBe(true);
  }, 60_000);
});
