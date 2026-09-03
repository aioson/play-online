import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LifecycleUpdate, type UpdateDeps } from '../../src/lifecycle/update.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import type {
  Downloader,
  Extractor,
  EnvWriter,
  ScriptRunner,
} from '../../src/lifecycle/ports.js';

class FakePrisma {
  apps = new Map<string, {
    id: bigint;
    slug: string;
    version: string;
    installDir: string;
    status: string;
    manifestSchemaVersion: string;
    manifestSnapshot: object | null;
    lastStartedAt: Date | null;
    ports: Array<{ port: number; processName: string }>;
  }>();
  app = {
    findUnique: vi.fn(async ({ where, select }: { where: { slug: string }; select: unknown }) => {
      void select;
      const row = this.apps.get(where.slug);
      if (!row) return null;
      return {
        id: row.id,
        version: row.version,
        installDir: row.installDir,
        ports: row.ports.filter((p) => p.processName === 'default').map((p) => ({ port: p.port })),
      };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<{
      version: string;
      manifestSchemaVersion: string;
      manifestSnapshot: object;
      status: string;
      lastStartedAt: Date;
    }> }) => {
      for (const row of this.apps.values()) {
        if (row.id === where.id) {
          Object.assign(row, data);
          return row;
        }
      }
      throw new Error('not found');
    }),
  };
}

class CapturingAuditAdapter implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(e: AuditEvent) { this.events.push(e); }
  async deleteOlderThan() { return 0; }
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

interface DepsOverrides {
  pm2Client?: Pm2ClientLike;
  downloader?: Downloader;
  extractor?: Extractor;
  scripts?: ScriptRunner;
  envWriter?: EnvWriter;
  prisma?: FakePrisma;
  auditAdapter?: CapturingAuditAdapter;
}

function makeDeps(overrides: DepsOverrides = {}) {
  const prisma = overrides.prisma ?? new FakePrisma();
  const auditAdapter = overrides.auditAdapter ?? new CapturingAuditAdapter();
  const audit = new AuditLogger({ adapter: auditAdapter });
  const pm2Client = overrides.pm2Client ?? makePm2Client();
  const pm2 = new Pm2AppWrapper({ client: pm2Client });
  const downloader: Downloader = overrides.downloader ?? {
    download: vi.fn().mockResolvedValue({ tarballPath: '/tmp/x.tgz', sha256: 'abc', bytes: 100 }),
  };
  const extractor: Extractor = overrides.extractor ?? {
    extract: vi.fn().mockImplementation(async ({ targetDir }: { targetDir: string }) => {
      // simulate creating the install_dir
      mkdirSync(targetDir, { recursive: true });
      writeFileSync(join(targetDir, 'marker.txt'), 'new');
    }),
  };
  const scripts: ScriptRunner = overrides.scripts ?? {
    run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 }),
    hasPackageJson: vi.fn().mockResolvedValue(false),
    hasNpmScript: vi.fn().mockResolvedValue(false),
    hasPrismaSchema: vi.fn().mockResolvedValue(false),
  };
  const envWriter: EnvWriter = overrides.envWriter ?? {
    write: vi.fn().mockResolvedValue(undefined),
  };
  const deps: UpdateDeps = {
    prisma: prisma as unknown as UpdateDeps['prisma'],
    pm2,
    audit,
    downloader,
    extractor,
    scripts,
    envWriter,
  };
  return { deps, prisma, audit, auditAdapter, pm2Client, downloader, extractor };
}

