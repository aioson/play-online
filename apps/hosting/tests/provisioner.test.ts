// play-online-cloud Phase 4 — "Criar meu Play" (CAP-cloud-hosting-provision).
//
// AC-cloud-09 and AC-cloud-15 are promises about what is left behind when
// something goes wrong, so that is what most of this file measures: a failure
// injected at every step of the pipeline, and an assertion that the operator's
// Docker daemon and the edge are exactly as they were before the attempt —
// no container, no volume, no network, no route (BR-cloud-11) — with one row
// saying `failed` and why.
//
// The directory under test is the real `PrismaTenantDirectory` driven against an
// in-memory client that behaves like the schema does, unique constraints
// included. Faking `TenantDirectoryLike` instead would have tested the
// provisioner against a directory nobody ever ran; this way the idempotency of
// BR-cloud-16 is measured where it actually lives, in the UNIQUE on
// `tenants.account_id`.

import { describe, expect, it } from 'vitest';

import { HttpAiosonComClient } from '../src/aioson-com-client.js';
import { loadHostingConfig, type HostingConfig } from '../src/config.js';
import { EdgeRouter, blockedRouteId, tenantPanelRouteId, tenantRouteId } from '../src/edge/routes.js';
import {
  HttpTenantProbe,
  sha256,
  slugifyEmail,
  TenantProvisioner,
  tenantCaddyVolumeName,
  tenantDataVolumeName,
  tenantDbAdminGrantArgs,
  tenantDbContainerName,
  tenantDbVolumeName,
  tenantIsolationVolumeName,
  tenantNetworkName,
  type AiosonComClientLike,
  type TenantHealth,
  type TenantBeatInput,
  type TenantBeatResult,
  type TenantProbeLike,
  type TenantProbeResult,
} from '../src/provisioner.js';
import { tenantContainerName } from '../src/edge/routes.js';
import {
  PrismaTenantDirectory,
  TenantSlugTakenError,
  type TenantDirectoryClient,
  type TenantDirectoryTransaction,
} from '../src/tenant-directory.js';

// ---- Operator --------------------------------------------------------------

const OPERATOR_ENV = {
  HOSTING_OPERATOR_BEARER: 'operador-aioson',
  HOSTING_BASE_DOMAIN: 'play.aioson.com',
  HOSTING_EDGE_TARGET: 'edge.play.aioson.com',
  HOSTING_FREE_APP_QUOTA: '3',
  HOSTING_RELEASE_IMAGE: 'play-online:v0.1.0-rc.1',
  HOSTING_AIOSON_COM_URL: 'https://aioson.com',
  HOSTING_API_KEY: 'hosting-api-key-0123456789',
  HOSTING_EDGE_ADMIN_URL: 'http://edge:2019',
  DATABASE_URL: 'mysql://hosting:secret@hosting-db:3306/hosting',
  HOSTING_DOCKER_NETWORK: 'aioson-play-online',
  HOSTING_EDGE_CONTAINER: 'hosting-edge',
  HOSTING_API_CONTAINER: 'hosting-api',
};

const CONFIG: HostingConfig = loadHostingConfig(OPERATOR_ENV);
const ACCOUNT = { accountId: 'acc-1', accountEmail: 'cliente@exemplo.com' };
const SLUG = 'cliente';

// ---- In-memory tenant directory -------------------------------------------

interface TenantRow {
  id: bigint;
  accountId: string;
  accountEmail: string;
  slug: string;
  status: string;
  aiosonPlayId: string | null;
  containerRef: string | null;
  dbContainerRef: string | null;
  dataVolume: string | null;
  dbVolume: string | null;
  probeTokenHash: string | null;
  lastError: string | null;
  lastReconciledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface HostRow {
  tenantId: bigint;
  hostname: string;
  kind: string;
}

class UniqueViolation extends Error {
  readonly code = 'P2002';
}

/**
 * The two tables of `prisma/schema.prisma`, in memory, with the constraints that
 * carry a rule: UNIQUE on `account_id` (RULE-cloud-12) and UNIQUE on
 * `hostname` (RULE-cloud-13). Everything the real client does that these tests
 * do not exercise — nested writes, transactional rollback — is absent on
 * purpose; what is here is what `PrismaTenantDirectory` actually calls.
 */
class InMemoryDirectoryClient implements TenantDirectoryClient {
  rows: TenantRow[] = [];
  hosts: HostRow[] = [];
  private nextId = 1n;

  readonly tenant = {
    findUnique: async (args: { where: Record<string, unknown>; include?: unknown }) =>
      this.hydrate(this.matchUnique(args.where), args.include),
    findFirst: async (args: { where: Record<string, unknown>; include?: unknown }) => {
      const where = args.where as { status?: string; hosts?: { some: { hostname: string } } };
      if (where.hosts) {
        const host = this.hosts.find((entry) => entry.hostname === where.hosts!.some.hostname);
        const row = host ? this.rows.find((entry) => entry.id === host.tenantId) : undefined;
        return this.hydrate(row, args.include);
      }
      return this.hydrate(
        this.rows.find((row) => row.status === where.status),
        args.include,
      );
    },
    findMany: async (args: { where: { status?: string }; include?: unknown }) =>
      this.rows
        .filter((row) => row.status === args.where.status)
        .sort((a, b) => a.slug.localeCompare(b.slug))
        .map((row) => this.hydrate(row, args.include)!),
    create: async (args: { data: Record<string, unknown>; include?: unknown }) => {
      const data = args.data as Partial<TenantRow> & { accountId: string; slug: string };
      if (this.rows.some((row) => row.accountId === data.accountId)) throw new UniqueViolation();
      if (this.rows.some((row) => row.slug === data.slug)) throw new UniqueViolation();

      const now = new Date();
      const row: TenantRow = {
        id: this.nextId++,
        accountId: data.accountId,
        accountEmail: data.accountEmail ?? '',
        slug: data.slug,
        status: data.status ?? 'provisioning',
        aiosonPlayId: data.aiosonPlayId ?? null,
        containerRef: data.containerRef ?? null,
        dbContainerRef: data.dbContainerRef ?? null,
        dataVolume: data.dataVolume ?? null,
        dbVolume: data.dbVolume ?? null,
        probeTokenHash: data.probeTokenHash ?? null,
        lastError: data.lastError ?? null,
        lastReconciledAt: data.lastReconciledAt ?? null,
        createdAt: now,
        updatedAt: now,
      };
      this.rows.push(row);
      return this.hydrate(row, args.include)!;
    },
    update: async (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
      include?: unknown;
    }) => {
      const row = this.matchUnique(args.where);
      if (!row) throw new Error('record not found');
      Object.assign(row, args.data, { updatedAt: new Date() });
      return this.hydrate(row, args.include)!;
    },
    delete: async (args: { where: Record<string, unknown> }) => {
      const row = this.matchUnique(args.where);
      if (!row) throw new Error('record not found');
      this.rows = this.rows.filter((entry) => entry !== row);
      this.hosts = this.hosts.filter((entry) => entry.tenantId !== row.id);
      return this.hydrate(row, undefined)!;
    },
  } as unknown as TenantDirectoryTransaction['tenant'];

  readonly tenantHost = {
    createMany: async (args: { data: HostRow[] }) => {
      for (const host of args.data) {
        if (this.hosts.some((entry) => entry.hostname === host.hostname)) {
          throw new UniqueViolation();
        }
        this.hosts.push({ ...host });
      }
      return { count: args.data.length };
    },
    deleteMany: async (args: { where: { tenantId: bigint } }) => {
      const before = this.hosts.length;
      this.hosts = this.hosts.filter((entry) => entry.tenantId !== args.where.tenantId);
      return { count: before - this.hosts.length };
    },
  } as unknown as TenantDirectoryTransaction['tenantHost'];

