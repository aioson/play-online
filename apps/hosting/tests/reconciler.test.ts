// play-online-cloud Phase 4 — reconciliation (CAP-cloud-hosting-provision).
//
// The half of AC-cloud-09 that is easy to skip: "com o modo hospedagem parado,
// as instâncias existentes continuam servindo e ao voltar o diretório é
// reconciliado". Everything below is about the second clause — what has to
// happen when the hosting mode comes back and the world moved on without it.
//
// Two of these tests are about what the reconciler must *not* do. It never
// deletes a container it does not recognise (that container is somebody's Play),
// and it never marks anything failed when Docker itself did not answer — a
// daemon hiccup is not evidence that a customer's instance is gone.

import { describe, expect, it } from 'vitest';

import { loadHostingConfig, type HostingConfig } from '../src/config.js';
import {
  blockedRouteId,
  EdgeRouter,
  tenantContainerName,
  tenantPanelRouteId,
  tenantRouteId,
} from '../src/edge/routes.js';
import {
  sha256,
  tenantNetworkName,
  type TenantBeatInput,
  type TenantBeatResult,
  type TenantHealth,
  type TenantProbeLike,
  type TenantProbeResult,
} from '../src/provisioner.js';
import { TenantReconciler } from '../src/reconciler.js';
import type {
  TenantDirectoryLike,
  TenantHostRecord,
  TenantRecord,
  TenantStatus,
} from '../src/tenant-directory.js';

const CONFIG: HostingConfig = loadHostingConfig({
  HOSTING_OPERATOR_BEARER: 'operador-aioson',
  HOSTING_BASE_DOMAIN: 'play.aioson.com',
  HOSTING_EDGE_TARGET: 'edge.play.aioson.com',
  HOSTING_RELEASE_IMAGE: 'play-online:v0.1.0-rc.1',
  HOSTING_AIOSON_COM_URL: 'https://aioson.com',
  HOSTING_API_KEY: 'hosting-api-key-0123456789',
  HOSTING_EDGE_ADMIN_URL: 'http://edge:2019',
  DATABASE_URL: 'mysql://hosting:secret@hosting-db:3306/hosting',
});

const BASE = CONFIG.baseDomain;
const SLUG = 'cliente';
const PROBE_TOKEN = 'probe-token-cliente-0123456789abcdef';

// ---- Fixtures --------------------------------------------------------------

let nextId = 1n;

function tenantRecord(overrides: Partial<TenantRecord> & { slug: string }): TenantRecord {
  const slug = overrides.slug;
  return {
    id: nextId++,
    accountId: `acc-${slug}`,
    accountEmail: `${slug}@exemplo.com`,
    slug,
    status: 'active' as TenantStatus,
    aiosonPlayId: `play-${slug}`,
    containerRef: tenantContainerName(slug),
    dbContainerRef: `${tenantContainerName(slug)}-db`,
    dataVolume: `${tenantContainerName(slug)}-data`,
    dbVolume: `${tenantContainerName(slug)}-db`,
    probeTokenHash: sha256(PROBE_TOKEN),
    lastError: null,
    lastReconciledAt: null,
    lastHeartbeatAt: null,
    createdAt: new Date('2026-09-01T00:00:00Z'),
    updatedAt: new Date('2026-09-01T00:00:00Z'),
    hosts: [{ hostname: `${slug}.${BASE}`, kind: 'subdomain' }],
    ...overrides,
  };
}

const HEALTH: TenantHealth = {
  version: 'v0.1.0-rc.1',
  aiosonPlayId: `play-${SLUG}`,
  busy: false,
  components: { database: 'ok', pm2: 'ok', caddy: 'ok', auth_service: 'ok' },
  hostnames: [`play.${SLUG}.${BASE}`],
};

class FakeDirectory implements TenantDirectoryLike {
  rows: TenantRecord[] = [];

  async listActive(): Promise<TenantRecord[]> {
    return this.rows.filter((row) => row.status === 'active');
  }

  async findBySlug(slug: string): Promise<TenantRecord | null> {
    return this.rows.find((row) => row.slug === slug) ?? null;
  }

  async findByAccount(accountId: string): Promise<TenantRecord | null> {
    return this.rows.find((row) => row.accountId === accountId) ?? null;
  }

