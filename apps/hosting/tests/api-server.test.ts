// play-online-cloud Phase 4 — the hosting API (CAP-cloud-hosting-provision).
//
// IF-cloud-09 is two contracts in one port, and this file measures both halves
// separately because they fail differently:
//
//   - the operator's five endpoints, where the question is "did the key hold,
//     and did the handler delegate instead of deciding" (AC-cloud-09,
//     AC-cloud-15);
//   - the edge's four, where the question is "does an anonymous caller learn
//     anything about a tenant that is not theirs" (AC-cloud-11, RULE-cloud-13).
//
// The 401 cases are written as a table over every authenticated route on
// purpose: an endpoint added later without a guard is the one bug in this file
// that would not show up as a failing behaviour anywhere else in the suite.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  buildHostingApi,
  createTenantVersionLookup,
  HOSTING_API_KEY_HEADER,
  type HostingApiDeps,
  type TenantProvisionerLike,
} from '../src/api/server.js';
import {
  buildNotFoundRoute,
  HOSTING_API_HOST,
  HOSTING_API_PORT,
  NOT_FOUND_ROUTE_ID,
} from '../src/edge/routes.js';
import { sha256, type TenantProbeLike, type TenantProbeResult } from '../src/provisioner.js';
import type {
  TenantDirectoryLike,
  TenantHostRecord,
  TenantRecord,
} from '../src/tenant-directory.js';
import type {
  CreateTenantInput,
  LifecycleResult,
  ProvisionResult,
  RemoveTenantInput,
  SuspendTenantInput,
} from '../src/provisioner.js';

const BASE = 'play.aioson.com';
const API_KEY = 'operator-key-0123456789abcdef';
const SLUG = 'cliente';

// ---- Fixtures --------------------------------------------------------------

function tenantRecord(patch: Partial<TenantRecord> = {}): TenantRecord {
  return {
    id: 1n,
    accountId: 'acc_1',
    accountEmail: 'cliente@example.com',
    slug: SLUG,
    status: 'active',
    aiosonPlayId: 'play_abc',
    containerRef: `aioson-tenant-${SLUG}`,
    dbContainerRef: `aioson-tenant-${SLUG}-db`,
    dataVolume: `aioson-tenant-${SLUG}-data`,
    dbVolume: `aioson-tenant-${SLUG}-db`,
    probeTokenHash: null,
    lastError: null,
    lastReconciledAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    hosts: [{ hostname: `${SLUG}.${BASE}`, kind: 'subdomain' }],
    ...patch,
  };
}

/** Only the reads the API performs; anything else is a bug in the handler. */
class FakeDirectory implements TenantDirectoryLike {
  failWith: Error | null = null;

  constructor(private readonly tenants: TenantRecord[] = []) {}

  async findBySlug(slug: string): Promise<TenantRecord | null> {
    if (this.failWith) throw this.failWith;
    return this.tenants.find((tenant) => tenant.slug === slug) ?? null;
  }

  async findByHostname(hostname: string): Promise<TenantRecord | null> {
    if (this.failWith) throw this.failWith;
    return (
      this.tenants.find((tenant) =>
        tenant.hosts.some((host: TenantHostRecord) => host.hostname === hostname),
      ) ?? null
    );
  }

  findByAccount = unsupported<TenantDirectoryLike['findByAccount']>();
  createProvisioning = unsupported<TenantDirectoryLike['createProvisioning']>();
  markActive = unsupported<TenantDirectoryLike['markActive']>();
  markSuspended = unsupported<TenantDirectoryLike['markSuspended']>();
  markRemoving = unsupported<TenantDirectoryLike['markRemoving']>();
  markFailed = unsupported<TenantDirectoryLike['markFailed']>();
  remove = unsupported<TenantDirectoryLike['remove']>();
  replaceHosts = unsupported<TenantDirectoryLike['replaceHosts']>();
  listActive = unsupported<TenantDirectoryLike['listActive']>();
}

