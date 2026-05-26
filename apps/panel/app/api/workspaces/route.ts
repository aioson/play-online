import { NextResponse } from 'next/server';
import { getSession } from '../../../lib/session.js';
import { PrismaOwnerSessionStore } from '../../../lib/session-store.js';
import { prisma } from '../../../lib/db.js';
import { decryptBearer } from '../../../lib/crypto.js';
import { fetchWorkspaces } from '../../../lib/aioson-com-client.js';

export async function GET() {
  try {
    const session = await getSession();
    if (!session.sessionId) {
      return NextResponse.json([], { status: 401 });
    }

    const store = new PrismaOwnerSessionStore(prisma);
    const active = await store.findActiveBySessionId(session.sessionId, new Date());
    if (!active) {
      return NextResponse.json([], { status: 401 });
    }

    const secret = process.env.INTERNAL_API_SECRET;
    if (!secret) {
      return NextResponse.json([]);
    }

    let bearer: string;
    try {
      bearer = decryptBearer(
        { ciphertext: active.bearerEncrypted, iv: active.bearerIv, authTag: active.bearerAuthTag },
        secret,
      );
    } catch {
      return NextResponse.json([]);
    }

    const baseUrl = process.env.AIOSON_COM_URL ?? 'https://aioson.com';
    const workspaces = await fetchWorkspaces(bearer, baseUrl);

    return NextResponse.json(workspaces);
  } catch {
    return NextResponse.json([]);
  }
}
