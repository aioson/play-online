// play-online-cloud Phase 4 — the edge (CAP-cloud-hosting-provision).
//
// AC-cloud-11 is a routing promise with a security clause attached: the right
// tenant for a known host, "Play não encontrado" for an unknown one, and a
// certificate only for hosts a tenant registered (RULE-cloud-13). AC-cloud-15
// adds the block page, in both themes of the panel. Everything below measures
// one of those four sentences.
//
// The `ask` cases are written as an attacker would try them — a look-alike
// label, a suffix that only looks like the base domain, a wildcard, a port —
// because `ask` is the one endpoint of this system that anybody on the internet
// can reach just by pointing a DNS name at the edge.

import { describe, expect, it } from 'vitest';

import {
  blockedRouteId,
  buildBlockedRoute,
  buildNotFoundRoute,
  buildPublicAiHttpDenyRoute,
  buildPublicAiRoute,
  buildTenantRoutes,
  EdgeRouter,
  HOSTING_AI_PUBLIC_HOST,
  HOSTING_AI_PUBLIC_PORT,
  isHostAllowed,
  NOT_FOUND_ROUTE_ID,
  PUBLIC_AI_HTTP_DENY_ROUTE_ID,
  PUBLIC_AI_PATHS,
  PUBLIC_AI_ROUTE_ID,
  tenantContainerName,
  tenantPanelHost,
  tenantPanelRouteId,
  tenantRouteHosts,
  tenantRouteId,
  tenantSlugForHost,
  tenantSubdomainHost,
} from '../src/edge/routes.js';
import { renderNotFoundPage, renderSuspendedPage } from '../src/edge/pages.js';
import type {
  TenantDirectoryLike,
  TenantHostRecord,
  TenantRecord,
} from '../src/tenant-directory.js';

const BASE = 'play.aioson.com';
const SLUG = 'cliente';

// ---- Fakes -----------------------------------------------------------------

type CaddyRoute = ReturnType<typeof buildNotFoundRoute>;

class FakeEdgeAdmin {
  readonly calls: string[] = [];
  readonly routes = new Map<string, CaddyRoute>();

  async postRoute(route: CaddyRoute): Promise<{ routeId: string }> {
    const id = route['@id'];
    this.calls.push(`post ${id}`);
    this.routes.set(id, route);
    return { routeId: id };
  }

  async deleteRoute(routeId: string): Promise<void> {
    this.calls.push(`delete ${routeId}`);
    this.routes.delete(routeId);
  }

  async getRoute(routeId: string): Promise<CaddyRoute | null> {
    return this.routes.get(routeId) ?? null;
  }
}

/** Only the three lookups `isHostAllowed` uses; everything else throws. */
function directoryOf(tenants: { slug: string; hosts: TenantHostRecord[] }[]): TenantDirectoryLike {
  const record = (slug: string, hosts: TenantHostRecord[]): TenantRecord =>
    ({ slug, hosts, status: 'active' }) as unknown as TenantRecord;

  const unsupported = () => {
    throw new Error('not part of this fixture');
  };

  return {
    async findBySlug(slug) {
      const found = tenants.find((tenant) => tenant.slug === slug);
      return found ? record(found.slug, found.hosts) : null;
    },
    async findByHostname(hostname) {
      const found = tenants.find((tenant) =>
        tenant.hosts.some((host) => host.hostname === hostname),
      );
      return found ? record(found.slug, found.hosts) : null;
    },
    findByAccount: unsupported as TenantDirectoryLike['findByAccount'],
    createProvisioning: unsupported as TenantDirectoryLike['createProvisioning'],
    markActive: unsupported as TenantDirectoryLike['markActive'],
    markSuspended: unsupported as TenantDirectoryLike['markSuspended'],
    markRemoving: unsupported as TenantDirectoryLike['markRemoving'],
    markFailed: unsupported as TenantDirectoryLike['markFailed'],
    remove: unsupported as TenantDirectoryLike['remove'],
    replaceHosts: unsupported as TenantDirectoryLike['replaceHosts'],
    listActive: unsupported as TenantDirectoryLike['listActive'],
  };
}

const hostsOf = (route: CaddyRoute): string[] =>
  (route.match?.[0]?.host as string[] | undefined) ?? [];

const handlerNamed = (route: CaddyRoute, name: string) =>
  route.handle.find((handler) => handler.handler === name);