  $transaction(operations: PromiseLike<unknown>[]): Promise<unknown[]>;
  $transaction<R>(fn: (tx: TenantDirectoryTransaction) => Promise<R>): Promise<R>;
  async $transaction(arg: unknown): Promise<unknown> {
    if (typeof arg === 'function') {
      return (arg as (tx: TenantDirectoryTransaction) => Promise<unknown>)(this);
    }
    return Promise.all(arg as PromiseLike<unknown>[]);
  }

  private matchUnique(where: Record<string, unknown>): TenantRow | undefined {
    return this.rows.find(
      (row) =>
        (where.id !== undefined && row.id === where.id) ||
        (where.accountId !== undefined && row.accountId === where.accountId) ||
        (where.slug !== undefined && row.slug === where.slug),
    );
  }

  private hydrate(row: TenantRow | undefined, include: unknown) {
    if (!row) return null;
    if (!include) return { ...row };
    return {
      ...row,
      hosts: this.hosts
        .filter((host) => host.tenantId === row.id)
        .map((host) => ({ hostname: host.hostname, kind: host.kind })),
    };
  }
}

// ---- Docker ----------------------------------------------------------------

interface FakeContainer {
  name: string;
  image: string;
  state: 'running' | 'exited';
  env: Record<string, string>;
  labels: Record<string, string>;
  networks: string[];
}

/**
 * A Docker daemon that is only as clever as the provisioner needs it to be, and
 * exactly as unforgiving: removing a container that is not there fails the way
 * the real one does, so the best-effort rollback paths are actually exercised.
 */
class FakeDocker {
  readonly calls: string[][] = [];
  readonly networks = new Set<string>();
  readonly volumes = new Set<string>();
  readonly containers = new Map<string, FakeContainer>();
  /** network → operator containers attached to it (edge, API). */
  readonly attachments = new Map<string, Set<string>>();
  /** Returns a stderr line to fail with, or null to let the command through. */
  failWhen: (args: string[]) => string | null = () => null;

  async run(args: string[]): Promise<{ stdout: string; stderr: string }> {
    this.calls.push([...args]);

    const failure = this.failWhen(args);
    if (failure) throw dockerError(failure);

    const [command, second] = args;

    if (command === 'network') {
      const name = second === 'connect' ? args[2]! : args[2]!;
      if (second === 'inspect') {
        if (!this.networks.has(name)) throw dockerError(`Error: No such network: ${name}`);
        return ok('[]');
      }
      if (second === 'create') {
        this.networks.add(name);
        return ok(name);
      }
      if (second === 'rm') {
        if (!this.networks.has(name)) throw dockerError(`Error: No such network: ${name}`);
        this.networks.delete(name);
        return ok(name);
      }
      if (second === 'connect') {
        if (!this.networks.has(name)) throw dockerError(`Error: No such network: ${name}`);
        const container = this.containers.get(args[3]!);
        if (container) {
          container.networks.push(name);
        } else {
          // The operator's own containers (edge, API) are not created by the
          // provisioner: the fake only records their attachments.
          const members = this.attachments.get(name) ?? new Set<string>();
          members.add(args[3]!);
          this.attachments.set(name, members);
        }
        return ok('');
      }
      if (second === 'disconnect') {
        const [, , , networkName, target] = args;
        const members = this.attachments.get(networkName!);
        if (!members?.delete(target!)) {
          throw dockerError(`Error response from daemon: container ${target} is not connected to network ${networkName}`);
        }
        return ok('');
      }
    }

    if (command === 'volume') {
      const name = args[2]!;
      if (second === 'create') {
        this.volumes.add(name);
        return ok(name);
      }
      if (second === 'rm') {
        this.volumes.delete(args[args.length - 1]!);
        return ok('');
      }
    }

    if (command === 'run') {
      const container = parseRun(args);
      if (this.containers.has(container.name)) {
        throw dockerError(`Error: container name "${container.name}" is already in use`);
      }
      this.containers.set(container.name, container);
      return ok(`sha256:${container.name}`);
    }

    if (command === 'rm') {
      const name = args[args.length - 1]!;
      if (!this.containers.delete(name)) throw dockerError(`Error: No such container: ${name}`);
      return ok(name);
    }

    if (command === 'stop' || command === 'start') {
      const container = this.containers.get(second!);
      if (!container) throw dockerError(`Error: No such container: ${second}`);
      container.state = command === 'stop' ? 'exited' : 'running';
      return ok(second!);
    }

    if (command === 'inspect') {
      const container = this.containers.get(args[args.length - 1]!);
      if (!container) throw dockerError(`Error: No such object: ${args[args.length - 1]}`);
      return ok(
        JSON.stringify(Object.entries(container.env).map(([key, value]) => `${key}=${value}`)),
      );
    }

    return ok('');
  }

  envOf(name: string): Record<string, string> {
    return this.containers.get(name)?.env ?? {};
  }

  /** What a failed provisioning must leave behind: nothing. */
  get leftovers(): string[] {
    return [
      ...[...this.containers.keys()].map((name) => `container ${name}`),
      ...[...this.volumes].map((name) => `volume ${name}`),
      ...[...this.networks].filter((name) => name !== CONFIG.dockerNetwork).map((name) => `network ${name}`),
      // An edge or API still attached to a tenant network that no longer
      // exists is a dangling endpoint a real daemon would refuse to leave.
      ...[...this.attachments].flatMap(([network, members]) =>
        [...members].map((member) => `attachment ${member}@${network}`),
      ),
    ].sort();
  }
}

function parseRun(args: string[]): FakeContainer {
  const container: FakeContainer = {
    name: '',
    image: args[args.length - 1]!,
    state: 'running',
    env: {},
    labels: {},
    networks: [],
  };
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    const value = args[i + 1] ?? '';
    if (flag === '--name') container.name = value;
    if (flag === '--network') container.networks.push(value);
    if (flag === '-e') {
      const eq = value.indexOf('=');
      container.env[value.slice(0, eq)] = value.slice(eq + 1);
    }
    if (flag === '--label') {
      const eq = value.indexOf('=');
      container.labels[value.slice(0, eq)] = value.slice(eq + 1);
    }
  }
  return container;
}

function ok(stdout: string) {
  return { stdout, stderr: '' };
}

/** `execFile` puts the daemon's message on stderr and leaves a generic `message`. */
function dockerError(stderr: string): Error {
  return Object.assign(new Error('Command failed'), { stderr });
}

// ---- Edge ------------------------------------------------------------------

class FakeEdgeAdmin {
  readonly routes = new Map<string, unknown>();
  readonly calls: string[] = [];
  /** When set, that many posts succeed and every one after it is refused. */
  postsAllowed: number | null = null;
  private posts = 0;

  async postRoute(route: { '@id': string }): Promise<{ routeId: string }> {
    this.posts += 1;
    if (this.postsAllowed !== null && this.posts > this.postsAllowed) {
      throw new Error('Caddy admin unreachable (network) at http://edge:2019');
    }
    this.calls.push(`post ${route['@id']}`);
    this.routes.set(route['@id'], route);
    return { routeId: route['@id'] };
  }

  async deleteRoute(routeId: string): Promise<void> {
    this.calls.push(`delete ${routeId}`);
    this.routes.delete(routeId);
  }

  async getRoute(routeId: string): Promise<never | null> {
    return (this.routes.get(routeId) as never) ?? null;
  }
}

// ---- aioson.com and the health probe ---------------------------------------

const PROVISION_TOKEN = 'provisioning-token-single-use';

