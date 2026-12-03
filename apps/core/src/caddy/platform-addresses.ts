import { createHash, randomBytes } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';

import type { DockerCommandRunner } from '../docker/types.js';
import { isNoSuchObject } from '../docker/app-engine.js';
import type { CaddyAdminClient, CaddyCertificate } from './admin-client.js';
import { buildSecurityHeaders } from './headers.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-37, RULE-pdvb-15, F8) —
// the platform takes an address only when the person asks for it. A VPS
// installed by the Play has no Auth and no portal running: each one is born
// here, with its container and its route, when an address is chosen in
// Settings, and leaves when the address is taken away.
//
// The Auth is a container of its own, beside the panel and never under its
// address, so an app's embedded login keeps answering with the panel closed on
// the internet. Its data (`aioson_auth` in the platform database, `auth.env`)
// stays when the address leaves: choosing one again brings the same accounts.

export const PLATFORM_ADDRESS_KINDS = ['auth', 'portal'] as const;
export type PlatformAddressKind = (typeof PLATFORM_ADDRESS_KINDS)[number];

interface PlatformServiceSpec {
  routeId: string;
  container: string;
  port: number;
  column: 'authHost' | 'portalHost';
}

export const PLATFORM_SERVICES: Record<PlatformAddressKind, PlatformServiceSpec> = {
  auth: { routeId: 'aioson-auth-route', container: 'aioson-auth', port: 3001, column: 'authHost' },
  portal: { routeId: 'aioson-portal-route', container: 'aioson-portal', port: 3100, column: 'portalHost' },
};
export const PLATFORM_LABEL = 'org.aioson.platform';

/** What the person reads beside the field: a public site name. */
const HOST = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

export function normalizeHost(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.$/, '');
}

export function isPublicSiteName(host: string): boolean {
  return HOST.test(host) && !host.endsWith('.localhost') && !/^[0-9.]+$/.test(host);
}

export type PlatformHostOwner = 'panel' | 'auth' | 'portal';

/**
 * Which address of the platform `host` already is, if any. The app domains,
 * the panel and the other platform address use it so one host never serves two
 * things (BR-pdvb-22).
 */
export async function platformHostOwner(
  prisma: Pick<PrismaClient, 'installation'>,
  host: string,
): Promise<PlatformHostOwner | null> {
  const installation = await prisma.installation.findFirst({ select: { panelHost: true, authHost: true, portalHost: true } });
  if (!installation) return null;
  if (installation.panelHost === host) return 'panel';
  if (installation.authHost === host) return 'auth';
  if (installation.portalHost === host) return 'portal';
  return null;
}

export type PlatformAddressCode = 'host_invalid' | 'host_in_use' | 'image_missing' | 'start_failed' | 'host_missing';

export type PlatformAddressResult =
  | { ok: true; kind: PlatformAddressKind; host: string | null; running: boolean }
  | { ok: false; code: PlatformAddressCode; detail: string };

export interface PlatformAddressView {
  host: string | null;
  running: boolean;
  /** A valid certificate for the host is in Caddy's storage. */
  tls: boolean;
}

export interface PlatformAddressesState {
  auth: PlatformAddressView;
  portal: PlatformAddressView;
  panelHost: string | null;
}

export interface PlatformAddressesDeps {
  prisma: PrismaClient;
  admin: Pick<CaddyAdminClient, 'postRoute' | 'deleteRoute' | 'getRoute'>;
  docker: DockerCommandRunner;
  /** The pinned images of this release (`PLAY_IMAGE_AUTH`, `PLAY_IMAGE_PORTAL`); null on a build without them. */
  images: Record<PlatformAddressKind, string | null>;
  /** `/opt/aioson/play-online`: `db.env` is read here and `auth.env` written here. */
  root: string;
  /** The core's own `DATABASE_URL`: the Auth uses the same server and user, its own database. */
  databaseUrl: string;
  certificates: () => Promise<CaddyCertificate[]>;
  /** Answers once the container serves; true when it did in time. */
  waitReady?: (port: number) => Promise<boolean>;
  now?: () => Date;
}

const DOCKER_PULL_TIMEOUT_MS = 10 * 60_000;
const READY_TIMEOUT_MS = 120_000;
const AUTH_DATABASE = 'aioson_auth';
const PLATFORM_DB_CONTAINER = 'aioson-db';

export class PlatformAddresses {
  private mutation = Promise.resolve();

  constructor(private readonly deps: PlatformAddressesDeps) {}

