import { type NextRequest } from 'next/server';

import { prisma } from './db.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

const INTERNAL_API_PORT = process.env.INTERNAL_API_PORT ?? '5181';
const INTERNAL_API_BASE = `http://127.0.0.1:${INTERNAL_API_PORT}`;
const endpoints = {
  dumps: { param: 'id', accepts: /^\d{1,19}$/, invalid: 'invalid dump id', missing: 'dump not found or expired' },
  copies: { param: 'token', accepts: /^[0-9a-f]{64}$/, invalid: 'invalid copy link', missing: 'copy not found or expired' },
};

export async function backupDownload(req: NextRequest, endpoint: keyof typeof endpoints): Promise<Response> {
  const session = await getSession();
  if (!session.sessionId) return new Response('unauthorized', { status: 401 });
  const active = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date());
  if (!active) return new Response('session expired', { status: 401 });

  const config = endpoints[endpoint];
  const id = req.nextUrl.searchParams.get(config.param) ?? '';
  if (!config.accepts.test(id)) return new Response(config.invalid, { status: 400 });
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) return new Response('INTERNAL_API_SECRET missing', { status: 500 });

  const headers: Record<string, string> = { 'x-internal-auth': secret };
  if (endpoint === 'copies') headers['x-actor-user'] = `session:${session.sessionId}`;
  let upstream: Response;
  try {
    upstream = await fetch(`${INTERNAL_API_BASE}/${endpoint}/${id}`, { headers, cache: 'no-store' });
  } catch {
    return new Response('core API unreachable', { status: 502 });
  }
  if (upstream.status === 404) return new Response(config.missing, { status: 404 });
  if (!upstream.ok || !upstream.body) return new Response(`core API ${upstream.status}`, { status: 502 });

  return new Response(upstream.body, {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'content-disposition': upstream.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'no-store',
    },
  });
}
