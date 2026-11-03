import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DeployPipeline, type DeployDeps } from '../../src/lifecycle/deploy.js';
import type { ScriptRunner, ScriptRunInput, ScriptRunResult } from '../../src/lifecycle/ports.js';
import type { GitSourceProviderLike } from '../../src/lifecycle/runners/git-source-provider.js';
import { inheritedEnv } from '../../src/lifecycle/runners/script-runner.js';

// AC-refound-03 (CAP-refound-git-channel) — o canal "Conectar Repositório":
// conectar o repositório e publicar registra a entrada no DeployLog, e um
// redeploy com build quebrado restaura o commit anterior e reinicia o processo
// para que a URL siga respondendo (BR-refound-04). O pipeline em si é o mesmo
// acervo QA-approved; a refundação apenas o reapresenta na rota /repository.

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
  appRow = {
    id: 7n,
    installDir: '/opt/aioson/play-online/apps/site-cliente',
    gitRepoUrl: 'https://github.com/acme/site-cliente.git',
    gitBranch: 'main',
    gitLastCommit: 'aaaaaaa',
    installSource: 'github' as string,
    ports: [{ port: 3310 }],
  };
  appUpdates: Array<Record<string, unknown>> = [];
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

  async $transaction(operations: Array<Promise<unknown>>): Promise<unknown[]> {
    return Promise.all(operations);
  }
}

function buildDeps(overrides: {
  pull?: GitSourceProviderLike['pull'];
  run?: (input: ScriptRunInput) => Promise<ScriptRunResult>;
} = {}) {
  const prisma = new FakePrisma();
  const restarts: string[] = [];
  const audits: Array<{ action: string; result: string }> = [];
  const commands: Array<{ command: string; args: string[] }> = [];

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
    pm2: { restart: vi.fn(async (slug: string) => { restarts.push(slug); }) } as unknown as DeployDeps['pm2'],
    audit: {
      log: vi.fn((event: { action: string; result: string }) => {
        audits.push({ action: event.action, result: event.result });
      }),
    } as unknown as DeployDeps['audit'],
    scripts,
    git: {
      pull:
        overrides.pull ??
        vi.fn(async () => ({ commitHash: 'bbbbbbb', commitMsg: 'feat: nova home', changed: true })),
    } as unknown as GitSourceProviderLike,
  } satisfies DeployDeps;

  return { deps, prisma, restarts, audits, commands };
}

