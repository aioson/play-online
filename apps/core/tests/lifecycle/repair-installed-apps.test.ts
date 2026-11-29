import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { openGitHubToken } from '../../src/lifecycle/github-token-crypto.js';
import { repairInstalledApps, type RepairDeps } from '../../src/lifecycle/repair-installed-apps.js';
import { ExecFileScriptRunner } from '../../src/lifecycle/runners/script-runner.js';
import {
  PLAY_ONLY_ENV_KEYS,
  readEcosystem,
  writeEcosystem,
  type EcosystemApp,
} from '../../src/pm2-wrapper/ecosystem-builder.js';
import { adapt, type Pm2Process } from '../../src/pm2-wrapper/client.js';

// SF-canal-repositorio-02 and -08 — what the correction cannot reach by itself:
// an app installed before it keeps the Play's secrets in its PM2 environment, and
// its remote keeps the token. An upgrade restarts the core, so the core repairs
// both at boot, once: the repair finds nothing left to do on the next boot.

const SECRET_MARKER = 'synthetic-root-secret';

function ecosystemApp(rootDir: string, name: string, env: Record<string, string>): EcosystemApp {
  return {
    name,
    cwd: join(rootDir, 'apps', name),
    script: 'npm',
    env,
    instances: 1,
    autorestart: true,
    max_memory_restart: '512M',
    out_file: join(rootDir, 'logs', name, 'stdout.log'),
    error_file: join(rootDir, 'logs', name, 'stderr.log'),
    merge_logs: true,
    time: false,
  };
}

function online(name: string, playOnlyEnvKeys?: string[]): Pm2Process {
  return {
    name,
    pmId: 1,
    status: 'online',
    restartTime: 0,
    unstableRestarts: 0,
    ...(playOnlyEnvKeys ? { playOnlyEnvKeys } : {}),
  };
}

interface AppFixture {
  slug: string;
  installSource?: 'marketplace' | 'github';
  installDir?: string;
  status?: string;
  version?: string;
  manifestSnapshot?: unknown;
  port?: number;
  gitRepoUrl?: string | null;
}

function harness(apps: AppFixture[], processes: Record<string, Pm2Process | null> = {}, workers: Record<string, Pm2Process[]> = {}) {
  const rootDir = mkdtempSync(join(tmpdir(), 'repair-apps-'));
  const applyEnv = vi.fn(async () => ({ ok: true as const }));
  const update = vi.fn(async () => ({}));
  const start = vi.fn(async () => ({ pm2ProcessName: 'x', ecosystemPath: '/x', ready: true }));
  const stopProcessesIn = vi.fn(async (): Promise<number> => 0);
  const adoptRepositoryDatabase = vi.fn(async () => ({ adopted: false }));
  const narrowDatabaseGrants = vi.fn(async () => 0);
  const connections: Array<{ id: bigint; accessToken: string; githubLogin?: string }> = [];
  const audit = { log: vi.fn() };
  const deps: RepairDeps = {
    prisma: {
      app: {
        findMany: vi.fn(async () =>
          apps.map((app) => ({
            id: 1n,
            slug: app.slug,
            status: app.status ?? 'running',
            version: app.version ?? '1.0.0',
            manifestSnapshot: app.manifestSnapshot ?? { git: true },
            installSource: app.installSource ?? 'marketplace',
            installDir: app.installDir ?? join(rootDir, 'apps', app.slug),
            gitRepoUrl: app.gitRepoUrl ?? null,
            ports: app.port ? [{ port: app.port }] : [],
          })),
        ),
        update,
      },
      gitHubConnection: {
        findMany: vi.fn(async () => connections),
        update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: { accessToken: string } }) => {
          const row = connections.find((connection) => connection.id === where.id);
          if (row) row.accessToken = data.accessToken;
          return {};
        }),
      },
    } as unknown as RepairDeps['prisma'],
    pm2: {
      describe: vi.fn(async (slug: string) => processes[slug] ?? null),
      workerProcesses: vi.fn(async (slug: string) =>
        (workers[slug] ?? []).map((process) => ({ name: process.name, process })),
      ),
      applyEnv,
      start,
    } as unknown as RepairDeps['pm2'],
    audit: audit as unknown as RepairDeps['audit'],
    scripts: new ExecFileScriptRunner(),
    rootDir,
    appDatabases: { adoptRepositoryDatabase, narrowDatabaseGrants } as unknown as RepairDeps['appDatabases'],
    stopProcessesIn,
  };
  return { deps, rootDir, applyEnv, audit, update, start, stopProcessesIn, adoptRepositoryDatabase, narrowDatabaseGrants, connections };
}

