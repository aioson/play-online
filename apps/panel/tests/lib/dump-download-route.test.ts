import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-dump, AC-bgr-18, IF-bgr-07) — `GET
// /api/dumps/download?id=`: no session, no file; the panel passes the core's
// body through with its name, and the core's 404 stays a 404.

const mocks = vi.hoisted(() => ({
  sessionId: 'sess-owner' as string | undefined,
  active: { ownerUserId: 'usr_owner' } as null | { ownerUserId: string },
  fetches: [] as Array<{ url: string; headers: Record<string, string> }>,
  upstream: null as Response | null,
}));

vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/session.js', () => ({ getSession: vi.fn(async () => (mocks.sessionId ? { sessionId: mocks.sessionId } : {})) }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === mocks.sessionId ? mocks.active : null;
    }
  },
}));

import { GET as getCopy } from '../../app/api/copies/download/route.js';
import { GET } from '../../app/api/dumps/download/route.js';

const realFetch = globalThis.fetch;

beforeEach(() => {
  mocks.sessionId = 'sess-owner';
  mocks.active = { ownerUserId: 'usr_owner' };
  mocks.fetches = [];
  mocks.upstream = new Response('gz-bytes', { status: 200, headers: { 'content-type': 'application/gzip', 'content-disposition': 'attachment; filename="aioson_app_crm-20261013-120000Z.sql.gz"' } });
  process.env.INTERNAL_API_SECRET = 'internal-secret';
  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    mocks.fetches.push({ url: String(url), headers: init?.headers as Record<string, string> });
    return mocks.upstream!;
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const request = (query: string) => new NextRequest(`https://play.example.test/api/dumps/download${query}`);

describe('GET /api/dumps/download', () => {
  it('without a session: 401, and the core is never asked', async () => {
    mocks.sessionId = undefined;
    expect((await GET(request('?id=7'))).status).toBe(401);
    mocks.sessionId = 'sess-owner';
    mocks.active = null;
    expect((await GET(request('?id=7'))).status).toBe(401);
    expect(mocks.fetches).toEqual([]);
  });

  it('an id that is not a number: 400', async () => {
    expect((await GET(request('?id=../etc/passwd'))).status).toBe(400);
    expect((await GET(request(''))).status).toBe(400);
    expect(mocks.fetches).toEqual([]);
  });

  it('passes the body and the file name through, with the internal secret', async () => {
    const response = await GET(request('?id=7'));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('gz-bytes');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="aioson_app_crm-20261013-120000Z.sql.gz"');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.fetches[0]).toEqual({ url: 'http://127.0.0.1:5181/dumps/7', headers: { 'x-internal-auth': 'internal-secret' } });
  });

  it("the core's 404 (old, unknown or a removal dump) stays a 404", async () => {
    mocks.upstream = new Response('{"error":"not_found"}', { status: 404 });
    expect((await GET(request('?id=8'))).status).toBe(404);
  });
});

it('AC-vad-14 authenticates the panel session before streaming a copy and attributes the download to that session', async () => {
  const token = 'b'.repeat(64);
  expect((await getCopy(request('?token=invalid'))).status).toBe(400);
  expect((await getCopy(request('?token=' + token))).status).toBe(200);
  expect(mocks.fetches[0]).toEqual({ url: 'http://127.0.0.1:5181/copies/' + token, headers: {
    'x-internal-auth': 'internal-secret', 'x-actor-user': 'session:sess-owner',
  } });
  mocks.active = null;
  expect((await getCopy(request('?token=' + token))).status).toBe(401);
  expect(mocks.fetches).toHaveLength(1);
});