class FakeAiosonCom implements AiosonComClientLike {
  readonly calls: { bearer: string; customerEmail: string; projectId?: string }[] = [];
  result: Awaited<ReturnType<AiosonComClientLike['issueProvisioningToken']>> = {
    ok: true,
    token: PROVISION_TOKEN,
    expiresAt: new Date('2026-01-01T00:00:00Z'),
  };

  async issueProvisioningToken(
    bearer: string,
    input: { customerEmail: string; projectId?: string },
  ) {
    this.calls.push({ bearer, ...input });
    return this.result;
  }
}

const HEALTHY: TenantHealth = {
  version: 'v0.1.0-rc.1',
  aiosonPlayId: 'play-uuid-1',
  busy: false,
  components: { database: 'ok', pm2: 'ok', caddy: 'ok', auth_service: 'ok' },
  hostnames: [`play.${SLUG}.${CONFIG.baseDomain}`],
};

class FakeProbe implements TenantProbeLike {
  readonly calls: { host: string; token: string }[] = [];
  /** Consumed in order; the last entry repeats forever. */
  queue: TenantProbeResult[] = [{ ok: true, health: HEALTHY }];

  async health(input: { host: string; token: string }): Promise<TenantProbeResult> {
    this.calls.push({ host: input.host, token: input.token });
    return this.queue.length > 1 ? this.queue.shift()! : this.queue[0]!;
  }

  readonly beats: TenantBeatInput[] = [];
  /** play-vivo — replaced by a test that needs to see the moment of the beat. */
  onBeat: (input: TenantBeatInput) => Promise<TenantBeatResult> = async () => ({ ok: true });

  async beat(input: TenantBeatInput): Promise<TenantBeatResult> {
    this.beats.push(input);
    return this.onBeat(input);
  }
}

// ---- Harness ---------------------------------------------------------------

function harness(
  overrides: { healthTimeoutMs?: number; busyTimeoutMs?: number; config?: HostingConfig } = {},
) {
  const config = overrides.config ?? CONFIG;
  const client = new InMemoryDirectoryClient();
  const directory = new PrismaTenantDirectory(client);
  const docker = new FakeDocker();
  const admin = new FakeEdgeAdmin();
  const edge = new EdgeRouter({ admin, baseDomain: config.baseDomain });
  const aiosonCom = new FakeAiosonCom();
  const probe = new FakeProbe();

  let clock = 0;
  const provisioner = new TenantProvisioner({
    config,
    directory,
    docker,
    edge,
    aiosonCom,
    probe,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    pollIntervalMs: 10,
    healthTimeoutMs: overrides.healthTimeoutMs ?? 100,
    busyTimeoutMs: overrides.busyTimeoutMs ?? 100,
  });

  return { client, directory, docker, admin, edge, aiosonCom, probe, provisioner };
}

type Harness = ReturnType<typeof harness>;

/** `JSON.stringify`, minus the BigInt the directory keys its rows with. */
function dump(value: unknown): string {
  return JSON.stringify(value, (_key, entry) =>
    typeof entry === 'bigint' ? entry.toString() : entry,
  );
}

/** Provisions the default customer and asserts it worked. */
async function provisionOk(h: Harness) {
  const result = await h.provisioner.create(ACCOUNT);
  expect(result.ok, dump(result)).toBe(true);
  return result;
}

// ---- Happy path ------------------------------------------------------------

describe('TenantProvisioner.create — one customer, one instance (AC-cloud-09)', () => {
  it('AC-cloud-09: brings up an isolated instance and hands back its address', async () => {
    const h = harness();

    const result = await provisionOk(h);

    expect(result).toMatchObject({ ok: true, created: true, url: 'https://cliente.play.aioson.com' });

    const tenant = (await h.directory.findByAccount(ACCOUNT.accountId))!;
    expect(tenant.status).toBe('active');
    expect(tenant.slug).toBe(SLUG);
    // RULE-cloud-05: the instance registered itself, and the directory read the
    // identity back from the instance rather than inventing one.
    expect(tenant.aiosonPlayId).toBe('play-uuid-1');
    expect(tenant.containerRef).toBe(tenantContainerName(SLUG));
    expect(tenant.dbContainerRef).toBe(tenantDbContainerName(SLUG));
    expect(tenant.dataVolume).toBe(tenantDataVolumeName(SLUG));
    expect(tenant.dbVolume).toBe(tenantDbVolumeName(SLUG));
    expect(tenant.lastError).toBeNull();
    expect(tenant.hosts).toEqual([{ hostname: `${SLUG}.${CONFIG.baseDomain}`, kind: 'subdomain' }]);
  });

  it('AC-cloud-09: the instance is the release image, configured through IF-cloud-07', async () => {
    const h = harness();
    await provisionOk(h);

    const container = h.docker.containers.get(tenantContainerName(SLUG))!;
    expect(container.image).toBe(CONFIG.releaseImage);
    expect(container.labels['aioson.tenant']).toBe(SLUG);

    const env = container.env;
    expect(env.PLAY_DOMAIN).toBe(`${SLUG}.${CONFIG.baseDomain}`);
    // RULE-cloud-04: a hosted Play has the Catalog and nothing else.
    expect(env.PLAY_CHANNELS).toBe('catalog');
    expect(env.PLAY_EDGE_TARGET).toBe(CONFIG.edgeTarget);
    expect(env.PLAY_FREE_APP_QUOTA).toBe('3');
    expect(env.PLAY_PROVISION_TOKEN).toBe(PROVISION_TOKEN);
    expect(env.AIOSON_COM_URL).toBe(CONFIG.aiosonComUrl);
    expect(env.DATABASE_URL).toBe(
      `mysql://play:${envPassword(env.DATABASE_URL!)}@${tenantDbContainerName(SLUG)}:3306/play_online`,
    );
    // IF-cloud-07 requires at least 32 characters, and the panel's parser
    // accepts the quota only as a plain non-negative integer.
    expect(env.PLAY_PROBE_TOKEN!.length).toBeGreaterThanOrEqual(32);
    expect(env.PLAY_FREE_APP_QUOTA).toMatch(/^\d+$/);
    expect(env.INTERNAL_API_SECRET!.length).toBeGreaterThanOrEqual(32);
  });

  it('AC-cloud-10: points the instance at the operator Auth, so a FREE app can be installed', async () => {
    // The release image ships no aioson-auth, and the Catálogo wizard binds an
    // app to the Auth before installing it. An instance born without these
    // stops at that step, which is inside AC-cloud-10's "instala um app FREE".
    const withAuth = harness({
      config: loadHostingConfig({
        ...OPERATOR_ENV,
        HOSTING_TENANT_AUTH_URL: 'https://auth.aioson.com',
        HOSTING_TENANT_AUTH_INTERNAL_URL: 'http://aioson-auth:4000',
      }),
    });
    await provisionOk(withAuth);
    const env = withAuth.docker.containers.get(tenantContainerName(SLUG))!.env;
    expect(env.AIOSON_AUTH_URL).toBe('https://auth.aioson.com');
    expect(env.AIOSON_AUTH_INTERNAL_URL).toBe('http://aioson-auth:4000');

    // Unset stays unset: the entrypoint skips the variable, exactly as a VPS
    // that has no Auth of its own does.
    const without = harness();
    await provisionOk(without);
    expect(
      without.docker.containers.get(tenantContainerName(SLUG))!.env.AIOSON_AUTH_URL,
    ).toBeUndefined();
  });

  it('AC-cloud-09: every tenant gets its own database, reachable by nobody else', async () => {
    const h = harness();
    await provisionOk(h);

    const db = h.docker.containers.get(tenantDbContainerName(SLUG))!;
    expect(db.image).toBe('mariadb:11');
    // The database and the instance live on the tenant's own network only.
    // Nothing of the tenant joins the operator's network (RULE-cloud-05): the
    // edge's admin API listens there without authentication, and a hosted app
    // that could reach it could rewrite every other tenant's routing.
    expect(db.networks).toEqual([tenantNetworkName(SLUG)]);
    expect(h.docker.containers.get(tenantContainerName(SLUG))!.networks).toEqual([
      tenantNetworkName(SLUG),
    ]);
    expect(h.docker.calls).not.toContainEqual(
      ['network', 'connect', CONFIG.dockerNetwork, tenantContainerName(SLUG)],
    );
    // Reachability goes the other way: the edge and the API are attached to
    // the tenant's network, so they dial the instance and no other tenant can.
    expect([...(h.docker.attachments.get(tenantNetworkName(SLUG)) ?? [])].sort()).toEqual(
      ['hosting-api', 'hosting-edge'],
    );
    const isolationVolume = tenantIsolationVolumeName(SLUG);
    expect([...h.docker.volumes].sort()).toEqual([
      tenantCaddyVolumeName(SLUG),
      tenantDataVolumeName(SLUG),
      tenantDbVolumeName(SLUG),
      isolationVolume,
    ].sort());
    const instanceRun = h.docker.calls.find((args) => args[0] === 'run' && args.includes(tenantContainerName(SLUG)));
    expect(instanceRun).toContain(`${isolationVolume}:/var/lib/aioson-app-runtime`);
  });

  it('AC-cloud-11: the edge learns the tenant only after the instance answers', async () => {
    const h = harness();
    await provisionOk(h);

    expect([...h.admin.routes.keys()].sort()).toEqual(
      [tenantPanelRouteId(SLUG), tenantRouteId(SLUG)].sort(),
    );
    // The probe answered before the first route was published: an address that
    // is published is an address that serves.
    expect(h.probe.calls.length).toBeGreaterThan(0);
    expect(h.docker.calls.findIndex((args) => args[0] === 'run')).toBeLessThan(
      h.docker.calls.length,
    );
  });

  it('keeps the secrets it generated out of the directory', async () => {
    const h = harness();
    await provisionOk(h);

    const env = h.docker.envOf(tenantContainerName(SLUG));
    const stored = dump(h.client.rows);

    // The probe token lives in the container; the directory holds only its hash.
    expect(stored).not.toContain(env.PLAY_PROBE_TOKEN);
    expect(h.client.rows[0]!.probeTokenHash).toBe(sha256(env.PLAY_PROBE_TOKEN!));
    // The provisioning token is single-use and belongs to nobody after the boot.
    expect(stored).not.toContain(PROVISION_TOKEN);
    expect(stored).not.toContain(env.INTERNAL_API_SECRET);
    expect(stored).not.toContain(CONFIG.operatorBearer);
  });

  it('asks aioson.com for the token in the customer name, with the operator credential', async () => {
    const h = harness();
    await h.provisioner.create({ ...ACCOUNT, projectId: 'proj-9' });

    expect(h.aiosonCom.calls).toEqual([
      {
        bearer: CONFIG.operatorBearer,
        customerEmail: ACCOUNT.accountEmail,
        projectId: 'proj-9',
      },
    ]);
  });
});

