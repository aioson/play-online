import { describe, expect, it } from 'vitest';
import {
  HttpAiosonComClient,
  parseBearerPayload,
  type FetchLike,
  type BearerPayload,
} from '../../lib/aioson-com-client.js';

// Helper: build a JWT-shaped string with a base64url payload (no real
// signature — architect Phase 3 says we don't validate signatures).
function makeBearer(payload: BearerPayload): string {
  const header = Buffer.from('{"alg":"HS256","typ":"JWT"}', 'utf8').toString(
    'base64url',
  );
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${header}.${body}.signature-stub`;
}

const VALID_PAYLOAD: BearerPayload = {
  exp: 9_999_999_999,
  user_id: 'usr_owner',
  email: 'owner@example.com',
  iat: 1_000_000_000,
};

interface MockOptions {
  status?: number;
  body?: unknown;
  throwOnRequest?: unknown;
  blockUntilAbort?: boolean;
}

function makeFetch(opts: MockOptions): FetchLike {
  return async (_input, init) => {
    if (opts.throwOnRequest !== undefined) throw opts.throwOnRequest;
    if (opts.blockUntilAbort) {
      await new Promise<void>((_, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        signal.addEventListener(
          'abort',
          () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          },
          { once: true },
        );
      });
    }
    const status = opts.status ?? 200;
    const body =
      typeof opts.body === 'string'
        ? opts.body
        : opts.body !== undefined
          ? JSON.stringify(opts.body)
          : '';
    return new Response(body, {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

// --- parseBearerPayload ---------------------------------------------------

describe('parseBearerPayload', () => {
  it('parses a valid JWT payload', () => {
    expect(parseBearerPayload(makeBearer(VALID_PAYLOAD))).toEqual(VALID_PAYLOAD);
  });
  it('returns null for non-JWT strings', () => {
    expect(parseBearerPayload('not.a.jwt')).toBeNull();
    expect(parseBearerPayload('xyz')).toBeNull();
    expect(parseBearerPayload('a.b')).toBeNull();
  });
  it('returns null when required fields are missing', () => {
    const incomplete = Buffer.from(
      JSON.stringify({ exp: 1, user_id: 'x' }),
      'utf8',
    ).toString('base64url');
    expect(parseBearerPayload(`h.${incomplete}.s`)).toBeNull();
  });
  it('returns null when payload is not a JSON object', () => {
    const malformed = Buffer.from('"just a string"', 'utf8').toString(
      'base64url',
    );
    expect(parseBearerPayload(`h.${malformed}.s`)).toBeNull();
  });
});

// --- HttpAiosonComClient — happy ------------------------------------------

describe('HttpAiosonComClient — happy path', () => {
  it('exchanges credentials and returns the parsed payload', async () => {
    const bearer = makeBearer(VALID_PAYLOAD);
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 200, body: { bearer } }),
    });
    const result = await client.exchangeCredentials(
      'owner@example.com',
      'secret123',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bearer).toBe(bearer);
    expect(result.payload).toEqual(VALID_PAYLOAD);
    expect(client.health()).toEqual({
      isOpen: false,
      failures: 0,
      openedAtMs: null,
    });
  });
});

// --- 4xx vs 5xx + breaker semantics ---------------------------------------

describe('HttpAiosonComClient — 4xx (no breaker impact)', () => {
  it('401 → invalid_credentials WITHOUT incrementing failures', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 401, body: { error: 'bad creds' } }),
      openThreshold: 3,
    });
    for (let i = 0; i < 5; i++) {
      const r = await client.exchangeCredentials('a', 'b');
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe('invalid_credentials');
    }
    expect(client.health().isOpen).toBe(false);
    expect(client.health().failures).toBe(0);
  });
});

describe('HttpAiosonComClient — circuit breaker (5xx + network)', () => {
  it('5xx counts toward the breaker; opens after 3 in a row', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 503, body: 'down' }),
      openThreshold: 3,
    });
    for (let i = 0; i < 3; i++) {
      const r = await client.exchangeCredentials('a', 'b');
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.reason).toBe('aioson_com_unavailable');
    }
    expect(client.health().isOpen).toBe(true);
    expect(client.health().failures).toBe(3);
  });

  it('once open, subsequent calls short-circuit without hitting fetch', async () => {
    let calls = 0;
    const fetchSpy: FetchLike = async (_input, init) => {
      calls++;
      return new Response('down', { status: 503 });
    };
    const client = new HttpAiosonComClient({
      fetch: fetchSpy,
      openThreshold: 3,
      now: () => 1_000_000,
      openDurationMs: 60_000,
    });
    // Trip the breaker.
    for (let i = 0; i < 3; i++) await client.exchangeCredentials('a', 'b');
    expect(calls).toBe(3);
    // Next call inside the open window should NOT hit fetch.
    const r = await client.exchangeCredentials('a', 'b');
    expect(calls).toBe(3);
    if (r.ok) throw new Error('expected fail');
    expect(r.reason).toBe('aioson_com_unavailable');
    expect(r.errorMessage).toMatch(/circuit breaker/);
  });

  it('half-open: after openDurationMs, one trial is allowed; success closes the breaker', async () => {
    let nowMs = 1_000_000;
    let nextStatus = 503;
    let nextBody: unknown = 'down';
    const client = new HttpAiosonComClient({
      fetch: async () =>
        new Response(
          typeof nextBody === 'string' ? nextBody : JSON.stringify(nextBody),
          { status: nextStatus, headers: { 'content-type': 'application/json' } },
        ),
      openThreshold: 3,
      openDurationMs: 60_000,
      now: () => nowMs,
    });
    // Trip the breaker.
    for (let i = 0; i < 3; i++) await client.exchangeCredentials('a', 'b');
    expect(client.health().isOpen).toBe(true);

    // Half-open: jump 61s ahead and respond 200 — breaker should close.
    nowMs += 61_000;
    nextStatus = 200;
    nextBody = { bearer: makeBearer(VALID_PAYLOAD) };
    const trial = await client.exchangeCredentials('a', 'b');
    expect(trial.ok).toBe(true);
    expect(client.health()).toEqual({
      isOpen: false,
      failures: 0,
      openedAtMs: null,
    });
  });

  it('half-open: failed trial re-opens the breaker (openedAtMs updates)', async () => {
    let nowMs = 1_000_000;
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 503, body: 'down' }),
      openThreshold: 3,
      openDurationMs: 60_000,
      now: () => nowMs,
    });
    for (let i = 0; i < 3; i++) await client.exchangeCredentials('a', 'b');
    const firstOpenedAt = client.health().openedAtMs;
    expect(firstOpenedAt).toBe(nowMs);

    nowMs += 61_000;
    const trial = await client.exchangeCredentials('a', 'b');
    expect(trial.ok).toBe(false);
    expect(client.health().isOpen).toBe(true);
    expect(client.health().openedAtMs).toBe(nowMs);
  });

  it('network throw → aioson_com_unavailable + counts toward breaker', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ throwOnRequest: new Error('ECONNREFUSED') }),
      openThreshold: 3,
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('aioson_com_unavailable');
    expect(r.errorMessage).toMatch(/network/);
    expect(client.health().failures).toBe(1);
  });

  it('timeout (AbortError) → aioson_com_unavailable + counts toward breaker', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ blockUntilAbort: true }),
      timeoutMs: 30,
      openThreshold: 3,
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('aioson_com_unavailable');
    expect(r.errorMessage).toMatch(/timeout/);
    expect(client.health().failures).toBe(1);
  });
});

describe('HttpAiosonComClient — malformed responses', () => {
  it('200 without bearer field → unknown + counts toward breaker', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 200, body: { foo: 'bar' } }),
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('unknown');
    expect(r.errorMessage).toMatch(/missing bearer/);
    expect(client.health().failures).toBe(1);
  });

  it('200 with unparseable bearer → unknown', async () => {
    const client = new HttpAiosonComClient({
      fetch: makeFetch({ status: 200, body: { bearer: 'not-a-jwt' } }),
    });
    const r = await client.exchangeCredentials('a', 'b');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.reason).toBe('unknown');
    expect(r.errorMessage).toMatch(/unparseable/);
  });
});
