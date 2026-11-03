// AIOSON Play Online — what the edge knows about a tenant.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-11, AC-cloud-15).
//
// The edge is one Caddy in front of every hosted instance, and it holds exactly
// three kinds of route:
//
//   1. `hosting-tenant-<slug>`        — the tenant's own traffic, by host.
//   2. `hosting-blocked-<slug>`       — the same hosts while the tenant is
//                                       suspended, answered by the hosting API.
//   3. `hosting-not-found`            — the terminal fallback for every host
//                                       nobody registered (BR-cloud-12).
//
// Nothing here talks to Docker and nothing here writes to the directory: this
// module turns "which tenant owns which hostname" into Caddy JSON, and
// `EdgeRouter` publishes it. That separation is what lets the provisioner, the
// reconciler and the tests share one definition of a tenant's routes instead of
// each assembling their own.
//
// Two invariants worth stating before the code:
//
//   - **Routes go in at the front.** `CaddyAdminClient.postRoute` does
//     `PUT .../routes/0`, which inserts and shifts. The fallback is terminal and
//     matches everything, so every route published at runtime has to land ahead
//     of it — which is exactly what index 0 guarantees. `buildNotFoundRoute` is
//     exported for the *static* edge configuration (`docker/hosting/edge.json`)
//     and must never be handed to `postRoute`, or it would jump to the front and
//     answer "Play não encontrado" for the whole platform.
//
//   - **A certificate follows a registration, never a request** (RULE-cloud-13).
//     `isHostAllowed` is the entire answer of Caddy's on-demand TLS `ask`, and
//     it says yes only for a hostname some tenant registered or a host inside a
//     tenant's own subdomain namespace. An unknown host gets no certificate and
//     no hint that any other tenant exists.

import { caddy } from '@aioson-play-online/core';

import {
  normalizeHostname,
  type TenantDirectoryLike,
  type TenantHostRecord,
} from '../tenant-directory.js';

type CaddyRoute = caddy.CaddyRoute;

/**
 * Container name of a tenant instance, and the name the edge dials.
 *
 * It lives here, in the routing module, because it *is* the contract between
 * the provisioner and the edge: the provisioner creates the container under
 * this name (plus the suffixes it derives for the database, the volumes and the
 * tenant network) and the edge reaches it by the same name on the shared Docker
 * network. One definition, so the two can never drift apart.
 */
export function tenantContainerName(slug: string): string {
  return `aioson-tenant-${slug}`;
}

/** The port a tenant instance's own Caddy listens on inside the network. */
export const TENANT_HTTP_PORT = 80;

/** Service name and port of the hosting API on the edge's network. */
export const HOSTING_API_HOST = 'hosting-api';
export const HOSTING_API_PORT = 5191;

/** `@id` of the route carrying a tenant's app and wildcard traffic. */
export function tenantRouteId(slug: string): string {
  return `hosting-tenant-${slug}`;
}

/**
 * `@id` of the route carrying a tenant's panel host — the address a customer
 * types (`<slug>.<base>`). Kept separate from the app/wildcard route so the
 * two can be published and blocked independently; see `buildTenantRoutes`.
 */
export function tenantPanelRouteId(slug: string): string {
  return `hosting-tenant-${slug}-panel`;
}

/** `@id` of the route that answers the block page while a tenant is suspended. */
export function blockedRouteId(slug: string): string {
  return `hosting-blocked-${slug}`;
}

/** `@id` of the terminal fallback. One per edge, not per tenant. */
export const NOT_FOUND_ROUTE_ID = 'hosting-not-found';

/**
 * gateway-ia-central Phase 3 (RULE-gic-19) — the public AI gateway: its own
 * process (`hosting-ai`) on the edge's network, with no Docker socket and no
 * operator secret. Two routes, one per edge:
 *
 *   4. `hosting-public-ai`           — the app routes of the gateway, by host
 *                                      and by an explicit path allowlist.
 *   5. `hosting-public-ai-http-deny` — the same host over plain HTTP: 403, no
 *                                      body, no proxy. A credential must never
 *                                      cross the internet in clear text.
 */
