'use server';

import { redirect } from 'next/navigation';
import { prisma } from './db.js';
import { queryCall, type InternalApiResult } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// Phase 3 (panel-ui-core, slice 33) — Server Action invoked from LiveLogPane
// to refresh log tails. Re-checks session BR-PUC-07 (RSC layout already
// gates but Server Actions can be hit from cached pages).

export interface LogsPayload {
  maxBytes: number;
  chunks: Array<{
    stream: 'stdout' | 'stderr';
    content: string;
    missing: boolean;
  }>;
}

export type LogStreamFilter = 'stdout' | 'stderr' | 'both';

async function ensureAuth(): Promise<void> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');
}

export async function fetchAppLogsAction(
  slug: string,
  stream: LogStreamFilter,
): Promise<InternalApiResult<LogsPayload>> {
  await ensureAuth();
  return queryCall<LogsPayload>('apps.logs', { slug, stream });
}