const dialsOf = (route: CaddyRoute): string[] => {
  const proxy = handlerNamed(route, 'reverse_proxy') as
    | { upstreams?: { dial: string }[] }
    | undefined;
  return (proxy?.upstreams ?? []).map((upstream) => upstream.dial);
};

// ---- Tenant routes ---------------------------------------------------------

describe('buildTenantRoutes — one tenant, by host (AC-cloud-11)', () => {
  it('AC-cloud-10: the address the customer was given opens the panel, not the portal', () => {
    const [panel] = buildTenantRoutes({ slug: SLUG, baseDomain: BASE });

    expect(panel!['@id']).toBe(tenantPanelRouteId(SLUG));
    expect(hostsOf(panel!)).toEqual([tenantSubdomainHost(SLUG, BASE)]);
    expect(dialsOf(panel!)).toEqual([`${tenantContainerName(SLUG)}:80`]);
    expect(panel!.terminal).toBe(true);

    // AC-cloud-10: the Host travels untouched. Behind an edge the instance
    // serves its panel at the apex itself (release entrypoint); a rewritten
    // Host would make Next.js refuse every Server Action (Origin mismatch) and
    // pin the session cookie to a host the browser never used.
    const proxy = handlerNamed(panel!, 'reverse_proxy') as {
      headers?: { request?: { set?: Record<string, string[]> } };
    };
    expect(proxy.headers?.request?.set?.Host).toBeUndefined();
    expect(tenantPanelHost(SLUG, BASE)).toBe(`play.${tenantSubdomainHost(SLUG, BASE)}`);
  });

  it('AC-cloud-11: apps and connected domains travel with their own host', () => {
    const [, apps] = buildTenantRoutes({
      slug: SLUG,
      baseDomain: BASE,
      customHosts: ['Loja.Cliente.com.', 'loja.cliente.com', 'segundo.exemplo.dev'],
    });

    expect(apps!['@id']).toBe(tenantRouteId(SLUG));
    expect(hostsOf(apps!)).toEqual([
      `*.${SLUG}.${BASE}`,
      // normalized and de-duplicated: the same domain typed two ways is one host
      'loja.cliente.com',
      'segundo.exemplo.dev',
    ]);
    expect(dialsOf(apps!)).toEqual([`${tenantContainerName(SLUG)}:80`]);

    // No Host override here: the instance matches its app routes on exactly the
    // hostname the customer bound them to (RULE-cloud-11).
    const proxy = handlerNamed(apps!, 'reverse_proxy') as { headers?: unknown };
    expect(proxy.headers).toBeUndefined();
  });

  it('carries the product security headers on every tenant route', () => {
    for (const route of buildTenantRoutes({ slug: SLUG, baseDomain: BASE })) {
      const headers = handlerNamed(route, 'headers') as {
        response?: { set?: Record<string, string[]> };
      };
      expect(headers.response?.set?.['X-Content-Type-Options']).toEqual(['nosniff']);
      expect(headers.response?.set?.['Strict-Transport-Security']?.[0]).toContain('max-age=');
    }
  });

  it('normalizes the operator base domain, so a trailing dot is not a second address', () => {
    const [panel] = buildTenantRoutes({ slug: SLUG, baseDomain: 'Play.Aioson.COM.' });
    expect(hostsOf(panel!)).toEqual(['cliente.play.aioson.com']);
  });
});

// ---- Block page and fallback ----------------------------------------------

describe('the two routes with no instance behind them (AC-cloud-11, AC-cloud-15)', () => {
  it('AC-cloud-15: a suspended tenant answers the block page on all of its hosts', () => {
    const hostnames = tenantRouteHosts({
      slug: SLUG,
      baseDomain: BASE,
      customHosts: ['loja.cliente.com'],
    });
    const route = buildBlockedRoute({ slug: SLUG, hostnames });

    expect(route['@id']).toBe(blockedRouteId(SLUG));
    expect(hostsOf(route)).toEqual([
      'cliente.play.aioson.com',
      '*.cliente.play.aioson.com',
      'loja.cliente.com',
    ]);
    expect(handlerNamed(route, 'rewrite')).toMatchObject({ uri: `/blocked/${SLUG}` });
    expect(dialsOf(route)).toEqual(['hosting-api:5191']);
    expect(route.terminal).toBe(true);
  });

  it('BR-cloud-12: the fallback matches everything and names nobody', () => {
    const route = buildNotFoundRoute();

    expect(route['@id']).toBe(NOT_FOUND_ROUTE_ID);
    expect(route.match).toBeUndefined();
    expect(handlerNamed(route, 'rewrite')).toMatchObject({ uri: '/not-found' });
    expect(route.terminal).toBe(true);

    // It answers for hostnames the operator does not own, so it must not pin
    // them to HTTPS. The headers that protect the visitor stay.
    const headers = handlerNamed(route, 'headers') as {
      response?: { set?: Record<string, string[]> };
    };
    expect(headers.response?.set?.['Strict-Transport-Security']).toBeUndefined();
    expect(headers.response?.set?.['X-Content-Type-Options']).toEqual(['nosniff']);

    // It is terminal and unmatched: published at runtime it would land at index
    // 0 and answer for the whole platform. It belongs in docker/hosting/edge.json.
    expect(JSON.stringify(route)).not.toContain(SLUG);
  });
});