  async findByHostname(hostname: string): Promise<TenantRecord | null> {
    return this.rows.find((row) => row.hosts.some((host) => host.hostname === hostname)) ?? null;
  }

  async markFailed(id: bigint, error: string): Promise<TenantRecord> {
    return this.patch(id, { status: 'failed', lastError: error });
  }

  async markActive(id: bigint): Promise<TenantRecord> {
    return this.patch(id, { status: 'active', lastError: null });
  }

  async markSuspended(id: bigint, reason: string): Promise<TenantRecord> {
    return this.patch(id, { status: 'suspended', lastError: reason });
  }

  async markRemoving(id: bigint): Promise<TenantRecord> {
    return this.patch(id, { status: 'removing' });
  }

  async replaceHosts(id: bigint, hosts: TenantHostRecord[]): Promise<TenantRecord> {
    return this.patch(id, { hosts, lastReconciledAt: new Date('2026-09-07T12:00:00Z') });
  }

  async recordHeartbeat(id: bigint, at: Date): Promise<void> {
    this.patch(id, { lastHeartbeatAt: at });
  }

  async remove(id: bigint): Promise<void> {
    this.rows = this.rows.filter((row) => row.id !== id);
  }

  createProvisioning(): never {
    throw new Error('not part of this fixture');
  }

  private patch(id: bigint, values: Partial<TenantRecord>): TenantRecord {
    const row = this.rows.find((entry) => entry.id === id);
    if (!row) throw new Error(`no tenant ${id}`);
    Object.assign(row, values);
    return row;
  }
}

interface FakeContainer {
  name: string;
  slug: string;
  state: string;
  env: Record<string, string>;
}

class FakeDocker {
  containers: FakeContainer[] = [];
  psError: string | null = null;
  /** The operator's own containers (edge, API) and the networks each is on. */
  readonly memberNetworks = new Map<string, Set<string>>();
  readonly calls: string[][] = [];

  async run(args: string[]): Promise<{ stdout: string; stderr: string }> {
    this.calls.push([...args]);

    if (args[0] === 'inspect' && args.includes('{{json .NetworkSettings.Networks}}')) {
      const networks = this.memberNetworks.get(args[args.length - 1]!);
      if (!networks) throw new Error(`Error: No such object: ${args[args.length - 1]}`);
      return { stdout: JSON.stringify(Object.fromEntries([...networks].map((name) => [name, {}]))), stderr: '' };
    }

    if (args[0] === 'network' && args[1] === 'connect') {
      this.memberNetworks.get(args[3]!)?.add(args[2]!);
      return { stdout: '', stderr: '' };
    }

    if (args[0] === 'ps') {
      if (this.psError) throw new Error(this.psError);
      return {
        stdout: this.containers
          .map((container) => `${container.name}\t${container.slug}\t${container.state}`)
          .join('\n'),
        stderr: '',
      };
    }

    if (args[0] === 'inspect') {
      const name = args[args.length - 1];
      const container = this.containers.find((entry) => entry.name === name);
      if (!container) throw new Error(`Error: No such object: ${name}`);
      return {
        stdout: JSON.stringify(
          Object.entries(container.env).map(([key, value]) => `${key}=${value}`),
        ),
        stderr: '',
      };
    }

    return { stdout: '', stderr: '' };
  }
}

class FakeEdgeAdmin {
  readonly routes = new Map<string, { '@id': string; match?: { host?: string[] }[] }>();
  readonly calls: string[] = [];

  async postRoute(route: { '@id': string; match?: { host?: string[] }[] }) {
    this.calls.push(`post ${route['@id']}`);
    this.routes.set(route['@id'], route);
    return { routeId: route['@id'] };
  }

  async deleteRoute(routeId: string): Promise<void> {
    this.calls.push(`delete ${routeId}`);
    this.routes.delete(routeId);
  }

  async getRoute(routeId: string) {
    return this.routes.get(routeId) ?? null;
  }

  hostsOf(routeId: string): string[] {
    return this.routes.get(routeId)?.match?.[0]?.host ?? [];
  }
}

class FakeProbe implements TenantProbeLike {
  readonly calls: { host: string; token: string }[] = [];
  result: TenantProbeResult = { ok: true, health: HEALTH };

