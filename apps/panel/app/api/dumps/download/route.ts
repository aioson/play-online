import { type NextRequest } from 'next/server';

import { prisma } from '../../../../lib/db.js';
import { getSession } from '../../../../lib/session.js';
import { PrismaOwnerSessionStore } from '../../../../lib/session-store.js';

// bancos-gerenciados (CAP-bgr-dump, AC-bgr-18, IF-bgr-07) — "Baixar dump": the
// browser follows this link after `createAppDumpAction` wrote the dump; the
// panel checks the session and hands over the file the core serves on
// `GET /dumps/:id` (internal secret, 15 minutes, download dumps only). The
// body is streamed as it comes, never held in memory.

const INTERNAL_API_PORT = process.env.INTERNAL_API_PORT ?? '5181';
const INTERNAL_API_BASE = `http://127.0.0.1:${INTERNAL_API_PORT}`;
const DUMP_ID = /^\d{1,19}$/;

export async function GET(req: NextRequest): Promise<Response> {
  const session = await getSession();
  if (!session.sessionId) return new Response('unauthorized', { status: 401 });
  const active = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date());
  if (!active) return new Response('session expired', { status: 401 });

  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!DUMP_ID.test(id)) return new Response('invalid dump id', { status: 400 });
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) return new Response('INTERNAL_API_SECRET missing', { status: 500 });

  let upstream: Response;
  try {
    upstream = await fetch(`${INTERNAL_API_BASE}/dumps/${id}`, { headers: { 'x-internal-auth': secret }, cache: 'no-store' });
  } catch {
    return new Response('core API unreachable', { status: 502 });
  }
  if (!upstream.ok || !upstream.body) return new Response(upstream.status === 404 ? 'dump not found or expired' : `core API ${upstream.status}`, { status: upstream.status === 404 ? 404 : 502 });

  return new Response(upstream.body, {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'content-disposition': upstream.headers.get('content-disposition') ?? 'attachment',
      'cache-control': 'no-store',
    },
  });
}
