'use server';

import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// bancos-gerenciados (CAP-bgr-card-app, IF-bgr-12, AC-bgr-44) — the "Redis do
// app" card on the app page: the prefix, the user, the keys on each server and
// the names of the four variables. The core never answers a URL nor a
// password. Like every app action, it needs an active panel session (owner or
// co-administrator); without one, the owner goes to the login.

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

/** IF-bgr-12 — what the card shows. */
export type AppRedisStatusView =
  | { used: false }
  | {
      used: true;
      kind: 'managed' | 'external';
      prefix: string;
      username: string;
      /** The external server's host — never its URL. */
      host?: string;
      /** Keys under the prefix on each server; a server that did not answer is absent. */
      keys: { cache?: number; queue?: number };
      variables: string[];
    };

export type AppRedisStatusState = { ok: true; status: AppRedisStatusView } | { ok: false; errorMessage?: string };

export async function getAppRedisStatusAction(appSlug: string): Promise<AppRedisStatusState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<AppRedisStatusView>('appRedis.status', { slug: appSlug });
  return result.ok ? { ok: true, status: result.data } : { ok: false, errorMessage: result.errorMessage };
}