function unsupported<T>(): T {
  return (() => {
    throw new Error('not part of this fixture');
  }) as T;
}

class FakeProvisioner implements TenantProvisionerLike {
  readonly calls: { method: string; input: unknown }[] = [];

  createResult: ProvisionResult = {
    ok: true,
    created: true,
    tenant: tenantRecord(),
    url: `https://${SLUG}.${BASE}`,
  };
  suspendResult: LifecycleResult = { ok: true, tenant: tenantRecord({ status: 'suspended' }) };
  resumeResult: LifecycleResult = { ok: true, tenant: tenantRecord() };
  removeResult: LifecycleResult = { ok: true, tenant: null };

  async create(input: CreateTenantInput): Promise<ProvisionResult> {
    this.calls.push({ method: 'create', input });
    return this.createResult;
  }

  async suspend(input: SuspendTenantInput): Promise<LifecycleResult> {
    this.calls.push({ method: 'suspend', input });
    return this.suspendResult;
  }

  async resume(slug: string): Promise<LifecycleResult> {
    this.calls.push({ method: 'resume', input: slug });
    return this.resumeResult;
  }

  async remove(input: RemoveTenantInput): Promise<LifecycleResult> {
    this.calls.push({ method: 'remove', input });
    return this.removeResult;
  }
}

function buildApi(
  overrides: Partial<HostingApiDeps> & {
    directory?: FakeDirectory;
    provisioner?: FakeProvisioner;
  } = {},
) {
  const directory = overrides.directory ?? new FakeDirectory([tenantRecord()]);
  const provisioner = overrides.provisioner ?? new FakeProvisioner();
  const app = buildHostingApi({
    apiKey: API_KEY,
    baseDomain: BASE,
    provisioner,
    directory,
    edge: { tenantUrl: (slug: string) => `https://${slug}.${BASE}` },
    logger: false,
    ...(overrides.version ? { version: overrides.version } : {}),
  });
  return { app, directory, provisioner };
}

const authed = { [HOSTING_API_KEY_HEADER]: API_KEY };

// ---- The key (IF-cloud-09) -------------------------------------------------

describe('the operator key', () => {
  const routes = [
    { method: 'POST' as const, url: '/tenants', payload: {} },
    { method: 'GET' as const, url: `/tenants/${SLUG}` },
    { method: 'POST' as const, url: `/tenants/${SLUG}/suspend`, payload: { reason: 'x' } },
    { method: 'POST' as const, url: `/tenants/${SLUG}/resume`, payload: {} },
    { method: 'DELETE' as const, url: `/tenants/${SLUG}`, payload: { confirm: SLUG } },
  ];

  for (const route of routes) {
    it(`refuses ${route.method} ${route.url} without a key`, async () => {
      const { app, provisioner } = buildApi();
      const response = await app.inject(route);

      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'unauthorized' });
      // Nothing reached the provisioner: a 401 has to happen before any work.
      expect(provisioner.calls).toEqual([]);
    });

    it(`refuses ${route.method} ${route.url} with the wrong key`, async () => {
      const { app, provisioner } = buildApi();
      const response = await app.inject({
        ...route,
        // Same length as the real key, one character apart: the guard must not
        // be comparing prefixes or lengths.
        headers: { [HOSTING_API_KEY_HEADER]: `${API_KEY.slice(0, -1)}X` },
      });

      expect(response.statusCode).toBe(401);
      expect(provisioner.calls).toEqual([]);
    });
  }

  it('refuses a key of a different length without comparing bytes', async () => {
    const { app } = buildApi();
    const response = await app.inject({
      method: 'GET',
      url: `/tenants/${SLUG}`,
      headers: { [HOSTING_API_KEY_HEADER]: `${API_KEY}-extra` },
    });

    expect(response.statusCode).toBe(401);
  });

  it('leaves the edge endpoints open — Caddy cannot send a header (AC-cloud-11)', async () => {
    const { app } = buildApi();

    for (const url of ['/health', '/not-found', `/blocked/${SLUG}`, '/edge/ask?domain=nobody.test']) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode).not.toBe(401);
    }
  });
});