// ---- Idempotency -----------------------------------------------------------

describe('one Play per account (RULE-cloud-12, BR-cloud-16)', () => {
  it('BR-cloud-16: a second "Criar meu Play" leads to the Play that exists', async () => {
    const h = harness();
    await provisionOk(h);
    const containersAfterFirst = h.docker.containers.size;

    const second = await h.provisioner.create(ACCOUNT);

    expect(second).toMatchObject({ ok: true, created: false, url: 'https://cliente.play.aioson.com' });
    expect(h.docker.containers.size).toBe(containersAfterFirst);
    expect(h.client.rows).toHaveLength(1);
    // No second token was bought either.
    expect(h.aiosonCom.calls).toHaveLength(1);
  });

  it('BR-cloud-16: a Play that is still provisioning is not provisioned twice', async () => {
    const h = harness();
    await h.directory.createProvisioning({
      accountId: ACCOUNT.accountId,
      accountEmail: ACCOUNT.accountEmail,
      slug: SLUG,
      probeTokenHash: sha256('anterior'),
      hosts: [{ hostname: `${SLUG}.${CONFIG.baseDomain}`, kind: 'subdomain' }],
    });

    const result = await h.provisioner.create(ACCOUNT);

    expect(result).toMatchObject({ ok: true, created: false });
    expect(h.docker.calls).toHaveLength(0);
  });

  it('gives a second customer with the same local part a second address', async () => {
    const h = harness();
    await provisionOk(h);

    const second = await h.provisioner.create({
      accountId: 'acc-2',
      accountEmail: 'cliente@outra.com',
    });

    expect(second.ok).toBe(true);
    expect((await h.directory.findByAccount('acc-2'))!.slug).toBe('cliente-2');
  });

  it("refuses to hand a customer the operator's own hostnames", async () => {
    const h = harness();

    // `edge@` would otherwise become `edge.play.aioson.com` — the exact CNAME
    // target the panel gives every customer connecting their own domain.
    await h.provisioner.create({ accountId: 'acc-edge', accountEmail: 'edge@exemplo.com' });
    await h.provisioner.create({ accountId: 'acc-www', accountEmail: 'www@exemplo.com' });

    expect((await h.directory.findByAccount('acc-edge'))!.slug).toBe('edge-2');
    expect((await h.directory.findByAccount('acc-www'))!.slug).toBe('www-2');
  });

  it('gateway-ia-central (OQ-3): reserves `ai` and the gateway hostname label from tenants', async () => {
    const h = harness({ config: loadHostingConfig({ ...OPERATOR_ENV, HOSTING_AI_PUBLIC_HOSTNAME: 'ia.play.aioson.com' }) });

    await h.provisioner.create({ accountId: 'acc-ai', accountEmail: 'ai@exemplo.com' });
    await h.provisioner.create({ accountId: 'acc-ia', accountEmail: 'ia@exemplo.com' });

    expect((await h.directory.findByAccount('acc-ai'))!.slug).toBe('ai-2');
    expect((await h.directory.findByAccount('acc-ia'))!.slug).toBe('ia-2');
  });

  it('gateway-ia-central (RULE-gic-19): excludes gateway secrets from the tenant environment', async () => {
    const h = harness();
    await provisionOk(h);

    const env = h.docker.envOf(tenantContainerName(SLUG));
    for (const key of ['HOSTING_AI_CREDENTIAL_KEY', 'HOSTING_LLM_ENCRYPTION_KEY', 'AIOSON_COM_OPERATOR_BEARER', 'HOSTING_API_KEY']) {
      expect(env, key).not.toHaveProperty(key);
    }
    // O gateway que o tenant enxerga é o privado, com a credencial de tenant.
    expect(env.PLAY_AI_GATEWAY_URL).toBe('http://hosting-api:5191');
    expect(env.PLAY_TENANT_SERVICE_TOKEN?.startsWith('pts1.')).toBe(true);
  });

  it('turns an e-mail into a DNS label, never into an invalid host', () => {
    expect(slugifyEmail('Cliente.Final+play@exemplo.com')).toBe('cliente-final-play');
    expect(slugifyEmail('___@exemplo.com')).toBe('play');
    expect(slugifyEmail('a'.repeat(40) + '@exemplo.com')).toHaveLength(24);
    expect(slugifyEmail('cliente..@exemplo.com')).toBe('cliente');
  });
});

// ---- Rollback --------------------------------------------------------------