// ---- EdgeRouter ------------------------------------------------------------

describe('EdgeRouter — the order that never shows a customer the wrong page', () => {
  const routerFor = (admin: FakeEdgeAdmin) => new EdgeRouter({ admin, baseDomain: BASE });

  it('publishes both tenant routes and reports the customer address', async () => {
    const admin = new FakeEdgeAdmin();
    const router = routerFor(admin);

    await router.publishTenant({ slug: SLUG });

    expect(admin.calls).toEqual([
      `post ${tenantPanelRouteId(SLUG)}`,
      `post ${tenantRouteId(SLUG)}`,
    ]);
    expect(router.tenantUrl(SLUG)).toBe(`https://${SLUG}.${BASE}`);
  });

  it('AC-cloud-15: the block page goes up before the live routes come down', async () => {
    const admin = new FakeEdgeAdmin();
    const router = routerFor(admin);
    await router.publishTenant({ slug: SLUG });
    admin.calls.length = 0;

    await router.blockTenant({ slug: SLUG, customHosts: ['loja.cliente.com'] });

    // Caddy inserts at index 0, so the block route is in front from the moment
    // it lands: there is no window where a request falls through to the
    // fallback and the customer is told their Play does not exist.
    expect(admin.calls).toEqual([
      `post ${blockedRouteId(SLUG)}`,
      `delete ${tenantPanelRouteId(SLUG)}`,
      `delete ${tenantRouteId(SLUG)}`,
    ]);
    expect(hostsOf(admin.routes.get(blockedRouteId(SLUG))!)).toContain('loja.cliente.com');
  });

  it('AC-cloud-15: resuming restores the live routes before the block page goes', async () => {
    const admin = new FakeEdgeAdmin();
    const router = routerFor(admin);
    await router.blockTenant({ slug: SLUG });
    admin.calls.length = 0;

    await router.unblockTenant({ slug: SLUG });

    expect(admin.calls).toEqual([
      `post ${tenantPanelRouteId(SLUG)}`,
      `post ${tenantRouteId(SLUG)}`,
      `delete ${blockedRouteId(SLUG)}`,
    ]);
  });

  it('AC-cloud-15: removing leaves the edge with no memory of the slug', async () => {
    const admin = new FakeEdgeAdmin();
    const router = routerFor(admin);
    await router.publishTenant({ slug: SLUG });
    await router.blockTenant({ slug: SLUG });

    await router.removeTenant(SLUG);

    expect(admin.routes.size).toBe(0);
  });
});

// ---- On-demand TLS ---------------------------------------------------------

