// Phase 4 (project-deploy-channel, CAP-pdc-membership-visibility) — the role
// the current identity holds inside the workspace this installation is bound
// to (RULE-pdc-04, RULE-pdc-06, RULE-pdc-07).
//
// `owner-bearer.ts` is the pattern followed here: a single resolver, causes
// typed instead of a boolean, and no credential in any failure payload. What
// changes is the meaning of omission. A Bearer that does not resolve blocks a
// read; a role that does not resolve must not grant anything, so every failure
// below collapses to "no publish" in `deriveDeployChannelAccess` instead of
// falling back to the most permissive rank.
//
// One installation is bound to at most one workspace (RULE-pdc-07), and the
// membership read is keyed by `aiosonPlayId`. There is deliberately no
// parameter carrying a workspace id: a caller cannot point this resolver at
// another workspace, which is the second half of AC-pdc-10.

import type { FetchLike } from './aioson-com-client.js';
import { prisma } from './db.js';
import { PrismaInstallationStore } from './installation-store.js';
import { aiosonComBaseUrl, resolveOwnerBearer } from './owner-bearer.js';

/** The three ranks `WorkspaceRole` publishes on aioson.com. */
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER';

export type WorkspaceRoleFailure =
  /** No usable panel identity — cookie absent or session no longer active. */
  | 'unauthenticated'
  /** `INTERNAL_API_SECRET` absent or rotated: the stored Bearer does not open. */
  | 'misconfigured'
  /** This installation is not bound to a workspace aioson.com can read. */
  | 'unlinked'
  /** Identity resolved and absent from this workspace's membership. */
  | 'not_a_member'
  /** aioson.com accepted the identity and refused this membership read. */
  | 'forbidden'
  /** Listed with a rank this panel does not know — indeterminate denies. */
  | 'unknown_role'
  /** Network, timeout or any non-2xx that is none of the causes above. */
  | 'unavailable'
  /** 200 in a shape the normalizer does not recognize. */
  | 'invalid_response';

export type WorkspaceRoleResult =
  | { ok: true; role: WorkspaceRole }
  | { ok: false; reason: WorkspaceRoleFailure };

export interface WorkspaceRoleQuery {
  /** Installation this panel serves — the only workspace it may ever read. */
  aiosonPlayId: string;
  /** Owner recorded at first run; ownership answers without the network. */
  ownerUserId: string;
  /** Identity of the current session, owner or not (RULE-pdc-04). */
  userId: string;
  /** Session Bearer, used only as the Authorization header. */
  bearer: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
}

export interface DeployChannelAccess {
  /** Whether the deploy surface exists for this identity at all. */
  visible: boolean;
  /** Reads the whole accumulated pending list, publishing aside. */
  canReadPending: boolean;
  /** Publishes to production — `OWNER` and `ADMIN` only (RULE-pdc-06). */
  canPublish: boolean;
  /**
   * Why publishing is unavailable, when the surface is there to say it.
   * `role` is the only cause this layer produces, and the pending list is not
   * an input here, so a block can never be read as "nothing to publish"
   * (AC-pdc-13). Stays `null` when nothing is visible: someone who must not
   * learn the app exists gets no message to read it from (AC-pdc-11).
   */
  publishBlockedBy: 'role' | null;
}

const KNOWN_ROLES: readonly WorkspaceRole[] = ['OWNER', 'ADMIN', 'MEMBER'];
const MEMBERSHIP_TIMEOUT_MS = 10_000;

/** RULE-pdc-06: production is the owner's and the administrator's call. */
export function canPublishToProduction(role: WorkspaceRole): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

/**
 * Turn a resolved role into what the deploy surface may offer.
 *
 * Denial by omission is the whole point: an unresolved role produces the same
 * closed answer as a stranger, because granting on a cause we did not observe
 * is the failure this function exists to prevent.
 */
export function deriveDeployChannelAccess(result: WorkspaceRoleResult): DeployChannelAccess {
  if (!result.ok) {
    return { visible: false, canReadPending: false, canPublish: false, publishBlockedBy: null };
  }

  const canPublish = canPublishToProduction(result.role);
  return {
    visible: true,
    canReadPending: true,
    canPublish,
    publishBlockedBy: canPublish ? null : 'role',
  };
}