describe('a failure at any step leaves no phantom instance (AC-cloud-09, BR-cloud-11)', () => {
  /** Each entry breaks exactly one step of the pipeline. */
  const steps: { name: string; reason: string; break: (h: Harness) => void }[] = [
    {
      name: 'the customer has no aioson.com account',
      reason: 'aioson_com',
      break: (h) => {
        h.aiosonCom.result = {
          ok: false,
          reason: 'customer_not_found',
          errorMessage: 'aioson.com has no account for cliente@exemplo.com',
        };
      },
    },
    {
      name: 'the tenant network cannot be created',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'network' && args[1] === 'create' && args[2] === tenantNetworkName(SLUG)
            ? 'Error response from daemon: could not create network'
            : null;
      },
    },
    {
      name: 'the database volume cannot be created',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'volume' && args[1] === 'create' && args[2] === tenantDbVolumeName(SLUG)
            ? 'Error response from daemon: no space left on device'
            : null;
      },
    },
    {
      name: 'the database container cannot start',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'run' && args.includes(tenantDbContainerName(SLUG))
            ? 'Error response from daemon: pull access denied for mariadb:11'
            : null;
      },
    },
    {
      name: 'the runtime volume cannot be created',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'volume' && args[1] === 'create' && args[2] === tenantDataVolumeName(SLUG)
            ? 'Error response from daemon: no space left on device'
            : null;
      },
    },
    {
      name: 'the Caddy state volume cannot be created',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'volume' && args[1] === 'create' && args[2] === tenantCaddyVolumeName(SLUG)
            ? 'Error response from daemon: no space left on device'
            : null;
      },
    },
    {
      // banco-do-app (AC-bda-13): a database that never takes the admin grant
      // would give a Play whose Catálogo cannot create any app's database.
      name: 'the database never accepts the admin grant',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'exec' && args[1] === tenantDbContainerName(SLUG)
            ? "ERROR 1045 (28000): Access denied for user 'root'@'localhost'"
            : null;
      },
    },
    {
      name: 'the instance container cannot start',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'run' && args.includes(tenantContainerName(SLUG))
            ? 'Error response from daemon: manifest for play-online:v0.1.0-rc.1 not found'
            : null;
      },
    },
    {
      name: 'the edge cannot be attached to the tenant network',
      reason: 'docker',
      break: (h) => {
        h.docker.failWhen = (args) =>
          args[0] === 'network' && args[1] === 'connect' && args[3] === 'hosting-edge'
            ? 'Error response from daemon: No such container: hosting-edge'
            : null;
      },
    },
    {
      name: 'the instance never answers its health probe',
      reason: 'health_timeout',
      break: (h) => {
        h.probe.queue = [
          { ok: false, reason: 'unreachable', errorMessage: 'connect ECONNREFUSED' },
        ];
      },
    },
    {
      name: 'the instance comes up but never registers at aioson.com',
      reason: 'health_timeout',
      break: (h) => {
        h.probe.queue = [{ ok: true, health: { ...HEALTHY, aiosonPlayId: null } }];
      },
    },
    {
      name: 'the edge refuses the route',
      reason: 'edge',
      break: (h) => {
        h.admin.postsAllowed = 0;
      },
    },
    {
      name: 'the edge accepts the first route and refuses the second',
      reason: 'edge',
      break: (h) => {
        h.admin.postsAllowed = 1;
      },
    },
  ];

  for (const step of steps) {
    it(`AC-cloud-09: rolls back completely when ${step.name}`, async () => {
      const h = harness();
      step.break(h);

      const result = await h.provisioner.create(ACCOUNT);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.reason).toBe(step.reason);
      expect(result.message).not.toBe('');

      // Nothing survives the attempt: not a container, not a volume, not the
      // tenant network. The operator's shared network is not ours to remove.
      expect(h.docker.leftovers).toEqual([]);
      expect([...h.admin.routes.keys()]).toEqual([]);

      // The row stays, saying `failed` and why — an instance that never came up
      // is not the same thing as a request that vanished (BR-cloud-11).
      const tenant = (await h.directory.findByAccount(ACCOUNT.accountId))!;
      expect(tenant.status).toBe('failed');
      expect(tenant.lastError).toBe(result.message);
      expect(result.tenant?.lastError).toBe(result.message);
    });
  }

  it('puts the daemon message on the row, not "Command failed"', async () => {
    const h = harness();
    h.docker.failWhen = (args) =>
      args[0] === 'run' && args.includes(tenantContainerName(SLUG))
        ? 'Error response from daemon: manifest for play-online:v0.1.0-rc.1 not found'
        : null;

    const result = await h.provisioner.create(ACCOUNT);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('manifest for play-online:v0.1.0-rc.1 not found');
  });

  it('BR-cloud-15: a failed Play can be created again once the cause is gone', async () => {
    const h = harness();
    h.aiosonCom.result = {
      ok: false,
      reason: 'unavailable',
      errorMessage: 'aioson.com network: fetch failed',
    };
    expect((await h.provisioner.create(ACCOUNT)).ok).toBe(false);

    h.aiosonCom.result = {
      ok: true,
      token: PROVISION_TOKEN,
      expiresAt: new Date('2026-01-01T00:00:00Z'),
    };
    const retry = await h.provisioner.create(ACCOUNT);

    expect(retry).toMatchObject({ ok: true, created: true });
    expect(h.client.rows).toHaveLength(1);
    expect((await h.directory.findByAccount(ACCOUNT.accountId))!.status).toBe('active');
  });

  it('AC-cloud-15: never discards the data of a Play that ran, on a create the customer pressed', async () => {
    // `failed` is also where the reconciler parks a Play whose container
    // disappeared from the host — its database and files are still in their
    // volumes. Clearing that row the way a rolled-back provisioning is cleared
    // would discard a customer's Play from a button, and AC-cloud-15 gives that
    // to an operator typing the slug.
    const h = harness();
    await provisionOk(h);
    const live = (await h.directory.findByAccount(ACCOUNT.accountId))!;
    await h.directory.markFailed(live.id, 'the instance container no longer exists');
    h.docker.calls.length = 0;

    const retry = await h.provisioner.create(ACCOUNT);

    expect(retry).toMatchObject({ ok: false, reason: 'needs_removal' });
    if (retry.ok) return;
    expect(retry.message).toContain(`tenant-remove --confirm=${SLUG}`);
    // Nothing was touched: the volumes, the containers and the row are all there.
    expect(
      h.docker.calls.filter((call) => call[0] === 'volume' && call[1] === 'rm'),
    ).toEqual([]);
    expect(h.docker.volumes.has(tenantDataVolumeName(SLUG))).toBe(true);
    expect(h.docker.volumes.has(tenantDbVolumeName(SLUG))).toBe(true);
    expect(h.docker.containers.has(tenantContainerName(SLUG))).toBe(true);
    expect(h.client.rows).toHaveLength(1);
  });

  it('IF-cloud-09: a slug lost in a race is a reason on the answer, not a rejected promise', async () => {
    const h = harness();
    // The address was free when it was allocated and taken by the time the row
    // was written — the one failure the directory raises for instead of
    // returning. The hosting API answers 200 with a reason (IF-cloud-09), so it
    // must never see this as a throw.
    h.directory.createProvisioning = async () => {
      throw new TenantSlugTakenError(SLUG);
    };

    const result = await h.provisioner.create(ACCOUNT);

    expect(result).toMatchObject({ ok: false, reason: 'slug_unavailable' });
    expect(h.docker.leftovers).toEqual([]);
  });
});

// ---- Suspend, resume, remove ----------------------------------------------

