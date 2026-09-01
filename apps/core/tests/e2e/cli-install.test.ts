// Harness criterion C2 — full CLI install lifecycle end-to-end.
//
// Skipped unless E2E_DB is set. CI runs this against a fresh MariaDB service
// (see .github/workflows/ci.yml `e2e-smoke` job). Locally:
//   E2E_DB=1 DATABASE_URL='mysql://...' pnpm --filter @aioson-play-online/core \
//     test tests/e2e/cli-install.test.ts
//
// What we exercise (real, not mocked):
//   - PrismaClient against MariaDB (migrations applied beforehand)
//   - PortAllocator-Node with file lock + bind-check
//   - Pm2AppWrapper against a real PM2 daemon
//   - LifecycleInstall full 13-step orchestrator
//   - LocalSourceDownloader + TarExtractor against a packed fixture
//   - Default ExecFileScriptRunner running `npm ci`
//   - HTTP healthcheck against the spawned fixture
//   - LifecycleUninstall full cleanup
//
// What we do NOT exercise here:
//   - install.sh itself (no systemd in GHA runner — see docs/e2e-smoke.md)
//   - PM2 launchBus → CrashPolicy wiring (deferred; unit tests cover the policy)

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';

import { buildServices, type AppServices } from '../../src/api/services.js';
import { createPm2Client, type Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import { LocalSourceDownloader } from '../../src/cli/runners/local-source-downloader.js';
import { TarExtractor } from '../../src/cli/runners/tar-extractor.js';
import { buildDemoTarball } from '../fixtures/build-fixture.mjs';
import { describeResult } from '../helpers/describe-result.js';

const ENABLED = process.env.E2E_DB === '1';
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const ACTOR = 'usr_e2e';
const SLUG = `demo-${Date.now()}`;

describe.skipIf(!ENABLED)('E2E — CLI install lifecycle (C2)', () => {
  let installRoot: string;
  let prisma: PrismaClient;
  let pm2: Pm2ClientLike;
  let services: AppServices;

  beforeAll(async () => {
    installRoot = mkdtempSync(join(tmpdir(), 'e2e-root-'));
    prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });
    pm2 = await createPm2Client();
    services = buildServices({
      prisma,
      pm2Client: pm2,
      installRoot,
      portLockPath: join(installRoot, 'locks', 'port-allocator.lock'),
      downloader: new LocalSourceDownloader(),
      extractor: new TarExtractor(),
    });

    // Ensure a clean slate so re-runs in the same DB don't trip UNIQUE(slug).
    await prisma.app.deleteMany({ where: { slug: { startsWith: 'demo-' } } });
  }, 60_000);

  afterAll(async () => {
    // Best-effort cleanup — leave nothing running in the PM2 daemon.
    try {
      await services.pm2.remove(SLUG);
    } catch {
      /* fine, may already be gone */
    }
    pm2.disconnect();
    await prisma.$disconnect();
    rmSync(installRoot, { recursive: true, force: true });
  }, 60_000);

  it('installs, runs, stops, and uninstalls a fixture app end-to-end', async () => {
    // 1. Build the fixture tarball into the tmp install root.
    const tarballPath = join(installRoot, 'fixture.tgz');
    await buildDemoTarball(tarballPath);

    // 2. Install — orchestrator runs the full 13-step lifecycle.
    const installed = await services.install.install({
      manifest: { slug: SLUG, version: '1.0.0' },
      source: tarballPath,
      actorUserId: ACTOR,
      env: { NODE_ENV: 'production' },
      installRoot,
      readyTimeoutMs: 15_000,
    });
    expect(installed.ok, describeResult(installed)).toBe(true);
    if (!installed.ok) return;
    expect(installed.slug).toBe(SLUG);
    expect(installed.port).toBeGreaterThanOrEqual(3300);
    expect(installed.port).toBeLessThanOrEqual(3499);

    // 3. DB asserts — row exists, status running, port allocated, runtime row created.
    const appRow = await prisma.app.findUnique({
      where: { slug: SLUG },
      include: { ports: true, runtime: true },
    });
    expect(appRow).not.toBeNull();
    expect(appRow!.status).toBe('running');
    expect(appRow!.ports).toHaveLength(1);
    expect(appRow!.ports[0]!.port).toBe(installed.port);
    expect(appRow!.runtime?.pm2ProcessId).toBe(SLUG);

    // 4. HTTP — fixture should answer on the allocated port.
    const response = await fetch(`http://127.0.0.1:${installed.port}/api/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; slug: string };
    expect(body.ok).toBe(true);
    expect(body.slug).toBe('demo'); // matches fixture's index.js

    // 5. Stop — apps.status flips to stopped, audit row written.
    const stopped = await services.restart.stop({ slug: SLUG, actorUserId: ACTOR });
    expect(stopped.ok).toBe(true);
    const stoppedRow = await prisma.app.findUnique({ where: { slug: SLUG } });
    expect(stoppedRow?.status).toBe('stopped');

    // 6. Uninstall — destructive: row gone, install_dir gone, audit preserved.
    const removed = await services.uninstall.uninstall({ slug: SLUG, actorUserId: ACTOR });
    expect(removed.ok, describeResult(removed)).toBe(true);
    if (!removed.ok) return;

    const afterRemove = await prisma.app.findUnique({ where: { slug: SLUG } });
    expect(afterRemove).toBeNull();

    // Audit row should still be there with app_id = null and app_slug preserved.
    // Flush first: `AuditLogger.log()` is fire-and-forget by spec, so the
    // uninstall entry can still be in flight here. Same race that made the C4
    // test fail on its cert_issued assertion. QA-FINDING-06.
    await services.audit.flush();
    const auditRows = await prisma.installAuditLog.findMany({
      where: { appSlug: SLUG },
      orderBy: { timestamp: 'asc' },
    });
    expect(auditRows.length).toBeGreaterThan(0);
    expect(auditRows.some((r) => r.action === 'install' && r.result === 'success')).toBe(true);
    expect(auditRows.some((r) => r.action === 'uninstall')).toBe(true);
    // BR-RC-04 — app_id is NULL after hard delete but app_slug snapshot survives.
    const uninstallRows = auditRows.filter((r) => r.action === 'uninstall');
    expect(uninstallRows.every((r) => r.appSlug === SLUG)).toBe(true);
  }, 60_000);
});
