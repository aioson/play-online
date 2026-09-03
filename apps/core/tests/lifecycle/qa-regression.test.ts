// QA regression tests — Phase 1 Gate D (2026-05-22).
//
// Originally written by @qa with `it.fails(...)` to document H-01 (`npm ci`
// gated on `start` script instead of `package.json`) and H-02 (BR-RC-03
// state machine not enforced). @dev applied corrections C-01 + C-02 from
// `.aioson/plans/aioson-play-online/corrections-2026-05-22.md`; these tests
// now run as regular regressions and must stay green.

import http from 'node:http';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LifecycleInstall, type InstallDeps } from '../../src/lifecycle/install.js';
import { LifecycleRestart, type RestartDeps } from '../../src/lifecycle/restart.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import type {
  Downloader,
  Extractor,
  EnvWriter,
  PortAllocatorLike,
  ScriptRunner,
} from '../../src/lifecycle/ports.js';

// ---- shared fakes (mirrored from install.test.ts, restart.test.ts) ----

interface FakeAppRow {
  id: bigint;
  slug: string;
  status: string;
  lastStartedAt: Date | null;
}

class FakeInstallPrisma {
  private nextAppId = 1n;
  readonly apps = new Map<bigint, FakeAppRow>();
  readonly runtimes = new Map<bigint, { appId: bigint }>();

  app = {
    create: vi.fn(async ({ data }: { data: { slug: string } }) => {
      const id = this.nextAppId++;
      this.apps.set(id, { id, slug: data.slug, status: 'installing', lastStartedAt: null });
      return { id };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<FakeAppRow> }) => {
      const row = this.apps.get(where.id);
      if (!row) throw new Error(`app ${where.id} not found`);
      Object.assign(row, data);
      return row;
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.apps.delete(where.id);
      this.runtimes.delete(where.id);
    }),
  };
  appRuntime = {
    create: vi.fn(async ({ data }: { data: { appId: bigint } }) => {
      this.runtimes.set(data.appId, data);
      return data;
    }),
    update: vi.fn(async () => undefined),
  };
  $transaction = vi.fn(async (ops: unknown[]) => Promise.all(ops));
}

class CapturingAuditAdapter implements AuditAdapter {
  readonly events: AuditEvent[] = [];
  async write(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
  async deleteOlderThan(): Promise<number> {
    return 0;
  }
}

function makePm2Client(extra: Partial<Pm2ClientLike> = {}): Pm2ClientLike {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    startEcosystem: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    describe: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    dump: vi.fn().mockResolvedValue(undefined),
    ...extra,
  };
}

// HTTP listener helpers
const SERVERS: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    SERVERS.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))),
  );
});

function startHealthyServer(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    server.once('error', reject);
    server.once('listening', () => {
      SERVERS.push(server);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

// =============================================================================
// H-01 — install orchestrator skips `npm ci` when the app has dependencies
// but no `start` script (e.g., the operator passes pm2Script: node ./dist/...).
// AC-RC-08 says install runs npm ci whenever package.json exists; using the
// `start` script as a proxy is wrong.
// =============================================================================

// Legacy PM2 lifecycle regression suite — evidência de não-regressão pós-Docker (AC-dip-001, AC-dip-PM-01).
describe('H-01 — npm ci must run when package.json exists, even without `start` script', () => {
  it(
    'invokes scripts.run with npm ci when package.json exists but `start` script is absent',
    async () => {
      const installRoot = mkdtempSync(join(tmpdir(), 'qa-h01-'));
      const { port } = { port: await startHealthyServer() };

      // Realistic ScriptRunner: hasNpmScript('start') => false (no start)
      // but a real `package.json` is present (so npm ci IS required).
      // We seed the installDir before extract by stubbing the extractor.
      const slug = 'depsy';
      const installDir = join(installRoot, 'apps', slug);

      const scripts: ScriptRunner = {
        run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 }),
        hasPackageJson: vi.fn().mockResolvedValue(true),
        hasNpmScript: vi.fn(async (_cwd, name) => {
          // No `start` script, no `build` script — but package.json exists.
          if (name === 'start') return false;
          if (name === 'build') return false;
          return false;
        }),
        hasPrismaSchema: vi.fn().mockResolvedValue(false),
      };
      const extractor: Extractor = {
        extract: vi.fn(async () => {
          mkdirSync(installDir, { recursive: true });
          // Realistic: package.json present with deps, but no start script.
          writeFileSync(
            join(installDir, 'package.json'),
            JSON.stringify({
              name: slug,
              version: '1.0.0',
              dependencies: { lodash: '4.17.21' },
            }),
          );
        }),
      };

      const prisma = new FakeInstallPrisma();
      const auditAdapter = new CapturingAuditAdapter();
      const audit = new AuditLogger({ adapter: auditAdapter });
      const pm2 = new Pm2AppWrapper({ client: makePm2Client() });
      const portAllocator: PortAllocatorLike = {
        allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }),
      };
      const downloader: Downloader = {
        download: vi.fn().mockResolvedValue({ tarballPath: '/tmp/x.tgz', sha256: 'sha', bytes: 0 }),
      };
      const envWriter: EnvWriter = { write: vi.fn().mockResolvedValue(undefined) };

      const deps: InstallDeps = {
        prisma: prisma as unknown as InstallDeps['prisma'],
        portAllocator,
        pm2,
        audit,
        downloader,
        extractor,
        scripts,
        envWriter,
      };

      const result = await new LifecycleInstall(deps).install({
        manifest: { slug, version: '1.0.0' },
        source: `${slug}@1.0.0`,
        actorUserId: 'usr_1',
        env: {},
        installRoot,
        readyTimeoutMs: 2_000,
        // Operator launches with a direct node command — no `npm start` needed.
        pm2Script: { command: 'node', args: ['./server.js'] },
      });

      // Post-C-01: npm ci runs because hasPackageJson returns true,
      // regardless of whether `start` script exists.
      expect(result.ok).toBe(true);
      const calls = (scripts.run as ReturnType<typeof vi.fn>).mock.calls;
      const ranNpmCi = calls.some(
        (c) => c[0]?.command === 'npm' && Array.isArray(c[0]?.args) && c[0].args[0] === 'ci',
      );
      expect(ranNpmCi).toBe(true);
    },
  );
});

