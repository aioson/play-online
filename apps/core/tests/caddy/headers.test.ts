import { describe, expect, it } from 'vitest';
import { buildSecurityHeaders } from '../../src/caddy/headers.js';

describe('buildSecurityHeaders', () => {
  it('returns the full default set (HSTS + XFO + XCTO + Referrer-Policy)', () => {
    expect(buildSecurityHeaders()).toMatchInlineSnapshot(`
      {
        "handler": "headers",
        "response": {
          "set": {
            "Referrer-Policy": [
              "strict-origin-when-cross-origin",
            ],
            "Strict-Transport-Security": [
              "max-age=31536000; includeSubDomains",
            ],
            "X-Content-Type-Options": [
              "nosniff",
            ],
            "X-Frame-Options": [
              "SAMEORIGIN",
            ],
          },
        },
      }
    `);
  });

  it('omits Strict-Transport-Security when disableHsts=true (other headers stay)', () => {
    const result = buildSecurityHeaders({ disableHsts: true });
    expect(result).toMatchInlineSnapshot(`
      {
        "handler": "headers",
        "response": {
          "set": {
            "Referrer-Policy": [
              "strict-origin-when-cross-origin",
            ],
            "X-Content-Type-Options": [
              "nosniff",
            ],
            "X-Frame-Options": [
              "SAMEORIGIN",
            ],
          },
        },
      }
    `);
    expect((result.response as { set: Record<string, unknown> }).set).not.toHaveProperty(
      'Strict-Transport-Security',
    );
  });

  it('honors custom HSTS max-age', () => {
    const result = buildSecurityHeaders({ hstsMaxAgeSeconds: 60 });
    const set = (result.response as { set: Record<string, string[]> }).set;
    expect(set['Strict-Transport-Security']).toEqual(['max-age=60; includeSubDomains']);
  });

  it('drops includeSubDomains when hstsIncludeSubDomains=false', () => {
    const result = buildSecurityHeaders({ hstsIncludeSubDomains: false });
    const set = (result.response as { set: Record<string, string[]> }).set;
    expect(set['Strict-Transport-Security']).toEqual(['max-age=31536000']);
  });

  it('handler field is the string "headers"', () => {
    expect(buildSecurityHeaders().handler).toBe('headers');
  });
});