export const HOSTING_AI_PUBLIC_HOST = 'hosting-ai';
export const HOSTING_AI_PUBLIC_PORT = 5192;
export const PUBLIC_AI_ROUTE_ID = 'hosting-public-ai';
export const PUBLIC_AI_HTTP_DENY_ROUTE_ID = 'hosting-public-ai-http-deny';

/**
 * Everything the internet may reach on the gateway (AC-gic-02). Exact paths,
 * not prefixes: `/ai/credentials` (the `pts1` issuance), `/admin/*` and the
 * tenant lifecycle live on `hosting-api`, and a prefix would be one typo away
 * from publishing them.
 */
export const PUBLIC_AI_PATHS = [
  '/ai/gateway',
  '/ai/usage/balance',
  '/ai/usage/reserve',
  '/ai/usage/settle',
  '/ai/usage/release',
  '/ai/credentials/claim',
  '/ai/credentials/revoke',
] as const;

// ---- Hostnames -------------------------------------------------------------

/** `<slug>.<base>` — the address the customer is given (AC-cloud-10). */
export function tenantSubdomainHost(slug: string, baseDomain: string): string {
  return `${slug}.${baseDomain}`;
}

/** `*.<slug>.<base>` — every app the customer installs (AC-cloud-10). */
export function tenantWildcardHost(slug: string, baseDomain: string): string {
  return `*.${tenantSubdomainHost(slug, baseDomain)}`;
}

/**
 * `play.<slug>.<base>` — where the *instance* publishes its panel.
 *
 * A hosted instance is configured with `PLAY_DOMAIN=<slug>.<base>`, and the
 * release image publishes the panel at `play.<PLAY_DOMAIN>`, the portal at the
 * apex and a catch-all at `*.<PLAY_DOMAIN>` — the same layout a self-hosted VPS
 * gets, unchanged (RULE-cloud-11). AC-cloud-10 asks for the panel at the plain
 * `<slug>.<base>` the customer was given, so the edge sends that one host
 * upstream with the panel's `Host`. See `buildTenantRoutes`.
 */
export function tenantPanelHost(slug: string, baseDomain: string): string {
  return `play.${tenantSubdomainHost(slug, baseDomain)}`;
}

/** The hosts an operator's base domain hands a tenant at creation time. */
export function tenantSubdomainHosts(slug: string, baseDomain: string): TenantHostRecord[] {
  return [{ hostname: tenantSubdomainHost(slug, baseDomain), kind: 'subdomain' }];
}

// ---- Routes ----------------------------------------------------------------

export interface TenantRoutesInput {
  slug: string;
  baseDomain: string;
  /** Hostnames the customer pointed here themselves, by CNAME (AC-cloud-11). */
  customHosts?: string[];
  /** Overridable for tests and for a non-default container naming scheme. */
  upstreamHost?: string;
}

/**
 * The two routes one tenant answers on.
 *
 * Both dial the same container and both pass the `Host` through untouched.
 * The apex route (`<slug>.<base>`) is the address the customer was given, and
 * the instance serves its panel there itself: behind an edge
 * (`PLAY_EDGE_TARGET`) the release image publishes the panel at the apex as
 * well as at `play.<PLAY_DOMAIN>` (`docker/release/entrypoint.sh`), so the
 * customer finds the panel at that address (AC-cloud-10).
 *
 * The edge must not rewrite `Host` for the panel: Next.js refuses a Server
 * Action whose `Origin` does not match the forwarded host, and the session
 * cookie is pinned to the exact host the browser used — a rewritten `Host`
 * broke the login of every hosted tenant in the phase smoke.
 *
 * The customer's apps under `*.<slug>.<base>` and any domain they CNAME'd here
 * travel with their own `Host` too, because that host is exactly what the
 * instance's Caddy matches its app routes on.
 */