// ---- POST /tenants (AC-cloud-09) -------------------------------------------

describe('POST /tenants', () => {
  it('delegates the create and answers 201 for a Play it built', async () => {
    const { app, provisioner } = buildApi();

    const response = await app.inject({
      method: 'POST',
      url: '/tenants',
      headers: authed,
      payload: {
        account_id: 'acc_1',
        account_email: 'cliente@example.com',
        project_id: 'proj_9',
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      slug: SLUG,
      status: 'active',
      url: `https://${SLUG}.${BASE}`,
    });
    expect(provisioner.calls).toEqual([
      {
        method: 'create',
        input: {
          accountId: 'acc_1',
          accountEmail: 'cliente@example.com',
          projectId: 'proj_9',
        },
      },
    ]);
  });

  it('answers 200 with the existing Play on a second "Criar meu Play" (RULE-cloud-12)', async () => {
    const { app, provisioner } = buildApi();
    provisioner.createResult = {
      ok: true,
      created: false,
      tenant: tenantRecord(),
      url: `https://${SLUG}.${BASE}`,
    };

    const response = await app.inject({
      method: 'POST',
      url: '/tenants',
      headers: authed,
      payload: { account_id: 'acc_1', account_email: 'cliente@example.com' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ slug: SLUG, url: `https://${SLUG}.${BASE}` });
  });

  it('omits projectId when the caller did not send one', async () => {
    const { app, provisioner } = buildApi();

    await app.inject({
      method: 'POST',
      url: '/tenants',
      headers: authed,
      payload: { account_id: 'acc_1', account_email: 'cliente@example.com' },
    });

    expect(provisioner.calls[0]?.input).toEqual({
      accountId: 'acc_1',
      accountEmail: 'cliente@example.com',
    });
  });

  it('reports a rolled-back failure as the reason, not as a 5xx (AC-cloud-09)', async () => {
    const { app, provisioner } = buildApi();
    provisioner.createResult = {
      ok: false,
      reason: 'aioson_com',
      message: 'no account at aioson.com answers for cliente@example.com',
      tenant: tenantRecord({
        status: 'failed',
        lastError: 'no account at aioson.com answers for cliente@example.com',
      }),
      url: null,
    };

    const response = await app.inject({
      method: 'POST',
      url: '/tenants',
      headers: authed,
      payload: { account_id: 'acc_1', account_email: 'cliente@example.com' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      slug: SLUG,
      status: 'failed',
      url: null,
      lastError: 'no account at aioson.com answers for cliente@example.com',
      reason: 'aioson_com',
    });
  });

  it('reports a failure that never produced a row', async () => {
    const { app, provisioner } = buildApi();
    provisioner.createResult = {
      ok: false,
      reason: 'slug_unavailable',
      message: 'could not derive a free address',
      tenant: null,
      url: null,
    };

    const response = await app.inject({
      method: 'POST',
      url: '/tenants',
      headers: authed,
      payload: { account_id: 'acc_1', account_email: 'cliente@example.com' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      slug: null,
      status: 'failed',
      lastError: 'could not derive a free address',
    });
  });

  it('rejects a body that is not an account, without provisioning anything', async () => {
    const { app, provisioner } = buildApi();

    const response = await app.inject({
      method: 'POST',
      url: '/tenants',
      headers: authed,
      payload: { account_id: '', account_email: 'not-an-email' },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('invalid_request');
    expect(provisioner.calls).toEqual([]);
  });
});

// ---- GET /tenants/:slug ----------------------------------------------------

describe('GET /tenants/:slug', () => {
  it('answers the directory row plus the version the instance reports', async () => {
    const { app } = buildApi({ version: async () => 'v0.1.0' });

    const response = await app.inject({
      method: 'GET',
      url: `/tenants/${SLUG}`,
      headers: authed,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      slug: SLUG,
      status: 'active',
      url: `https://${SLUG}.${BASE}`,
      lastError: null,
      hosts: [{ hostname: `${SLUG}.${BASE}`, kind: 'subdomain' }],
      version: 'v0.1.0',
    });
  });

  it('still answers when the instance cannot be asked its version', async () => {
    const { app } = buildApi({
      version: async () => {
        throw new Error('docker daemon is not reachable');
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/tenants/${SLUG}`,
      headers: authed,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().version).toBeNull();
  });

  it('answers 404 for a slug this operator does not host', async () => {
    const { app } = buildApi();

    const response = await app.inject({
      method: 'GET',
      url: '/tenants/desconhecido',
      headers: authed,
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error).toBe('not_found');
  });
});

// ---- Lifecycle (AC-cloud-15) -----------------------------------------------

describe('suspend, resume and remove', () => {
  it('passes the operator reason through to the provisioner', async () => {
    const { app, provisioner } = buildApi();

    const response = await app.inject({
      method: 'POST',
      url: `/tenants/${SLUG}/suspend`,
      headers: authed,
      payload: { reason: 'pagamento em atraso' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ slug: SLUG, status: 'suspended' });
    expect(provisioner.calls).toEqual([
      { method: 'suspend', input: { slug: SLUG, reason: 'pagamento em atraso' } },
    ]);
  });

  it('answers 423 while an install is still running (BR-cloud-17)', async () => {
    const { app, provisioner } = buildApi();
    provisioner.suspendResult = {
      ok: false,
      reason: 'busy',
      message: 'an app install is still running on the instance',
      tenant: tenantRecord(),
    };

    const response = await app.inject({
      method: 'POST',
      url: `/tenants/${SLUG}/suspend`,
      headers: authed,
      payload: { reason: 'manutenção' },
    });

    expect(response.statusCode).toBe(423);
    expect(response.json()).toMatchObject({
      error: 'busy',
      message: 'an app install is still running on the instance',
    });
  });

  it('forwards the operator escape hatch for an instance that stopped answering', async () => {
    const { app, provisioner } = buildApi();

    await app.inject({
      method: 'POST',
      url: `/tenants/${SLUG}/suspend`,
      headers: authed,
      payload: { reason: 'travado', force: true },
    });

    expect(provisioner.calls[0]?.input).toEqual({
      slug: SLUG,
      reason: 'travado',
      force: true,
    });
  });

  it('answers 404 when suspending a Play nobody hosts', async () => {
    const { app, provisioner } = buildApi();
    provisioner.suspendResult = {
      ok: false,
      reason: 'not_found',
      message: "no Play named 'fantasma' is hosted here",
      tenant: null,
    };

    const response = await app.inject({
      method: 'POST',
      url: '/tenants/fantasma/suspend',
      headers: authed,
      payload: { reason: 'x' },
    });

    expect(response.statusCode).toBe(404);
  });

  it('answers 409 when the Play is not in a state that allows the change', async () => {
    const { app, provisioner } = buildApi();
    provisioner.resumeResult = {
      ok: false,
      reason: 'invalid_state',
      message: "tenant cliente is 'provisioning' — only a suspended Play can be resumed",
      tenant: tenantRecord({ status: 'provisioning' }),
    };

    const response = await app.inject({
      method: 'POST',
      url: `/tenants/${SLUG}/resume`,
      headers: authed,
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: 'invalid_state', status: 'provisioning' });
  });

  it('resumes by slug', async () => {
    const { app, provisioner } = buildApi();

    const response = await app.inject({
      method: 'POST',
      url: `/tenants/${SLUG}/resume`,
      headers: authed,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ slug: SLUG, status: 'active' });
    expect(provisioner.calls).toEqual([{ method: 'resume', input: SLUG }]);
  });

  it('resumes when the caller sends a JSON content type and no body', async () => {
    const { app, provisioner } = buildApi();

    const response = await app.inject({
      method: 'POST',
      url: `/tenants/${SLUG}/resume`,
      headers: { ...authed, 'content-type': 'application/json' },
      body: '',
    });

    expect(response.statusCode).toBe(200);
    expect(provisioner.calls).toEqual([{ method: 'resume', input: SLUG }]);
  });

  it('rejects a body that is not JSON at all', async () => {
    const { app, provisioner } = buildApi();

    const response = await app.inject({
      method: 'POST',
      url: '/tenants',
      headers: { ...authed, 'content-type': 'application/json' },
      body: '{nope',
    });

    expect(response.statusCode).toBe(400);
    expect(provisioner.calls).toEqual([]);
  });

  it('removes only with the slug typed back (AC-cloud-15)', async () => {
    const { app, provisioner } = buildApi();

    const response = await app.inject({
      method: 'DELETE',
      url: `/tenants/${SLUG}`,
      headers: authed,
      payload: { confirm: SLUG },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ slug: SLUG, status: 'removed' });
    expect(provisioner.calls).toEqual([
      { method: 'remove', input: { slug: SLUG, confirm: SLUG } },
    ]);
  });

  it('answers 409 and discards nothing when the confirmation does not match', async () => {
    const { app, provisioner } = buildApi();
    provisioner.removeResult = {
      ok: false,
      reason: 'confirm_mismatch',
      message: 'removal of cliente discards its database and files; type the slug to confirm',
      tenant: tenantRecord(),
    };

    const response = await app.inject({
      method: 'DELETE',
      url: `/tenants/${SLUG}`,
      headers: authed,
      payload: { confirm: 'outro' },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('confirm_mismatch');
  });

  it('treats a removal with no body as an unconfirmed one', async () => {
    const { app, provisioner } = buildApi();
    provisioner.removeResult = {
      ok: false,
      reason: 'confirm_mismatch',
      message: 'type the slug to confirm',
      tenant: tenantRecord(),
    };

    const response = await app.inject({
      method: 'DELETE',
      url: `/tenants/${SLUG}`,
      headers: authed,
    });

    expect(response.statusCode).toBe(409);
    expect(provisioner.calls).toEqual([{ method: 'remove', input: { slug: SLUG, confirm: '' } }]);
  });

  it('answers 502 when Docker or the edge is what failed', async () => {
    const { app, provisioner } = buildApi();
    provisioner.suspendResult = {
      ok: false,
      reason: 'docker',
      message: 'Cannot connect to the Docker daemon',
      tenant: tenantRecord(),
    };

    const response = await app.inject({
      method: 'POST',
      url: `/tenants/${SLUG}/suspend`,
      headers: authed,
      payload: { reason: 'x' },
    });

    expect(response.statusCode).toBe(502);
  });
});

// ---- The edge's own endpoints (AC-cloud-11, RULE-cloud-13) -----------------

describe('GET /edge/ask', () => {
  it('allows a certificate for a hostname a tenant registered', async () => {
    const { app } = buildApi();

    const response = await app.inject({
      method: 'GET',
      url: `/edge/ask?domain=${SLUG}.${BASE}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe('');
  });

  it("allows a certificate inside a tenant's own subdomain namespace", async () => {
    const { app } = buildApi();

    const response = await app.inject({ method: 'GET', url: `/edge/ask?domain=app.${SLUG}.${BASE}` });

    expect(response.statusCode).toBe(200);
  });

  it('allows a domain the customer pointed here by CNAME', async () => {
    const directory = new FakeDirectory([
      tenantRecord({
        hosts: [
          { hostname: `${SLUG}.${BASE}`, kind: 'subdomain' },
          { hostname: 'loja.exemplo.com.br', kind: 'custom' },
        ],
      }),
    ]);
    const { app } = buildApi({ directory });

    const response = await app.inject({ method: 'GET', url: '/edge/ask?domain=loja.exemplo.com.br' });

    expect(response.statusCode).toBe(200);
  });

  it('refuses a hostname nobody registered, and says nothing about who is here', async () => {
    const { app } = buildApi();

    const response = await app.inject({ method: 'GET', url: '/edge/ask?domain=phishing.example' });

    expect(response.statusCode).toBe(404);
    expect(response.body).toBe('');
  });

  it('refuses a request with no domain at all', async () => {
    const { app } = buildApi();

    const response = await app.inject({ method: 'GET', url: '/edge/ask' });

    expect(response.statusCode).toBe(404);
  });

  it('refuses while the directory is unreadable, instead of failing open', async () => {
    const directory = new FakeDirectory([tenantRecord()]);
    directory.failWith = new Error('the directory database is down');
    const { app } = buildApi({ directory });

    const response = await app.inject({
      method: 'GET',
      url: `/edge/ask?domain=${SLUG}.${BASE}`,
    });

    expect(response.statusCode).toBe(404);
  });
});

describe('the pages the edge serves', () => {
  it('answers a suspended Play with the block page and the operator reason (AC-cloud-15)', async () => {
    const directory = new FakeDirectory([
      tenantRecord({ status: 'suspended', lastError: 'pagamento em atraso' }),
    ]);
    const { app } = buildApi({ directory });

    const response = await app.inject({ method: 'GET', url: `/blocked/${SLUG}` });

    expect(response.statusCode).toBe(503);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('Este Play está suspenso');
    expect(response.body).toContain('pagamento em atraso');
    // Both themes travel in the page, as the panel does (RULE-pp-03).
    expect(response.body).toContain('prefers-color-scheme: light');
  });

  it('escapes the operator reason instead of rendering it', async () => {
    const directory = new FakeDirectory([
      tenantRecord({ status: 'suspended', lastError: '<script>alert(1)</script>' }),
    ]);
    const { app } = buildApi({ directory });

    const response = await app.inject({ method: 'GET', url: `/blocked/${SLUG}` });

    expect(response.body).not.toContain('<script>alert(1)</script>');
    expect(response.body).toContain('&lt;script&gt;');
  });

  it('does not show a provisioning failure to the customer of a live Play', async () => {
    const directory = new FakeDirectory([
      tenantRecord({ status: 'active', lastError: 'mysql refused the connection' }),
    ]);
    const { app } = buildApi({ directory });

    const response = await app.inject({ method: 'GET', url: `/blocked/${SLUG}` });

    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('mysql refused the connection');
  });

  it('answers "Play não encontrado" for a slug the directory never had', async () => {
    const { app } = buildApi();

    const response = await app.inject({ method: 'GET', url: '/blocked/fantasma' });

    expect(response.statusCode).toBe(404);
    expect(response.body).toContain('Play não encontrado');
    // No neighbour is named on a page anybody can reach.
    expect(response.body).not.toContain(SLUG);
  });

  it('still shows a page when the directory cannot be read', async () => {
    const directory = new FakeDirectory([tenantRecord({ status: 'suspended' })]);
    directory.failWith = new Error('the directory database is down');
    const { app } = buildApi({ directory });

    const response = await app.inject({ method: 'GET', url: `/blocked/${SLUG}` });

    expect(response.statusCode).toBe(503);
    expect(response.body).toContain('Este Play está suspenso');
  });

  it('answers the terminal fallback with "Play não encontrado" (BR-cloud-12)', async () => {
    const { app } = buildApi();

    const response = await app.inject({ method: 'GET', url: '/not-found' });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('Play não encontrado');
    expect(response.body).not.toContain(SLUG);
  });

  it('keeps both pages out of every cache', async () => {
    const { app } = buildApi();

    for (const url of ['/not-found', `/blocked/${SLUG}`]) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.headers['cache-control']).toBe('no-store');
    }
  });

  it('answers /health without a key, for the container healthcheck', async () => {
    const { app } = buildApi();

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true });
  });
});

// ---- The version lookup ----------------------------------------------------

describe('createTenantVersionLookup', () => {
  const fakeDocker = (env: string[]) => ({
    async run() {
      return { stdout: JSON.stringify(env), stderr: '' };
    },
  });

  const fakeProbe = (result: TenantProbeResult): TenantProbeLike => ({
    async health() {
      return result;
    },
  });

  const healthy = (version: string): TenantProbeResult => ({
    ok: true,
    health: { version, aiosonPlayId: 'play_abc', busy: false, components: {}, hostnames: [] },
  });

  it('reads the version off the instance itself', async () => {
    const lookup = createTenantVersionLookup({
      docker: fakeDocker(['PLAY_PROBE_TOKEN=t0ken']),
      probe: fakeProbe(healthy('v0.1.0')),
    });

    expect(await lookup(tenantRecord({ probeTokenHash: sha256('t0ken') }))).toBe('v0.1.0');
  });

  it('refuses a container whose probe token is not the one the row recorded', async () => {
    const lookup = createTenantVersionLookup({
      docker: fakeDocker(['PLAY_PROBE_TOKEN=outro']),
      probe: fakeProbe(healthy('v0.1.0')),
    });

    expect(await lookup(tenantRecord({ probeTokenHash: sha256('t0ken') }))).toBeNull();
  });

  it('answers null for a Play that is not running', async () => {
    const lookup = createTenantVersionLookup({
      docker: fakeDocker(['PLAY_PROBE_TOKEN=t0ken']),
      probe: fakeProbe(healthy('v0.1.0')),
    });

    expect(await lookup(tenantRecord({ status: 'suspended' }))).toBeNull();
  });

  it('answers null when the probe does not answer', async () => {
    const lookup = createTenantVersionLookup({
      docker: fakeDocker(['PLAY_PROBE_TOKEN=t0ken']),
      probe: fakeProbe({ ok: false, reason: 'unreachable', errorMessage: 'connection refused' }),
    });

    expect(await lookup(tenantRecord())).toBeNull();
  });

  it('answers null when Docker cannot be reached', async () => {
    const lookup = createTenantVersionLookup({
      docker: {
        async run(): Promise<{ stdout: string; stderr: string }> {
          throw new Error('Cannot connect to the Docker daemon');
        },
      },
      probe: fakeProbe(healthy('v0.1.0')),
    });

    expect(await lookup(tenantRecord())).toBeNull();
  });
});

// ---- The static edge configuration -----------------------------------------
//
// `docker/hosting/edge.json` is the one piece of this feature that is not built
// by code at runtime: it is what the edge boots with before any tenant exists.
// The two facts below are the contract between that file and this server, and
// a drift in either is invisible until a customer sees the wrong page.

describe('docker/hosting/edge.json', () => {
  const edgeConfig = JSON.parse(
    readFileSync(new URL('../../../docker/hosting/edge.json', import.meta.url), 'utf8'),
  ) as {
    apps: {
      http: { servers: Record<string, { routes: unknown[] }> };
      tls: { automation: { on_demand: { ask: string }; policies: { on_demand: boolean }[] } };
    };
  };

  it('asks this server before issuing any certificate (RULE-cloud-13)', () => {
    expect(edgeConfig.apps.tls.automation.on_demand.ask).toBe(
      `http://${HOSTING_API_HOST}:${HOSTING_API_PORT}/edge/ask`,
    );
    expect(edgeConfig.apps.tls.automation.policies.some((policy) => policy.on_demand)).toBe(true);
  });

  it('boots with exactly the terminal fallback this server answers', () => {
    const routes = edgeConfig.apps.http.servers.srv0?.routes ?? [];

    expect(routes).toEqual([buildNotFoundRoute()]);
    expect((routes[0] as { '@id': string })['@id']).toBe(NOT_FOUND_ROUTE_ID);
  });
});