  async state(): Promise<PlatformAddressesState> {
    const installation = await this.deps.prisma.installation.findFirst({ select: { panelHost: true, authHost: true, portalHost: true } });
    const certificates = await this.deps.certificates().catch(() => [] as CaddyCertificate[]);
    const view = async (kind: PlatformAddressKind): Promise<PlatformAddressView> => {
      const host = installation?.[PLATFORM_SERVICES[kind].column] ?? null;
      return { host, running: await this.isRunning(kind), tls: host ? this.hasCertificate(certificates, host) : false };
    };
    return { auth: await view('auth'), portal: await view('portal'), panelHost: installation?.panelHost ?? null };
  }

  set(kind: PlatformAddressKind, rawHost: string): Promise<PlatformAddressResult> {
    return this.serialize(() => this.setAddress(kind, rawHost));
  }

  clear(kind: PlatformAddressKind): Promise<PlatformAddressResult> {
    return this.serialize(() => this.clearAddress(kind));
  }

  resume(kind: 'auth'): Promise<PlatformAddressResult> {
    return this.serialize(async () => {
      const host = await this.hostOf(kind);
      if (!host) return { ok: false, code: 'host_missing', detail: 'the Auth has no address' };
      const spec = PLATFORM_SERVICES[kind];
      try {
        const current = await this.deps.docker.run([
          'inspect', '--type', 'container', '--format',
          '{{.Id}} {{index .Config.Labels "' + PLATFORM_LABEL + '"}} {{.State.Running}}', spec.container,
        ], { timeoutMs: 6_000 }).catch((err: unknown) => {
          if (isNoSuchObject(err)) return null;
          throw err;
        });
        if (current) {
          const [id, owned, running] = current.stdout.trim().split(/\s+/);
          if (!id || owned !== '1') throw new Error('the Auth container is not managed by this Play');
          if (running !== 'true') await this.deps.docker.run(['start', id], { timeoutMs: 30_000 });
          if (!await (this.deps.waitReady ?? waitForAnswer)(spec.port)) throw new Error('the Auth did not answer');
        } else {
          const image = this.deps.images[kind];
          if (!image) return { ok: false, code: 'image_missing', detail: 'this release carries no Auth image' };
          await this.start(kind, image);
        }
        if (!await this.deps.admin.getRoute(spec.routeId)) await this.putRoute(spec, host);
        return { ok: true, kind, host, running: true };
      } catch {
        return { ok: false, code: 'start_failed', detail: 'the Auth could not be started' };
      }
    });
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutation.then(operation);
    this.mutation = result.then(() => undefined, () => undefined);
    return result;
  }

  private async setAddress(kind: PlatformAddressKind, rawHost: string): Promise<PlatformAddressResult> {
    const spec = PLATFORM_SERVICES[kind];
    const host = normalizeHost(rawHost);
    if (!isPublicSiteName(host)) {
      return { ok: false, code: 'host_invalid', detail: `'${host}' is not a public site name (use a name like auth.example.com)` };
    }
    const app = await this.deps.prisma.appDomain.findFirst({ where: { hostname: host, removedAt: null }, select: { id: true } });
    if (app) return { ok: false, code: 'host_in_use', detail: `'${host}' is the address of an app` };
    const owner = await platformHostOwner(this.deps.prisma, host);
    if (owner && owner !== kind) return { ok: false, code: 'host_in_use', detail: `'${host}' is the address of the ${owner}` };

    const image = this.deps.images[kind];
    if (!image) return { ok: false, code: 'image_missing', detail: `this release carries no ${kind} image` };

    // The address is recorded first: the container reads its peers' addresses
    // (the Auth's origins, the portal's Auth URL) from the installation.
    const previous = await this.hostOf(kind);
    await this.setHost(kind, host);
    try {
      await this.start(kind, image);
    } catch (err) {
      await this.setHost(kind, previous);
      if (!previous) await this.removeContainer(kind);
      return { ok: false, code: 'start_failed', detail: err instanceof Error ? err.message : String(err) };
    }

    await this.putRoute(spec, host);
    await this.refreshPeer(kind);
    return { ok: true, kind, host, running: true };
  }

  private async clearAddress(kind: PlatformAddressKind): Promise<PlatformAddressResult> {
    const spec = PLATFORM_SERVICES[kind];
    await this.deps.admin.deleteRoute(spec.routeId).catch(() => undefined);
    await this.removeContainer(kind);
    await this.setHost(kind, null);
    await this.refreshPeer(kind);
    return { ok: true, kind, host: null, running: false };
  }

