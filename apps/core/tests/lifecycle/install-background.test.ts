// LifecycleInstall — play-vivo (CAP-pv-manifest-declarations,
// CAP-pv-app-schedules; AC-pv-24, AC-pv-25, AC-pv-27).
//
// The install registers the schedules a 2.1 manifest declares, right after
// the app row exists, and injects the app's background secret and the
// address of the local background API before `write_env`. An invalid
// declaration stops at `validate_manifest`, naming the field, before anything
// exists. A 2.0 manifest installs as before. The in-memory store mirrors
// `background_schedules.app_id ON DELETE CASCADE`, so a rolled-back install
// leaves no schedule behind.

import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LifecycleInstall, type InstallDeps } from '../../src/lifecycle/install.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import { readEcosystem } from '../../src/pm2-wrapper/ecosystem-builder.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import type { EnvWriter } from '../../src/lifecycle/ports.js';
import {
  DeclarationSync,
  type DeclarationStore,
  type DeclarationSyncPlan,
  type StoredAppSchedule,
  type StoredAppWorker,
  type StoredAppQueue,
} from '../../src/background/declarations.js';
import { backgroundSecretSlug, PLAY_BACKGROUND_SECRET, PLAY_BACKGROUND_URL } from '../../src/background/app-secret.js';

const CORE_PORT = 5181;

interface ScheduleRow extends StoredAppSchedule {
  appId: string;
}

class FakeDb {
  nextAppId = 1n;
  apps = new Map<bigint, { id: bigint; slug: string; status: string }>();
  runtimes = new Map<bigint, object>();
  schedules: ScheduleRow[] = [];
  workers: Array<StoredAppWorker & { appId: string }> = [];
  queues: Array<StoredAppQueue & { appId: string }> = [];
  seq = 0;

  prisma = {
    app: {
      create: vi.fn(async ({ data }: { data: { slug: string } }) => {
        const id = this.nextAppId++;
        this.apps.set(id, { id, slug: data.slug, status: 'installing' });
        return { id };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: object }) => {
        const row = this.apps.get(where.id)!;
        Object.assign(row, data);
        return row;
      }),
      delete: vi.fn(async ({ where }: { where: { id: bigint } }) => {
        this.apps.delete(where.id);
        this.runtimes.delete(where.id);
        // background_schedules.app_id ON DELETE CASCADE
        this.schedules = this.schedules.filter((s) => s.appId !== where.id.toString());
      }),
    },
    appRuntime: {
      create: vi.fn(async ({ data }: { data: { appId: bigint } }) => {
        this.runtimes.set(data.appId, data);
        return data;
      }),
      update: vi.fn(async ({ data }: { data: object }) => data),
    },
    $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
  };

  store: DeclarationStore = {
    listAppSchedules: async (appId) => this.schedules.filter((s) => s.appId === appId),
    apply: async (appId, plan: DeclarationSyncPlan) => {
      const createdIds = plan.create.map((create) => {
        const id = String(++this.seq);
        this.schedules.push({ id, appId, ...create });
        return id;
      });
      return { createdIds };
    },
    listAppWorkers: async (appId) => this.workers.filter((w) => w.appId === appId),
    applyWorkers: async (appId, plan) => {
      this.workers.push(...plan.create.map((worker) => ({ id: String(++this.seq), appId, ...worker })));
    },
    listAppQueues: async (appId) => this.queues.filter((q) => q.appId === appId),
    applyQueues: async (appId, plan) => {
      this.queues.push(...plan.create.map((queue) => ({ id: String(++this.seq), appId, ...queue })));
    },
  };
}

class CapturingAuditAdapter implements AuditAdapter {
  events: AuditEvent[] = [];
  async write(e: AuditEvent) {
    this.events.push(e);
  }
  async deleteOlderThan() {
    return 0;
  }
}

function makePm2Client(): Pm2ClientLike {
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
  };
}

const SERVERS: http.Server[] = [];
afterEach(async () => {
  await Promise.all(SERVERS.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
});
function startHealthy(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      SERVERS.push(server);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

function setup(port: number, opts: { background?: boolean; envWriter?: EnvWriter } = {}) {
  const db = new FakeDb();
  const auditAdapter = new CapturingAuditAdapter();
  const recalculateLimits = vi.fn().mockResolvedValue(undefined);
  const sync = new DeclarationSync({ store: db.store, recalculateLimits });
  const syncSpy = vi.spyOn(sync, 'sync');
  const written: Array<Record<string, string>> = [];
  const pm2Client = makePm2Client();
  const envWriter: EnvWriter = opts.envWriter ?? {
    write: vi.fn(async ({ values }) => {
      written.push({ ...values });
    }),
  };
  const deps: InstallDeps = {
    prisma: db.prisma as unknown as InstallDeps['prisma'],
    portAllocator: { allocate: vi.fn().mockResolvedValue({ port, appPortId: 1n }) },
    pm2: new Pm2AppWrapper({ client: pm2Client }),
    audit: new AuditLogger({ adapter: auditAdapter }),
    downloader: { download: vi.fn().mockResolvedValue({ tarballPath: '/tmp/x.tgz', sha256: 'abc', bytes: 1 }) },
    extractor: { extract: vi.fn().mockResolvedValue(undefined) },
    scripts: {
      run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 }),
      hasPackageJson: vi.fn().mockResolvedValue(false),
      hasNpmScript: vi.fn().mockResolvedValue(false),
      hasPrismaSchema: vi.fn().mockResolvedValue(false),
    },
    envWriter,
    ...(opts.background === false ? {} : { background: { declarations: sync, corePort: CORE_PORT } }),
  };
  return { db, deps, auditAdapter, syncSpy, recalculateLimits, written, pm2Client };
}

