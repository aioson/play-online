// LifecycleUpdate — play-vivo (CAP-pv-manifest-declarations,
// CAP-pv-app-schedules; AC-pv-25, AC-pv-26, AC-pv-27).
//
// An invalid declaration is refused at `validate_manifest`, naming the field,
// before `pm2_stop`: the previous version never stops. A valid update applies
// the declaration diff in `finalize` (new appears, removed goes with its runs
// kept, changed changes, the owner's adjustment survives) before the row says
// the new version is live. The app keeps the background secret it had.

import http from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LifecycleUpdate, type UpdateDeps } from '../../src/lifecycle/update.js';
import { updateFailureMessage } from '../../src/api/routers/apps.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import type { EnvWriter } from '../../src/lifecycle/ports.js';
import { parseManifest } from '../../src/lifecycle/manifest.js';
import {
  DeclarationSync,
  type DeclarationStore,
  type DeclarationSyncPlan,
  type StoredAppSchedule,
} from '../../src/background/declarations.js';
import { backgroundSecretSlug, PLAY_BACKGROUND_SECRET, PLAY_BACKGROUND_URL } from '../../src/background/app-secret.js';

const CORE_PORT = 5181;
const SLUG = 'bg-probe';
const OLD_SECRET = `pbs1.${SLUG}.${'s'.repeat(43)}`;

const V010 = {
  slug: SLUG,
  name: 'Background probe',
  version: '0.1.0',
  manifest_schema_version: '2.1',
  targets: ['vps'],
  schedules: [
    { name: 'tick', route: '/api/cron/tick', every: '1m' },
    { name: 'falha', route: '/api/cron/falha', cron: '*/5 * * * *' },
    { name: 'lenta', route: '/api/cron/lenta', cron: '*/10 * * * *' },
  ],
};
/** bg-probe@0.2.0: `nova` appears, `falha` goes, `lenta` changes its expression. */
const V020 = {
  ...V010,
  version: '0.2.0',
  schedules: [
    { name: 'tick', route: '/api/cron/tick', every: '1m' },
    { name: 'lenta', route: '/api/cron/lenta', cron: '*/15 * * * *' },
    { name: 'nova', route: '/api/cron/nova', cron: '0 8 * * *' },
  ],
};
/** bg-probe@0.1.1: a route without the leading slash. */
const V011 = { ...V010, version: '0.1.1', schedules: [{ name: 'tick', route: 'api/cron/tick', every: '1m' }] };

interface ScheduleRow extends StoredAppSchedule {
  appId: string;
  paused: boolean;
}
interface RunRow {
  id: string;
  scheduleId: string | null;
  appId: string | null;
}

class FakeDb {
  app = {
    id: 7n,
    slug: SLUG,
    version: '0.1.0',
    installDir: '',
    manifestSnapshot: V010 as object,
    manifestSchemaVersion: '2.1',
    status: 'running',
    port: 0,
  };
  schedules: ScheduleRow[] = [];
  runs: RunRow[] = [];
  seq = 0;