describe('what PM2 reports about a process environment', () => {
  it('names the Play-only keys a process carries, and never holds a value', () => {
    const process = adapt({
      name: 'old-app',
      pm2_env: {
        status: 'online',
        INTERNAL_API_SECRET: SECRET_MARKER,
        PLAY_PROBE_TOKEN: SECRET_MARKER,
        DATABASE_URL: '',
        UNRELATED: 'x',
      },
    });

    expect([...(process.playOnlyEnvKeys ?? [])].sort()).toEqual(['INTERNAL_API_SECRET', 'PLAY_PROBE_TOKEN']);
    expect(JSON.stringify(process)).not.toContain(SECRET_MARKER);
  });

  it('adds nothing for a clean process', () => {
    const process = adapt({ name: 'clean', pm2_env: { status: 'online', INTERNAL_API_SECRET: '' } });
    expect(process.playOnlyEnvKeys).toBeUndefined();
  });
});

describe('SF-canal-repositorio-02: an app installed before the correction', () => {
  it('is restarted through the ecosystem when its process still carries a Play secret', async () => {
    const h = harness([{ slug: 'old-app' }], { 'old-app': online('old-app', ['INTERNAL_API_SECRET']) });
    writeEcosystem(h.rootDir, 'old-app', { apps: [ecosystemApp(h.rootDir, 'old-app', { PORT: '3300', A: 'b' })] });

    const result = await repairInstalledApps(h.deps);

    expect(h.applyEnv).toHaveBeenCalledTimes(1);
    expect(h.applyEnv).toHaveBeenCalledWith({
      slug: 'old-app',
      rootDir: h.rootDir,
      env: { PORT: '3300', A: 'b' },
    });
    expect(result.restarted).toEqual(['old-app']);
  });

  it('records the restart by key name, never by value', async () => {
    const h = harness([{ slug: 'old-app' }], { 'old-app': online('old-app', ['INTERNAL_API_SECRET']) });
    writeEcosystem(h.rootDir, 'old-app', { apps: [ecosystemApp(h.rootDir, 'old-app', { PORT: '3300' })] });

    await repairInstalledApps(h.deps);

    expect(h.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        appSlug: 'old-app',
        action: 'env_change',
        actorUserId: 'system',
        metadata: expect.objectContaining({ boot_repair: true, keys: ['INTERNAL_API_SECRET'] }),
      }),
    );
    expect(JSON.stringify(h.audit.log.mock.calls)).not.toContain(SECRET_MARKER);
  });

  it('a worker carrying the secret counts, even when the main process is clean', async () => {
    const h = harness(
      [{ slug: 'old-app' }],
      { 'old-app': online('old-app') },
      { 'old-app': [online('old-app.worker.w', ['INTERNAL_API_SECRET'])] },
    );
    writeEcosystem(h.rootDir, 'old-app', { apps: [ecosystemApp(h.rootDir, 'old-app', { PORT: '3300' })] });

    await repairInstalledApps(h.deps);

    expect(h.applyEnv).toHaveBeenCalledTimes(1);
  });

  // What rereads this file on the next start is tested in restart.test.ts.
  it('a stopped app stays stopped, with a shadowed ecosystem for its next start', async () => {
    const stopped: Pm2Process = { ...online('old-app', ['INTERNAL_API_SECRET']), status: 'stopped' };
    const h = harness([{ slug: 'old-app' }], { 'old-app': stopped });
    writeEcosystem(h.rootDir, 'old-app', { apps: [ecosystemApp(h.rootDir, 'old-app', { PORT: '3300' })] });

    const result = await repairInstalledApps(h.deps);

    expect(h.applyEnv).not.toHaveBeenCalled();
    expect(result.restarted).toEqual([]);
    const env = readEcosystem(h.rootDir, 'old-app')?.apps[0]?.env ?? {};
    for (const key of PLAY_ONLY_ENV_KEYS) expect(env[key]).toBe('');
  });

  it('does nothing on the next boot: the ecosystem is shadowed and the process is clean', async () => {
    const h = harness([{ slug: 'old-app' }], { 'old-app': online('old-app') });
    writeEcosystem(h.rootDir, 'old-app', { apps: [ecosystemApp(h.rootDir, 'old-app', { PORT: '3300' })] });

    const first = await repairInstalledApps(h.deps);
    const after = readFileSync(join(h.rootDir, 'ecosystem', 'old-app.config.js'), 'utf8');
    const second = await repairInstalledApps(h.deps);

    expect(h.applyEnv).not.toHaveBeenCalled();
    expect(first.restarted).toEqual([]);
    expect(second.restarted).toEqual([]);
    expect(readFileSync(join(h.rootDir, 'ecosystem', 'old-app.config.js'), 'utf8')).toBe(after);
  });

  it("a value that is the app's own is not a leak", async () => {
    const h = harness([{ slug: 'own-db' }], { 'own-db': online('own-db', ['DATABASE_URL']) });
    writeEcosystem(h.rootDir, 'own-db', {
      apps: [ecosystemApp(h.rootDir, 'own-db', { PORT: '3300', DATABASE_URL: 'mysql://app-own/db' })],
    });

    await repairInstalledApps(h.deps);

    expect(h.applyEnv).not.toHaveBeenCalled();
    expect(readEcosystem(h.rootDir, 'own-db')?.apps[0]?.env?.DATABASE_URL).toBe('mysql://app-own/db');
  });

  it('skips an app with no ecosystem, and one failure does not stop the next app', async () => {
    const h = harness(
      [{ slug: 'repo-app' }, { slug: 'breaks' }, { slug: 'old-app' }],
      { breaks: online('breaks', ['INTERNAL_API_SECRET']), 'old-app': online('old-app', ['INTERNAL_API_SECRET']) },
    );
    writeEcosystem(h.rootDir, 'breaks', { apps: [ecosystemApp(h.rootDir, 'breaks', { PORT: '3301' })] });
    writeEcosystem(h.rootDir, 'old-app', { apps: [ecosystemApp(h.rootDir, 'old-app', { PORT: '3300' })] });
    h.applyEnv.mockImplementationOnce(async () => {
      throw new Error('pm2 unavailable');
    });

    const result = await repairInstalledApps(h.deps);

    expect(result.failed).toEqual(['breaks']);
    expect(result.restarted).toEqual(['old-app']);
  });
});