export function buildTenantRoutes(input: TenantRoutesInput): CaddyRoute[] {
  const slug = input.slug;
  const baseDomain = normalizeHostname(input.baseDomain);
  const upstreamHost = input.upstreamHost ?? tenantContainerName(slug);
  const custom = normalizeHostList(input.customHosts ?? []);

  return [
    proxyRoute({
      routeId: tenantPanelRouteId(slug),
      slug,
      hostnames: [tenantSubdomainHost(slug, baseDomain)],
      upstreamHost,
    }),
    proxyRoute({
      routeId: tenantRouteId(slug),
      slug,
      hostnames: [tenantWildcardHost(slug, baseDomain), ...custom],
      upstreamHost,
    }),
  ];
}

/** Every hostname the edge matches for a tenant, in the order it publishes them. */
export function tenantRouteHosts(input: TenantRoutesInput): string[] {
  const baseDomain = normalizeHostname(input.baseDomain);
  return [
    tenantSubdomainHost(input.slug, baseDomain),
    tenantWildcardHost(input.slug, baseDomain),
    ...normalizeHostList(input.customHosts ?? []),
  ];
}

export interface BlockedRouteInput {
  slug: string;
  /** The tenant's hostnames — the same set its live routes matched. */
  hostnames: string[];
  apiHost?: string;
  apiPort?: number;
}

/**
 * While a tenant is suspended its hosts answer the block page instead of the
 * panel (AC-cloud-15). The page is rendered by the hosting API, so the route is
 * a rewrite to `/blocked/<slug>` plus a proxy — the operator's reason lives in
 * the directory, and only the API can read it.
 *
 * Published *before* the tenant's own routes come down and before the container
 * stops, so a customer never sees a 502 or a "Play não encontrado" in between.
 */
export function buildBlockedRoute(input: BlockedRouteInput): CaddyRoute {
  const hostnames = normalizeHostList(input.hostnames);
  return {
    '@id': blockedRouteId(input.slug),
    match: [{ host: hostnames }],
    handle: [
      caddy.buildSecurityHeaders(),
      { handler: 'rewrite', uri: `/blocked/${encodeURIComponent(input.slug)}` },
      apiProxyHandler(input.apiHost, input.apiPort),
    ],
    terminal: true,
  };
}

export interface NotFoundRouteInput {
  apiHost?: string;
  apiPort?: number;
}

/**
 * The last route of the edge: every host that reached no tenant (BR-cloud-12).
 *
 * No `match`, so it catches everything, and `terminal` so nothing runs after it.
 * It belongs in the *static* configuration (`docker/hosting/edge.json`) at the
 * end of the route list — never published through `EdgeRouter`, which inserts at
 * index 0 and would put this in front of every tenant.
 */
export function buildNotFoundRoute(input: NotFoundRouteInput = {}): CaddyRoute {
  return {
    '@id': NOT_FOUND_ROUTE_ID,
    handle: [
      // No HSTS here, and only here. This route answers for hostnames that
      // belong to nobody the operator knows, and an HSTS header with
      // `includeSubDomains` would pin a domain the operator does not own — and
      // all of its subdomains — to HTTPS in every browser that saw the page.
      // The other three headers stay: they protect the visitor, not the domain.
      caddy.buildSecurityHeaders({ disableHsts: true }),
      { handler: 'rewrite', uri: '/not-found' },
      apiProxyHandler(input.apiHost, input.apiPort),
    ],
    terminal: true,
  };
}

export interface PublicAiRouteInput {
  hostname: string;
  upstreamHost?: string;
  upstreamPort?: number;
}

/**
 * The gateway's app routes. The host matcher takes the gateway's hostname; a
 * subroute sends the allowlisted paths to `hosting-ai` and answers everything
 * else on that host with a bare 404 — never the tenant fallback page, and never
 * `hosting-api`.
 */
