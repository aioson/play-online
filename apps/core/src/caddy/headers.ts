import type { CaddyRouteHandler } from './types.js';

export interface SecurityHeadersOptions {
  /** Opt out of HSTS only — the other three headers remain applied. */
  disableHsts?: boolean;
  /** HSTS max-age in seconds. Default 31_536_000 (1 year, AC-CP-06). */
  hstsMaxAgeSeconds?: number;
  /** Append `includeSubDomains` to HSTS. Default true (AC-CP-06). */
  hstsIncludeSubDomains?: boolean;
}

// Caddy `headers` handler with the security defaults required by AC-CP-06
// (HSTS) + AC-CP-07 (X-Frame-Options, X-Content-Type-Options, Referrer-Policy).
//
// Per spec invariant, `disableHsts=true` opts out of HSTS only — the other
// three headers are non-overridable.
export function buildSecurityHeaders(
  opts: SecurityHeadersOptions = {},
): CaddyRouteHandler {
  const set: Record<string, string[]> = {
    'X-Frame-Options': ['SAMEORIGIN'],
    'X-Content-Type-Options': ['nosniff'],
    'Referrer-Policy': ['strict-origin-when-cross-origin'],
  };
  if (!opts.disableHsts) {
    const maxAge = opts.hstsMaxAgeSeconds ?? 31_536_000;
    const includeSubDomains = opts.hstsIncludeSubDomains !== false;
    const parts = [`max-age=${maxAge}`];
    if (includeSubDomains) parts.push('includeSubDomains');
    set['Strict-Transport-Security'] = [parts.join('; ')];
  }
  return {
    handler: 'headers',
    response: { set },
  };
}