  // -------------------------------------------------------------------------

  private async start(kind: PlatformAddressKind, image: string): Promise<void> {
    const spec = PLATFORM_SERVICES[kind];
    await this.deps.docker.run(['pull', '-q', image], { timeoutMs: DOCKER_PULL_TIMEOUT_MS });
    const env = kind === 'auth' ? await this.authEnvironment() : await this.portalEnvironment();
    await this.removeContainer(kind);
    await this.deps.docker.run([
      'run', '-d', '--name', spec.container,
      // The loopback through the host network, like the other platform
      // containers: the proxy is the only listener on the internet.
      '--network', 'host', '--restart', 'unless-stopped',
      '--log-driver', 'journald', '--label', PLATFORM_LABEL + '=1',
      ...env.args,
      image,
    ], { timeoutMs: 60_000, ...(env.secrets ? { env: env.secrets } : {}) });
    const ready = await (this.deps.waitReady ?? waitForAnswer)(spec.port);
    if (!ready) throw new Error(`the ${kind} did not answer on 127.0.0.1:${spec.port}`);
  }

  /** The other platform address, recreated when it runs: its origins or its Auth URL changed. */
  private async refreshPeer(kind: PlatformAddressKind): Promise<void> {
    const peer: PlatformAddressKind = kind === 'auth' ? 'portal' : 'auth';
    const image = this.deps.images[peer];
    if (!image || !(await this.hostOf(peer)) || !(await this.isRunning(peer))) return;
    await this.start(peer, image).catch(() => undefined);
  }

  private async authEnvironment(): Promise<{ args: string[]; secrets?: Record<string, string> }> {
    await this.ensureAuthDatabase();
    const envFile = await this.ensureAuthEnvFile();
    const installation = await this.deps.prisma.installation.findFirst({
      select: { aiosonPlayId: true, ownerUserId: true, authHost: true, portalHost: true, panelHost: true },
    });
    // ALLOWED_ORIGINS is compared by exact equality in the Auth: only the
    // platform's own surfaces go here; each app's origins live in its binding.
    const origins = [installation?.authHost, installation?.portalHost, installation?.panelHost]
      .filter((host): host is string => Boolean(host))
      .map((host) => `https://${host}`);
    return {
      args: [
        '--env-file', envFile,
        '-e', `PORT=${PLATFORM_SERVICES.auth.port}`,
        '-e', 'LISTEN_HOST=127.0.0.1',
        '-e', `ALLOWED_ORIGINS=${origins.join(',')}`,
        '-e', `AIOSON_PLAY_ID=${installation?.aiosonPlayId ?? ''}`,
        '-e', `AIOSON_OWNER_ID=${installation?.ownerUserId ?? ''}`,
      ],
    };
  }

  /**
   * The portal reads the platform's apps from its database: `DATABASE_URL`
   * reaches it as `-e DATABASE_URL`, the value only in the CLI's environment
   * (RULE-pdvb-03), never the rest of the core's `.env`.
   */
  private async portalEnvironment(): Promise<{ args: string[]; secrets?: Record<string, string> }> {
    const installation = await this.deps.prisma.installation.findFirst({ select: { authHost: true, portalHost: true } });
    return {
      secrets: { DATABASE_URL: this.deps.databaseUrl },
      args: [
        '-e', 'DATABASE_URL',
        '-e', `PORT=${PLATFORM_SERVICES.portal.port}`,
        '-e', 'HOSTNAME=127.0.0.1',
        '-e', `PLAY_ONLINE_DOMAIN=${installation?.portalHost ?? ''}`,
        '-e', 'PORTAL_BINDING_ID=portal',
        ...(installation?.authHost ? ['-e', `AIOSON_AUTH_URL=https://${installation.authHost}`] : []),
      ],
    };
  }

