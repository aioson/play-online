import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PLATFORM_SERVICES, PlatformAddresses, platformHostOwner } from '../../src/caddy/platform-addresses.js';
import type { DockerRunOptions } from '../../src/docker/types.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-37, RULE-pdvb-15, F8) —
// the platform takes no address before it is asked for: the Auth and the
// portal are born with a chosen address, the Auth runs beside the panel (its
// login answers with the panel closed), and a host of an app or of another
// platform address is refused.

const ROOT_PASSWORD = 'root-secret-value-0123456789';
const DB_URL = 'mysql://aioson:db-secret-value@127.0.0.1:3306/aioson_play_online';

interface Installation {
  aiosonPlayId: string;
  ownerUserId: string;
  panelHost: string | null;
  authHost: string | null;
  portalHost: string | null;
}

function setup(opts: { images?: { auth: string | null; portal: string | null }; ready?: boolean; appHosts?: string[]; panelHost?: string | null } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pdvb-platform-'));
  writeFileSync(join(root, 'db.env'), `MARIADB_ROOT_PASSWORD=${ROOT_PASSWORD}\nMARIADB_USER=aioson\n`, { mode: 0o600 });
  const installation: Installation = { aiosonPlayId: 'play-1', ownerUserId: 'owner-1', panelHost: opts.panelHost ?? null, authHost: null, portalHost: null };
  const routes = new Map<string, { match: Array<{ host: string[] }>; handle: unknown[] }>();
  const running = new Set<string>();
  const created = new Set<string>();
  const calls: Array<{ args: string[]; opts: DockerRunOptions | undefined }> = [];
  const docker = {
    run: async (args: string[], runOpts?: DockerRunOptions) => {
      calls.push({ args, opts: runOpts });
      if (args[0] === 'run') {
        const name = args[args.indexOf('--name') + 1]!;
        running.add(name);
        created.add(name);
      }
      if (args[0] === 'rm') {
        running.delete(args.at(-1)!);
        created.delete(args.at(-1)!);
      }
      if (args[0] === 'start') running.add(args.at(-1)!);
      if (args[0] === 'inspect') {
        if (args.includes('--type')) {
          const name = args.at(-1)!;
          if (!created.has(name)) throw new Error('No such container');
          return { stdout: `${name} 1 ${running.has(name)}\n`, stderr: '' };
        }
        if (!running.has(args.at(-1)!)) throw new Error('No such object');
        return { stdout: 'true\n', stderr: '' };
      }
      return { stdout: '', stderr: '' };
    },
  };
  const addresses = new PlatformAddresses({
    prisma: {
      installation: {
        findFirst: async () => ({ ...installation }),
        updateMany: async ({ data }: { data: Partial<Installation> }) => { Object.assign(installation, data); return { count: 1 }; },
      },
      appDomain: {
        findFirst: async ({ where }: { where: { hostname: string } }) => ((opts.appHosts ?? ['loja.exemplo.com']).includes(where.hostname) ? { id: 1n } : null),
      },
    } as never,
    admin: {
      getRoute: async (id: string) => (routes.get(id) as never) ?? null,
      deleteRoute: async (id: string) => { routes.delete(id); },
      postRoute: async (route: never) => { const r = route as { '@id': string }; routes.set(r['@id'], route); return { routeId: r['@id'] }; },
    },
    docker,
    images: opts.images ?? { auth: 'ghcr.io/aioson/play-online-auth@sha256:aaaa', portal: 'ghcr.io/aioson/play-online-portal@sha256:bbbb' },
    root,
    databaseUrl: DB_URL,
    certificates: async () => [],
    waitReady: async () => opts.ready ?? true,
  });
  const runOf = (container: string) => calls.filter((c) => c.args[0] === 'run' && c.args.includes(container)).at(-1)?.args ?? [];
  return { addresses, installation, routes, running, created, calls, root, runOf };
}

describe('AC-vad-24 resuming the Docker Auth', () => {
  it('refuses to start without a stored address, without calling Docker', async () => {
    const { addresses, calls } = setup();
    await expect(addresses.resume('auth')).resolves.toMatchObject({ ok: false, code: 'host_missing' });
    expect(calls).toHaveLength(0);
  });

  it('starts the existing container once and leaves the configured route and credentials in place', async () => {
    const { addresses, running, calls, root, routes } = setup();
    await addresses.set('auth', 'auth.exemplo.com');
    running.delete('aioson-auth');
    const credentials = readFileSync(join(root, 'auth.env'));
    const route = routes.get(PLATFORM_SERVICES.auth.routeId);
    calls.length = 0;
    const results = await Promise.all([addresses.resume('auth'), addresses.resume('auth')]);
    expect(results).toEqual(Array(2).fill({ ok: true, kind: 'auth', host: 'auth.exemplo.com', running: true }));
    expect(calls.filter(({ args }) => args[0] !== 'inspect').map(({ args }) => args)).toEqual([['start', 'aioson-auth']]);
    expect(running.has('aioson-auth')).toBe(true);
    expect(routes.get(PLATFORM_SERVICES.auth.routeId)).toBe(route);
    expect(readFileSync(join(root, 'auth.env'))).toEqual(credentials);
  });

  it('recreates a missing Auth and restores its route when an address still exists', async () => {
    const { addresses, installation, running, routes } = setup();
    installation.authHost = 'auth.exemplo.com';
    await expect(addresses.resume('auth')).resolves.toMatchObject({ ok: true, host: 'auth.exemplo.com' });
    expect(running.has('aioson-auth')).toBe(true);
    expect(routes.get(PLATFORM_SERVICES.auth.routeId)?.match).toEqual([{ host: ['auth.exemplo.com'] }]);
  });
});

