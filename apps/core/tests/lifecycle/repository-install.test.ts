import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import {
  GITHUB_REPO_URL,
  RepositoryInstall,
  RepositoryInstallStateError,
  RepositoryReservedSlugError,
  RepositorySlugTakenError,
  type RepositoryInstallDeps,
} from '../../src/lifecycle/repository-install.js';

// SF-canal-repositorio-07, -11, -15, -17 — the panel keeps driving the Repository
// install, but the app is registered, given a database of its own and started by
// the core, the same way a Catalog app is. These tests hold the seams; the bench
// holds the rest (.aioson/qa/walkthroughs/canal-repositorio/bench).

const ACTOR = 'usr_owner';

interface Row {
  id: bigint;
  slug: string;
  status: string;
  installSource: string;
  installDir: string;
  ports: Array<{ port: number }>;
}

function harness(rows: Row[] = []) {
  const root = mkdtempSync(join(tmpdir(), 'repository-install-'));
  const created: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];
  const prisma = {
    app: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (rows.some((row) => row.slug === data.slug)) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        created.push(data);
        return { id: 7n };
      }),
      delete: vi.fn(async () => ({})),
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => rows.find((row) => row.slug === where.slug) ?? null),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return {};
      }),
    },
    appRuntime: { create: vi.fn(async () => ({})), update: vi.fn(async () => ({})) },
    gitHubConnection: { findFirst: vi.fn(async () => ({ githubLogin: 'qa-owner' })) },
  };
  const pm2 = {
    start: vi.fn(async () => ({ pm2ProcessName: 'flow-deck', ecosystemPath: '/x', ready: true })),
  };
  const ports = { allocate: vi.fn(async () => ({ port: 3301, appPortId: 1n })) };
  const appDatabases = {
    provisionForRepository: vi.fn(async () => ({ databaseUrl: 'mysql://own:pw@127.0.0.1:3306/aioson_app_flow_deck' })),
  };
  const uninstall = { uninstall: vi.fn(async () => ({ ok: true })) };
  const deps = { prisma, pm2, ports, appDatabases, uninstall, installRoot: root } as unknown as RepositoryInstallDeps;
  return { root, deps, prisma, pm2, ports, appDatabases, uninstall, created, updates, service: new RepositoryInstall(deps) };
}

function installingRow(root: string, scripts: Record<string, string> = { start: 'node server.js' }): Row {
  const installDir = join(root, 'apps', 'flow-deck');
  mkdirSync(installDir, { recursive: true });
  writeFileSync(join(installDir, 'package.json'), JSON.stringify({ scripts }));
  writeFileSync(join(installDir, '.env'), 'PORT=3301\nDATABASE_URL=mysql://own:pw@127.0.0.1:3306/db\n');
  return { id: 7n, slug: 'flow-deck', status: 'installing', installSource: 'github', installDir, ports: [{ port: 3301 }] };
}

const REPO = { slug: 'flow-deck', repoUrl: 'https://github.com/acme/flow-deck.git', branch: 'main' };

describe('the only repository URL the channel takes', () => {
  it.each(['https://github.com/acme/flow-deck', 'https://github.com/acme/flow-deck.git', 'https://github.com/a_b/c.d-e'])(
    'accepts %s',
    (url) => {
      expect(GITHUB_REPO_URL.test(url)).toBe(true);
    },
  );

  it.each([
    'https://evil.test/acme/flow-deck.git',
    'https://github.com.evil.test/acme/flow-deck.git',
    'https://github.com@evil.test/acme/flow-deck.git',
    'https://github.com\\@evil.test/acme/flow-deck.git',
    'https://user:secret@github.com/acme/flow-deck.git',
    'http://github.com/acme/flow-deck.git',
    'https://github.com:8443/acme/flow-deck.git',
    'https://github.com/acme/flow-deck.git/extra',
    'https://github.com/acme',
    'file:///var/tmp/repo.git',
    'http://127.0.0.1:18080/acme/flow-deck.git',
    'ext::sh -c id',
    'git@github.com:acme/flow-deck.git',
    '--upload-pack=x',
    'https://github.com/acme/flow-deck.git\nx',
  ])('refuses %s', (url) => {
    expect(GITHUB_REPO_URL.test(url)).toBe(false);
  });
});

describe('register', () => {
  it('reserves the slug and the port in the database before anything touches the disk', async () => {
    const h = harness();

    const result = await h.service.register(REPO);

    expect(result).toEqual({ appId: '7', installDir: join(h.root, 'apps', 'flow-deck'), port: 3301 });
    expect(h.created[0]).toMatchObject({
      slug: 'flow-deck',
      status: 'installing',
      installSource: 'github',
      gitRepoUrl: REPO.repoUrl,
      gitBranch: 'main',
    });
    expect(h.ports.allocate).toHaveBeenCalledWith({ pool: 'marketplace', appId: 7n });
  });

  it('records the account that sees the repository, for the redeploy', async () => {
    const h = harness();

    await h.service.register(REPO);

    expect(h.created[0]).toMatchObject({ manifestSnapshot: { slug: 'flow-deck', git: true, githubLogin: 'qa-owner' } });
  });

  // A repository named `all`: a failed install would abort with `pm2 stop all`.
  it.each(['all', 'default', 'panel', 'portal', 'caddy', 'core-api'])('refuses the name %s before anything exists', async (slug) => {
    const h = harness();

    await expect(h.service.register({ ...REPO, slug })).rejects.toBeInstanceOf(RepositoryReservedSlugError);

    expect(h.prisma.app.create).not.toHaveBeenCalled();
    expect(h.ports.allocate).not.toHaveBeenCalled();
  });

  it('says so when the slug is taken, and removes nothing', async () => {
    const h = harness([{ ...installingRow(mkdtempSync(join(tmpdir(), 'taken-'))), status: 'running' }]);

    await expect(h.service.register(REPO)).rejects.toBeInstanceOf(RepositorySlugTakenError);

    expect(h.prisma.app.delete).not.toHaveBeenCalled();
    expect(h.ports.allocate).not.toHaveBeenCalled();
  });

  it('leaves no row behind when no port is left', async () => {
    const h = harness();
    h.ports.allocate.mockRejectedValueOnce(new Error('pool exhausted'));

    await expect(h.service.register(REPO)).rejects.toThrow('pool exhausted');

    expect(h.prisma.app.delete).toHaveBeenCalledWith({ where: { id: 7n } });
  });
});