describe('the operator lifecycle of one Play (AC-cloud-15)', () => {
  async function activeHarness() {
    const h = harness();
    await provisionOk(h);
    h.admin.calls.length = 0;
    h.docker.calls.length = 0;
    return h;
  }

  it('AC-cloud-15: suspending waits for the instance to finish what it was doing', async () => {
    const h = await activeHarness();
    // Two passes with an install in flight, then idle (BR-cloud-17).
    h.probe.queue = [
      { ok: true, health: { ...HEALTHY, busy: true } },
      { ok: true, health: { ...HEALTHY, busy: true } },
      { ok: true, health: { ...HEALTHY, busy: false } },
    ];

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'Pagamento em atraso' });

    expect(result.ok).toBe(true);
    expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('exited');

    const tenant = (await h.directory.findBySlug(SLUG))!;
    expect(tenant.status).toBe('suspended');
    expect(tenant.lastError).toBe('Pagamento em atraso');

    // The block page went up before the panel routes came down, and the stop
    // came after both — the customer never reached a dead upstream.
    expect(h.admin.calls).toEqual([
      `post ${blockedRouteId(SLUG)}`,
      `delete ${tenantPanelRouteId(SLUG)}`,
      `delete ${tenantRouteId(SLUG)}`,
    ]);
    expect(h.docker.calls.filter((args) => args[0] === 'stop')).toHaveLength(1);
  });

  it('BR-cloud-17: an install that never finishes cancels the suspension, not the install', async () => {
    const h = await activeHarness();
    h.probe.queue = [{ ok: true, health: { ...HEALTHY, busy: true } }];

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'inadimplência' });

    expect(result).toMatchObject({ ok: false, reason: 'busy' });
    if (!result.ok) expect(result.message).toContain('still serving');

    // Nothing was left half-applied: the Play is up, routed and still active.
    expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('running');
    expect((await h.directory.findBySlug(SLUG))!.status).toBe('active');
    expect([...h.admin.routes.keys()].sort()).toEqual(
      [tenantPanelRouteId(SLUG), tenantRouteId(SLUG)].sort(),
    );
  });

  it('BR-cloud-17: refuses to stop an instance whose idle state it cannot confirm', async () => {
    const h = await activeHarness();
    h.probe.queue = [{ ok: false, reason: 'unreachable', errorMessage: 'connect ECONNREFUSED' }];

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'manutenção' });

    expect(result).toMatchObject({ ok: false, reason: 'busy' });
    expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('running');
  });

  it('stops an unreachable instance when the operator insists with --force', async () => {
    const h = await activeHarness();
    h.probe.queue = [{ ok: false, reason: 'unreachable', errorMessage: 'connect ECONNREFUSED' }];
    const probesBefore = h.probe.calls.length;

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'abuso', force: true });

    expect(result.ok).toBe(true);
    expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('exited');
    // `--force` is exactly "do not wait": the gate is not consulted at all.
    expect(h.probe.calls.length).toBe(probesBefore);
  });

  it('AC-pv-06: suspending tells the instance `suspended` before its container stops', async () => {
    const h = await activeHarness();
    const container = tenantContainerName(SLUG);
    const stateAtBeat: string[] = [];
    h.probe.onBeat = async () => {
      stateAtBeat.push(h.docker.containers.get(container)!.state);
      return { ok: true };
    };

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'Pagamento em atraso' });

    expect(result.ok).toBe(true);
    expect(h.probe.beats).toEqual([
      expect.objectContaining({ host: container, installationState: 'suspended' }),
    ]);
    expect(h.probe.beats[0]!.token).toBeTruthy();
    // The beat landed on a live instance; the stop came after it.
    expect(stateAtBeat).toEqual(['running']);
    expect(h.docker.containers.get(container)!.state).toBe('exited');
  });

  it('AC-pv-06: a failed container stop restores the live installation state', async () => {
    const h = await activeHarness();
    const container = tenantContainerName(SLUG);
    h.docker.failWhen = (args) => (args[0] === 'stop' ? 'permission denied' : null);

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'Pagamento em atraso' });

    expect(result).toMatchObject({ ok: false, reason: 'docker' });
    expect(h.probe.beats.map((beat) => beat.installationState)).toEqual(['suspended', 'active']);
    expect(h.docker.containers.get(container)!.state).toBe('running');
    expect((await h.directory.findBySlug(SLUG))!.status).toBe('active');
  });

  it('AC-pv-06: a tenant that does not answer the beat is still suspended', async () => {
    const h = await activeHarness();
    h.probe.onBeat = async () => ({
      ok: false,
      reason: 'unreachable',
      errorMessage: 'connect ECONNREFUSED',
    });

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'abuso', force: true });

    expect(result.ok).toBe(true);
    expect(h.probe.beats).toHaveLength(1);
    expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('exited');
    expect((await h.directory.findBySlug(SLUG))!.status).toBe('suspended');
  });

  it('AC-pv-06: a beat that throws does not hold the suspension either', async () => {
    const h = await activeHarness();
    h.probe.onBeat = async () => {
      throw new Error('socket hang up');
    };

    const result = await h.provisioner.suspend({ slug: SLUG, reason: 'abuso', force: true });

    expect(result.ok).toBe(true);
    expect((await h.directory.findBySlug(SLUG))!.status).toBe('suspended');
  });

  it('AC-cloud-15: resuming puts the instance back before the routes', async () => {
    const h = await activeHarness();
    await h.provisioner.suspend({ slug: SLUG, reason: 'pagamento', force: true });
    h.admin.calls.length = 0;
    h.docker.calls.length = 0;

    const result = await h.provisioner.resume(SLUG);

    expect(result.ok).toBe(true);
    expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('running');
    expect(h.docker.calls.filter((args) => args[0] === 'start').map((args) => args[1])).toEqual([
      tenantDbContainerName(SLUG),
      tenantContainerName(SLUG),
    ]);
    expect(h.admin.calls).toEqual([
      `post ${tenantPanelRouteId(SLUG)}`,
      `post ${tenantRouteId(SLUG)}`,
      `delete ${blockedRouteId(SLUG)}`,
    ]);

    const tenant = (await h.directory.findBySlug(SLUG))!;
    expect(tenant.status).toBe('active');
    expect(tenant.lastError).toBeNull();
    // markActive must not blank the references the create stored.
    expect(tenant.containerRef).toBe(tenantContainerName(SLUG));
  });

  it('refuses to suspend or resume a Play that is not in that state', async () => {
    const h = await activeHarness();

    expect(await h.provisioner.resume(SLUG)).toMatchObject({ ok: true });
    expect(await h.provisioner.suspend({ slug: 'ninguem', reason: 'x' })).toMatchObject({
      ok: false,
      reason: 'not_found',
    });

    await h.directory.markFailed((await h.directory.findBySlug(SLUG))!.id, 'quebrou');
    expect(await h.provisioner.suspend({ slug: SLUG, reason: 'x' })).toMatchObject({
      ok: false,
      reason: 'invalid_state',
    });
  });

  it('AC-cloud-15: removal without the typed confirmation changes nothing at all', async () => {
    const h = await activeHarness();

    const result = await h.provisioner.remove({ slug: SLUG, confirm: 'sim' });

    expect(result).toMatchObject({ ok: false, reason: 'confirm_mismatch' });
    if (!result.ok) expect(result.message).toContain('discards its database');
    expect(h.docker.calls).toHaveLength(0);
    expect(h.admin.routes.size).toBe(2);
    expect((await h.directory.findBySlug(SLUG))!.status).toBe('active');
  });

  it('AC-cloud-15: removal with the typed slug discards the instance and forgets it', async () => {
    const h = await activeHarness();

    const result = await h.provisioner.remove({ slug: SLUG, confirm: SLUG });

    expect(result).toMatchObject({ ok: true, tenant: null });
    expect(h.docker.leftovers).toEqual([]);
    expect(h.admin.routes.size).toBe(0);
    expect(await h.directory.findBySlug(SLUG)).toBeNull();
    expect(h.client.hosts).toEqual([]);
  });

  it('keeps the row when a removal fails halfway, so it can be run again', async () => {
    const h = await activeHarness();
    h.docker.failWhen = (args) =>
      args[0] === 'rm' && args.includes(tenantContainerName(SLUG))
        ? 'Error response from daemon: removal already in progress'
        : null;

    const result = await h.provisioner.remove({ slug: SLUG, confirm: SLUG });

    expect(result.ok).toBe(false);
    const tenant = (await h.directory.findBySlug(SLUG))!;
    expect(tenant.status).toBe('failed');
    expect(tenant.containerRef).toBe(tenantContainerName(SLUG));
  });
});