  async health(input: { host: string; token: string }): Promise<TenantProbeResult> {
    this.calls.push({ host: input.host, token: input.token });
    return this.result;
  }

  readonly beats: TenantBeatInput[] = [];
  beatResult: TenantBeatResult = { ok: true };

  async beat(input: TenantBeatInput): Promise<TenantBeatResult> {
    this.beats.push(input);
    return this.beatResult;
  }
}

function harness(config: HostingConfig = CONFIG) {
  const directory = new FakeDirectory();
  const docker = new FakeDocker();
  const admin = new FakeEdgeAdmin();
  const probe = new FakeProbe();
  const reconciler = new TenantReconciler({
    config,
    directory,
    docker,
    edge: new EdgeRouter({ admin, baseDomain: BASE }),
    probe,
  });
  return { directory, docker, admin, probe, reconciler };
}

/** An active tenant with its container running and carrying the probe token. */
function seedActive(h: ReturnType<typeof harness>, slug = SLUG, hosts?: TenantHostRecord[]) {
  const record = tenantRecord(hosts ? { slug, hosts } : { slug });
  h.directory.rows.push(record);
  h.docker.containers.push({
    name: tenantContainerName(slug),
    slug,
    state: 'running',
    env: { PLAY_PROBE_TOKEN: PROBE_TOKEN, PLAY_DOMAIN: `${slug}.${BASE}` },
  });
  return record;
}

// ---- Republishing ----------------------------------------------------------

describe('TenantReconciler — the edge is filled back in (AC-cloud-09, RULE-cloud-07)', () => {
  it('AC-cloud-09: an edge that came up empty gets every live tenant back', async () => {
    const h = harness();
    seedActive(h, 'cliente');
    seedActive(h, 'outro');

    const report = await h.reconciler.reconcileOnce();

    expect(report.routesPublished.sort()).toEqual(['cliente', 'outro']);
    expect([...h.admin.routes.keys()].sort()).toEqual(
      [
        tenantPanelRouteId('cliente'),
        tenantRouteId('cliente'),
        tenantPanelRouteId('outro'),
        tenantRouteId('outro'),
      ].sort(),
    );
    expect(report.errors).toEqual([]);
  });

  it('republishes even when the probe is silent — routing must not wait on it', async () => {
    const h = harness();
    seedActive(h);
    h.probe.result = { ok: false, reason: 'unreachable', errorMessage: 'connect ECONNREFUSED' };

    const report = await h.reconciler.reconcileOnce();

    expect(report.routesPublished).toEqual([SLUG]);
    expect(report.unreachable).toEqual([SLUG]);
    // An instance that did not answer is not an instance that failed.
    expect(h.directory.rows[0]!.status).toBe('active');
  });

  it('AC-cloud-15: a suspended tenant gets its block page back, not its panel', async () => {
    const h = harness();
    const tenant = tenantRecord({ slug: SLUG, status: 'suspended', lastError: 'pagamento' });
    h.directory.rows.push(tenant);
    h.docker.containers.push({
      name: tenantContainerName(SLUG),
      slug: SLUG,
      state: 'exited',
      env: { PLAY_PROBE_TOKEN: PROBE_TOKEN },
    });

    await h.reconciler.reconcileOnce();

    expect([...h.admin.routes.keys()]).toEqual([blockedRouteId(SLUG)]);
    expect(h.directory.rows[0]!.status).toBe('suspended');
  });

  it('leaves a tenant that a pipeline owns alone', async () => {
    const h = harness();
    for (const status of ['provisioning', 'removing', 'failed'] as TenantStatus[]) {
      const slug = `t-${status}`;
      h.directory.rows.push(tenantRecord({ slug, status }));
      h.docker.containers.push({
        name: tenantContainerName(slug),
        slug,
        state: 'running',
        env: { PLAY_PROBE_TOKEN: PROBE_TOKEN },
      });
    }

    const report = await h.reconciler.reconcileOnce();

    expect(h.admin.routes.size).toBe(0);
    expect(report.missing).toEqual([]);
    expect(h.directory.rows.map((row) => row.status)).toEqual([
      'provisioning',
      'removing',
      'failed',
    ]);
  });
});

// ---- Drift -----------------------------------------------------------------

