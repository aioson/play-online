import { type NextRequest } from 'next/server';

import { prisma } from '../../../../lib/db.js';
import { resumeSeq } from '../../../../lib/install-stream.js';
import { getSession } from '../../../../lib/session.js';
import { PrismaOwnerSessionStore } from '../../../../lib/session-store.js';

const INTERNAL_API_PORT = process.env.INTERNAL_API_PORT ?? '5181';
const INTERNAL_API_BASE = `http://127.0.0.1:${INTERNAL_API_PORT}`;

export async function GET(req: NextRequest): Promise<Response> {
  const session = await getSession();
  if (!session.sessionId) {
    return new Response('unauthorized', { status: 401 });
  }

  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  if (!active) {
    return new Response('session expired', { status: 401 });
  }

  const sessionId = req.nextUrl.searchParams.get('sessionId');
  if (!sessionId) {
    return new Response('missing sessionId', { status: 400 });
  }

  // A stream reopened after "Tentar de novo" says where it stopped (AC-bda-07).
  const lastSeq = resumeSeq(req.headers.get('last-event-id'), req.nextUrl.searchParams.get('lastSeq'));
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    return new Response('INTERNAL_API_SECRET missing', { status: 500 });
  }

  const upstreamUrl = `${INTERNAL_API_BASE}/install/events/${encodeURIComponent(sessionId)}?lastSeq=${lastSeq}`;

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(upstreamUrl, {
      headers: { 'x-internal-auth': secret },
      cache: 'no-store',
    });
  } catch {
    return new Response('core API unreachable', { status: 502 });
  }

  if (!upstreamRes.ok) {
    return new Response(`core API ${upstreamRes.status}`, { status: upstreamRes.status });
  }

  if (!upstreamRes.body) {
    return new Response('no body from core', { status: 502 });
  }

  return new Response(upstreamRes.body, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    },
  });
}