describe('isHostAllowed — a certificate follows a registration (RULE-cloud-13)', () => {
  const directory = directoryOf([
    {
      slug: SLUG,
      hosts: [
        { hostname: `${SLUG}.${BASE}`, kind: 'subdomain' },
        { hostname: 'loja.cliente.com', kind: 'custom' },
      ],
    },
    { slug: 'outro', hosts: [{ hostname: `outro.${BASE}`, kind: 'subdomain' }] },
  ]);

  const ask = (hostname: string) => isHostAllowed(directory, hostname, BASE);

  it('AC-cloud-11: says yes to the tenant subdomain and to a connected domain', async () => {
    expect(await ask(`${SLUG}.${BASE}`)).toBe(true);
    expect(await ask('loja.cliente.com')).toBe(true);
    // Case and the root label are not a different hostname.
    expect(await ask('Loja.Cliente.COM.')).toBe(true);
  });

  it("AC-cloud-11: says yes inside a tenant's own subdomain space, with no wait", async () => {
    // A FREE app installed a minute ago answers on `<app>.<slug>.<base>` before
    // any reconciliation pass has registered it. The namespace is the tenant's
    // by construction, so the certificate does not have to wait for the probe.
    expect(await ask(`flow-deck.${SLUG}.${BASE}`)).toBe(true);
    expect(await ask(`play.${SLUG}.${BASE}`)).toBe(true);
  });

  it('BR-cloud-12: says no to everything nobody registered', async () => {
    expect(await ask('exemplo.com')).toBe(false);
    // A slug that does not exist under the operator's base domain.
    expect(await ask(`ninguem.${BASE}`)).toBe(false);
    // The operator's own base domain is not a tenant.
    expect(await ask(BASE)).toBe(false);
  });

  it('RULE-cloud-13: says no to hostnames that only look like a tenant', async () => {
    // Suffix that is not a label boundary.
    expect(await ask(`evil${SLUG}.${BASE}`)).toBe(false);
    // The base domain as a prefix of somebody else's domain.
    expect(await ask(`${SLUG}.${BASE}.attacker.example`)).toBe(false);
    // A wildcard is not a hostname anybody can ask a certificate for.
    expect(await ask(`*.${BASE}`)).toBe(false);
    expect(await ask(`*.${SLUG}.${BASE}`)).toBe(false);
    expect(await ask('')).toBe(false);
  });

  it('strips a port before deciding, instead of failing open or failing loud', async () => {
    expect(await ask(`${SLUG}.${BASE}:443`)).toBe(true);
    expect(await ask(`ninguem.${BASE}:443`)).toBe(false);
  });

  it('tenantSlugForHost reads the label immediately before the base domain', () => {
    expect(tenantSlugForHost(`app.${SLUG}.${BASE}`, BASE)).toBe(SLUG);
    expect(tenantSlugForHost(`${SLUG}.${BASE}`, BASE)).toBe(SLUG);
    expect(tenantSlugForHost('loja.cliente.com', BASE)).toBeNull();
    expect(tenantSlugForHost(BASE, BASE)).toBeNull();
  });
});

// ---- Public AI gateway (gateway-ia-central Phase 3) ------------------------------

describe('o gateway de IA público na borda (AC-gic-02, RULE-gic-19)', () => {
  const AI_HOST = 'ia.aioson.com';

  it('AC-gic-02: só os caminhos de app vão para o hosting-ai; o resto do host é 404 sem proxy', () => {
    const route = buildPublicAiRoute({ hostname: 'IA.aioson.com.' });
    expect(route['@id']).toBe(PUBLIC_AI_ROUTE_ID);
    expect(hostsOf(route)).toEqual([AI_HOST]);

    const subroute = handlerNamed(route, 'subroute') as {
      routes: Array<{ match?: Array<{ path?: string[] }>; handle: Array<{ handler: string; status_code?: number; upstreams?: { dial: string }[] }> }>;
    };
    const [allowed, fallback] = subroute.routes;
    expect(allowed!.match![0]!.path).toEqual([...PUBLIC_AI_PATHS]);
    expect(allowed!.handle[0]!.upstreams).toEqual([{ dial: `${HOSTING_AI_PUBLIC_HOST}:${HOSTING_AI_PUBLIC_PORT}` }]);
    expect(fallback!.match).toBeUndefined();
    expect(fallback!.handle).toEqual([{ handler: 'static_response', status_code: 404 }]);

    // Nada de admin, de emissão por pts1 ou de tenant na lista — nem por prefixo.
    for (const path of PUBLIC_AI_PATHS) {
      expect(path.startsWith('/admin')).toBe(false);
      expect(path).not.toBe('/ai/credentials');
      expect(path.includes('*')).toBe(false);
    }
    // E o hosting-api nunca é o destino.
    expect(JSON.stringify(route)).not.toContain('hosting-api');
  });

  it('AC-gic-02: HTTP simples no host do gateway é 403 sem corpo e sem proxy', () => {
    const deny = buildPublicAiHttpDenyRoute(AI_HOST);
    expect(deny['@id']).toBe(PUBLIC_AI_HTTP_DENY_ROUTE_ID);
    expect(deny.match).toEqual([{ host: [AI_HOST], protocol: 'http' }]);
    expect(deny.handle).toEqual([{ handler: 'static_response', status_code: 403 }]);
    expect(deny.terminal).toBe(true);
  });

  it('a recusa de HTTP sobe depois da rota — e fica, portanto, à frente dela', async () => {
    const admin = new FakeEdgeAdmin();
    const router = new EdgeRouter({ admin, baseDomain: BASE });

    expect(await router.ensurePublicAi(AI_HOST)).toBe(true);
    const posts = admin.calls.filter((call) => call.startsWith('post'));
    expect(posts).toEqual([`post ${PUBLIC_AI_ROUTE_ID}`, `post ${PUBLIC_AI_HTTP_DENY_ROUTE_ID}`]);
  });

  it('idempotente: com as duas rotas no lugar, não publica de novo; hostname trocado republica', async () => {
    const admin = new FakeEdgeAdmin();
    const router = new EdgeRouter({ admin, baseDomain: BASE });
    await router.ensurePublicAi(AI_HOST);
    admin.calls.length = 0;

    expect(await router.ensurePublicAi(AI_HOST)).toBe(false);
    expect(admin.calls).toEqual([]);

    expect(await router.ensurePublicAi('ia2.aioson.com')).toBe(true);
    expect(hostsOf(admin.routes.get(PUBLIC_AI_ROUTE_ID)!)).toEqual(['ia2.aioson.com']);

    await router.removePublicAi();
    expect(admin.routes.size).toBe(0);
  });

  it('ask: 200 para o hostname do gateway configurado; ai.<base> sem configuração é 404', async () => {
    const directory = directoryOf([{ slug: SLUG, hosts: [{ hostname: `${SLUG}.${BASE}`, kind: 'subdomain' }] }]);
    expect(await isHostAllowed(directory, AI_HOST, BASE, { publicAiHostname: AI_HOST })).toBe(true);
    expect(await isHostAllowed(directory, 'IA.aioson.com:443', BASE, { publicAiHostname: AI_HOST })).toBe(true);
    // Sem hostname configurado, `ai.<base>` não é de ninguém — `ai` é slug reservado.
    expect(await isHostAllowed(directory, `ai.${BASE}`, BASE)).toBe(false);
    expect(await isHostAllowed(directory, `ai.${BASE}`, BASE, { publicAiHostname: null })).toBe(false);
  });
});