describe('what the directory got wrong while nobody was watching', () => {
  it('AC-cloud-09: an active row with no container becomes failed, with the reason', async () => {
    const h = harness();
    const tenant = tenantRecord({ slug: SLUG });
    h.directory.rows.push(tenant);

    const report = await h.reconciler.reconcileOnce();

    expect(report.missing).toEqual([SLUG]);
    expect(tenant.status).toBe('failed');
    expect(tenant.lastError).toContain('no longer exists');
    // Nothing was published for an address that answers nothing.
    expect(h.admin.routes.size).toBe(0);
  });

  it('reports a container that exists but is down without condemning the row', async () => {
    const h = harness();
    const tenant = seedActive(h);
    h.docker.containers[0]!.state = 'exited';

    const report = await h.reconciler.reconcileOnce();

    expect(report.stopped).toEqual([SLUG]);
    expect(report.missing).toEqual([]);
    expect(tenant.status).toBe('active');
  });

  it('AC-cloud-09: never deletes a container the directory lost track of', async () => {
    const h = harness();
    h.docker.containers.push({
      name: tenantContainerName('esquecido'),
      slug: 'esquecido',
      state: 'running',
      env: { PLAY_PROBE_TOKEN: PROBE_TOKEN },
    });

    const report = await h.reconciler.reconcileOnce();

    expect(report.orphans).toEqual(['esquecido']);
    // It holds somebody's Play: it is reported, and it keeps running.
    expect(h.docker.calls.some((args) => args[0] === 'rm')).toBe(false);
    expect(h.docker.containers).toHaveLength(1);
  });

  it('BR-cloud-15: a Docker daemon that does not answer condemns nobody', async () => {
    const h = harness();
    const tenant = tenantRecord({ slug: SLUG });
    h.directory.rows.push(tenant);
    h.docker.psError = 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock';

    const report = await h.reconciler.reconcileOnce();

    expect(tenant.status).toBe('active');
    expect(report.checked).toBe(0);
    expect(report.errors[0]!.message).toContain('Cannot connect to the Docker daemon');
  });
});

// ---- Hostnames -------------------------------------------------------------

describe('the hostnames an instance reports about itself (AC-cloud-11)', () => {
  it('AC-cloud-11: a domain the customer connected reaches the edge matcher', async () => {
    const h = harness();
    const tenant = seedActive(h);
    h.probe.result = {
      ok: true,
      health: { ...HEALTH, hostnames: [`play.${SLUG}.${BASE}`, 'loja.cliente.com'] },
    };

    const report = await h.reconciler.reconcileOnce();

    expect(report.hostsUpdated).toEqual([SLUG]);
    expect(tenant.hosts).toEqual([
      // The address the operator gave it — the instance has no way to know it.
      { hostname: `${SLUG}.${BASE}`, kind: 'subdomain' },
      { hostname: `play.${SLUG}.${BASE}`, kind: 'subdomain' },
      { hostname: 'loja.cliente.com', kind: 'custom' },
    ]);
    // RULE-cloud-13: registered is exactly what the edge will route and, through
    // `isHostAllowed`, exactly what it will ask a certificate for.
    expect(h.admin.hostsOf(tenantRouteId(SLUG))).toContain('loja.cliente.com');
  });

  it("RULE-cloud-13: ignores a hostname inside another tenant's address space", async () => {
    const h = harness();
    const tenant = seedActive(h);
    h.directory.rows.push(tenantRecord({ slug: 'vizinho' }));
    h.probe.result = {
      ok: true,
      health: { ...HEALTH, hostnames: [`app.vizinho.${BASE}`, 'loja.cliente.com'] },
    };

    await h.reconciler.reconcileOnce();

    expect(tenant.hosts.map((host) => host.hostname)).toEqual([
      `${SLUG}.${BASE}`,
      'loja.cliente.com',
    ]);
  });

  it('stamps every pass, so a tenant that stopped being checked is visible', async () => {
    const h = harness();
    // Already registered exactly what the probe reports, plus its own address.
    const tenant = seedActive(h, SLUG, [
      { hostname: `${SLUG}.${BASE}`, kind: 'subdomain' },
      { hostname: `play.${SLUG}.${BASE}`, kind: 'subdomain' },
    ]);

    const report = await h.reconciler.reconcileOnce();

    // The host set did not change, so nothing is reported as updated…
    expect(report.hostsUpdated).toEqual([]);
    // …but the pass is recorded all the same.
    expect(tenant.lastReconciledAt).not.toBeNull();
  });

  it('will not read health with a token the container does not carry', async () => {
    const h = harness();
    seedActive(h);
    // Somebody rebuilt the container with a different probe token: the row's
    // hash no longer describes it, so the token is not trusted.
    h.docker.containers[0]!.env.PLAY_PROBE_TOKEN = 'outro-token-completamente-diferente';

    const report = await h.reconciler.reconcileOnce();

    expect(h.probe.calls).toEqual([]);
    expect(report.unreachable).toEqual([SLUG]);
    expect(report.routesPublished).toEqual([SLUG]);
  });

  it('keeps going when one tenant fails and reports which one', async () => {
    const h = harness();
    seedActive(h, 'cliente');
    seedActive(h, 'outro');
    const original = h.directory.replaceHosts.bind(h.directory);
    h.directory.replaceHosts = async (id, hosts) => {
      if (id === h.directory.rows[0]!.id) throw new Error('Unique constraint failed on hostname');
      return original(id, hosts);
    };

    const report = await h.reconciler.reconcileOnce();

    expect(report.errors).toEqual([
      { slug: 'cliente', message: 'Unique constraint failed on hostname' },
    ]);
    expect(report.checked).toBe(2);
    expect(h.admin.routes.has(tenantRouteId('outro'))).toBe(true);
  });
});