export function buildPublicAiRoute(input: PublicAiRouteInput): CaddyRoute {
  const upstream = `${input.upstreamHost ?? HOSTING_AI_PUBLIC_HOST}:${input.upstreamPort ?? HOSTING_AI_PUBLIC_PORT}`;
  return {
    '@id': PUBLIC_AI_ROUTE_ID,
    match: [{ host: [normalizeHostname(input.hostname)] }],
    handle: [
      caddy.buildSecurityHeaders(),
      {
        handler: 'subroute',
        routes: [
          {
            match: [{ path: [...PUBLIC_AI_PATHS] }],
            handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: upstream }] }],
            terminal: true,
          },
          { handle: [{ handler: 'static_response', status_code: 404 }], terminal: true },
        ],
      },
    ],
    terminal: true,
  };
}

/**
 * Plain HTTP to the gateway's host: 403 with no body and no proxy. The edge
 * listens on `:80` without redirecting (`docker/hosting/edge.json`), so without
 * this a client that typed `http://` would send its credential in clear text
 * and get an answer. Published after `buildPublicAiRoute`, so it lands ahead.
 */
export function buildPublicAiHttpDenyRoute(hostname: string): CaddyRoute {
  return {
    '@id': PUBLIC_AI_HTTP_DENY_ROUTE_ID,
    match: [{ host: [normalizeHostname(hostname)], protocol: 'http' }],
    handle: [{ handler: 'static_response', status_code: 403 }],
    terminal: true,
  };
}

// ---- On-demand TLS ---------------------------------------------------------

/**
 * The whole answer of Caddy's on-demand TLS `ask` (RULE-cloud-13).
 *
 * A certificate is issued for a hostname only when:
 *
 *   - some tenant registered it — a subdomain the operator's base domain gave
 *     them, or a domain of their own the reconciler read back from the
 *     instance's health probe; or
 *   - it sits inside a tenant's own subdomain namespace (`*.<slug>.<base>`),
 *     which the tenant holds by construction. Without this the customer would
 *     install an app and find their brand-new `app.<slug>.<base>` without a
 *     certificate until the next reconciliation pass.
 *
 * Anything else is a no, including the operator's own base domain: the edge is
 * not the operator's website, and an attacker pointing a domain at it must not
 * be able to make it request a certificate on their behalf.
 *
 * A directory that cannot be read answers no. Refusing to issue while the
 * directory is down is the safe failure: existing certificates keep serving
 * (RULE-cloud-07) and only a brand-new hostname waits.
 *
 * gateway-ia-central: the operator's own AI gateway hostname
 * (`HOSTING_AI_PUBLIC_HOSTNAME`) is the one registration that is not a tenant's.
 */
export async function isHostAllowed(
  directory: TenantDirectoryLike,
  hostname: string,
  baseDomain: string,
  options: { publicAiHostname?: string | null } = {},
): Promise<boolean> {
  const host = normalizeAskHost(hostname);
  if (!host) return false;
  if (options.publicAiHostname && host === normalizeHostname(options.publicAiHostname)) return true;

  const registered = await directory.findByHostname(host);
  if (registered) return true;

  const slug = tenantSlugForHost(host, baseDomain);
  if (!slug) return false;

  return (await directory.findBySlug(slug)) !== null;
}

/**
 * The slug that owns `host` when it sits under the operator's base domain, or
 * null. `app.cliente.play.aioson.com` and `cliente.play.aioson.com` both belong
 * to `cliente`: the slug is the label immediately before the base domain.
 */
export function tenantSlugForHost(hostname: string, baseDomain: string): string | null {
  const host = normalizeAskHost(hostname);
  const base = normalizeHostname(baseDomain);
  if (!host || !base) return null;

  const suffix = `.${base}`;
  if (!host.endsWith(suffix)) return null;

  const labels = host.slice(0, -suffix.length).split('.');
  const slug = labels[labels.length - 1] ?? '';
  return SLUG_PATTERN.test(slug) ? slug : null;
}

/** A DNS label: what a slug has to be to become `<slug>.<base>`. */
const SLUG_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

// ---- Publishing ------------------------------------------------------------

