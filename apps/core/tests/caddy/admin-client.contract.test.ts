// Contract test for HttpCaddyAdminClient against a real Caddy instance.
//
// Skipped unless CADDY_LIVE=1. To run locally:
//   1. Install Caddy v2.7+: https://caddyserver.com/docs/install
//   2. Boot it with an empty config exposing only the admin API:
//        caddy run --config tests/caddy/contract-stub.json
//      (or any config with apps.http.servers.srv0 defined)
//   3. CADDY_LIVE=1 pnpm --filter @aioson-play-online/core test \
//        tests/caddy/admin-client.contract.test.ts
//
// CADDY_ADMIN_URL overrides the default http://127.0.0.1:2019.
//
// What this exercises (real, not mocked):
//   - HTTP round-trip against Caddy admin API
//   - postRoute → getRoute → deleteRoute lifecycle with @id semantics
//   - reloadConfig POST /load with minimal app skeleton
//   - listCertificates parses the live shape without crashing
//
// What we do NOT exercise here:
//   - Let's Encrypt cert issuance (lives in slice 24 e2e under CADDY_LIVE + E2E_CADDY)
//   - Concurrent bind races (slice 17 owns hostname-lock validation)

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpCaddyAdminClient } from '../../src/caddy/admin-client.js';
import type { CaddyRoute } from '../../src/caddy/types.js';

const ENABLED = process.env.CADDY_LIVE === '1';
const BASE_URL = process.env.CADDY_ADMIN_URL ?? 'http://127.0.0.1:2019';
const ROUTE_ID = `play-online-contract-${Date.now()}`;

describe.skipIf(!ENABLED)('Contract — HttpCaddyAdminClient ↔ real Caddy', () => {
  const client = new HttpCaddyAdminClient({ baseURL: BASE_URL, timeoutMs: 5_000 });

  beforeAll(async () => {
    // Boot a minimal config so apps.http.servers.srv0.routes exists.
    await client.reloadConfig({
      apps: {
        http: {
          servers: {
            srv0: {
              listen: [':0'], // ephemeral port — we don't actually serve traffic here
              routes: [],
            },
          },
        },
      },
    });
  });

  afterAll(async () => {
    // Best-effort cleanup — leave Caddy in a known empty state.
    try {
      await client.deleteRoute(ROUTE_ID);
    } catch {
      /* ignore */
    }
    try {
      await client.reloadConfig({ apps: { http: { servers: { srv0: { listen: [':0'], routes: [] } } } } });
    } catch {
      /* ignore */
    }
  });

  it('postRoute → getRoute → deleteRoute lifecycle', async () => {
    const route: CaddyRoute = {
      '@id': ROUTE_ID,
      match: [{ host: ['contract.test'] }],
      handle: [{ handler: 'static_response', status_code: 204 }],
      terminal: true,
    };

    const post = await client.postRoute(route);
    expect(post.routeId).toBe(ROUTE_ID);

    const fetched = await client.getRoute(ROUTE_ID);
    expect(fetched).not.toBeNull();
    expect(fetched?.['@id']).toBe(ROUTE_ID);
    expect(fetched?.match?.[0]?.host).toEqual(['contract.test']);

    await client.deleteRoute(ROUTE_ID);
    expect(await client.getRoute(ROUTE_ID)).toBeNull();
  });

  it('deleteRoute on missing id is idempotent (Caddy returns 404)', async () => {
    await expect(
      client.deleteRoute(`play-online-contract-missing-${Date.now()}`),
    ).resolves.toBeUndefined();
  });

  it('listCertificates returns an array (possibly empty) without throwing', async () => {
    const certs = await client.listCertificates();
    expect(Array.isArray(certs)).toBe(true);
  });
});