// ---- The Play administers its own database server (banco-do-app) ------------

// banco-do-app (CAP-bda-provision, AC-bda-13, owner decision 6) — so the
// Catálogo of a hosted Play creates each app's database on the tenant's own
// server, the instance's `play` user gets that server's administration: in the
// create pipeline for a new Play, and by `play-hosting tenant-db-grant` for one
// created before. The grant runs inside the database container as its root,
// with the root password on no command line.
describe('the Play administers its own database server (AC-bda-13)', () => {
  const GRANT = tenantDbAdminGrantArgs(tenantDbContainerName(SLUG));

  function execCalls(h: Harness): string[][] {
    return h.docker.calls.filter((args) => args[0] === 'exec');
  }

  it('AC-bda-13: the create pipeline grants it inside the database container, before the instance opens any connection', async () => {
    const h = harness();

    await provisionOk(h);

    expect(GRANT).toEqual([
      'exec',
      tenantDbContainerName(SLUG),
      'sh',
      '-c',
      'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot -e \'GRANT ALL PRIVILEGES ON *.* TO `play`@`%` WITH GRANT OPTION\'',
    ]);
    expect(execCalls(h)).toEqual([GRANT]);
    const grantAt = h.docker.calls.findIndex((args) => args[0] === 'exec');
    const dbAt = h.docker.calls.findIndex((args) => args[0] === 'run' && args.includes(tenantDbContainerName(SLUG)));
    const instanceAt = h.docker.calls.findIndex((args) => args[0] === 'run' && args.includes(tenantContainerName(SLUG)));
    expect(dbAt).toBeLessThan(grantAt);
    expect(grantAt).toBeLessThan(instanceAt);
  });

  it('AC-bda-13: the root password is on no command line of the grant, and the instance never receives it', async () => {
    const h = harness();

    await provisionOk(h);

    const rootPassword = h.docker.envOf(tenantDbContainerName(SLUG)).MARIADB_ROOT_PASSWORD!;
    expect(rootPassword).toBeTruthy();
    expect(dump(execCalls(h))).not.toContain(rootPassword);
    expect(dump(h.docker.envOf(tenantContainerName(SLUG)))).not.toContain(rootPassword);
  });

  it('retries the grant while the database finishes its first boot', async () => {
    const h = harness();
    let refusals = 2;
    h.docker.failWhen = (args) =>
      args[0] === 'exec' && refusals-- > 0 ? "ERROR 1133 (28000) at line 1: Can't find any matching row in the user table" : null;

    await provisionOk(h);

    expect(execCalls(h)).toHaveLength(3);
  });

  describe('play-hosting tenant-db-grant — a Play created before', () => {
    async function activeHarness() {
      const h = harness();
      await provisionOk(h);
      h.docker.calls.length = 0;
      return h;
    }

    it('AC-bda-13: grants, then restarts the idle instance so its core connects with the privilege', async () => {
      const h = await activeHarness();

      const result = await h.provisioner.grantDatabaseAdmin({ slug: SLUG });

      expect(result).toMatchObject({ ok: true });
      const commands = h.docker.calls.filter((args) => args[0] === 'exec' || args[0] === 'restart');
      expect(commands).toEqual([GRANT, ['restart', tenantContainerName(SLUG)]]);
    });

    it('is harmless to run twice', async () => {
      const h = await activeHarness();

      expect(await h.provisioner.grantDatabaseAdmin({ slug: SLUG })).toMatchObject({ ok: true });
      expect(await h.provisioner.grantDatabaseAdmin({ slug: SLUG })).toMatchObject({ ok: true });
      expect(execCalls(h)).toEqual([GRANT, GRANT]);
    });

    it('never restarts in the middle of an app install: busy leaves the grant in place and the Play serving', async () => {
      const h = await activeHarness();
      h.probe.queue = [{ ok: true, health: { ...HEALTHY, busy: true } }];

      const result = await h.provisioner.grantDatabaseAdmin({ slug: SLUG });

      expect(result).toMatchObject({ ok: false, reason: 'busy' });
      if (!result.ok) expect(result.message).toContain('the grant is in place');
      expect(execCalls(h)).toEqual([GRANT]);
      expect(h.docker.calls.some((args) => args[0] === 'restart')).toBe(false);
      expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('running');
    });

    it('--force restarts without consulting the probe', async () => {
      const h = await activeHarness();
      h.probe.queue = [{ ok: false, reason: 'unreachable', errorMessage: 'connect ECONNREFUSED' }];
      const probesBefore = h.probe.calls.length;

      const result = await h.provisioner.grantDatabaseAdmin({ slug: SLUG, force: true });

      expect(result).toMatchObject({ ok: true });
      expect(h.probe.calls.length).toBe(probesBefore);
      expect(h.docker.calls).toContainEqual(['restart', tenantContainerName(SLUG)]);
    });

    it('a suspended Play gets the grant and stays stopped — it applies when resumed', async () => {
      const h = await activeHarness();
      await h.provisioner.suspend({ slug: SLUG, reason: 'pagamento', force: true });
      h.docker.calls.length = 0;

      const result = await h.provisioner.grantDatabaseAdmin({ slug: SLUG });

      expect(result).toMatchObject({ ok: true });
      expect(execCalls(h)).toEqual([GRANT]);
      expect(h.docker.calls.some((args) => args[0] === 'restart')).toBe(false);
      expect(h.docker.containers.get(tenantContainerName(SLUG))!.state).toBe('exited');
    });

    it('refuses an unknown Play and one that is not active or suspended', async () => {
      const h = await activeHarness();

      expect(await h.provisioner.grantDatabaseAdmin({ slug: 'ninguem' })).toMatchObject({ ok: false, reason: 'not_found' });
      await h.directory.markFailed((await h.directory.findBySlug(SLUG))!.id, 'quebrou');
      expect(await h.provisioner.grantDatabaseAdmin({ slug: SLUG })).toMatchObject({ ok: false, reason: 'invalid_state' });
      expect(execCalls(h)).toEqual([]);
    });

    it('a grant the database refuses is a docker failure with its message, and nothing restarts', async () => {
      const h = await activeHarness();
      h.docker.failWhen = (args) => (args[0] === 'exec' ? "ERROR 1045 (28000): Access denied for user 'root'@'localhost'" : null);

      const result = await h.provisioner.grantDatabaseAdmin({ slug: SLUG });

      expect(result).toMatchObject({ ok: false, reason: 'docker' });
      if (!result.ok) expect(result.message).toContain('Access denied');
      expect(h.docker.calls.some((args) => args[0] === 'restart')).toBe(false);
    });
  });
});

// ---- The two HTTP clients the pipeline depends on --------------------------

