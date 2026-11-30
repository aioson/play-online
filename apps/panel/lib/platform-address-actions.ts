'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-37, RULE-pdvb-15) — the
// addresses of the platform in Settings. The Auth and the portal exist only
// once an address is chosen; the core creates the container and the route
// (`platformAddresses.*`). Every action needs an active owner session.

export type PlatformAddressKind = 'auth' | 'portal';

export interface PlatformAddressView {
  host: string | null;
  running: boolean;
  tls: boolean;
}

export type PlatformAddressesState =
  | { available: false }
  | { available: true; auth: PlatformAddressView; portal: PlatformAddressView; panelHost: string | null };

export type PlatformAddressErrorCode =
  | 'host_invalid'
  | 'host_in_use'
  | 'image_missing'
  | 'start_failed'
  | 'unavailable'
  | 'unknown';

export type PlatformAddressActionResult =
  | { ok: true; host: string | null; running: boolean }
  | { ok: false; code: PlatformAddressErrorCode; detail: string };

const CODES: readonly PlatformAddressErrorCode[] = ['host_invalid', 'host_in_use', 'image_missing', 'start_failed', 'unavailable'];

/** The core leads each refusal with its code (`host_in_use: ...`). */
function refusalCode(message: string): PlatformAddressErrorCode {
  const prefix = /^([a-z_]+):/.exec(message.trim())?.[1];
  return CODES.find((code) => code === prefix) ?? 'unknown';
}

async function ownerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const active = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

async function requireOwner(): Promise<string> {
  const owner = await ownerUserId();
  if (!owner) redirect('/login');
  return owner;
}

/**
 * `available: false` also for a session that is not the owner's (Settings is
 * open to whoever enters the panel, QA-LPW-01) and when the core cannot be
 * read: the card simply does not show.
 */
export async function getPlatformAddressesAction(): Promise<PlatformAddressesState> {
  if (!(await ownerUserId())) return { available: false };
  const result = await queryCall<PlatformAddressesState>('platformAddresses.state', undefined);
  return result.ok ? result.data : { available: false };
}

export async function setPlatformAddressAction(kind: PlatformAddressKind, host: string): Promise<PlatformAddressActionResult> {
  await requireOwner();
  const result = await mutationCall<{ ok: true; host: string | null; running: boolean }>('platformAddresses.set', {
    kind,
    host: host.trim().toLowerCase(),
  });
  if (!result.ok) return { ok: false, code: refusalCode(result.errorMessage), detail: result.errorMessage };
  revalidatePath('/settings');
  return { ok: true, host: result.data.host, running: result.data.running };
}

export async function clearPlatformAddressAction(kind: PlatformAddressKind): Promise<PlatformAddressActionResult> {
  await requireOwner();
  const result = await mutationCall<{ ok: true; host: string | null; running: boolean }>('platformAddresses.clear', { kind });
  if (!result.ok) return { ok: false, code: refusalCode(result.errorMessage), detail: result.errorMessage };
  revalidatePath('/settings');
  return { ok: true, host: null, running: false };
}