// ---- The timer -------------------------------------------------------------

// gateway-ia-central (AC-gic-05) — a new image of the API or of the edge is a
// new container, and a new container is on none of the tenant networks the
// provisioner attached the old one to. Without the attachment the tenant is not
// routable and its apps stop reaching the AI gateway at `hosting-api:5191`.
describe('the edge and the API come back to every tenant network (AC-gic-05)', () => {
  const WITH_API = { ...CONFIG, apiContainer: 'hosting-api' };

  it('AC-gic-05: a recreated API and edge are attached back to each running tenant, once', async () => {
    const h = harness(WITH_API);
    seedActive(h, 'cliente');
    seedActive(h, 'outro');
    h.docker.memberNetworks.set('hosting-edge', new Set(['aioson-hosting', tenantNetworkName('cliente')]));
    // The API was just recreated from a new image: only the control network.
    h.docker.memberNetworks.set('hosting-api', new Set(['aioson-hosting']));

    const report = await h.reconciler.reconcileOnce();

    expect(report.reattached.sort()).toEqual(['hosting-api → cliente', 'hosting-api → outro', 'hosting-edge → outro']);
    expect(report.errors).toEqual([]);
    expect(h.docker.memberNetworks.get('hosting-api')).toEqual(
      new Set(['aioson-hosting', tenantNetworkName('cliente'), tenantNetworkName('outro')]),
    );

    const again = await h.reconciler.reconcileOnce();
    expect(again.reattached).toEqual([]);
  });

  it('leaves the network of a tenant whose container is not running alone', async () => {
    const h = harness(WITH_API);
    seedActive(h, 'parado');
    h.docker.containers[0]!.state = 'exited';
    h.docker.memberNetworks.set('hosting-edge', new Set(['aioson-hosting']));
    h.docker.memberNetworks.set('hosting-api', new Set(['aioson-hosting']));

    const report = await h.reconciler.reconcileOnce();

    expect(report.reattached).toEqual([]);
    expect(h.docker.calls.some((args) => args[0] === 'network')).toBe(false);
  });

  it('a member Docker cannot describe does not fail the pass', async () => {
    const h = harness(WITH_API);
    seedActive(h);

    const report = await h.reconciler.reconcileOnce();

    expect(report.reattached).toEqual([]);
    expect(report.routesPublished).toEqual([SLUG]);
    expect(report.errors).toEqual([]);
  });
});