/**
 * The slice of `CaddyAdminClient` the edge needs. Declared narrowly so the
 * provisioner, the reconciler and their tests share one small fake;
 * `HttpCaddyAdminClient` satisfies it structurally.
 */
export interface EdgeAdminLike {
  postRoute(route: CaddyRoute, opts?: { server?: string }): Promise<{ routeId: string }>;
  deleteRoute(routeId: string): Promise<void>;
  getRoute(routeId: string): Promise<CaddyRoute | null>;
}

export interface EdgeRouterOptions {
  admin: EdgeAdminLike;
  baseDomain: string;
  apiHost?: string;
  apiPort?: number;
  /** Caddy server name; matches `srv0` in `docker/hosting/edge.json`. */
  server?: string;
}

export interface PublishTenantInput {
  slug: string;
  /** Hostnames the customer pointed here by CNAME. */
  customHosts?: string[];
}

export interface BlockTenantInput {
  slug: string;
  customHosts?: string[];
}

/**
 * Every write the hosting mode makes to the edge, in the order that keeps a
 * customer from seeing a wrong page mid-transition.
 */
export class EdgeRouter {
  private readonly admin: EdgeAdminLike;
  private readonly baseDomain: string;
  private readonly apiHost: string;
  private readonly apiPort: number;
  private readonly server: string | undefined;

  constructor(options: EdgeRouterOptions) {
    this.admin = options.admin;
    this.baseDomain = normalizeHostname(options.baseDomain);
    this.apiHost = options.apiHost ?? HOSTING_API_HOST;
    this.apiPort = options.apiPort ?? HOSTING_API_PORT;
    this.server = options.server;
  }

  /** The address the customer is given. */
  tenantUrl(slug: string): string {
    return `https://${tenantSubdomainHost(slug, this.baseDomain)}`;
  }

  /** Publishes (or republishes, by `@id`) the tenant's live routes. */
  async publishTenant(input: PublishTenantInput): Promise<void> {
    const routes = buildTenantRoutes({
      slug: input.slug,
      baseDomain: this.baseDomain,
      ...(input.customHosts ? { customHosts: input.customHosts } : {}),
    });
    for (const route of routes) {
      await this.post(route);
    }
  }

  /**
   * Swaps the tenant's routes for the block page. The block route goes up first
   * and lands ahead of the live routes, so the switch is atomic from the
   * customer's side: the last request served by the panel is followed by the
   * first request served by the block page, with no gap in between.
   */
  async blockTenant(input: BlockTenantInput): Promise<void> {
    await this.post(
      buildBlockedRoute({
        slug: input.slug,
        hostnames: tenantRouteHosts({
          slug: input.slug,
          baseDomain: this.baseDomain,
          ...(input.customHosts ? { customHosts: input.customHosts } : {}),
        }),
        apiHost: this.apiHost,
        apiPort: this.apiPort,
      }),
    );
    await this.removeTenantRoutes(input.slug);
  }

  /** Inverse of `blockTenant`: live routes back in front, then the block page out. */
  async unblockTenant(input: PublishTenantInput): Promise<void> {
    await this.publishTenant(input);
    await this.admin.deleteRoute(blockedRouteId(input.slug));
  }

  /** Drops the tenant's live routes and leaves the block page (if any) alone. */
  async removeTenantRoutes(slug: string): Promise<void> {
    await this.admin.deleteRoute(tenantPanelRouteId(slug));
    await this.admin.deleteRoute(tenantRouteId(slug));
  }

  /**
   * Every route of this tenant, live and blocked. After this the edge has never
   * heard of the slug and its hosts fall to the terminal fallback (AC-cloud-15).
   */
  async removeTenant(slug: string): Promise<void> {
    await this.removeTenantRoutes(slug);
    await this.admin.deleteRoute(blockedRouteId(slug));
  }