const V21 = {
  slug: 'bg-probe',
  name: 'Background probe',
  version: '0.1.0',
  manifest_schema_version: '2.1',
  targets: ['vps'],
  schedules: [
    { name: 'tick', route: '/api/cron/tick', every: '1m' },
    { name: 'falha', route: '/api/cron/falha', cron: '*/5 * * * *', timezone: 'UTC' },
  ],
};

let installRoot: string;
beforeEach(() => {
  installRoot = mkdtempSync(join(tmpdir(), 'install-bg-'));
});

function install(deps: InstallDeps, manifest: Record<string, unknown>) {
  return new LifecycleInstall(deps).install({
    manifest,
    source: 'bg-probe',
    actorUserId: 'usr_owner',
    env: {},
    installRoot,
    readyTimeoutMs: 2_000,
  });
}

describe('LifecycleInstall — background declarations (AC-pv-24)', () => {
  it.each([
    ['legacy', { manifest_schema_version: '2.0', runtime: { worker: 'node worker.mjs' } }, 'worker'],
    ['current', { manifest_schema_version: '2.1', workers: [{ name: 'jobs', command: 'node worker.mjs', memory: '128M' }] }, 'jobs'],
  ] as const)('AC-pv-37: fresh %s install starts its declared worker without an app port', async (_label, declaration, name) => {
    const { deps, pm2Client } = setup(await startHealthy());
    const result = await install(deps, { slug: 'bg-probe', name: 'Background probe', version: '1.0.0', targets: ['vps'], ...declaration });
    expect(result.ok).toBe(true);
    const processName = `bg-probe.worker.${name}`;
    expect(pm2Client.startEcosystem).toHaveBeenCalledWith(expect.objectContaining({ only: ['bg-probe', processName] }));
    const ecosystem = readEcosystem(installRoot, 'bg-probe');
    expect(ecosystem?.apps.map((app) => app.name)).toEqual(['bg-probe', processName]);
    const worker = ecosystem?.apps[1];
    expect(worker).toMatchObject({ script: 'node', args: ['worker.mjs'] });
    expect(worker?.env).not.toHaveProperty('PORT');
    expect(worker?.env[PLAY_BACKGROUND_URL]).toBe(`http://127.0.0.1:${CORE_PORT}/background/v1`);
    expect(worker?.max_memory_restart).toBe(_label === 'current' ? '128M' : '256M');
  });

  it.each([
    ['2.0 worker', { manifest_schema_version: '2.0', runtime: { worker: 'node worker.mjs' } }, 'workers'],
    ['2.1 worker', { manifest_schema_version: '2.1', workers: [{ name: 'jobs', command: 'node worker.mjs' }] }, 'workers'],
    ['2.1 queue', { manifest_schema_version: '2.1', queues: [{ name: 'jobs', consumer: 'route:/api/jobs' }] }, 'queues'],
  ] as const)('AC-pv-24 / AC-pv-37 / AC-pv-33: %s installs its declaration without schedules', async (_label, declaration, kind) => {
    const { db, deps, syncSpy } = setup(await startHealthy());
    const result = await install(deps, { slug: 'bg-probe', name: 'Background probe', version: '1.0.0', targets: ['vps'], ...declaration });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(db[kind]).toEqual([expect.objectContaining({ appId: result.appId.toString() })]);
    expect(db.schedules).toEqual([]);
  });

  it('AC-pv-24: a 2.1 manifest installs and its schedules become rows of the app, in declared order', async () => {
    const { db, deps, syncSpy, recalculateLimits } = setup(await startHealthy());

    const result = await install(deps, V21);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy.mock.calls[0]![0]).toEqual({ id: result.appId.toString(), slug: 'bg-probe' });
    expect(db.schedules.map((s) => [s.appId, s.name, s.route, s.cron])).toEqual([
      [result.appId.toString(), 'tick', '/api/cron/tick', '* * * * *'],
      [result.appId.toString(), 'falha', '/api/cron/falha', '*/5 * * * *'],
    ]);
    expect(recalculateLimits).toHaveBeenCalledWith('bg-probe');
  });

  it('AC-pv-24 (RULE-pv-09): a 2.0 manifest without declarations installs as before, with no schedule', async () => {
    const { db, deps, syncSpy } = setup(await startHealthy());

    const result = await install(deps, { slug: 'notes', name: 'Notes', version: '1.0.0', manifest_schema_version: '2.0', targets: ['vps'] });

    expect(result.ok).toBe(true);
    expect(syncSpy).not.toHaveBeenCalled();
    expect(db.schedules).toEqual([]);
  });

  it('a composition without the background engine installs a 2.1 manifest as before (no rows, no secret)', async () => {
    const { db, deps, written } = setup(await startHealthy(), { background: false });

    const result = await install(deps, V21);

    expect(result.ok).toBe(true);
    expect(db.schedules).toEqual([]);
    expect(written[0]).not.toHaveProperty(PLAY_BACKGROUND_SECRET);
  });

  it('a failed install rolls back the app row and, with it, the schedules it registered', async () => {
    // Nobody listens on this port: pm2_start never sees the app bind it.
    const closed = await startHealthy();
    await new Promise<void>((r) => SERVERS.pop()!.close(() => r()));
    const { db, deps } = setup(closed);

    const result = await install(deps, V21);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rolledBack).toContain('delete_app_row');
    expect(db.apps.size).toBe(0);
    expect(db.schedules).toEqual([]);
  });
});