describe('SF-canal-repositorio-07 and -11: a Repository install from before the correction', () => {
  function detachedApp(rootDir: string, slug = 'repo-app'): string {
    const dir = join(rootDir, 'apps', slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { start: 'node server.js' } }));
    writeFileSync(join(dir, '.env'), 'PORT=3302\nDATABASE_URL=mysql://play:secret@127.0.0.1:3306/app_repo_app\n');
    return dir;
  }

  function fixture(extra: Partial<AppFixture> = {}) {
    const h = harness([{ slug: 'repo-app', installSource: 'github', port: 3302, ...extra }]);
    return { ...h, dir: detachedApp(h.rootDir) };
  }

  it('comes under PM2: the detached process goes first, and the app starts with its .env', async () => {
    const h = fixture();

    const result = await repairInstalledApps(h.deps);

    expect(h.stopProcessesIn).toHaveBeenCalledWith(h.dir);
    expect(h.start).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'repo-app',
        port: 3302,
        ecosystem: expect.objectContaining({
          cwd: h.dir,
          script: 'npm',
          args: ['start'],
          env: expect.objectContaining({ PORT: '3302' }),
        }),
      }),
    );
    expect(h.stopProcessesIn.mock.invocationCallOrder[0]!).toBeLessThan(h.start.mock.invocationCallOrder[0]!);
    expect(h.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'running' }) }));
    expect(result.adopted).toEqual(['repo-app']);
  });

  it('after a reboot, an app the reboot left in error comes back too', async () => {
    const h = fixture({ status: 'error' });

    await repairInstalledApps(h.deps);

    expect(h.start).toHaveBeenCalledTimes(1);
  });

  // The old install wrote `stopped` when the port probe failed at 3 s, with the process
  // still running, and nobody could stop it: PM2 did not know it.
  it('a "stopped" app with a process still serving goes on serving', async () => {
    const h = fixture({ status: 'stopped' });
    h.stopProcessesIn.mockResolvedValueOnce(2);

    await repairInstalledApps(h.deps);

    expect(h.start).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['installing', { status: 'installing' }],
    ['uninstalling', { status: 'uninstalling' }],
    ['an install that never finished, whatever status a reboot gave it', { status: 'error', version: 'pending' }],
  ])('%s is not touched: no process killed, nothing started', async (_label, extra) => {
    const h = fixture(extra);

    await repairInstalledApps(h.deps);

    expect(h.stopProcessesIn).not.toHaveBeenCalled();
    expect(h.start).not.toHaveBeenCalled();
    expect(h.adoptRepositoryDatabase).not.toHaveBeenCalled();
  });

  it('an app the owner stopped stays stopped, with an ecosystem for the next start', async () => {
    const h = fixture({ status: 'stopped' });

    await repairInstalledApps(h.deps);

    expect(h.start).not.toHaveBeenCalled();
    const app = readEcosystem(h.rootDir, 'repo-app')?.apps[0];
    expect(app?.cwd).toBe(h.dir);
    expect(app?.env?.PORT).toBe('3302');
    for (const key of PLAY_ONLY_ENV_KEYS.filter((k) => k !== 'DATABASE_URL')) expect(app?.env?.[key]).toBe('');
  });

  it('the database goes first, so the process starts with the new credential', async () => {
    const h = fixture();
    h.adoptRepositoryDatabase.mockImplementationOnce(async () => {
      writeFileSync(join(h.dir, '.env'), 'PORT=3302\nDATABASE_URL=mysql://own:pw@127.0.0.1:3306/app_repo_app\n');
      return { adopted: true };
    });

    await repairInstalledApps(h.deps);

    expect(h.start).toHaveBeenCalledWith(
      expect.objectContaining({
        ecosystem: expect.objectContaining({ env: expect.objectContaining({ DATABASE_URL: 'mysql://own:pw@127.0.0.1:3306/app_repo_app' }) }),
      }),
    );
    expect(h.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: { boot_repair: true, repository_adoption: ['database_user', 'pm2'] } }),
    );
    expect(JSON.stringify(h.audit.log.mock.calls)).not.toContain('pw@');
  });

  it('an app already under PM2 only restarts when its credential changed', async () => {
    const h = fixture();
    writeEcosystem(h.rootDir, 'repo-app', { apps: [ecosystemApp(h.rootDir, 'repo-app', { PORT: '3302' })] });

    await repairInstalledApps(h.deps);
    expect(h.applyEnv).not.toHaveBeenCalled();
    expect(h.start).not.toHaveBeenCalled();

    h.adoptRepositoryDatabase.mockResolvedValueOnce({ adopted: true });
    await repairInstalledApps(h.deps);
    expect(h.applyEnv).toHaveBeenCalledTimes(1);
    expect(h.stopProcessesIn).not.toHaveBeenCalled();
  });

  it('a Catalog app is none of this', async () => {
    const h = harness([{ slug: 'catalog', port: 3302 }]);
    detachedApp(h.rootDir, 'catalog');

    await repairInstalledApps(h.deps);

    expect(h.adoptRepositoryDatabase).not.toHaveBeenCalled();
    expect(h.start).not.toHaveBeenCalled();
    expect(h.stopProcessesIn).not.toHaveBeenCalled();
  });

  it('SF-canal-repositorio-16: a URL recorded with a credential loses it', async () => {
    const h = fixture({ gitRepoUrl: 'https://someone:secret@github.com/acme/app.git' });

    await repairInstalledApps(h.deps);

    expect(h.update).toHaveBeenCalledWith({ where: { id: 1n }, data: { gitRepoUrl: 'https://github.com/acme/app.git' } });
  });

  it('a repair that fails does not stop the other repairs of the same app', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'repair-independent-'));
    execFileSync('git', ['init', '-q', '-b', 'main', dir], { stdio: 'pipe' });
    execFileSync('git', ['remote', 'add', 'origin', 'https://x-access-token:synthetic-token@github.com/acme/app.git'], { cwd: dir, stdio: 'pipe' });
    const h = harness([{ slug: 'repo-app', installSource: 'github', installDir: dir }]);
    h.adoptRepositoryDatabase.mockRejectedValueOnce(new Error('server unavailable'));

    const result = await repairInstalledApps(h.deps);

    expect(result.failed).toEqual(['repo-app']);
    expect(result.remotesCleaned).toEqual(['repo-app']);
    expect(readFileSync(join(dir, '.git', 'config'), 'utf8')).not.toContain('synthetic-token');
  });

  it.each(['all', 'default', 'panel', 'portal', 'caddy', 'core-api'])(
    'an old row named %s: no process is touched, the remote is still cleaned, and it shows as failed',
    async (slug) => {
      const dir = mkdtempSync(join(tmpdir(), 'repair-reserved-'));
      execFileSync('git', ['init', '-q', '-b', 'main', dir], { stdio: 'pipe' });
      execFileSync('git', ['remote', 'add', 'origin', 'https://x-access-token:synthetic-token@github.com/acme/app.git'], { cwd: dir, stdio: 'pipe' });
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { start: 'x' } }));
      const h = harness(
        [{ slug, installSource: 'github', installDir: dir, port: 3302 }],
        { [slug]: online(slug, ['INTERNAL_API_SECRET']) },
      );
      writeEcosystem(h.rootDir, slug, { apps: [ecosystemApp(h.rootDir, slug, { PORT: '3302' })] });

      const result = await repairInstalledApps(h.deps);

      expect(h.stopProcessesIn).not.toHaveBeenCalled();
      expect(h.start).not.toHaveBeenCalled();
      expect(h.applyEnv).not.toHaveBeenCalled();
      expect(result.failed).toEqual([slug]);
      expect(readFileSync(join(dir, '.git', 'config'), 'utf8')).not.toContain('synthetic-token');
    },
  );

  it('asks for the grants to be narrowed, and a failure there stops nothing', async () => {
    const h = fixture();
    h.narrowDatabaseGrants.mockRejectedValueOnce(new Error('server unavailable'));

    const result = await repairInstalledApps(h.deps);

    expect(h.narrowDatabaseGrants).toHaveBeenCalledTimes(1);
    expect(result.adopted).toEqual(['repo-app']);
  });

  it('one app that fails does not stop the next', async () => {
    const h = harness([
      { slug: 'first', installSource: 'github', port: 3302 },
      { slug: 'second', installSource: 'github', port: 3303 },
    ]);
    detachedApp(h.rootDir, 'first');
    detachedApp(h.rootDir, 'second');
    h.adoptRepositoryDatabase.mockRejectedValueOnce(new Error('server unavailable'));

    const result = await repairInstalledApps(h.deps);

    expect(result.failed).toEqual(['first']);
    expect(result.adopted).toEqual(['second']);
  });
});