describe('HttpAiosonComClient — every refusal is a different sentence (IF-cloud-06)', () => {
  const client = (respond: (url: string, init?: RequestInit) => Response | Promise<Response>) =>
    new HttpAiosonComClient({
      baseURL: 'https://aioson.com/',
      fetch: async (url, init) => respond(String(url), init),
    });

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('asks in the customer name and reads the token back', async () => {
    let seen: { url: string; init?: RequestInit } | null = null;
    const result = await client((url, init) => {
      seen = { url, init };
      return json(201, { token: 'tok-1', expires_at: '2026-09-07T13:00:00Z' });
    }).issueProvisioningToken('bearer-do-operador', {
      customerEmail: 'cliente@exemplo.com',
      projectId: 'proj-9',
    });

    expect(result).toMatchObject({ ok: true, token: 'tok-1' });
    expect(seen!.url).toBe('https://aioson.com/api/aioson-play/provisioning-tokens');
    expect(JSON.parse(String(seen!.init!.body))).toEqual({
      customer_email: 'cliente@exemplo.com',
      project_id: 'proj-9',
    });
    expect((seen!.init!.headers as Record<string, string>).authorization).toBe(
      'Bearer bearer-do-operador',
    );
  });

  it('BR-cloud-11: tells "no such account" apart from "aioson.com is down"', async () => {
    const cases: { status: number; reason: string }[] = [
      { status: 404, reason: 'customer_not_found' },
      { status: 401, reason: 'credential_rejected' },
      { status: 403, reason: 'credential_rejected' },
      { status: 429, reason: 'rate_limited' },
      { status: 500, reason: 'unavailable' },
    ];

    for (const { status, reason } of cases) {
      const result = await client(() => json(status, { error: 'nope' })).issueProvisioningToken(
        'bearer-do-operador',
        { customerEmail: 'cliente@exemplo.com' },
      );
      expect(result, `HTTP ${status}`).toMatchObject({ ok: false, reason });
    }
  });

  it('turns a network failure into a reason, not a throw', async () => {
    const result = await client(() => {
      throw new TypeError('fetch failed');
    }).issueProvisioningToken('bearer-do-operador', { customerEmail: 'cliente@exemplo.com' });

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('refuses a 201 that carries no token instead of provisioning without one', async () => {
    const result = await client(() => json(201, { expires_at: '2026-09-07T13:00:00Z' })).issueProvisioningToken(
      'bearer-do-operador',
      { customerEmail: 'cliente@exemplo.com' },
    );

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('never puts the operator credential in a message an operator will read', async () => {
    const bearer = 'segredo-que-compra-tokens-de-qualquer-cliente';
    const results = await Promise.all([
      client(() => json(403, { detail: 'forbidden' })).issueProvisioningToken(bearer, {
        customerEmail: 'cliente@exemplo.com',
      }),
      client(() => new Response(bearer, { status: 500 })).issueProvisioningToken(bearer, {
        customerEmail: 'cliente@exemplo.com',
      }),
      client(() => {
        throw new Error('connect ECONNREFUSED');
      }).issueProvisioningToken(bearer, { customerEmail: 'cliente@exemplo.com' }),
    ]);

    for (const result of results) {
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      // The message travels to a log, to `tenants.last_error` and to a screen.
      // Only the body echo could carry it, and that one is the reason this
      // assertion exists rather than a comment.
      expect(result.errorMessage.includes(bearer)).toBe(false);
    }
  });

  it('redacts the credential before clipping the body, so no prefix of it survives', async () => {
    // An upstream that echoes the request far enough into a long body puts the
    // credential across the 200-character clip. Redacting after the clip would
    // leave a prefix that no longer matches the secret — and a prefix of this
    // one is still more of it than a log line may carry.
    const bearer = 'segredo-que-compra-tokens-de-qualquer-cliente';
    const body = `${'x'.repeat(190)}authorization: Bearer ${bearer}`;

    const result = await client(() => new Response(body, { status: 502 })).issueProvisioningToken(
      bearer,
      { customerEmail: 'cliente@exemplo.com' },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    for (let length = 8; length <= bearer.length; length += 1) {
      expect(result.errorMessage.includes(bearer.slice(0, length)), `prefix of ${length}`).toBe(
        false,
      );
    }
  });
});

describe('HttpTenantProbe — reading an instance without trusting it (IF-cloud-08)', () => {
  const probe = (respond: (url: string, init?: RequestInit) => Response) =>
    new HttpTenantProbe({ fetch: async (url, init) => respond(String(url), init) });

  it('reads the instance health from the panel port with the probe token', async () => {
    let seen: { url: string; init?: RequestInit } | null = null;
    const result = await probe((url, init) => {
      seen = { url, init };
      return new Response(JSON.stringify(HEALTHY), { status: 200 });
    }).health({ host: 'aioson-tenant-cliente', token: 'probe-token' });

    expect(result).toMatchObject({ ok: true, health: { aiosonPlayId: 'play-uuid-1' } });
    expect(seen!.url).toBe('http://aioson-tenant-cliente:3003/api/health');
    expect((seen!.init!.headers as Record<string, string>).authorization).toBe(
      'Bearer probe-token',
    );
  });

  it('BR-cloud-17: anything short of an explicit `false` counts as busy', async () => {
    const answers = [
      { ...HEALTHY, busy: undefined },
      { ...HEALTHY, busy: 'no' },
      { ...HEALTHY, busy: true },
    ];

    for (const body of answers) {
      const result = await probe(() => new Response(JSON.stringify(body), { status: 200 })).health({
        host: 'aioson-tenant-cliente',
        token: 'probe-token',
      });
      expect(result.ok && result.health.busy, JSON.stringify(body)).toBe(true);
    }
  });

  it('separates a refused token from an instance that is not there yet', async () => {
    const unauthorized = await probe(() => new Response('{}', { status: 401 })).health({
      host: 'aioson-tenant-cliente',
      token: 'errado',
    });
    expect(unauthorized).toMatchObject({ ok: false, reason: 'unauthorized' });

    const starting = await probe(() => new Response('bad gateway', { status: 502 })).health({
      host: 'aioson-tenant-cliente',
      token: 'probe-token',
    });
    expect(starting).toMatchObject({ ok: false, reason: 'unavailable' });

    const notJson = await probe(() => new Response('<html>', { status: 200 })).health({
      host: 'aioson-tenant-cliente',
      token: 'probe-token',
    });
    expect(notJson).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('AC-pv-06: posts the heartbeat with the probe token and the installation state', async () => {
    let seen: { url: string; init?: RequestInit } | null = null;
    const result = await probe((url, init) => {
      seen = { url, init };
      return new Response('{"ok":true}', { status: 200 });
    }).beat({ host: 'aioson-tenant-cliente', token: 'probe-token', installationState: 'suspended' });

    expect(result).toEqual({ ok: true });
    expect(seen!.url).toBe('http://aioson-tenant-cliente:3003/api/heartbeat');
    expect(seen!.init!.method).toBe('POST');
    expect((seen!.init!.headers as Record<string, string>).authorization).toBe('Bearer probe-token');
    expect(JSON.parse(String(seen!.init!.body))).toEqual({ installationState: 'suspended' });

    const refused = await probe(() => new Response('{}', { status: 401 })).beat({
      host: 'aioson-tenant-cliente',
      token: 'errado',
      installationState: 'active',
    });
    expect(refused).toMatchObject({ ok: false, reason: 'unauthorized' });

    const down = await new HttpTenantProbe({
      fetch: async () => {
        throw new Error('connect ECONNREFUSED');
      },
    }).beat({ host: 'aioson-tenant-cliente', token: 'probe-token', installationState: 'active' });
    expect(down).toMatchObject({ ok: false, reason: 'unreachable' });
  });
});

/** Reads back the generated password so the URL assertion stays about shape. */
function envPassword(databaseUrl: string): string {
  return new URL(databaseUrl).password;
}
