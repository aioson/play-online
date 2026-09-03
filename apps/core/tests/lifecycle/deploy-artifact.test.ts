import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as tar from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ArtifactFetcher, type ArtifactFetcherLike } from '../../src/delivery/artifact-fetcher.js';
import { TarExtractor } from '../../src/cli/runners/tar-extractor.js';
import { DeployPipeline, type DeployDeps } from '../../src/lifecycle/deploy.js';
import type { Extractor, ScriptRunner, ScriptRunInput, ScriptRunResult } from '../../src/lifecycle/ports.js';
import type { GitSourceProviderLike } from '../../src/lifecycle/runners/git-source-provider.js';

// project-deploy-channel (CAP-pdc-staged-deploy) — publishing a pending
// delivery in production: AC-pdc-07, AC-pdc-09, AC-pdc-14 and AC-pdc-17.
//
// Nothing here is simulated twice: the artifact is a real tarball served by a
// real HTTP listener, the fetcher is the production one, the extractor is the
// same `TarExtractor` the installer uses, and the install directory is a real
// directory on disk whose contents are read back after each run. What is faked
// is the database and PM2, exactly as `deploy.test.ts` already fakes them.

interface DeployLogRow {
  id: bigint;
  appId: bigint;
  commitHash: string;
  commitMsg: string | null;
  trigger: string;
  status: string;
  errorStep: string | null;
  errorMsg: string | null;
  finishedAt: Date | null;
  durationMs: number | null;
}

class FakePrisma {
  logs: DeployLogRow[] = [];
  appUpdates: Array<Record<string, unknown>> = [];
  /** RULE-pdc-01: every write the pipeline attempts against the pendency. */
  pendingDeliveryWrites: Array<{ operation: string; args: unknown }> = [];
  appRow = {
    id: 7n,
    installDir: '',
    gitRepoUrl: 'https://github.com/acme/site-cliente.git',
    gitBranch: 'main',
    gitLastCommit: 'aaaaaaa',
    installSource: 'github' as string,
    ports: [] as Array<{ port: number }>,
  };
  private nextId = 1n;

  app = {
    findUnique: vi.fn(async ({ select }: { where: unknown; select?: Record<string, unknown> }) => {
      if (select && 'installDir' in select && Object.keys(select).length === 1) {
        return { installDir: this.appRow.installDir };
      }
      return this.appRow;
    }),
    update: vi.fn(async ({ data }: { where: unknown; data: Record<string, unknown> }) => {
      this.appUpdates.push(data);
      return { id: this.appRow.id };
    }),
  };

  deployLog = {
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const row: DeployLogRow = {
        id: this.nextId++,
        appId: data.appId as bigint,
        commitHash: data.commitHash as string,
        commitMsg: null,
        trigger: data.trigger as string,
        status: data.status as string,
        errorStep: null,
        errorMsg: null,
        finishedAt: null,
        durationMs: null,
      };
      this.logs.push(row);
      return row;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
      const row = this.logs.find((l) => l.id === where.id);
      if (row) Object.assign(row, data);
      return row;
    }),
  };

  // The pendency belongs to the store and is consumed by the router at the
  // outcome. If the pipeline ever wrote here, these spies would say so.
  pendingDelivery = {
    updateMany: vi.fn(async (args: unknown) => {
      this.pendingDeliveryWrites.push({ operation: 'updateMany', args });
      return { count: 0 };
    }),
    update: vi.fn(async (args: unknown) => {
      this.pendingDeliveryWrites.push({ operation: 'update', args });
      return null;
    }),
    deleteMany: vi.fn(async (args: unknown) => {
      this.pendingDeliveryWrites.push({ operation: 'deleteMany', args });
      return { count: 0 };
    }),
  };

  async $transaction(operations: Array<Promise<unknown>>): Promise<unknown[]> {
    return Promise.all(operations);
  }
}

/** Counts extraction attempts so "verify before extract" is observable. */
class CountingExtractor implements Extractor {
  calls: Array<{ tarballPath: string; targetDir: string }> = [];
  private readonly real = new TarExtractor();

  async extract(input: { tarballPath: string; targetDir: string }): Promise<void> {
    this.calls.push({ ...input });
    await this.real.extract(input);
  }
}

const DELIVERY_ID = 'delivery-9f31';
const NEW_COMMIT = 'c0ffee1';

interface Fixture {
  root: string;
  installDir: string;
  tarballBytes: Buffer;
  sha256: string;
  server: { port: number; close: () => Promise<void>; corrupt: boolean };
}

