// Slice 21 — LifecycleInstall Phase 2 wiring (step 11.5 caddy_bind).
// Re-uses the lightweight scaffolding from install.test.ts patterns but
// keeps a self-contained test file so this slice can be reviewed atomically.

import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LifecycleInstall, type InstallDeps } from '../../src/lifecycle/install.js';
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
import type { CaddyProxy, BindResult } from '../../src/caddy/proxy.js';
import type {
  CertJobStoreLike,
  EnqueueInput,
} from '../../src/cert-jobs/prisma-adapter.js';

// --- minimal fakes -------------------------------------------------------

class FakePrisma {
  private nextAppId = 1n;
  readonly apps = new Map<bigint, { id: bigint; slug: string; status: string }>();
  readonly runtimes = new Map<bigint, { appId: bigint; pm2ProcessId: string | null }>();

  app = {
    create: vi.fn(async ({ data }: { data: { slug: string } }) => {
      const id = this.nextAppId++;
      this.apps.set(id, { id, slug: data.slug, status: 'installing' });
      return { id };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
      const row = this.apps.get(where.id);
      if (row) Object.assign(row, data);
      return row;
    }),
    delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
      this.apps.delete(where.id);
      this.runtimes.delete(where.id);
    }),
  };

  appRuntime = {
    create: vi.fn(async ({ data }: { data: { appId: bigint } }) => {
      this.runtimes.set(data.appId, { appId: data.appId, pm2ProcessId: null });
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

interface FakeCaddyHandle {
  proxy: CaddyProxy;
  certJobStore: CertJobStoreLike;
  bindCalls: Array<{ slug: string; hostname: string; port: number }>;
  unbindCalls: Array<{ slug: string; hostname: string }>;
  enqueueCalls: EnqueueInput[];
}

function makeFakeCaddy(opts: { bindResult?: BindResult } = {}): FakeCaddyHandle {
  const bindCalls: FakeCaddyHandle['bindCalls'] = [];
  const unbindCalls: FakeCaddyHandle['unbindCalls'] = [];
  const enqueueCalls: EnqueueInput[] = [];
  const proxy: Partial<CaddyProxy> = {
    bind: vi.fn(async (input) => {
      bindCalls.push({ slug: input.slug, hostname: input.hostname, port: input.port });
      return (
        opts.bindResult ?? {
          ok: true,
          appDomainId: 100n,
          caddyRouteId: 'play-online-demo-abc',
          certStatus: 'pending',
        }
      );
    }),
    unbind: vi.fn(async (input) => {
      unbindCalls.push({ slug: input.slug, hostname: input.hostname });
      return { ok: true, appDomainId: 100n };
    }),
    status: vi.fn().mockResolvedValue([]),
  };
  const certJobStore: Partial<CertJobStoreLike> = {
    enqueue: vi.fn(async (input) => {
      enqueueCalls.push(input);
      return {
        id: 1n,
        appId: input.appId,
        appDomainId: input.appDomainId,
        hostname: input.hostname,
        status: 'pending',
        challenge: input.challenge,
        attempts: 0,
        maxAttempts: 6,
        lastAttemptAt: null,
        nextRetryAt: input.nextRetryAt,
        lastError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }),
  };
  return {
    proxy: proxy as CaddyProxy,
    certJobStore: certJobStore as CertJobStoreLike,
    bindCalls,
    unbindCalls,
    enqueueCalls,
  };
}

interface DepsOverrides {
  caddy?: FakeCaddyHandle | null;
}

function makeDeps(overrides: DepsOverrides = {}) {
  const prisma = new FakePrisma();
  const auditAdapter = new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const portAllocator: PortAllocatorLike = {
    allocate: vi.fn().mockResolvedValue({ port: 0, appPortId: 1n }),
  };
  const pm2Client = makePm2Client();
  const pm2 = new Pm2AppWrapper({ client: pm2Client });
  const downloader: Downloader = {
    download: vi.fn().mockResolvedValue({ tarballPath: '/tmp/x.tgz', sha256: 'abc', bytes: 100 }),
  };
  const extractor: Extractor = { extract: vi.fn().mockResolvedValue(undefined) };
  const scripts: ScriptRunner = {
    run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 }),
    hasPackageJson: vi.fn().mockResolvedValue(false),
    hasNpmScript: vi.fn().mockResolvedValue(false),
    hasPrismaSchema: vi.fn().mockResolvedValue(false),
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
  if (overrides.caddy) {
    deps.caddy = {
      proxy: overrides.caddy.proxy,
      certJobStore: overrides.caddy.certJobStore,
    };
  }
  return { deps, prisma, auditAdapter, portAllocator, pm2Client };
}

// --- HTTP listener helpers ----------------------------------------------

const SERVERS: http.Server[] = [];
afterEach(async () => {
  await Promise.all(
    SERVERS.splice(0).map(
      (s) => new Promise<void>((resolve) => s.close(() => resolve())),
    ),
  );
});
function startHealthyServer(): Promise<{ port: number }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(204);
      res.end();
    });
    server.once('error', reject);
    server.once('listening', () => {
      SERVERS.push(server);
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ port });
    });
    server.listen({ host: '127.0.0.1', port: 0 });
  });
}

