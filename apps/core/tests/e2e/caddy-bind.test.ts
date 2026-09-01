// Harness criterion C3 — Caddy admin bind round-trip against a real Caddy.
//
// Skipped unless E2E_CADDY=1 AND E2E_DB=1. Operator runs locally:
//   1. Boot Caddy with the stub config:
//        sudo caddy run --config scripts/caddy.json.stub
//      (or any config exposing admin API on 127.0.0.1:2019 and srv0 router)
//   2. Boot MariaDB / Postgres + apply migrations.
//   3. CADDY_ADMIN_URL=http://127.0.0.1:2019 \
//      E2E_DB=1 E2E_CADDY=1 \
//      DATABASE_URL='mysql://...' \
//      pnpm --filter @aioson-play-online/core test tests/e2e/caddy-bind.test.ts
//
// What this exercises (real, not mocked):
//   - HttpCaddyAdminClient round-trip against a live Caddy admin API.
//   - CaddyProxy.bind → postRoute lands in Caddy + INSERT app_domains.
//   - admin-client.getRoute reads the persisted route back.
//   - CaddyProxy.unbind → deleteRoute + soft-remove app_domains.
//
// What we do NOT exercise here:
//   - Let's Encrypt cert issuance (DNS required + ACME staging credentials —
//     out-of-scope for CI runners; operator-verified manually in docs).
//   - Cert renewal (slice 19 CertWatcher unit test covers the logic).
//
// Harness C3 status: `documented` — the operator runs this end-to-end on
// a host with Caddy installed and a hostname that resolves to localhost.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  CaddyProxy,
  HostnameLock,
  HttpCaddyAdminClient,
  PrismaAppDomainStore,
} from '../../src/caddy/index.js';
import { AuditLogger, PrismaAuditAdapter } from '../../src/audit/index.js';
import { describeResult } from '../helpers/describe-result.js';

const ENABLED = process.env.E2E_CADDY === '1' && process.env.E2E_DB === '1';
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const CADDY_ADMIN_URL = process.env.CADDY_ADMIN_URL ?? 'http://127.0.0.1:2019';
const SLUG = `e2e-bind-${Date.now()}`;
const HOSTNAME = `${SLUG}.local`;

describe.skipIf(!ENABLED)('E2E — Caddy bind/unbind round-trip (C3)', () => {
  let prisma: PrismaClient;
  let lockDir: string;
  let appId: bigint;
  let admin: HttpCaddyAdminClient;
  let proxy: CaddyProxy;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });
    lockDir = mkdtempSync(join(tmpdir(), 'caddy-e2e-bind-'));

    // Clean state for re-runs.
    await prisma.app.deleteMany({ where: { slug: { startsWith: 'e2e-bind-' } } });

    admin = new HttpCaddyAdminClient({ baseURL: CADDY_ADMIN_URL, timeoutMs: 5_000 });
    const audit = new AuditLogger({ adapter: new PrismaAuditAdapter(prisma) });

    proxy = new CaddyProxy({
      admin,
      store: new PrismaAppDomainStore(prisma),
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
  }, 30_000);

  afterAll(async () => {
    try {
      await prisma.appDomain.deleteMany({ where: { hostname: HOSTNAME } });
      await prisma.installAuditLog.deleteMany({ where: { appSlug: SLUG } });
      await prisma.app.delete({ where: { id: appId } }).catch(() => undefined);
    } finally {
      await prisma.$disconnect();
      rmSync(lockDir, { recursive: true, force: true });
    }
  }, 30_000);

  it('bind posts the route, persists app_domains row, and admin returns it', async () => {
    const result = await proxy.bind({
      slug: SLUG,
      hostname: HOSTNAME,
      port: 3300,
      actorUserId: 'usr_e2e',
    });
    expect(result.ok, describeResult(result)).toBe(true);
    if (!result.ok) return;

    // DB: row persisted with caddy_route_id matching our deterministic @id.
    const row = await prisma.appDomain.findFirst({
      where: { hostname: HOSTNAME },
    });
    expect(row).not.toBeNull();
    expect(row!.caddyRouteId).toBe(result.caddyRouteId);
    expect(row!.certStatus).toBe('pending');

    // Caddy: admin returns the route we just posted.
    const caddyRoute = await admin.getRoute(result.caddyRouteId);
    expect(caddyRoute).not.toBeNull();
    expect(caddyRoute?.['@id']).toBe(result.caddyRouteId);
    expect(caddyRoute?.match?.[0]?.host).toEqual([HOSTNAME.toLowerCase()]);
  }, 30_000);

  it('unbind removes from Caddy AND soft-removes the app_domains row', async () => {
    const result = await proxy.unbind({
      slug: SLUG,
      hostname: HOSTNAME,
      actorUserId: 'usr_e2e',
    });
    expect(result.ok, describeResult(result)).toBe(true);

    // DB: row still exists (soft-delete preserves history) but removed_at != null.
    const row = await prisma.appDomain.findFirst({
      where: { hostname: HOSTNAME },
      orderBy: { boundAt: 'desc' },
    });
    expect(row).not.toBeNull();
    expect(row!.removedAt).not.toBeNull();
    expect(row!.certStatus).toBe('removed');
    expect(row!.caddyRouteId).toBeNull();

    // Caddy: getRoute by the route id now returns null.
    if (result.ok) {
      // We stored the routeId before softRemove cleared it from the row;
      // reconstruct via the deterministic id helper indirectly by listing
      // the active row's caddyRouteId — but that's now null. The reliable
      // check is admin.getRoute(<expected id>) === null. We rebuild the id:
      const { buildRouteId } = await import('../../src/caddy/route-builder.js');
      const expectedId = buildRouteId(SLUG, HOSTNAME);
      const stillThere = await admin.getRoute(expectedId);
      expect(stillThere).toBeNull();
    }
  }, 30_000);
});