describe('AC-pdvb-37 nothing of the platform before it is asked for', () => {
  it('a new installation has no Auth, no portal and no platform route', async () => {
    const { addresses, routes, calls } = setup();
    expect(await addresses.state()).toEqual({
      auth: { host: null, running: false, tls: false },
      portal: { host: null, running: false, tls: false },
      panelHost: null,
    });
    expect(routes.size).toBe(0);
    expect(calls.filter((c) => c.args[0] === 'run')).toEqual([]);
  });
});

describe('AC-pdvb-37 the Auth on the address the person chose', () => {
  it('starts its own container on the loopback, routes the host to it and records the address', async () => {
    const { addresses, installation, routes, running, runOf } = setup();
    expect(await addresses.set('auth', ' Auth.Exemplo.com. ')).toEqual({ ok: true, kind: 'auth', host: 'auth.exemplo.com', running: true });
    expect(installation.authHost).toBe('auth.exemplo.com');
    expect(running.has('aioson-auth')).toBe(true);

    const args = runOf('aioson-auth');
    expect(args).toEqual(expect.arrayContaining(['--network', 'host', '--restart', 'unless-stopped', '--log-driver', 'journald']));
    expect(args).toContain('LISTEN_HOST=127.0.0.1');
    expect(args).toContain(`PORT=${PLATFORM_SERVICES.auth.port}`);
    expect(args).toContain('ALLOWED_ORIGINS=https://auth.exemplo.com');
    // The Auth never mounts the Docker socket and never runs under the panel's container.
    expect(args.join(' ')).not.toContain('docker.sock');
    expect(args.join(' ')).not.toContain('aioson-panel');

    const route = routes.get(PLATFORM_SERVICES.auth.routeId)!;
    expect(route.match).toEqual([{ host: ['auth.exemplo.com'] }]);
    expect(JSON.stringify(route.handle)).toContain('127.0.0.1:3001');
  });

  it('answers with the panel closed: the Auth does not depend on the panel having an address', async () => {
    const { addresses, installation, routes } = setup({ panelHost: null });
    expect(await addresses.set('auth', 'auth.exemplo.com')).toMatchObject({ ok: true });
    expect(installation.panelHost).toBeNull();
    expect(routes.has('aioson-panel-internet')).toBe(false);
    expect(routes.has(PLATFORM_SERVICES.auth.routeId)).toBe(true);
  });

  it('creates aioson_auth with the root password only in the CLI environment (RULE-pdvb-03)', async () => {
    const { addresses, calls } = setup();
    await addresses.set('auth', 'auth.exemplo.com');
    const exec = calls.find((c) => c.args[0] === 'exec')!;
    expect(exec.args).toEqual(['exec', '-e', 'MYSQL_PWD', 'aioson-db', 'mariadb', '-uroot', '-h127.0.0.1', '-e', expect.any(String)]);
    expect(exec.args.join(' ')).not.toContain(ROOT_PASSWORD);
    expect(exec.opts?.env).toEqual({ MYSQL_PWD: ROOT_PASSWORD });
    const sql = exec.args.at(-1)!;
    expect(sql).toContain('CREATE DATABASE IF NOT EXISTS `aioson_auth`');
    // `_` is a GRANT wildcard: escaped, the grant names this database only.
    expect(sql).toContain("GRANT ALL PRIVILEGES ON `aioson\\_auth`.* TO 'aioson'@'%'");
    for (const call of calls) expect(call.args.join(' ')).not.toContain('db-secret-value');
  });

  it('writes auth.env once, 0600, and keeps it: the same accounts come back with the address', async () => {
    const { addresses, root } = setup();
    await addresses.set('auth', 'auth.exemplo.com');
    const file = join(root, 'auth.env');
    const first = readFileSync(file, 'utf8');
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(first).toMatch(/^JWT_SECRET=[0-9a-f]{64}$/m);
    expect(first).toMatch(/^MASTER_KEY=[0-9a-f]{64}$/m);
    expect(first).toContain('DATABASE_URL=mysql://aioson:db-secret-value@127.0.0.1:3306/aioson_auth');
    expect(first).toContain('AUTH_MANAGED_BY=play');
    await addresses.clear('auth');
    await addresses.set('auth', 'login.exemplo.com');
    expect(readFileSync(file, 'utf8')).toBe(first);
  });

  it('removing the address takes the route and the container away, the data stays', async () => {
    const { addresses, installation, routes, running, root } = setup();
    await addresses.set('auth', 'auth.exemplo.com');
    expect(await addresses.clear('auth')).toEqual({ ok: true, kind: 'auth', host: null, running: false });
    expect(installation.authHost).toBeNull();
    expect(routes.has(PLATFORM_SERVICES.auth.routeId)).toBe(false);
    expect(running.has('aioson-auth')).toBe(false);
    expect(readFileSync(join(root, 'auth.env'), 'utf8')).toContain('JWT_SECRET=');
  });

  it('a container that never answers is start_failed, and nothing stays behind', async () => {
    const { addresses, installation, routes, running } = setup({ ready: false });
    expect(await addresses.set('auth', 'auth.exemplo.com')).toMatchObject({ ok: false, code: 'start_failed' });
    expect(installation.authHost).toBeNull();
    expect(routes.size).toBe(0);
    expect(running.has('aioson-auth')).toBe(false);
  });

  it('a release without the image is image_missing, nothing started', async () => {
    const { addresses, calls } = setup({ images: { auth: null, portal: null } });
    expect(await addresses.set('auth', 'auth.exemplo.com')).toMatchObject({ ok: false, code: 'image_missing' });
    expect(calls).toEqual([]);
  });
});