// ---- Pages -----------------------------------------------------------------

describe('the pages the edge answers on its own (AC-cloud-11, AC-cloud-15)', () => {
  // The Aioson skin, both editions. A page that carries only one of these is a
  // page that reads as broken in half of the customers' browsers.
  const TINTA_BACKGROUND = '#0B0A08';
  const PORCELANA_BACKGROUND = '#F1EDE3';

  it('BR-cloud-12: "Play não encontrado" reveals no other tenant', () => {
    const html = renderNotFoundPage();

    expect(html).toContain('Play não encontrado');
    expect(html).not.toContain(SLUG);
    expect(html).not.toContain(BASE);
    // No count, no suggestion, no "this address was removed".
    expect(html.toLowerCase()).not.toContain('remov');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
  });

  it('AC-cloud-15: the block page renders the reason the operator typed', () => {
    const html = renderSuspendedPage({ reason: 'Pagamento em atraso desde 01/09' });

    expect(html).toContain('Este Play está suspenso');
    expect(html).toContain('Pagamento em atraso desde 01/09');
    expect(html).toContain('Nenhum dado foi apagado');
  });

  it('AC-cloud-15: a suspension with no reason still renders a complete page', () => {
    const html = renderSuspendedPage({ reason: '   ' });

    expect(html).toContain('Este Play está suspenso');
    expect(html).not.toContain('class="nota"');
  });

  it('escapes the reason — it travels from a terminal to a browser', () => {
    const html = renderSuspendedPage({
      reason: '<script>alert("x")</script> & \'quotes\'',
    });

    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&amp;');
    expect(html).toContain('&quot;');
    expect(html).toContain('&#39;');
  });

  it('AC-cloud-15: both pages ship both themes of the panel', () => {
    for (const html of [renderNotFoundPage(), renderSuspendedPage({ reason: 'manutenção' })]) {
      expect(html).toContain('@media (prefers-color-scheme: light)');
      expect(html).toContain(TINTA_BACKGROUND);
      expect(html).toContain(PORCELANA_BACKGROUND);
      // One document, no requests: the edge answers these while the customer's
      // instance — and every asset route it would serve — is unreachable.
      expect(html).not.toMatch(/<(script|link|img)\b/);
    }
  });
});