/** A real listener answering /api/health, so the pipeline's probe is real. */
async function startHealthyApp(): Promise<{ port: number; close: () => Promise<void> }> {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('DeployPipeline — canal Repositório', () => {
  let healthyApp: { port: number; close: () => Promise<void> } | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await healthyApp?.close();
    healthyApp = null;
  });

  it('AC-refound-03: a successful publish records the commit in DeployLog and advances the app', async () => {
    const { deps, prisma, restarts, audits } = buildDeps();
    healthyApp = await startHealthyApp();
    prisma.appRow.ports = [{ port: healthyApp.port }];

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
    });

    expect(result.ok).toBe(true);
    expect(prisma.logs).toHaveLength(1);
    expect(prisma.logs[0]).toMatchObject({
      appId: 7n,
      commitHash: 'bbbbbbb',
      commitMsg: 'feat: nova home',
      trigger: 'manual',
      status: 'success',
    });
    expect(prisma.appUpdates).toContainEqual(
      expect.objectContaining({ gitLastCommit: 'bbbbbbb' }),
    );
    expect(restarts).toEqual(['site-cliente']);
    expect(audits).toContainEqual({ action: 'deploy_success', result: 'success' });
  });

  it('AC-refound-03 / BR-refound-04: a broken build fails the log and restores the previous commit', async () => {
    const { deps, prisma, restarts, audits, commands } = buildDeps({
      run: async (input) =>
        input.command === 'npm' && input.args.join(' ') === 'run build'
          ? { exitCode: 1, stdout: '', stderr: 'TS2322: type error', durationMs: 2 }
          : { exitCode: 0, stdout: '', stderr: '', durationMs: 1 },
    });

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
    });

    expect(result).toMatchObject({ ok: false, failedStep: 'npm_build' });

    // The attempt is recorded as failed, with the step that broke.
    expect(prisma.logs).toHaveLength(1);
    expect(prisma.logs[0]).toMatchObject({ status: 'failed', errorStep: 'npm_build' });
    expect(prisma.logs[0]!.errorMsg).toContain('npm build failed');

    // The previous commit is checked out again and the process restarted, so the
    // URL keeps serving the version that was already working.
    expect(commands).toContainEqual({ command: 'git', args: ['checkout', 'aaaaaaa'] });
    expect(restarts).toEqual(['site-cliente']);

    // The app row is never advanced to the broken commit.
    expect(prisma.appUpdates).toEqual([]);
    expect(audits).toContainEqual({ action: 'deploy_failed', result: 'fail' });
  });

  it('AC-refound-03: a push with nothing new closes the log as success without restarting', async () => {
    const { deps, prisma, restarts } = buildDeps({
      pull: vi.fn(async () => ({
        commitHash: 'aaaaaaa',
        commitMsg: 'chore: sem mudanças',
        changed: false,
      })) as unknown as GitSourceProviderLike['pull'],
    });

    const result = await new DeployPipeline(deps).deploy({
      slug: 'site-cliente',
      actorUserId: 'usr_owner',
      trigger: 'manual',
    });

    expect(result).toMatchObject({ ok: true, changed: false });
    expect(prisma.logs[0]).toMatchObject({ status: 'success' });
    expect(restarts).toEqual([]);
  });

  it('RULE-refound-03: the catalog channel never enters the Git pipeline', async () => {
    const { deps, prisma } = buildDeps();
    prisma.appRow.installSource = 'marketplace';

    const result = await new DeployPipeline(deps).deploy({
      slug: 'app-do-catalogo',
      actorUserId: 'usr_owner',
      trigger: 'manual',
    });

    expect(result).toMatchObject({ ok: false, failedStep: 'lookup_app' });
    expect(result.ok === false && result.errorMessage).toContain('not a GitHub install');
    expect(prisma.logs).toEqual([]);
  });

  // banco-do-app (AC-bda-08, RULE-bda-01) — the redeploy's migrate: the pipeline
  // hands it no environment and the real runner drops the core's own
  // DATABASE_URL, so the child has none and Prisma reads the app's `.env` — the
  // app's database, never the Play's. The fake runner composes the child's
  // environment exactly as `ExecFileScriptRunner` does.
  it("AC-bda-08: the redeploy's migrate never carries the Play's DATABASE_URL", async () => {
    vi.stubEnv('DATABASE_URL', 'mysql://aioson:play-pw@127.0.0.1:3306/aioson_play_online');
    vi.stubEnv('PLAY_DB_ADMIN_URL', 'mysql://root:root-pw@127.0.0.1:3306/');
    try {
      const childEnvs: Array<Record<string, string | undefined>> = [];
      const { deps, prisma } = buildDeps({
        run: async (input) => {
          if (input.args.join(' ') === 'prisma migrate deploy') childEnvs.push({ ...inheritedEnv(), ...(input.env ?? {}) });
          return { exitCode: 0, stdout: '', stderr: '', durationMs: 1 };
        },
      });
      (deps.scripts.hasPrismaSchema as ReturnType<typeof vi.fn>).mockResolvedValue(true);
      healthyApp = await startHealthyApp();
      prisma.appRow.ports = [{ port: healthyApp.port }];

      const result = await new DeployPipeline(deps).deploy({ slug: 'site-cliente', actorUserId: 'usr_owner', trigger: 'manual' });

      expect(result.ok).toBe(true);
      expect(childEnvs).toHaveLength(1);
      expect(childEnvs[0]!.DATABASE_URL).toBeUndefined();
      expect(childEnvs[0]!.PLAY_DB_ADMIN_URL).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