const SERVERS: http.Server[] = [];
afterEach(async () => {
  await Promise.all(SERVERS.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
});
function startHealthy(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end();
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

describe('LifecycleUpdate — happy path', () => {
  let installDir: string;
  let installRoot: string;

  beforeEach(() => {
    installRoot = mkdtempSync(join(tmpdir(), 'updroot-'));
    installDir = join(installRoot, 'apps', 'demo');
    mkdirSync(installDir, { recursive: true });
    writeFileSync(join(installDir, 'marker.txt'), 'old');
  });

  it('updates apps row, drops backup, audits success', async () => {
    const port = await startHealthy();
    const pm2Client = makePm2Client();
    const { deps, prisma, auditAdapter } = makeDeps({ pm2Client });
    prisma.apps.set('demo', {
      id: 1n,
      slug: 'demo',
      version: '1.0.0',
      installDir,
      status: 'running',
      manifestSchemaVersion: '1.0',
      manifestSnapshot: { slug: 'demo', version: '1.0.0' },
      lastStartedAt: null,
      ports: [{ port, processName: 'default' }],
    });

    const result = await new LifecycleUpdate(deps).update({
      slug: 'demo',
      manifest: { slug: 'demo', version: '1.1.0' },
      source: 'demo@1.1.0',
      actorUserId: 'usr_1',
      env: { NODE_ENV: 'production' },
      installRoot,
      readyTimeoutMs: 2000,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fromVersion).toBe('1.0.0');
    expect(result.toVersion).toBe('1.1.0');
    expect(prisma.apps.get('demo')?.version).toBe('1.1.0');
    expect(prisma.apps.get('demo')?.status).toBe('running');
    expect(existsSync(`${installDir}.backup`)).toBe(false);

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      action: 'update',
      result: 'success',
      metadata: expect.objectContaining({ from_version: '1.0.0', to_version: '1.1.0' }),
    });
  });
});

describe('LifecycleUpdate — rollback paths', () => {
  let installDir: string;
  let installRoot: string;

  beforeEach(() => {
    installRoot = mkdtempSync(join(tmpdir(), 'updroot-'));
    installDir = join(installRoot, 'apps', 'demo');
    mkdirSync(installDir, { recursive: true });
    writeFileSync(join(installDir, 'marker.txt'), 'old');
  });

  it('returns lookup_app fail when slug unknown', async () => {
    const { deps, auditAdapter } = makeDeps();
    const result = await new LifecycleUpdate(deps).update({
      slug: 'ghost',
      manifest: { slug: 'ghost', version: '1.0.0' },
      source: 'ghost@1.0.0',
      actorUserId: 'usr_1',
      env: {},
      installRoot,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('lookup_app');
    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({ result: 'fail' });
  });

  it('rejects manifest whose slug differs from installed app', async () => {
    const { deps, prisma } = makeDeps();
    prisma.apps.set('demo', {
      id: 1n, slug: 'demo', version: '1.0.0',
      installDir, status: 'running',
      manifestSchemaVersion: '1.0', manifestSnapshot: null,
      lastStartedAt: null,
      ports: [{ port: 3300, processName: 'default' }],
    });

    const result = await new LifecycleUpdate(deps).update({
      slug: 'demo',
      manifest: { slug: 'imposter', version: '2.0.0' },
      source: 'x',
      actorUserId: 'usr_1',
      env: {},
      installRoot,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('validate_manifest');
    expect(result.errorMessage).toMatch(/does not match/);
    // No backup attempt happened, install_dir untouched
    expect(existsSync(installDir)).toBe(true);
    expect(existsSync(`${installDir}.backup`)).toBe(false);
  });

  it('restores backup when download fails — old install_dir is back, pm2 restart triggered', async () => {
    const pm2Client = makePm2Client();
    const { deps, prisma, auditAdapter } = makeDeps({
      pm2Client,
      downloader: { download: vi.fn().mockRejectedValue(new Error('404')) },
    });
    prisma.apps.set('demo', {
      id: 1n, slug: 'demo', version: '1.0.0',
      installDir, status: 'running',
      manifestSchemaVersion: '1.0', manifestSnapshot: null,
      lastStartedAt: null,
      ports: [{ port: 3300, processName: 'default' }],
    });

    const result = await new LifecycleUpdate(deps).update({
      slug: 'demo',
      manifest: { slug: 'demo', version: '1.1.0' },
      source: 'demo@1.1.0',
      actorUserId: 'usr_1',
      env: {},
      installRoot,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('download');
    expect(result.restored).toBe(true);
    expect(existsSync(installDir)).toBe(true);
    expect(existsSync(`${installDir}.backup`)).toBe(false);
    expect(pm2Client.restart).toHaveBeenCalledWith('demo');
    expect(prisma.apps.get('demo')?.version).toBe('1.0.0'); // unchanged

    await deps.audit.flush();
    expect(auditAdapter.events[0]).toMatchObject({
      result: 'partial',
      metadata: expect.objectContaining({
        failed_step: 'download',
        restored: true,
      }),
    });
  });

  it('restores backup when pm2 start fails to bind port', async () => {
    const pm2Client = makePm2Client(); // startEcosystem succeeds but no listener
    const { deps, prisma } = makeDeps({ pm2Client });
    prisma.apps.set('demo', {
      id: 1n, slug: 'demo', version: '1.0.0',
      installDir, status: 'running',
      manifestSchemaVersion: '1.0', manifestSnapshot: null,
      lastStartedAt: null,
      ports: [{ port: 56789, processName: 'default' }],
    });

    const result = await new LifecycleUpdate(deps).update({
      slug: 'demo',
      manifest: { slug: 'demo', version: '1.1.0' },
      source: 'demo@1.1.0',
      actorUserId: 'usr_1',
      env: {},
      installRoot,
      readyTimeoutMs: 250,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('pm2_start');
    expect(result.restored).toBe(true);
    expect(existsSync(installDir)).toBe(true);
    expect(prisma.apps.get('demo')?.version).toBe('1.0.0');
  });
});
