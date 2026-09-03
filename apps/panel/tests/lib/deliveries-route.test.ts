import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// project-deploy-channel (CAP-pdc-push-signal) — IF-002, the public route that
// receives the push signal: AC-pdc-03 (three deliveries accumulate in arrival
// order), AC-pdc-04 (a repeated delivery does not duplicate the pendency) and
// AC-pdc-02 (an invalid signature or a repository without the channel writes no
// row at all).
//
// The route is exercised as production runs it — the real `POST` handler with a
// real `NextRequest` — and the internal API is the seam, because the route must
// not touch the database (RULE-pdc-11 lives in the store, not here).

const SECRET = 'delivery-secret-for-tests';
const PANEL_ROOT = join(import.meta.dirname, '..', '..');

const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ procedure: string; input: unknown }>,
  results: [] as Array<{ ok: true; data: unknown } | { ok: false; status: number; errorMessage: string }>,
  fallback: { ok: true, data: { ok: true } } as
    | { ok: true; data: unknown }
    | { ok: false; status: number; errorMessage: string },
}));

vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: vi.fn(async (procedure: string, input: unknown) => {
    mocks.calls.push({ procedure, input });
    return mocks.results.shift() ?? mocks.fallback;
  }),
  queryCall: vi.fn(async () => mocks.fallback),
}));

const { POST } = await import('../../app/api/deliveries/route.js');

function sign(body: string, secret = SECRET): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

interface SignalOverrides {
  deliveryId?: string;
  commitHash?: string;
  commitMsg?: string;
  commitAuthor?: string;
  requiresMigrate?: boolean;
}

function signalBody(overrides: SignalOverrides = {}): string {
  return JSON.stringify({
    deliveryId: 'delivery-1',
    repoUrl: 'https://github.com/acme/site-cliente.git',
    branch: 'main',
    commitHash: 'a1b2c3d',
    commitMsg: 'feat: nova home',
    commitAuthor: 'Marina',
    requiresMigrate: false,
    artifactUrl: 'https://aioson.com/artifacts/delivery-1.tgz',
    artifactSha256: 'f'.repeat(64),
    ...overrides,
  });
}

function push(body: string, signature: string | null = null) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const value = signature === null ? sign(body) : signature;
  if (value) headers['x-aioson-signature-256'] = value;
  return POST(
    new NextRequest('https://cliente.exemplo.com/api/deliveries', {
      method: 'POST',
      headers,
      body,
    }),
  );
}

function recorded(deliveryId: string, extra: Record<string, unknown> = {}) {
  return {
    ok: true as const,
    data: {
      ok: true,
      slug: 'site-cliente',
      deliveryId,
      deduplicated: false,
      pendingCount: 1,
      ...extra,
    },
  };
}