/**
 * Resolve the role of `userId` in the workspace bound to this installation.
 *
 * The installation owner is answered locally: the rank is recorded at first
 * run and does not depend on aioson.com being reachable. Everyone else is
 * resolved by membership, which is what lets a contracted dev operate a
 * workspace they do not own (RULE-pdc-04).
 */
export async function resolveWorkspaceRole(
  query: WorkspaceRoleQuery,
): Promise<WorkspaceRoleResult> {
  if (!query.userId) return { ok: false, reason: 'unauthenticated' };
  if (query.userId === query.ownerUserId) return { ok: true, role: 'OWNER' };
  if (!query.aiosonPlayId) return { ok: false, reason: 'unlinked' };

  const baseUrl = (query.baseUrl ?? aiosonComBaseUrl()).replace(/\/+$/, '');
  const url = `${baseUrl}/api/aioson-play/installations/by-id/${encodeURIComponent(
    query.aiosonPlayId,
  )}/members`;
  const doFetch: FetchLike = query.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));

  let response: Response;
  try {
    response = await doFetch(url, {
      headers: { accept: 'application/json', authorization: `Bearer ${query.bearer}` },
      signal: AbortSignal.timeout(MEMBERSHIP_TIMEOUT_MS),
    });
  } catch {
    // The thrown message can carry the URL or the header that produced it.
    // Nothing from it crosses this boundary.
    return { ok: false, reason: 'unavailable' };
  }

  if (response.status === 401) return { ok: false, reason: 'unauthenticated' };
  if (response.status === 403) return { ok: false, reason: 'forbidden' };
  if (response.status === 404) return { ok: false, reason: 'unlinked' };
  if (!response.ok) return { ok: false, reason: 'unavailable' };

  const payload = await response.json().catch(() => null);
  return readRoleFromMembership(payload, query.userId);
}

/**
 * The same resolution wired to the running request: session identity,
 * installation on disk, Bearer decrypted at the point of use.
 */
export async function resolveCurrentWorkspaceRole(
  options: { baseUrl?: string; fetchImpl?: FetchLike } = {},
): Promise<WorkspaceRoleResult> {
  const identity = await resolveOwnerBearer();
  if (!identity.ok) {
    // `no_session` and `expired` both mean "authenticate again"; an incomplete
    // configuration is another problem and keeps its own cause.
    return {
      ok: false,
      reason: identity.reason === 'misconfigured' ? 'misconfigured' : 'unauthenticated',
    };
  }

  const installation = await new PrismaInstallationStore(prisma).get();
  if (!installation) return { ok: false, reason: 'unlinked' };

  return resolveWorkspaceRole({
    aiosonPlayId: installation.aiosonPlayId,
    ownerUserId: installation.ownerUserId,
    userId: identity.ownerUserId,
    bearer: identity.bearer,
    ...(options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }),
    ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
  });
}

function readRoleFromMembership(payload: unknown, userId: string): WorkspaceRoleResult {
  if (typeof payload !== 'object' || payload === null) {
    return { ok: false, reason: 'invalid_response' };
  }

  const body = payload as { members?: unknown; project_id?: unknown };
  // A membership answer that declares no workspace is an unbound installation,
  // not an empty workspace (RULE-pdc-07).
  if ('project_id' in body && body.project_id === null) {
    return { ok: false, reason: 'unlinked' };
  }
  if (!Array.isArray(body.members)) return { ok: false, reason: 'invalid_response' };

  const entry = body.members.find((candidate) => memberUserId(candidate) === userId);
  if (entry === undefined) return { ok: false, reason: 'not_a_member' };

  const role = (entry as { role?: unknown }).role;
  if (!isKnownRole(role)) return { ok: false, reason: 'unknown_role' };
  return { ok: true, role };
}

function memberUserId(candidate: unknown): string | null {
  if (typeof candidate !== 'object' || candidate === null) return null;
  const userId = (candidate as { user_id?: unknown }).user_id;
  return typeof userId === 'string' && userId.length > 0 ? userId : null;
}

function isKnownRole(role: unknown): role is WorkspaceRole {
  return typeof role === 'string' && (KNOWN_ROLES as readonly string[]).includes(role);
}