// --- tests ---------------------------------------------------------------

const validManifest = { slug: 'demo', version: '1.0.0' };
const baseInput = {
  manifest: validManifest,
  source: 'demo@1.0.0',
  actorUserId: 'usr_owner',
  env: {},
  readyTimeoutMs: 2_000,
};

describe('LifecycleInstall.caddy_bind — happy path', () => {
  let installRoot: string;
  beforeEach(() => {
    installRoot = mkdtempSync(join(tmpdir(), 'root-'));
  });

  // AC-cloud-10 (play-online-cloud): num tenant hospedado o app responde no
  // próprio hostname pela mesma rota Caddy que a VPS publica — a borda só
  // encaminha o host até aqui.
  it('AC-cloud-10 binds the hostname, enqueues a cert job, and audits success', async () => {
    const { port } = await startHealthyServer();
    const caddy = makeFakeCaddy();
    const { deps, auditAdapter, portAllocator } = makeDeps({ caddy });
    (portAllocator.allocate as ReturnType<typeof vi.fn>).mockResolvedValue({
      port,
      appPortId: 1n,
    });

    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      hostname: 'demo.example.com',
    });

    expect(result.ok).toBe(true);
    expect(caddy.bindCalls).toEqual([
      { slug: 'demo', hostname: 'demo.example.com', port },
    ]);
    // Cert job enqueued with the bind's appDomainId + 1min next_retry_at.
    expect(caddy.enqueueCalls).toHaveLength(1);
    const enq = caddy.enqueueCalls[0]!;
    expect(enq.appDomainId).toBe(100n);
    expect(enq.hostname).toBe('demo.example.com');
    expect(enq.challenge).toBe('http_01');
    expect(enq.nextRetryAt.getTime()).toBeGreaterThan(Date.now() - 1_000);
    expect(enq.nextRetryAt.getTime()).toBeLessThanOrEqual(Date.now() + 61_000);

    await deps.audit.flush();
    const finalAudit = auditAdapter.events.at(-1)!;
    expect(finalAudit).toMatchObject({ action: 'install', result: 'success' });
  });
});