describe('public delivery route (IF-002)', () => {
  beforeEach(() => {
    process.env.DELIVERY_WEBHOOK_SECRET = SECRET;
    mocks.calls = [];
    mocks.results = [];
    mocks.fallback = recorded('delivery-1');
    vi.clearAllMocks();
  });

  it('AC-pdc-03: three signed pushes without a publication in between all reach the store, in arrival order', async () => {
    mocks.results = [
      recorded('delivery-1', { pendingCount: 1 }),
      recorded('delivery-2', { pendingCount: 2 }),
      recorded('delivery-3', { pendingCount: 3 }),
    ];

    const responses = [];
    for (const id of ['delivery-1', 'delivery-2', 'delivery-3']) {
      responses.push(await push(signalBody({ deliveryId: id, commitHash: id.slice(-1).repeat(7) })));
    }

    expect(responses.map((r) => r.status)).toEqual([202, 202, 202]);
    // Nothing is replaced on the way in: each signal is forwarded whole, in the
    // order it arrived, and the accumulation is the store's (RULE-pdc-02).
    expect(mocks.calls.map((c) => c.procedure)).toEqual([
      'deploy.recordDelivery',
      'deploy.recordDelivery',
      'deploy.recordDelivery',
    ]);
    expect(mocks.calls.map((c) => (c.input as { deliveryId: string }).deliveryId)).toEqual([
      'delivery-1',
      'delivery-2',
      'delivery-3',
    ]);
    expect(await responses[2]!.json()).toMatchObject({ ok: true, pendingCount: 3 });
  });

  it('AC-pdc-04: a redelivery of the same deliveryId is reported as deduplicated by the store, not decided by the route', async () => {
    mocks.results = [
      recorded('delivery-1', { deduplicated: false, pendingCount: 1 }),
      recorded('delivery-1', { deduplicated: true, pendingCount: 1 }),
    ];

    const first = await push(signalBody({ deliveryId: 'delivery-1' }));
    const again = await push(signalBody({ deliveryId: 'delivery-1' }));

    expect(await first.json()).toMatchObject({ deduplicated: false, pendingCount: 1 });
    expect(await again.json()).toMatchObject({ deduplicated: true, pendingCount: 1 });
    // The route forwards both; the UNIQUE on (app_id, delivery_id) decides.
    expect(mocks.calls).toHaveLength(2);

    const source = readFileSync(join(PANEL_ROOT, 'app', 'api', 'deliveries', 'route.ts'), 'utf8');
    expect(source).not.toMatch(/lib\/db/);
    expect(source).not.toMatch(/prisma/i);
  });

  it('AC-pdc-02: an invalid signature is refused before any write', async () => {
    const response = await push(signalBody(), sign(signalBody(), 'wrong-secret'));

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ ok: false, error: 'invalid_signature' });
    expect(mocks.calls).toEqual([]);
  });

  it('AC-pdc-02: a push with no signature at all is refused before any write', async () => {
    const response = await push(signalBody(), '');

    expect(response.status).toBe(401);
    expect(mocks.calls).toEqual([]);
  });

  it('AC-pdc-02: a body tampered after signing is refused before any write', async () => {
    const signed = signalBody({ deliveryId: 'delivery-1' });
    const tampered = signalBody({ deliveryId: 'delivery-1', commitHash: 'deadbee' });

    const response = await push(tampered, sign(signed));

    expect(response.status).toBe(401);
    expect(mocks.calls).toEqual([]);
  });

  it('BR-pdc-10 / AC-pdc-02: a repository without the channel enabled is refused with its own cause', async () => {
    mocks.results = [
      {
        ok: true,
        data: {
          ok: false,
          reason: 'channel_not_enabled',
          errorMessage: "delivery channel is not enabled for app 'site-cliente'",
        },
      },
    ];

    const response = await push(signalBody());

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      ok: false,
      reason: 'channel_not_enabled',
    });
    // The refusal is the store's — the route asked and reported, it did not
    // create anything to be refused.
    expect(mocks.calls).toHaveLength(1);
  });

  it('AC-pdc-02: a push for a repository no app serves answers 404 without inventing an app', async () => {
    mocks.results = [
      {
        ok: true,
        data: {
          ok: false,
          reason: 'app_not_found',
          errorMessage: "no installed app serves 'https://github.com/acme/outro.git' on branch 'main'",
        },
      },
    ];

    const response = await push(signalBody());

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ ok: false, reason: 'app_not_found' });
  });

  it('without a configured secret the route is closed and nothing is forwarded', async () => {
    delete process.env.DELIVERY_WEBHOOK_SECRET;

    const response = await push(signalBody(), 'sha256=whatever');

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, error: 'delivery_channel_not_configured' });
    expect(mocks.calls).toEqual([]);
  });

  it('a signed payload missing a required field is refused as invalid, not forwarded half-formed', async () => {
    const body = JSON.stringify({
      deliveryId: 'delivery-1',
      repoUrl: 'https://github.com/acme/site-cliente.git',
      branch: 'main',
      commitHash: 'a1b2c3d',
      // commitAuthor is what the card shows next to each delivery (AC-pdc-05).
    });

    const response = await push(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, error: 'invalid_payload' });
    expect(mocks.calls).toEqual([]);
  });

  it('an internal API that is unreachable answers 502 instead of claiming the delivery was recorded', async () => {
    mocks.results = [{ ok: false, status: 0, errorMessage: 'internal API unreachable: ECONNREFUSED' }];

    const response = await push(signalBody());

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ ok: false, error: 'internal_api_unavailable' });
  });
});
