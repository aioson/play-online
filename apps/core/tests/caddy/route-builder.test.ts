import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildReverseProxyRoute,
  buildRouteId,
} from '../../src/caddy/route-builder.js';

const expectedDigest = (hostname: string) =>
  createHash('sha256').update(hostname.toLowerCase()).digest('hex').slice(0, 12);

describe('buildRouteId', () => {
  it('builds play-online-<slug>-<sha256(hostname)[0..11]>', () => {
    const id = buildRouteId('demo', 'demo.example.com');
    expect(id).toBe(`play-online-demo-${expectedDigest('demo.example.com')}`);
  });

  it('is case-insensitive on hostname', () => {
    expect(buildRouteId('demo', 'Demo.Example.com')).toBe(
      buildRouteId('demo', 'demo.example.com'),
    );
  });

  it('is deterministic across calls (same input → same id)', () => {
    expect(buildRouteId('app', 'a.example.com')).toBe(
      buildRouteId('app', 'a.example.com'),
    );
  });

  it('produces distinct ids for different hostnames of the same slug', () => {
    expect(buildRouteId('app', 'a.example.com')).not.toBe(
      buildRouteId('app', 'b.example.com'),
    );
  });

  it('produces distinct ids for the same hostname under different slugs', () => {
    expect(buildRouteId('alpha', 'shared.example.com')).not.toBe(
      buildRouteId('beta', 'shared.example.com'),
    );
  });
});

describe('buildReverseProxyRoute', () => {
  it('builds the canonical https route (snapshot)', () => {
    const route = buildReverseProxyRoute({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
    });
    expect(route).toMatchInlineSnapshot(`
      {
        "@id": "play-online-demo-${expectedDigest('demo.example.com')}",
        "handle": [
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
          },
          {
            "handler": "reverse_proxy",
            "upstreams": [
              {
                "dial": "127.0.0.1:3300",
              },
            ],
          },
        ],
        "match": [
          {
            "host": [
              "demo.example.com",
            ],
          },
        ],
        "terminal": true,
      }
    `);
  });

  it('drops Strict-Transport-Security when disableHsts=true', () => {
    const route = buildReverseProxyRoute({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
      disableHsts: true,
    });
    const headers = route.handle[0] as { response: { set: Record<string, unknown> } };
    expect(headers.response.set).not.toHaveProperty('Strict-Transport-Security');
    // Other headers stay applied (XFO + XCTO + Referrer-Policy).
    expect(headers.response.set).toMatchObject({
      'X-Frame-Options': ['SAMEORIGIN'],
      'X-Content-Type-Options': ['nosniff'],
      'Referrer-Policy': ['strict-origin-when-cross-origin'],
    });
  });

  it('lowercases the hostname in match.host', () => {
    const route = buildReverseProxyRoute({
      slug: 'demo',
      hostname: 'Demo.Example.com',
      port: 3300,
    });
    expect(route.match?.[0]?.host).toEqual(['demo.example.com']);
  });

  it('rejects out-of-range ports', () => {
    expect(() =>
      buildReverseProxyRoute({ slug: 'demo', hostname: 'demo.example.com', port: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      buildReverseProxyRoute({
        slug: 'demo',
        hostname: 'demo.example.com',
        port: 70_000,
      }),
    ).toThrow(RangeError);
    expect(() =>
      buildReverseProxyRoute({
        slug: 'demo',
        hostname: 'demo.example.com',
        port: 3300.5,
      }),
    ).toThrow(RangeError);
  });

  it('upstream dial uses 127.0.0.1 (apps listen on loopback)', () => {
    const route = buildReverseProxyRoute({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 4200,
    });
    const proxy = route.handle[1] as { upstreams: Array<{ dial: string }> };
    expect(proxy.upstreams).toEqual([{ dial: '127.0.0.1:4200' }]);
  });

  it('terminal: true so Caddy stops after this route matches', () => {
    const route = buildReverseProxyRoute({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
    });
    expect(route.terminal).toBe(true);
  });

  it('emits a stable @id (matches buildRouteId(slug, hostname))', () => {
    const route = buildReverseProxyRoute({
      slug: 'demo',
      hostname: 'demo.example.com',
      port: 3300,
    });
    expect(route['@id']).toBe(buildRouteId('demo', 'demo.example.com'));
  });
});