describe('SF-canal-repositorio-08: a remote written before the correction', () => {
  const TOKEN = 'synthetic-gh-token';

  function repoWithRemote(remote: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'repair-remote-'));
    execFileSync('git', ['init', '-q', '-b', 'main', dir], { stdio: 'pipe' });
    execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: dir, stdio: 'pipe' });
    return dir;
  }

  const configOf = (dir: string) => readFileSync(join(dir, '.git', 'config'), 'utf8');

  it('loses the credential, and keeps the repository it points at', async () => {
    const dir = repoWithRemote(`https://x-access-token:${TOKEN}@github.com/acme/app.git`);
    const h = harness([{ slug: 'repo-app', installSource: 'github', installDir: dir }]);

    const result = await repairInstalledApps(h.deps);

    expect(configOf(dir)).not.toContain(TOKEN);
    expect(configOf(dir)).toContain('https://github.com/acme/app.git');
    expect(result.remotesCleaned).toEqual(['repo-app']);
    expect(JSON.stringify(h.audit.log.mock.calls)).not.toContain(TOKEN);
  });

  it('records which account that token belongs to before removing it, for the redeploy', async () => {
    const dir = repoWithRemote(`https://x-access-token:${TOKEN}@github.com/acme/app.git`);
    const h = harness([{ slug: 'repo-app', installSource: 'github', installDir: dir, manifestSnapshot: { slug: 'repo-app', git: true } }]);
    h.connections.push({ id: 1n, accessToken: 'another-token', githubLogin: 'someone-else' }, { id: 2n, accessToken: TOKEN, githubLogin: 'installer' });

    await repairInstalledApps(h.deps);

    expect(h.update).toHaveBeenCalledWith({
      where: { id: 1n },
      data: { manifestSnapshot: { slug: 'repo-app', git: true, githubLogin: 'installer' } },
    });
    expect(JSON.stringify(h.audit.log.mock.calls)).not.toContain(TOKEN);
  });

  it('a remote it cannot read an account from still loses the token', async () => {
    const dir = repoWithRemote(`https://x-access-token:%zz${TOKEN}@github.com/acme/app.git`);
    const h = harness([{ slug: 'repo-app', installSource: 'github', installDir: dir }]);

    const result = await repairInstalledApps(h.deps);

    expect(result.failed).toEqual([]);
    expect(result.remotesCleaned).toEqual(['repo-app']);
    expect(configOf(dir)).not.toContain(TOKEN);
  });

  it('leaves a clean remote alone', async () => {
    const dir = repoWithRemote('https://github.com/acme/app.git');
    const before = configOf(dir);
    const h = harness([{ slug: 'repo-app', installSource: 'github', installDir: dir }]);

    const result = await repairInstalledApps(h.deps);

    expect(configOf(dir)).toBe(before);
    expect(result.remotesCleaned).toEqual([]);
  });

  it('leaves an SSH remote alone', async () => {
    const dir = repoWithRemote('git@github.com:acme/app.git');
    const before = configOf(dir);
    const h = harness([{ slug: 'repo-app', installSource: 'github', installDir: dir }]);

    await repairInstalledApps(h.deps);

    expect(configOf(dir)).toBe(before);
  });

  it('survives a directory that is gone, and ignores a Catalog app', async () => {
    const h = harness([
      { slug: 'gone', installSource: 'github', installDir: join(tmpdir(), 'repair-remote-does-not-exist') },
      { slug: 'catalog', installSource: 'marketplace', installDir: join(tmpdir(), 'repair-remote-does-not-exist') },
    ]);

    const result = await repairInstalledApps(h.deps);

    expect(result.remotesCleaned).toEqual([]);
    expect(result.failed).toEqual([]);
  });
});