describe('AC-pdvb-37 the portal only with a chosen address', () => {
  it('starts with its domain and the Auth URL once the Auth has an address', async () => {
    const { addresses, runOf, calls } = setup();
    await addresses.set('auth', 'auth.exemplo.com');
    expect(await addresses.set('portal', 'exemplo.com')).toMatchObject({ ok: true, host: 'exemplo.com' });
    const portal = runOf('aioson-portal');
    expect(portal).toEqual(expect.arrayContaining(['HOSTNAME=127.0.0.1', 'PORT=3100', 'PLAY_ONLINE_DOMAIN=exemplo.com', 'AIOSON_AUTH_URL=https://auth.exemplo.com']));
    // The database URL reaches the portal by name only (RULE-pdvb-03).
    expect(portal).toContain('DATABASE_URL');
    expect(portal.join(' ')).not.toContain('db-secret-value');
    expect(calls.filter((c) => c.args[0] === 'run' && c.args.includes('aioson-portal')).at(-1)?.opts?.env).toEqual({ DATABASE_URL: DB_URL });
    // The running Auth is recreated with the portal among its origins.
    expect(runOf('aioson-auth')).toContain('ALLOWED_ORIGINS=https://auth.exemplo.com,https://exemplo.com');
  });
});

describe('BR-pdvb-22 one host serves one thing', () => {
  it('an app host is host_in_use and the app keeps it', async () => {
    const { addresses, installation, routes } = setup();
    expect(await addresses.set('auth', 'loja.exemplo.com')).toMatchObject({ ok: false, code: 'host_in_use' });
    expect(installation.authHost).toBeNull();
    expect(routes.size).toBe(0);
  });

  it('the panel host or the other platform address is host_in_use', async () => {
    const { addresses } = setup({ panelHost: 'painel.exemplo.com' });
    expect(await addresses.set('auth', 'painel.exemplo.com')).toMatchObject({ ok: false, code: 'host_in_use' });
    await addresses.set('portal', 'exemplo.com');
    expect(await addresses.set('auth', 'exemplo.com')).toMatchObject({ ok: false, code: 'host_in_use' });
  });

  it('a name that is not a public site name is host_invalid, with the expected format', async () => {
    const { addresses } = setup();
    for (const bad of ['', 'auth', 'vps1.localhost', '200.234.218.14', 'auth exemplo.com', '-auth.exemplo.com']) {
      const result = await addresses.set('auth', bad);
      expect(result).toMatchObject({ ok: false, code: 'host_invalid' });
      if (!result.ok) expect(result.detail).toContain('auth.example.com');
    }
  });

  it('platformHostOwner names the platform address a host is', async () => {
    const installation = { panelHost: 'painel.exemplo.com', authHost: 'auth.exemplo.com', portalHost: 'exemplo.com' };
    const prisma = { installation: { findFirst: async () => installation } } as never;
    expect(await platformHostOwner(prisma, 'painel.exemplo.com')).toBe('panel');
    expect(await platformHostOwner(prisma, 'auth.exemplo.com')).toBe('auth');
    expect(await platformHostOwner(prisma, 'exemplo.com')).toBe('portal');
    expect(await platformHostOwner(prisma, 'loja.exemplo.com')).toBeNull();
  });
});