  prisma = {
    app: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => {
        if (where.slug !== this.app.slug) return null;
        return {
          id: this.app.id,
          version: this.app.version,
          installDir: this.app.installDir,
          manifestSnapshot: this.app.manifestSnapshot,
          ports: [{ port: this.app.port }],
        };
      }),
      update: vi.fn(async ({ data }: { data: Partial<FakeDb['app']> }) => {
        Object.assign(this.app, data);
        return this.app;
      }),
    },
  };

  store: DeclarationStore = {
    listAppSchedules: async (appId) => this.schedules.filter((s) => s.appId === appId),
    apply: async (appId, plan: DeclarationSyncPlan) => {
      const removed = new Set(plan.remove);
      this.schedules = this.schedules.filter((s) => !removed.has(s.id));
      // background_runs.schedule_id ON DELETE SET NULL
      for (const run of this.runs) if (run.scheduleId && removed.has(run.scheduleId)) run.scheduleId = null;
      for (const update of plan.update) Object.assign(this.schedules.find((s) => s.id === update.id)!, update.data);
      const createdIds = plan.create.map((create) => {
        const id = String(++this.seq);
        this.schedules.push({ id, appId, paused: false, ...create });
        return id;
      });
      return { createdIds };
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

let installRoot: string;
let installDir: string;

beforeEach(() => {
  installRoot = mkdtempSync(join(tmpdir(), 'update-bg-'));
  installDir = join(installRoot, 'apps', SLUG);
  mkdirSync(installDir, { recursive: true });
  writeFileSync(join(installDir, 'marker.txt'), 'old');
});

async function setup(opts: { envFile?: string | null } = {}) {
  const db = new FakeDb();
  db.app.installDir = installDir;
  db.app.port = await startHealthy();
  if (opts.envFile !== null) {
    writeFileSync(join(installDir, '.env'), opts.envFile ?? `PORT=${db.app.port}\n${PLAY_BACKGROUND_SECRET}=${OLD_SECRET}\n`);
  }
  const sync = new DeclarationSync({ store: db.store, recalculateLimits: vi.fn().mockResolvedValue(undefined) });
  // The installed version's schedules, as the install registered them.
  await sync.sync({ id: '7', slug: SLUG }, parseManifest(V010).declarations);
  const syncSpy = vi.spyOn(sync, 'sync');
  const pm2Client = makePm2Client();
  const auditAdapter = new CapturingAuditAdapter();
  const written: Array<Record<string, string>> = [];
  const envWriter: EnvWriter = {
    write: vi.fn(async ({ values }) => {
      written.push({ ...values });
    }),
  };
  const deps: UpdateDeps = {
    prisma: db.prisma as unknown as UpdateDeps['prisma'],
    pm2: new Pm2AppWrapper({ client: pm2Client }),
    audit: new AuditLogger({ adapter: auditAdapter }),
    downloader: { download: vi.fn().mockResolvedValue({ tarballPath: '/tmp/x.tgz', sha256: 'abc', bytes: 1 }) },
    extractor: {
      extract: vi.fn(async ({ targetDir }: { targetDir: string }) => {
        mkdirSync(targetDir, { recursive: true });
        writeFileSync(join(targetDir, 'marker.txt'), 'new');
      }),
    },
    scripts: {
      run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', durationMs: 1 }),
      hasPackageJson: vi.fn().mockResolvedValue(false),
      hasNpmScript: vi.fn().mockResolvedValue(false),
      hasPrismaSchema: vi.fn().mockResolvedValue(false),
    },
    envWriter,
    background: { declarations: sync, corePort: CORE_PORT },
  };
  return { db, deps, sync, syncSpy, pm2Client, auditAdapter, written };
}

function update(deps: UpdateDeps, manifest: Record<string, unknown>, env: Record<string, string> = {}) {
  return new LifecycleUpdate(deps).update({
    slug: SLUG,
    manifest,
    source: 'bg-probe',
    actorUserId: 'usr_owner',
    env,
    installRoot,
    readyTimeoutMs: 2_000,
  });
}

describe('LifecycleUpdate — refused declaration keeps the previous version running (AC-pv-25)', () => {
  it('AC-pv-25: bg-probe@0.1.1 is refused naming the field, before pm2_stop, with nothing changed', async () => {
    const { db, deps, syncSpy, pm2Client, auditAdapter, written } = await setup();
    const before = structuredClone(db.schedules);

    const result = await update(deps, V011);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('validate_manifest');
    expect(result.errorMessage).toMatch(/schedules\[0\]\.route: must start with "\/"/);
    // The running version was never touched.
    expect(pm2Client.stop).not.toHaveBeenCalled();
    expect(existsSync(`${installDir}.backup`)).toBe(false);
    expect(readFileSync(join(installDir, 'marker.txt'), 'utf8')).toBe('old');
    expect(db.app.version).toBe('0.1.0');
    expect(syncSpy).not.toHaveBeenCalled();
    expect(db.schedules).toEqual(before);
    expect(written).toEqual([]);
    expect(auditAdapter.events.at(-1)).toMatchObject({ action: 'update', result: 'fail' });
    // What the owner reads names the field and says the old version still runs.
    expect(updateFailureMessage(result)).toBe(
      `update failed at validate_manifest: ${result.errorMessage} (versão anterior continua rodando)`,
    );
  });
});

describe('LifecycleUpdate — declaration diff applied in finalize (AC-pv-26)', () => {
  it('AC-pv-26: bg-probe@0.2.0 — new appears, removed goes with its runs kept, changed changes', async () => {
    const { db, deps, syncSpy } = await setup();
    const removedSchedule = db.schedules.find((s) => s.name === 'falha')!;
    const tickId = db.schedules.find((s) => s.name === 'tick')!.id;
    db.runs.push({ id: 'r1', scheduleId: removedSchedule.id, appId: '7' });

    const result = await update(deps, V020);

    expect(result).toMatchObject({ ok: true, fromVersion: '0.1.0', toVersion: '0.2.0' });
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(db.schedules.map((s) => [s.name, s.cron])).toEqual([
      ['tick', '* * * * *'],
      ['lenta', '*/15 * * * *'],
      ['nova', '0 8 * * *'],
    ]);
    // The unchanged schedule kept its row.
    expect(db.schedules.find((s) => s.name === 'tick')!.id).toBe(tickId);
    // The removed schedule's run stays in the history, unlinked from it.
    expect(db.runs).toEqual([{ id: 'r1', scheduleId: null, appId: '7' }]);
    expect(db.app.version).toBe('0.2.0');
    expect(db.app.manifestSnapshot).toEqual(V020);
  });

  it("AC-pv-26: the owner's timezone adjustment survives an update that does not change it", async () => {
    const { db, deps } = await setup();
    db.schedules.find((s) => s.name === 'tick')!.timezone = 'America/Sao_Paulo';

    await update(deps, V020);

    expect(db.schedules.find((s) => s.name === 'tick')!.timezone).toBe('America/Sao_Paulo');
  });

  it('a sync failure in finalize restores the previous version with its schedules and its row', async () => {
    const { db, deps, sync } = await setup();
    const before = structuredClone(db.schedules);
    vi.spyOn(sync, 'sync').mockRejectedValueOnce(new Error('database went away'));

    const result = await update(deps, V020);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failedStep).toBe('finalize');
    expect(result.restored).toBe(true);
    expect(db.app.version).toBe('0.1.0');
    expect(db.schedules).toEqual(before);
    expect(readFileSync(join(installDir, 'marker.txt'), 'utf8')).toBe('old');
  });
});

describe('LifecycleUpdate — background secret (AC-pv-27)', () => {
  it('AC-pv-27: the app keeps the secret of its previous .env when the caller does not pass it', async () => {
    const { deps, written } = await setup();

    await update(deps, V020, { PORT: '3300' });

    expect(written[0]![PLAY_BACKGROUND_SECRET]).toBe(OLD_SECRET);
    expect(written[0]![PLAY_BACKGROUND_URL]).toBe(`http://127.0.0.1:${CORE_PORT}/background/v1`);
  });

  it('AC-pv-27: the secret the caller carried over from the current .env is kept as is', async () => {
    const { deps, written } = await setup({ envFile: null });

    await update(deps, V020, { [PLAY_BACKGROUND_SECRET]: OLD_SECRET });

    expect(written[0]![PLAY_BACKGROUND_SECRET]).toBe(OLD_SECRET);
  });

  it('AC-pv-27: an app installed before the background engine receives a secret on its update', async () => {
    const { deps, written } = await setup({ envFile: 'PORT=3300\n' });

    await update(deps, V020, { PORT: '3300' });

    expect(backgroundSecretSlug(written[0]![PLAY_BACKGROUND_SECRET])).toBe(SLUG);
    expect(written[0]![PLAY_BACKGROUND_SECRET]).not.toBe(OLD_SECRET);
  });

  it('AC-pv-27: a PM2 start error never exposes the background secret', async () => {
    const { deps, auditAdapter } = await setup();
    vi.spyOn(deps.pm2, 'start').mockRejectedValueOnce(new Error(`start failed ${OLD_SECRET}`));

    const result = await update(deps, V020);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errorMessage).toBe('start failed ***');
    expect(updateFailureMessage(result)).not.toContain(OLD_SECRET);
    expect(
      JSON.stringify(auditAdapter.events, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)),
    ).not.toContain(OLD_SECRET);
  });
});