describe('the public AI gateway comes back after an edge restart (gateway-ia-central, RULE-gic-19)', () => {
  const WITH_GATEWAY = { ...CONFIG, ai: { ...CONFIG.ai, publicHostname: 'ia.aioson.com' } };

  it('republishes a missing gateway route, and leaves it alone once it is there', async () => {
    const h = harness(WITH_GATEWAY);

    const first = await h.reconciler.reconcileOnce();
    expect(first.publicAiPublished).toBe(true);
    expect(h.admin.hostsOf('hosting-public-ai')).toEqual(['ia.aioson.com']);
    expect(h.admin.routes.has('hosting-public-ai-http-deny')).toBe(true);

    h.admin.calls.length = 0;
    const second = await h.reconciler.reconcileOnce();
    expect(second.publicAiPublished).toBe(false);
    expect(h.admin.calls.filter((call) => call.includes('public-ai'))).toEqual([]);

    // The edge restarted empty: the next pass puts the gateway back.
    h.admin.routes.clear();
    expect((await h.reconciler.reconcileOnce()).publicAiPublished).toBe(true);
  });

  it('publishes the gateway even when Docker cannot be read', async () => {
    const h = harness(WITH_GATEWAY);
    h.docker.psError = 'Cannot connect to the Docker daemon';

    const report = await h.reconciler.reconcileOnce();
    expect(report.publicAiPublished).toBe(true);
  });

  it('without HOSTING_AI_PUBLIC_HOSTNAME nothing of the gateway is published', async () => {
    const h = harness();
    seedActive(h);

    const report = await h.reconciler.reconcileOnce();
    expect(report.publicAiPublished).toBe(false);
    expect([...h.admin.routes.keys()].some((id) => id.includes('public-ai'))).toBe(false);
  });
});

describe('the operator heartbeat rides the pass (play-vivo, AC-pv-06)', () => {
  it('AC-pv-06: an active tenant receives an `active` beat and its time is recorded', async () => {
    const h = harness();
    const tenant = seedActive(h);

    const before = Date.now();
    const report = await h.reconciler.reconcileOnce();

    expect(h.probe.beats).toEqual([
      expect.objectContaining({
        host: tenantContainerName(SLUG),
        token: PROBE_TOKEN,
        installationState: 'active',
      }),
    ]);
    expect(report.beaten).toEqual([SLUG]);
    expect(report.missedBeats).toEqual([]);
    expect(tenant.lastHeartbeatAt).toBeInstanceOf(Date);
    expect(tenant.lastHeartbeatAt!.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('AC-pv-06: a suspended tenant receives no beat', async () => {
    const h = harness();
    const tenant = tenantRecord({ slug: SLUG, status: 'suspended', lastError: 'pagamento' });
    h.directory.rows.push(tenant);
    h.docker.containers.push({
      name: tenantContainerName(SLUG),
      slug: SLUG,
      state: 'exited',
      env: { PLAY_PROBE_TOKEN: PROBE_TOKEN },
    });

    const report = await h.reconciler.reconcileOnce();

    expect(h.probe.beats).toEqual([]);
    expect(report.beaten).toEqual([]);
    expect(tenant.lastHeartbeatAt).toBeNull();
  });

  it('AC-pv-06: a beat that does not land keeps the old time and does not fail the pass', async () => {
    const h = harness();
    const earlier = new Date('2026-10-01T10:00:00Z');
    const tenant = seedActive(h);
    tenant.lastHeartbeatAt = earlier;
    h.probe.beatResult = { ok: false, reason: 'unreachable', errorMessage: 'connect ECONNREFUSED' };

    const report = await h.reconciler.reconcileOnce();

    expect(report.missedBeats).toEqual([SLUG]);
    expect(report.errors).toEqual([]);
    expect(tenant.lastHeartbeatAt).toBe(earlier);
    // The health read still happens in the same pass.
    expect(h.probe.calls).toHaveLength(1);
  });

  it('never beats with a token the container does not carry', async () => {
    const h = harness();
    seedActive(h);
    h.docker.containers[0]!.env.PLAY_PROBE_TOKEN = 'outro-token';

    await h.reconciler.reconcileOnce();

    expect(h.probe.beats).toEqual([]);
  });
});

describe('the periodic pass', () => {
  it('starts once, stops cleanly, and never keeps the process alive', () => {
    const h = harness();
    h.reconciler.start();
    h.reconciler.start();
    expect(() => h.reconciler.stop()).not.toThrow();
    expect(() => h.reconciler.stop()).not.toThrow();
  });
});