// =============================================================================
// H-02 — LifecycleRestart.start/stop/restart do not enforce BR-RC-03
// (App status state machine). E.g., start() on an app already in
// 'uninstalling' should reject — currently it issues pm2.restart and
// rewrites status to 'running', resurrecting a row about to be deleted.
// =============================================================================

class StatefulPrisma {
  apps = new Map<string, { id: bigint; slug: string; status: string }>();
  app = {
    findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => {
      const row = this.apps.get(where.slug);
      // The real Prisma returns the full row; mimic select but include status
      // so the orchestrator can branch on it once the fix lands.
      return row ? { id: row.id, slug: row.slug, status: row.status } : null;
    }),
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id?: bigint; slug?: string };
        data: Partial<{ status: string; lastStartedAt: Date }>;
      }) => {
        for (const row of this.apps.values()) {
          if (
            (where.id !== undefined && row.id === where.id) ||
            (where.slug !== undefined && row.slug === where.slug)
          ) {
            Object.assign(row, data);
            return row;
          }
        }
        throw new Error('not found');
      },
    ),
  };
}

function makeRestartDeps(prisma: StatefulPrisma, pm2Client: Pm2ClientLike) {
  const auditAdapter = new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const pm2 = new Pm2AppWrapper({ client: pm2Client });
  const deps: RestartDeps = {
    prisma: prisma as unknown as RestartDeps['prisma'],
    pm2,
    audit,
  };
  return { deps, auditAdapter };
}

describe('H-02 — state machine BR-RC-03 enforcement', () => {
  it('rejects start() when status is uninstalling', async () => {
    const prisma = new StatefulPrisma();
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status: 'uninstalling' });
    const pm2Client = makePm2Client();
    const { deps, auditAdapter } = makeRestartDeps(prisma, pm2Client);

    const result = await new LifecycleRestart(deps).start({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    // EXPECTED (post-fix): rejected; pm2 untouched; audit row marked 'fail'
    // with metadata.invalid_transition = true.
    // CURRENT (broken): pm2.restart called, status flipped back to 'running',
    // audit row says 'success'.
    expect(result.ok).toBe(false);
    expect(pm2Client.restart).not.toHaveBeenCalled();
    expect(prisma.apps.get('demo')?.status).toBe('uninstalling');
    await deps.audit.flush();
    expect(auditAdapter.events.at(-1)).toMatchObject({
      action: 'start',
      result: 'fail',
    });
  });

  it('rejects stop() when status is already stopped', async () => {
    const prisma = new StatefulPrisma();
    prisma.apps.set('demo', { id: 1n, slug: 'demo', status: 'stopped' });
    const pm2Client = makePm2Client();
    const { deps } = makeRestartDeps(prisma, pm2Client);

    const result = await new LifecycleRestart(deps).stop({
      slug: 'demo',
      actorUserId: 'usr_1',
    });

    // EXPECTED (post-fix): stop() on already-stopped is a no-op; pm2 not called.
    // CURRENT: pm2.stop called blindly even though the app isn't running.
    expect(result.ok).toBe(false);
    expect(pm2Client.stop).not.toHaveBeenCalled();
  });
});