  /**
   * gateway-ia-central (RULE-gic-19) — the public gateway's two routes, for
   * `hostname`. Idempotent on purpose: the reconciler calls this every pass and
   * `postRoute` inserts without replacing, so this only publishes what is
   * missing or still points at another hostname. The HTTP refusal goes up
   * second and therefore sits ahead of the proxy route. `true` when it
   * published.
   */
  async ensurePublicAi(hostname: string): Promise<boolean> {
    const host = normalizeHostname(hostname);
    const [route, deny] = await Promise.all([
      this.admin.getRoute(PUBLIC_AI_ROUTE_ID),
      this.admin.getRoute(PUBLIC_AI_HTTP_DENY_ROUTE_ID),
    ]);
    if (route && deny && routeMatchesHost(route, host) && routeMatchesHost(deny, host)) return false;

    await this.removePublicAi();
    await this.post(buildPublicAiRoute({ hostname: host }));
    await this.post(buildPublicAiHttpDenyRoute(host));
    return true;
  }

  /** Takes the gateway off the internet without touching any tenant. */
  async removePublicAi(): Promise<void> {
    await this.admin.deleteRoute(PUBLIC_AI_HTTP_DENY_ROUTE_ID);
    await this.admin.deleteRoute(PUBLIC_AI_ROUTE_ID);
  }

  private async post(route: CaddyRoute): Promise<void> {
    await this.admin.postRoute(route, this.server ? { server: this.server } : undefined);
  }
}

// ---- Internals -------------------------------------------------------------

interface ProxyRouteInput {
  routeId: string;
  slug: string;
  hostnames: string[];
  upstreamHost: string;
}

/**
 * A tenant route, built on the core's `buildDockerReverseProxyRoute` so the
 * handler chain — security headers first, reverse proxy second, `terminal` —
 * has exactly one definition in the repository and the edge inherits whatever
 * the product decides that chain should be.
 *
 * Two things are widened afterwards, and only these two: the `@id`, because the
 * hosting mode addresses a tenant's route by slug rather than by (slug,
 * hostname), and the host matcher, because one tenant answers on a wildcard plus
 * however many domains the customer pointed here.
 */
function proxyRoute(input: ProxyRouteInput): CaddyRoute {
  const [primary = ''] = input.hostnames;
  const base = caddy.buildDockerReverseProxyRoute({
    slug: input.slug,
    hostname: primary,
    targetHost: input.upstreamHost,
    targetPort: TENANT_HTTP_PORT,
  });

  return {
    ...base,
    '@id': input.routeId,
    match: [{ host: normalizeHostList(input.hostnames) }],
  };
}

/**
 * Makes the upstream see `host` instead of the one the customer typed. Applied
 * to the reverse-proxy handler found by name, never by index, so adding a
 * handler to the core's chain cannot silently move the override onto the wrong
 * one.
 */
function apiProxyHandler(apiHost = HOSTING_API_HOST, apiPort = HOSTING_API_PORT) {
  return {
    handler: 'reverse_proxy',
    upstreams: [{ dial: `${apiHost}:${apiPort}` }],
  };
}

function routeMatchesHost(route: CaddyRoute, host: string): boolean {
  return (route.match ?? []).some((match) => (match.host ?? []).includes(host));
}

/** Lowercases, drops the root label and de-duplicates, preserving order. */
function normalizeHostList(hostnames: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const hostname of hostnames) {
    const normalized = normalizeWildcardHostname(hostname);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out;
}

/** `normalizeHostname`, but a leading `*.` survives — Caddy matches on it. */
function normalizeWildcardHostname(hostname: string): string {
  const trimmed = hostname.trim();
  if (trimmed.startsWith('*.')) return `*.${normalizeHostname(trimmed.slice(2))}`;
  return normalizeHostname(trimmed);
}

/**
 * What Caddy hands `ask`. A port should never be there, but the parameter is
 * attacker-controlled in the sense that anyone can point a DNS name at the edge,
 * so it is stripped rather than trusted — and a wildcard is not a hostname
 * anybody can request a certificate for.
 */
function normalizeAskHost(hostname: string): string {
  const normalized = normalizeHostname(hostname).replace(/:\d+$/, '');
  return normalized.includes('*') ? '' : normalized;
}