describe('LifecycleInstall.caddy_bind — skip conditions', () => {
  let installRoot: string;
  beforeEach(() => {
    installRoot = mkdtempSync(join(tmpdir(), 'root-'));
  });

  it('skips Caddy entirely when deps.caddy is absent (pre-Phase-2 host)', async () => {
    const { port } = await startHealthyServer();
    const { deps, portAllocator } = makeDeps();
    (portAllocator.allocate as ReturnType<typeof vi.fn>).mockResolvedValue({
      port,
      appPortId: 1n,
    });
    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      hostname: 'demo.example.com', // hostname provided but no caddy deps
    });
    expect(result.ok).toBe(true);
    // No assertions on caddy — it's not wired. Pure Phase-1 behavior.
  });

  it('skips Caddy when input.hostname is absent (no public domain wanted)', async () => {
    const { port } = await startHealthyServer();
    const caddy = makeFakeCaddy();
    const { deps, portAllocator } = makeDeps({ caddy });
    (portAllocator.allocate as ReturnType<typeof vi.fn>).mockResolvedValue({
      port,
      appPortId: 1n,
    });
    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
    });
    expect(result.ok).toBe(true);
    expect(caddy.bindCalls).toHaveLength(0);
    expect(caddy.enqueueCalls).toHaveLength(0);
  });
});

describe('LifecycleInstall.caddy_bind — failure handling (BR-CP-03 spirit)', () => {
  let installRoot: string;
  beforeEach(() => {
    installRoot = mkdtempSync(join(tmpdir(), 'root-'));
  });

  it('caddy_unreachable does NOT abort the install (degraded install)', async () => {
    const { port } = await startHealthyServer();
    const caddy = makeFakeCaddy({
      bindResult: {
        ok: false,
        reason: 'caddy_unreachable',
        errorMessage: 'ECONNREFUSED',
      },
    });
    const { deps, auditAdapter, portAllocator, prisma } = makeDeps({ caddy });
    (portAllocator.allocate as ReturnType<typeof vi.fn>).mockResolvedValue({
      port,
      appPortId: 1n,
    });
    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      hostname: 'demo.example.com',
    });
    expect(result.ok).toBe(true);
    // App row reached running.
    if (result.ok) {
      expect(prisma.apps.get(result.appId)?.status).toBe('running');
    }
    // No cert job enqueued (bind failed → no domain row to attach to).
    expect(caddy.enqueueCalls).toHaveLength(0);
    // Audit chain contains domain_bind/fail/degraded_install + install/success.
    await deps.audit.flush();
    const events = auditAdapter.events;
    expect(events.some((e) => e.action === 'domain_bind' && e.result === 'fail')).toBe(true);
    const degraded = events.find((e) => e.action === 'domain_bind');
    expect(degraded?.metadata).toMatchObject({
      reason: 'caddy_unreachable',
      degraded_install: true,
    });
    expect(events.at(-1)).toMatchObject({ action: 'install', result: 'success' });
  });

  it('hostname_taken aborts the install AND rollback unwinds (no caddy_unbind because bind never succeeded)', async () => {
    const { port } = await startHealthyServer();
    const caddy = makeFakeCaddy({
      bindResult: {
        ok: false,
        reason: 'hostname_taken',
        errorMessage: 'already bound',
      },
    });
    const { deps, prisma, portAllocator } = makeDeps({ caddy });
    (portAllocator.allocate as ReturnType<typeof vi.fn>).mockResolvedValue({
      port,
      appPortId: 1n,
    });
    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      hostname: 'taken.example.com',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('caddy_bind');
    expect(result.rolledBack).toEqual(['pm2_remove', 'rm_install_dir', 'delete_tarball', 'delete_app_row']);
    expect(prisma.apps.size).toBe(0);
    // Bind never succeeded → no unbind invoked during rollback.
    expect(caddy.unbindCalls).toHaveLength(0);
  });

  it('invalid_hostname aborts (operator input error — fatal)', async () => {
    const { port } = await startHealthyServer();
    const caddy = makeFakeCaddy({
      bindResult: {
        ok: false,
        reason: 'invalid_hostname',
        errorMessage: 'bad FQDN',
      },
    });
    const { deps, portAllocator } = makeDeps({ caddy });
    (portAllocator.allocate as ReturnType<typeof vi.fn>).mockResolvedValue({
      port,
      appPortId: 1n,
    });
    const result = await new LifecycleInstall(deps).install({
      ...baseInput,
      installRoot,
      hostname: 'not-a-host',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('caddy_bind');
  });
});