describe('provisionDatabase', () => {
  it('asks the database service for a database of the app', async () => {
    const h = harness();
    h.prisma.app.findUnique.mockResolvedValueOnce(installingRow(h.root));

    const result = await h.service.provisionDatabase({ slug: 'flow-deck', actorUserId: ACTOR });

    expect(result.databaseUrl).toContain('mysql://own:');
    expect(h.appDatabases.provisionForRepository).toHaveBeenCalledWith({
      appId: 7n,
      slug: 'flow-deck',
      installDir: join(h.root, 'apps', 'flow-deck'),
      actorUserId: ACTOR,
    });
  });
});

describe('start', () => {
  it('starts through PM2 with the .env the panel wrote, and records the commit', async () => {
    const h = harness();
    h.prisma.app.findUnique.mockResolvedValueOnce(installingRow(h.root));

    const result = await h.service.start({ slug: 'flow-deck', commit: 'abcdef0123456789' });

    expect(result).toEqual({ ready: true });
    expect(h.pm2.start).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'flow-deck',
        port: 3301,
        rootDir: h.root,
        ecosystem: expect.objectContaining({
          cwd: join(h.root, 'apps', 'flow-deck'),
          script: 'npm',
          args: ['start'],
          env: expect.objectContaining({ DATABASE_URL: 'mysql://own:pw@127.0.0.1:3306/db' }),
        }),
      }),
    );
    expect(h.updates[0]).toMatchObject({ status: 'running', version: 'abcdef0', gitLastCommit: 'abcdef0123456789' });
  });

  it('falls back to the dev script when the repository has no start script', async () => {
    const h = harness();
    h.prisma.app.findUnique.mockResolvedValueOnce(installingRow(h.root, { dev: 'vite' }));

    await h.service.start({ slug: 'flow-deck', commit: 'abcdef0' });

    expect(h.pm2.start).toHaveBeenCalledWith(
      expect.objectContaining({ ecosystem: expect.objectContaining({ args: ['run', 'dev'] }) }),
    );
  });

  it('an app that did not bind its port ends in error, not in running', async () => {
    const h = harness();
    h.prisma.app.findUnique.mockResolvedValueOnce(installingRow(h.root));
    h.pm2.start.mockResolvedValueOnce({ pm2ProcessName: 'flow-deck', ecosystemPath: '/x', ready: false });

    const result = await h.service.start({ slug: 'flow-deck', commit: 'abcdef0' });

    expect(result).toEqual({ ready: false });
    expect(h.updates[0]).toMatchObject({ status: 'error' });
  });
});

describe('only an install in progress can be driven', () => {
  const liveRows = (root: string): Row[] => [
    { ...installingRow(root), status: 'running' },
  ];

  it.each([
    ['provisionDatabase', (s: RepositoryInstall) => s.provisionDatabase({ slug: 'flow-deck', actorUserId: ACTOR })],
    ['start', (s: RepositoryInstall) => s.start({ slug: 'flow-deck', commit: 'abcdef0' })],
    ['abort', (s: RepositoryInstall) => s.abort({ slug: 'flow-deck', actorUserId: ACTOR })],
  ])('%s refuses an app that is already installed', async (_label, call) => {
    const h = harness(liveRows(mkdtempSync(join(tmpdir(), 'live-'))));

    await expect(call(h.service)).rejects.toBeInstanceOf(RepositoryInstallStateError);

    expect(h.uninstall.uninstall).not.toHaveBeenCalled();
    expect(h.pm2.start).not.toHaveBeenCalled();
    expect(h.appDatabases.provisionForRepository).not.toHaveBeenCalled();
  });

  it('refuses a Catalog app, even while it installs', async () => {
    const h = harness([{ ...installingRow(mkdtempSync(join(tmpdir(), 'catalog-'))), installSource: 'marketplace' }]);

    await expect(h.service.abort({ slug: 'flow-deck', actorUserId: ACTOR })).rejects.toBeInstanceOf(RepositoryInstallStateError);

    expect(h.uninstall.uninstall).not.toHaveBeenCalled();
  });
});

describe('abort', () => {
  it('undoes the install through the uninstall, so a new attempt starts clean', async () => {
    const h = harness();
    h.prisma.app.findUnique.mockResolvedValueOnce(installingRow(h.root));

    await h.service.abort({ slug: 'flow-deck', actorUserId: ACTOR });

    expect(h.uninstall.uninstall).toHaveBeenCalledWith({ slug: 'flow-deck', actorUserId: ACTOR });
  });
});
