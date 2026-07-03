import { createHash } from 'node:crypto';
import { buildSecurityHeaders, type SecurityHeadersOptions } from './headers.js';
import type { CaddyRoute } from './types.js';

export interface ReverseProxyRouteInput {
  slug: string;
  hostname: string;
  /** Upstream port — Caddy dials 127.0.0.1:<port>. */
  port: number;
  /**
   * External scheme requested by the operator. Recorded by callers in
   * `app_domains.scheme`; the route itself doesn't gate on it (Caddy's TLS
   * automation is configured per-server in slices 22/23).
   */
  scheme?: 'https' | 'http';
  /** Opt out of HSTS for this app. AC-CP-06. */
  disableHsts?: boolean;
}

export interface DockerReverseProxyRouteInput {
  slug: string;
  hostname: string;
  targetHost: string;
  targetPort: number;
  disableHsts?: boolean;
}

// Deterministic @id for a (slug, hostname) pair. Same pair → same id across
// runs; different hostnames for the same slug → different ids (a future
// multi-domain-per-app slice won't collide on the route registry).
//
// Format: play-online-<slug>-<sha256(lowercase(hostname))[0..11]>
// 12 hex chars (~48 bits) give negligible collision risk even past hundreds
// of domains per app by birthday bound.
export function buildRouteId(slug: string, hostname: string): string {
  const digest = createHash('sha256')
    .update(hostname.toLowerCase())
    .digest('hex')
    .slice(0, 12);
  return `play-online-${slug}-${digest}`;
}

// Build a Caddy route for the reverse-proxy use case:
//   match.host=[<hostname-lowercased>]
//   handle=[ security-headers, reverse_proxy → 127.0.0.1:<port> ]
//
// The upstream is always 127.0.0.1 because PM2-managed apps listen on
// loopback (port-allocator AC-RC-02). `terminal: true` stops Caddy from
// trying additional matched routes once this one fires.
export function buildReverseProxyRoute(input: ReverseProxyRouteInput): CaddyRoute {
  if (!Number.isInteger(input.port) || input.port <= 0 || input.port > 65_535) {
    throw new RangeError(`Invalid port: ${input.port}`);
  }
  const headerOpts: SecurityHeadersOptions = {};
  if (input.disableHsts !== undefined) headerOpts.disableHsts = input.disableHsts;

  return {
    '@id': buildRouteId(input.slug, input.hostname),
    match: [{ host: [input.hostname.toLowerCase()] }],
    handle: [
      buildSecurityHeaders(headerOpts),
      {
        handler: 'reverse_proxy',
        upstreams: [{ dial: `127.0.0.1:${input.port}` }],
      },
    ],
    terminal: true,
  };
}

export function buildDockerReverseProxyRoute(input: DockerReverseProxyRouteInput): CaddyRoute {
  if (!Number.isInteger(input.targetPort) || input.targetPort <= 0 || input.targetPort > 65_535) {
    throw new RangeError(`Invalid targetPort: ${input.targetPort}`);
  }
  const headerOpts: SecurityHeadersOptions = {};
  if (input.disableHsts !== undefined) headerOpts.disableHsts = input.disableHsts;

  return {
    '@id': buildRouteId(input.slug, input.hostname),
    match: [{ host: [input.hostname.toLowerCase()] }],
    handle: [
      buildSecurityHeaders(headerOpts),
      {
        handler: 'reverse_proxy',
        upstreams: [{ dial: `${input.targetHost}:${input.targetPort}` }],
      },
    ],
    terminal: true,
  };
}