async function buildFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), 'pdc-deploy-'));
  const installDir = join(root, 'apps', 'site-cliente');

  // The version already in production.
  await mkdir(join(installDir, 'public'), { recursive: true });
  await writeFile(join(installDir, 'public', 'index.html'), '<h1>v1</h1>', 'utf8');
  await writeFile(join(installDir, 'package.json'), '{"name":"site-cliente","version":"1.0.0"}', 'utf8');

  // The delivery the dev pushed, packed as the artifact aioson.com serves.
  const source = join(root, 'delivery');
  await mkdir(join(source, 'public'), { recursive: true });
  await writeFile(join(source, 'public', 'index.html'), '<h1>v2</h1>', 'utf8');
  await writeFile(join(source, 'package.json'), '{"name":"site-cliente","version":"2.0.0"}', 'utf8');

  const tarballPath = join(root, 'delivery.tgz');
  await tar.create({ file: tarballPath, cwd: source, gzip: true }, ['package.json', 'public']);
  const tarballBytes = await readFile(tarballPath);
  const sha256 = createHash('sha256').update(tarballBytes).digest('hex');

  const state = { corrupt: false };
  const server = http.createServer((req, res) => {
    if ((req.url ?? '').startsWith('/api/health')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
      return;
    }
    if ((req.url ?? '').startsWith('/artifacts/')) {
      const payload = state.corrupt
        ? Buffer.concat([tarballBytes, Buffer.from('tampered')])
        : tarballBytes;
      res.writeHead(200, { 'content-type': 'application/gzip' });
      res.end(payload);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    root,
    installDir,
    tarballBytes,
    sha256,
    server: {
      port,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
      get corrupt() {
        return state.corrupt;
      },
      set corrupt(value: boolean) {
        state.corrupt = value;
      },
    },
  };
}

function buildDeps(
  fixture: Fixture,
  overrides: {
    run?: (input: ScriptRunInput) => Promise<ScriptRunResult>;
    onRestart?: () => void | Promise<void>;
    artifacts?: ArtifactFetcherLike;
  } = {},
) {
  const prisma = new FakePrisma();
  prisma.appRow.installDir = fixture.installDir;
  prisma.appRow.ports = [{ port: fixture.server.port }];

  const restarts: string[] = [];
  const audits: Array<{ action: string; result: string; metadata?: Record<string, unknown> }> = [];
  const commands: Array<{ command: string; args: string[] }> = [];
  const extractor = new CountingExtractor();
  const pull = vi.fn(async () => ({ commitHash: 'nope', commitMsg: 'nope', changed: true }));

  const scripts: ScriptRunner = {
    run: vi.fn(async (input: ScriptRunInput) => {
      commands.push({ command: input.command, args: input.args });
      if (overrides.run) return overrides.run(input);
      return { exitCode: 0, stdout: '', stderr: '', durationMs: 1 };
    }),
    hasPackageJson: vi.fn(async () => true),
    hasNpmScript: vi.fn(async (_cwd: string, name: string) => name === 'build'),
    hasPrismaSchema: vi.fn(async () => false),
  } as unknown as ScriptRunner;

  const deps = {
    prisma: prisma as unknown as DeployDeps['prisma'],
    pm2: {
      restart: vi.fn(async (slug: string) => {
        restarts.push(slug);
        await overrides.onRestart?.();
      }),
    } as unknown as DeployDeps['pm2'],
    audit: {
      log: vi.fn((event: { action: string; result: string; metadata?: Record<string, unknown> }) => {
        audits.push({ action: event.action, result: event.result, metadata: event.metadata });
      }),
    } as unknown as DeployDeps['audit'],
    scripts,
    git: { pull } as unknown as GitSourceProviderLike,
    artifacts: overrides.artifacts ?? new ArtifactFetcher({ extractor, timeoutMs: 10_000 }),
    healthcheckTimeoutMs: 1_500,
  } satisfies DeployDeps;

  return { deps, prisma, restarts, audits, commands, extractor, pull };
}

function deliveryOf(fixture: Fixture, overrides: Record<string, unknown> = {}) {
  return {
    deliveryId: DELIVERY_ID,
    artifactUrl: `http://127.0.0.1:${fixture.server.port}/artifacts/${DELIVERY_ID}.tgz`,
    artifactSha256: fixture.sha256,
    commitHash: NEW_COMMIT,
    commitMsg: 'feat: nova home do cliente',
    ...overrides,
  };
}

const servedPage = (fixture: Fixture) =>
  readFile(join(fixture.installDir, 'public', 'index.html'), 'utf8');

describe('DeployPipeline — canal Projetos (artefato da entrega)', () => {
  let fixture: Fixture;

  beforeEach(async () => {
    vi.clearAllMocks();
    fixture = await buildFixture();
  });

  afterEach(async () => {
    await fixture.server.close();
    await rm(fixture.root, { recursive: true, force: true });
  });

  it('AC-pdc-07: publishing an intact artifact leaves the app serving the new version', async () => {
    const { deps, prisma, restarts, audits, extractor, pull } = buildDeps(fixture);

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
      artifact: deliveryOf(fixture),
    });

    expect(result).toMatchObject({
      ok: true,
      changed: true,
      commitHash: NEW_COMMIT,
      deliveryId: DELIVERY_ID,
    });

    // The directory PM2 runs from now holds the delivered build.
    expect(await servedPage(fixture)).toBe('<h1>v2</h1>');
    expect(extractor.calls).toHaveLength(1);
    expect(restarts).toEqual(['site-cliente']);

    // RULE-pdc-09: this channel never pulls the repository.
    expect(pull).not.toHaveBeenCalled();

    expect(prisma.logs).toHaveLength(1);
    expect(prisma.logs[0]).toMatchObject({
      status: 'success',
      commitHash: NEW_COMMIT,
      commitMsg: 'feat: nova home do cliente',
    });
    expect(prisma.appUpdates).toContainEqual(
      expect.objectContaining({ gitLastCommit: NEW_COMMIT }),
    );
    expect(audits).toContainEqual(
      expect.objectContaining({
        action: 'deploy_success',
        result: 'success',
        metadata: expect.objectContaining({ source: 'artifact', delivery_id: DELIVERY_ID }),
      }),
    );

    // Staging, tarball and the replaced version are gone once the outcome is in.
    const siblings = await readdir(join(fixture.root, 'apps'));
    expect(siblings).toEqual(['site-cliente']);
  });

  it('AC-pdc-07: the .env the installation wrote survives the publication', async () => {
    // `lifecycle/install.ts` writes this file into the install directory with
    // the app's port, database URL and secret. The artifact does not carry it,
    // and an app that loses it does not start.
    await writeFile(join(fixture.installDir, '.env'), 'PORT=3310\nJWT_SECRET=abc\n', 'utf8');
    const { deps } = buildDeps(fixture);

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
      artifact: deliveryOf(fixture),
    });

    expect(result.ok).toBe(true);
    expect(await servedPage(fixture)).toBe('<h1>v2</h1>');
    expect(await readFile(join(fixture.installDir, '.env'), 'utf8')).toBe(
      'PORT=3310\nJWT_SECRET=abc\n',
    );
  });

  it('AC-pdc-14: an artifact that fails checksum verification is never extracted and never published', async () => {
    fixture.server.corrupt = true;
    const { deps, prisma, restarts, audits, extractor } = buildDeps(fixture);

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
      artifact: deliveryOf(fixture),
    });

    // The failure is attributed to the verification, not to the app.
    expect(result).toMatchObject({ ok: false, failedStep: 'artifact_verify' });
    expect(result.ok === false && result.errorMessage).toContain('checksum_mismatch');

    // Verification happens before extraction: the extractor never ran.
    expect(extractor.calls).toEqual([]);

    // The app keeps serving the version it was already serving.
    expect(await servedPage(fixture)).toBe('<h1>v1</h1>');
    expect(restarts).toEqual([]);
    expect(prisma.appUpdates).toEqual([]);
    expect(prisma.logs[0]).toMatchObject({ status: 'failed', errorStep: 'artifact_verify' });
    expect(audits).toContainEqual(
      expect.objectContaining({ action: 'deploy_failed', result: 'fail' }),
    );

    // Nothing corrupted is left beside the install directory for a later run.
    expect(await readdir(join(fixture.root, 'apps'))).toEqual(['site-cliente']);

    // RULE-pdc-01: the pendency was not touched, so the owner still has it.
    expect(prisma.pendingDeliveryWrites).toEqual([]);
  });

  it('AC-pdc-09: a failure in the middle of the pipeline restores the previous version and keeps the pendency', async () => {
    const { deps, prisma, restarts, audits } = buildDeps(fixture, {
      run: async (input) =>
        input.command === 'npm' && input.args.join(' ') === 'run build'
          ? { exitCode: 1, stdout: '', stderr: 'TS2322: type error', durationMs: 2 }
          : { exitCode: 0, stdout: '', stderr: '', durationMs: 1 },
    });

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
      artifact: deliveryOf(fixture),
    });

    expect(result).toMatchObject({ ok: false, failedStep: 'npm_build' });
    expect(result.ok === false && result.errorMessage).toContain('npm build failed');

    // The app is back on the version that was working, in the same directory.
    expect(await servedPage(fixture)).toBe('<h1>v1</h1>');
    expect(restarts).toEqual(['site-cliente']);
    expect(await readdir(join(fixture.root, 'apps'))).toEqual(['site-cliente']);

    // The project is not presented as published.
    expect(prisma.appUpdates).toEqual([]);
    expect(prisma.logs[0]).toMatchObject({ status: 'failed', errorStep: 'npm_build' });
    expect(audits).toContainEqual(
      expect.objectContaining({ action: 'deploy_failed', result: 'fail' }),
    );

    // The whole pendency survives the failed attempt.
    expect(prisma.pendingDeliveryWrites).toEqual([]);
  });

  it('AC-pdc-09: an artifact that never arrives fails on the fetch and does not fall back to git', async () => {
    const { deps, prisma, pull } = buildDeps(fixture);

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
      // A delivery whose build has not been published to aioson.com yet.
      artifact: deliveryOf(fixture, { artifactUrl: null, artifactSha256: null }),
    });

    expect(result).toMatchObject({ ok: false, failedStep: 'artifact_fetch' });
    expect(result.ok === false && result.errorMessage).toContain('artifact_missing');

    // RULE-pdc-09: no credential, no pull — the absence of an artifact is a
    // failure, never a silent fallback to the repository.
    expect(pull).not.toHaveBeenCalled();
    expect(await servedPage(fixture)).toBe('<h1>v1</h1>');
    expect(prisma.appUpdates).toEqual([]);
    expect(prisma.pendingDeliveryWrites).toEqual([]);
  });

  it('AC-pdc-09: an app that does not answer the healthcheck rolls back instead of being published', async () => {
    const { deps, prisma, restarts } = buildDeps(fixture);
    // The delivered build starts but never answers: the port is closed.
    (prisma as FakePrisma).appRow.ports = [{ port: 1 }];

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
      artifact: deliveryOf(fixture),
    });

    expect(result).toMatchObject({ ok: false, failedStep: 'healthcheck' });
    expect(await servedPage(fixture)).toBe('<h1>v1</h1>');
    expect(prisma.appUpdates).toEqual([]);
    expect(prisma.logs[0]).toMatchObject({ status: 'failed', errorStep: 'healthcheck' });
    // Restarted twice: once for the delivered build, once for the rollback.
    expect(restarts).toEqual(['site-cliente', 'site-cliente']);
    expect(prisma.pendingDeliveryWrites).toEqual([]);
  });

  it('AC-pdc-14: the fetcher refuses an artifact that is not served over the channel transport, or that outgrows the ceiling', async () => {
    const extractor = new CountingExtractor();
    const fetcher = new ArtifactFetcher({ extractor, timeoutMs: 10_000, maxBytes: 16 });
    const workPaths = {
      tarballPath: join(fixture.root, 'oversize.tgz'),
      stagingDir: join(fixture.root, 'oversize'),
    };

    const oversize = await fetcher.fetch({
      deliveryId: DELIVERY_ID,
      artifactUrl: `http://127.0.0.1:${fixture.server.port}/artifacts/${DELIVERY_ID}.tgz`,
      artifactSha256: fixture.sha256,
      ...workPaths,
    });
    expect(oversize).toMatchObject({ ok: false, reason: 'download_failed' });

    // RULE-pdc-09: the artifact travels through aioson.com over TLS. Anything
    // else is refused before a byte is written.
    const offChannel = await fetcher.fetch({
      deliveryId: DELIVERY_ID,
      artifactUrl: 'http://artefatos.exemplo.com/delivery.tgz',
      artifactSha256: fixture.sha256,
      ...workPaths,
    });
    expect(offChannel).toMatchObject({ ok: false, reason: 'artifact_url_rejected' });

    expect(extractor.calls).toEqual([]);
  });

  it('AC-pdc-17: while the publication is in flight the deploy is running and the pendency is untouched', async () => {
    const midFlight: Array<{ logStatus: string; pendingWrites: number }> = [];
    const { deps, prisma } = buildDeps(fixture, {
      onRestart: () => {
        midFlight.push({
          logStatus: prisma.logs[0]?.status ?? 'missing',
          pendingWrites: prisma.pendingDeliveryWrites.length,
        });
      },
    });

    const running = new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
      artifact: deliveryOf(fixture),
    });

    // The card reads this state: a deploy log open as `running`, which is what
    // keeps the publish action unavailable while the pipeline works.
    const result = await running;

    expect(midFlight).toEqual([{ logStatus: 'running', pendingWrites: 0 }]);
    expect(result.ok).toBe(true);

    // RULE-pdc-01: consumption is the outcome's, and it is not the pipeline's:
    // triggering never consumed, and the pipeline itself never writes to the
    // pendency — `deploy.publishPending` does it after this result.
    expect(prisma.pendingDeliveryWrites).toEqual([]);
    expect(prisma.logs[0]).toMatchObject({ status: 'success' });
  });
});