describe('LifecycleInstall — invalid declaration refused (AC-pv-25)', () => {
  it.each([
    ['a route without the leading slash', { schedules: [{ name: 'tick', route: 'api/tick', every: '1m' }] }, /schedules\[0\]\.route/],
    ['an invalid schedule expression', { schedules: [{ name: 'tick', route: '/api/tick', cron: '61 * * * *' }] }, /schedules\[0\]\.cron/],
    [
      'a repeated name',
      {
        schedules: [
          { name: 'tick', route: '/api/a', every: '1m' },
          { name: 'tick', route: '/api/b', every: '1m' },
        ],
      },
      /schedules\[1\]\.name/,
    ],
  ])('AC-pv-25: %s stops at validate_manifest naming the field, before anything exists', async (_label, fields, field) => {
    const { db, deps, syncSpy, auditAdapter, written } = setup(await startHealthy());

    const result = await install(deps, { ...V21, ...fields });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('validate_manifest');
    expect(result.errorMessage).toMatch(field);
    expect(db.prisma.app.create).not.toHaveBeenCalled();
    expect(syncSpy).not.toHaveBeenCalled();
    expect(written).toEqual([]);
    expect(auditAdapter.events.at(-1)).toMatchObject({ action: 'install', result: 'fail' });
  });
});

describe('LifecycleInstall — background secret (AC-pv-27)', () => {
  it('AC-pv-27: the .env and the process receive a secret of this app and the local API address', async () => {
    const { deps, written, auditAdapter } = setup(await startHealthy());

    const result = await install(deps, V21);

    expect(result.ok).toBe(true);
    const env = written[0]!;
    expect(backgroundSecretSlug(env[PLAY_BACKGROUND_SECRET])).toBe('bg-probe');
    expect(env[PLAY_BACKGROUND_URL]).toBe(`http://127.0.0.1:${CORE_PORT}/background/v1`);
    // The secret never reaches the audit.
    expect(JSON.stringify(auditAdapter.events, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain(
      env[PLAY_BACKGROUND_SECRET],
    );
  });

  it('AC-pv-27: a 2.0 app receives its secret too — the same contract on every app', async () => {
    const { deps, written } = setup(await startHealthy());

    await install(deps, { slug: 'notes', name: 'Notes', version: '1.0.0', manifest_schema_version: '2.0', targets: ['vps'] });

    expect(backgroundSecretSlug(written[0]![PLAY_BACKGROUND_SECRET])).toBe('notes');
  });

  it('a secret handed in by the caller never becomes the app credential', async () => {
    const { deps, written } = setup(await startHealthy());

    await new LifecycleInstall(deps).install({
      manifest: V21,
      source: 'bg-probe',
      actorUserId: 'usr_owner',
      env: { [PLAY_BACKGROUND_SECRET]: 'chosen-by-the-caller' },
      installRoot,
      readyTimeoutMs: 2_000,
    });

    expect(written[0]![PLAY_BACKGROUND_SECRET]).not.toBe('chosen-by-the-caller');
    expect(backgroundSecretSlug(written[0]![PLAY_BACKGROUND_SECRET])).toBe('bg-probe');
  });

  it('RULE-pv-13: an error that carries the secret is redacted before the result and the audit', async () => {
    const envWriter: EnvWriter = {
      write: vi.fn(async ({ values }) => {
        throw new Error(`disk full while writing ${values[PLAY_BACKGROUND_SECRET]}`);
      }),
    };
    const { deps, auditAdapter } = setup(await startHealthy(), { envWriter });

    const result = await install(deps, V21);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('write_env');
    expect(result.errorMessage).toBe('disk full while writing ***');
    expect(auditAdapter.events.at(-1)?.errorMessage).toBe('disk full while writing ***');
  });
});