  /**
   * `aioson_auth` on the platform's MariaDB, granted to the core's user. The
   * root password reaches the CLI as `-e MYSQL_PWD` with the value in its
   * environment, never in an argument (RULE-pdvb-03).
   */
  private async ensureAuthDatabase(): Promise<void> {
    const rootPassword = parseEnv(await readFile(join(this.deps.root, 'db.env'), 'utf8'))['MARIADB_ROOT_PASSWORD'];
    if (!rootPassword) throw new Error('the platform database has no root password in db.env');
    const user = new URL(this.deps.databaseUrl).username;
    if (!/^[A-Za-z0-9_]{1,32}$/.test(user)) throw new Error('the platform database user is not a plain name');
    // `_` is a wildcard in a GRANT's database name: escaped, it names only this one.
    const sql = `CREATE DATABASE IF NOT EXISTS \`${AUTH_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; `
      + `GRANT ALL PRIVILEGES ON \`${AUTH_DATABASE.replace(/_/g, '\\_')}\`.* TO '${user}'@'%';`;
    await this.deps.docker.run(
      ['exec', '-e', 'MYSQL_PWD', PLATFORM_DB_CONTAINER, 'mariadb', '-uroot', '-h127.0.0.1', '-e', sql],
      { env: { MYSQL_PWD: rootPassword }, timeoutMs: 60_000 },
    );
  }

  /**
   * The Auth's secrets, written once (0600) and kept: a second address, or the
   * same one again, opens the same accounts. The setup token is never shown —
   * with `AUTH_MANAGED_BY=play` the owner's Bearer from the panel completes the
   * setup — so only the hash of a value nobody holds goes to the file.
   */
  private async ensureAuthEnvFile(): Promise<string> {
    const file = join(this.deps.root, 'auth.env');
    const existing = await readFile(file, 'utf8').catch(() => null);
    if (existing && /^JWT_SECRET=/m.test(existing)) return file;
    const url = new URL(this.deps.databaseUrl);
    url.pathname = `/${AUTH_DATABASE}`;
    const lines = [
      '# Written by the core (play-desktop-vps-bridge, platform addresses). Root only.',
      'NODE_ENV=production',
      'DATABASE_PROVIDER=mysql',
      'AUTH_DATABASE_PROVIDER=mysql',
      `DATABASE_URL=${url.toString()}`,
      `JWT_SECRET=${randomBytes(32).toString('hex')}`,
      `MASTER_KEY=${randomBytes(32).toString('hex')}`,
      'AUTH_MANAGED_BY=play',
      `AUTH_SETUP_TOKEN_HASH=${createHash('sha256').update(randomBytes(32).toString('hex')).digest('hex')}`,
      '',
    ];
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, lines.join('\n'), { mode: 0o600 });
    await rename(tmp, file);
    return file;
  }

  private async putRoute(spec: PlatformServiceSpec, host: string): Promise<void> {
    if (await this.deps.admin.getRoute(spec.routeId).catch(() => null)) await this.deps.admin.deleteRoute(spec.routeId);
    // Caddy asks for the certificate of a host it routes (HTTP-01 on 80).
    await this.deps.admin.postRoute({
      '@id': spec.routeId,
      match: [{ host: [host] }],
      handle: [buildSecurityHeaders({}), { handler: 'reverse_proxy', upstreams: [{ dial: `127.0.0.1:${spec.port}` }] }],
      terminal: true,
    });
  }

  private async removeContainer(kind: PlatformAddressKind): Promise<void> {
    await this.deps.docker.run(['rm', '-f', PLATFORM_SERVICES[kind].container]).catch(() => undefined);
  }

  private async isRunning(kind: PlatformAddressKind): Promise<boolean> {
    try {
      const { stdout } = await this.deps.docker.run(['inspect', '--format', '{{.State.Running}}', PLATFORM_SERVICES[kind].container]);
      return stdout.trim() === 'true';
    } catch {
      return false;
    }
  }

  private async hostOf(kind: PlatformAddressKind): Promise<string | null> {
    const installation = await this.deps.prisma.installation.findFirst({ select: { authHost: true, portalHost: true } });
    return installation?.[PLATFORM_SERVICES[kind].column] ?? null;
  }

  private async setHost(kind: PlatformAddressKind, host: string | null): Promise<void> {
    await this.deps.prisma.installation.updateMany({ data: { [PLATFORM_SERVICES[kind].column]: host } });
  }

  private hasCertificate(certificates: CaddyCertificate[], host: string): boolean {
    const now = (this.deps.now?.() ?? new Date()).getTime();
    return certificates.some((cert) => cert.subjects.map((s) => s.toLowerCase()).includes(host) && cert.notAfter.getTime() > now);
  }
}

function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match) out[match[1]!] = match[2]!;
  }
  return out;
}

/** Any HTTP answer from the loopback port counts: the Auth has `/health`, the portal redirects. */
async function waitForAnswer(port: number): Promise<boolean> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(5_000), redirect: 'manual' });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  return false;
}
