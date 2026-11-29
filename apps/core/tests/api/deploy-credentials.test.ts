import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';

// SF-canal-repositorio-12 had a caveat: `findFirst` with no filter returned any
// connection, harmless while `git pull` ignored the token and read the remote's.
// With the token out of the remote (SF-08), the pull really uses this one, so it
// must be an account chosen on purpose: the one that installed the app, which is the
// one that sees its repository, and otherwise the active one.

interface ConnectionRow {
  accessToken: string;
  isActive: boolean;
  githubLogin?: string;
}

function callerWith(rows: ConnectionRow[], installedBy?: string) {
  const deployMock = vi.fn(async () => ({ ok: true as const }));
  const services = {
    prisma: {
      app: {
        findUnique: vi.fn(async () => ({ manifestSnapshot: installedBy ? { githubLogin: installedBy } : { git: true } })),
      },
      gitHubConnection: {
        findFirst: vi.fn(async ({ where }: { where?: { isActive?: boolean; githubLogin?: string } } = {}) =>
          rows.find(
            (row) =>
              (where?.isActive === undefined || row.isActive === where.isActive) &&
              (where?.githubLogin === undefined || row.githubLogin === where.githubLogin),
          ) ?? null,
        ),
      },
    },
    deploy: { deploy: deployMock },
    sshKeyManager: null,
    installRoot: '/opt/aioson/play-online',
  } as unknown as AppServices;
  const ctx: Context = { services, auth: { authenticated: true }, actor: { kind: 'panel', userId: 'usr_1' } };
  return { caller: appRouter.createCaller(ctx), deployMock, services };
}

describe('deploy.trigger uses the token of the active GitHub account', () => {
  it('skips an inactive connection that happens to come first', async () => {
    const { caller, deployMock } = callerWith([
      { accessToken: 'token-of-inactive', isActive: false },
      { accessToken: 'token-of-active', isActive: true },
    ]);

    await caller.deploy.trigger({ slug: 'demo-app' });

    expect(deployMock).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'token-of-active' }));
  });

  it('with no active account, sends no token at all', async () => {
    const { caller, deployMock } = callerWith([{ accessToken: 'token-of-inactive', isActive: false }]);

    await caller.deploy.trigger({ slug: 'demo-app' });

    expect(deployMock).toHaveBeenCalledWith(expect.objectContaining({ accessToken: undefined }));
  });

  it('an account that installed the app wins, even with another one active', async () => {
    const { caller, deployMock } = callerWith(
      [
        { accessToken: 'token-of-installer', isActive: false, githubLogin: 'installer' },
        { accessToken: 'token-of-active', isActive: true, githubLogin: 'active' },
      ],
      'installer',
    );

    await caller.deploy.trigger({ slug: 'demo-app' });

    expect(deployMock).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'token-of-installer' }));
  });

  it('when that account is gone, falls back to the active one', async () => {
    const { caller, deployMock } = callerWith([{ accessToken: 'token-of-active', isActive: true, githubLogin: 'active' }], 'disconnected');

    await caller.deploy.trigger({ slug: 'demo-app' });

    expect(deployMock).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'token-of-active' }));
  });

  it('a host without ssh-keygen and no account still deploys, with no credential', async () => {
    const { caller, deployMock, services } = callerWith([]);
    (services as unknown as { sshKeyManager: unknown }).sshKeyManager = {
      ensureKeyPair: vi.fn(async () => {
        throw new Error('spawn ssh-keygen ENOENT');
      }),
    };

    await caller.deploy.trigger({ slug: 'demo-app' });

    expect(deployMock).toHaveBeenCalledWith(expect.objectContaining({ accessToken: undefined, sshKeyPath: undefined }));
  });
});