describe('SF-canal-repositorio-09: tokens stored before the correction', () => {
  const ROOT_SECRET = 'synthetic-root-secret-0123456789abcdef';

  it('are sealed at boot, and open to the same value', async () => {
    const h = harness([]);
    h.connections.push({ id: 1n, accessToken: 'gho_in_the_clear' });

    const result = await repairInstalledApps({ ...h.deps, rootSecret: ROOT_SECRET });

    expect(result.tokensSealed).toBe(1);
    expect(h.connections[0]!.accessToken).not.toContain('gho_in_the_clear');
    expect(openGitHubToken(h.connections[0]!.accessToken, ROOT_SECRET)).toBe('gho_in_the_clear');
  });

  it('are left alone on the next boot', async () => {
    const h = harness([]);
    h.connections.push({ id: 1n, accessToken: 'gho_in_the_clear' });
    await repairInstalledApps({ ...h.deps, rootSecret: ROOT_SECRET });
    const sealed = h.connections[0]!.accessToken;

    const result = await repairInstalledApps({ ...h.deps, rootSecret: ROOT_SECRET });

    expect(result.tokensSealed).toBe(0);
    expect(h.connections[0]!.accessToken).toBe(sealed);
  });

  it('without the secret nothing changes', async () => {
    const h = harness([]);
    h.connections.push({ id: 1n, accessToken: 'gho_in_the_clear' });

    await repairInstalledApps(h.deps);

    expect(h.connections[0]!.accessToken).toBe('gho_in_the_clear');
  });
});
