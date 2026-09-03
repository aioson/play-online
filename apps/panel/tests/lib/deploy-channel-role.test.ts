import { beforeEach, describe, expect, it, vi } from 'vitest';

// CAP-pdc-membership-visibility — AC-pdc-10, AC-pdc-11 and AC-pdc-13.
//
// Three questions are answered here, in the order the surface asks them.
// Who is inside the workspace bound to this installation (RULE-pdc-04,
// RULE-pdc-07); what someone outside it is allowed to learn (nothing, not even
// that the app exists); and which rank may publish to production (RULE-pdc-06,
// owner and administrator, never `MEMBER`).
//
// The denial tests read the whole result instead of the expected field: a
// cause that leaks the installation id, another member's identity or the
// session Bearer would still pass a narrow assertion while failing AC-pdc-11.

const mocks = vi.hoisted(() => ({
  aiosonComBaseUrl: 'https://aioson.test',
  ownerBearer: {
    ok: true,
    bearer: 'header.payload-da-sessao.assinatura',
    ownerUserId: 'usr_owner',
  } as
    | { ok: true; bearer: string; ownerUserId: string }
    | { ok: false; reason: 'no_session' | 'expired' | 'misconfigured' },
  installation: { aiosonPlayId: 'inst-0001', ownerUserId: 'usr_owner' } as
    | { aiosonPlayId: string; ownerUserId: string }
    | null,
}));

vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: vi.fn(async () => mocks.ownerBearer),
  aiosonComBaseUrl: () => mocks.aiosonComBaseUrl,
}));
vi.mock('../../lib/installation-store.js', () => ({
  PrismaInstallationStore: class {
    async get() {
      return mocks.installation;
    }
  },
}));

import type { FetchLike } from '../../lib/aioson-com-client.js';
import {
  canPublishToProduction,
  deriveDeployChannelAccess,
  resolveCurrentWorkspaceRole,
  resolveWorkspaceRole,
  type DeployChannelAccess,
  type WorkspaceRoleFailure,
  type WorkspaceRoleResult,
} from '../../lib/workspace-role.js';

const AIOSON_COM = 'https://aioson.test';
const AIOSON_PLAY_ID = 'inst-0001';
const SESSION_BEARER = 'header.payload-da-sessao.assinatura';
const OWNER_USER_ID = 'usr_owner';
const ADMIN_USER_ID = 'usr_admin';
const MEMBER_USER_ID = 'usr_member';
const STRANGER_USER_ID = 'usr_stranger';

const MEMBERS_URL = `${AIOSON_COM}/api/aioson-play/installations/by-id/${AIOSON_PLAY_ID}/members`;

const WORKSPACE_MEMBERS = {
  project_id: 'prj_cliente',
  members: [
    { user_id: OWNER_USER_ID, role: 'OWNER' },
    { user_id: ADMIN_USER_ID, role: 'ADMIN' },
    { user_id: MEMBER_USER_ID, role: 'MEMBER' },
  ],
};

const CLOSED_ACCESS = {
  visible: false,
  canReadPending: false,
  canPublish: false,
  publishBlockedBy: null,
};

interface MembershipScript {
  status?: number;
  body?: unknown;
  /** Raw payload for the shapes that are not valid JSON. */
  raw?: string;
  throws?: unknown;
}

function membershipEndpoint(script: MembershipScript = { body: WORKSPACE_MEMBERS }) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetchImpl: FetchLike = async (input, init) => {
    calls.push({ url: String(input), init });
    if (script.throws !== undefined) throw script.throws;
    const payload = script.raw ?? JSON.stringify(script.body ?? {});
    return new Response(payload, {
      status: script.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { calls, fetchImpl };
}

function queryFor(userId: string, script?: MembershipScript) {
  const endpoint = membershipEndpoint(script);
  return {
    endpoint,
    query: {
      aiosonPlayId: AIOSON_PLAY_ID,
      ownerUserId: OWNER_USER_ID,
      userId,
      bearer: SESSION_BEARER,
      baseUrl: AIOSON_COM,
      fetchImpl: endpoint.fetchImpl,
    },
  };
}

describe('resolveWorkspaceRole', () => {
  beforeEach(() => {
    mocks.ownerBearer = {
      ok: true,
      bearer: SESSION_BEARER,
      ownerUserId: OWNER_USER_ID,
    };
    mocks.installation = { aiosonPlayId: AIOSON_PLAY_ID, ownerUserId: OWNER_USER_ID };
  });

  it('AC-pdc-10: an administrator who does not own the installation is resolved by membership', async () => {
    const { query } = queryFor(ADMIN_USER_ID);

    const result = await resolveWorkspaceRole(query);

    expect(result).toEqual({ ok: true, role: 'ADMIN' });
    expect(deriveDeployChannelAccess(result)).toEqual({
      visible: true,
      canReadPending: true,
      canPublish: true,
      publishBlockedBy: null,
    });
  });

  it('AC-pdc-10: a member who does not own the installation reaches the workspace surface', async () => {
    const { query } = queryFor(MEMBER_USER_ID);

    const result = await resolveWorkspaceRole(query);

    expect(result).toEqual({ ok: true, role: 'MEMBER' });
    expect(deriveDeployChannelAccess(result).visible).toBe(true);
  });

  it('AC-pdc-10: the membership read is keyed to this installation and takes no workspace from the caller', async () => {
    const { endpoint, query } = queryFor(MEMBER_USER_ID);

    await resolveWorkspaceRole(query);

    expect(endpoint.calls).toHaveLength(1);
    // RULE-pdc-07: the only identifier in the URL is this installation. There
    // is no workspace parameter to point the resolver at a third party.
    expect(endpoint.calls[0]!.url).toBe(MEMBERS_URL);
    expect(endpoint.calls[0]!.init?.headers).toMatchObject({
      authorization: `Bearer ${SESSION_BEARER}`,
    });
  });

  it('AC-pdc-10: being a member somewhere else grants nothing in this workspace', async () => {
    // The stranger is an OWNER in their own workspace; this installation's
    // membership does not list them, and that is the only list consulted.
    const { query } = queryFor(STRANGER_USER_ID);

    const result = await resolveWorkspaceRole(query);

    expect(result).toEqual({ ok: false, reason: 'not_a_member' });
    expect(deriveDeployChannelAccess(result)).toEqual(CLOSED_ACCESS);
  });

  it('AC-pdc-10: the installation owner is resolved without reaching aioson.com', async () => {
    const { endpoint, query } = queryFor(OWNER_USER_ID, {
      throws: new Error('aioson.com must not be consulted for the owner'),
    });

    const result = await resolveWorkspaceRole(query);

    expect(result).toEqual({ ok: true, role: 'OWNER' });
    expect(endpoint.calls).toHaveLength(0);
  });

  it('AC-pdc-11: an identity outside the workspace learns nothing about it', async () => {
    const { query } = queryFor(STRANGER_USER_ID);

    const result = await resolveWorkspaceRole(query);
    const serialized = JSON.stringify(result);

    expect(result.ok).toBe(false);
    for (const trace of [
      AIOSON_PLAY_ID,
      SESSION_BEARER,
      WORKSPACE_MEMBERS.project_id,
      ADMIN_USER_ID,
      MEMBER_USER_ID,
      MEMBERS_URL,
    ]) {
      expect(serialized).not.toContain(trace);
    }
  });

  it('AC-pdc-11: no failure cause carries the installation, the workspace or the Bearer', async () => {
    const scripts: MembershipScript[] = [
      { status: 401, body: { error: `no ${AIOSON_PLAY_ID}` } },
      { status: 403, body: { error: `forbidden for ${MEMBERS_URL}` } },
      { status: 404, body: { error: `unknown ${AIOSON_PLAY_ID}` } },
      { status: 500, body: { error: `boom on ${AIOSON_PLAY_ID}` } },
      { throws: new Error(`fetch failed: ${MEMBERS_URL} Bearer ${SESSION_BEARER}`) },
      { raw: 'not json at all' },
      { body: { project_id: WORKSPACE_MEMBERS.project_id, members: 'nope' } },
      { body: WORKSPACE_MEMBERS },
    ];

    const failures: unknown[] = [];
    for (const script of scripts) {
      const { query } = queryFor(STRANGER_USER_ID, script);
      const result = await resolveWorkspaceRole(query);
      expect(result.ok).toBe(false);
      failures.push(result);
    }

    expect(failures).toHaveLength(scripts.length);
    for (const failure of failures) {
      const serialized = JSON.stringify(failure);
      expect(serialized).not.toContain(AIOSON_PLAY_ID);
      expect(serialized).not.toContain(SESSION_BEARER);
      expect(serialized).not.toContain(WORKSPACE_MEMBERS.project_id);
      expect(serialized).not.toContain(AIOSON_COM);
    }
  });

  it('AC-pdc-11: every unresolved cause denies instead of granting', () => {
    const causes: WorkspaceRoleFailure[] = [
      'unauthenticated',
      'misconfigured',
      'unlinked',
      'not_a_member',
      'forbidden',
      'unknown_role',
      'unavailable',
      'invalid_response',
    ];

    for (const reason of causes) {
      expect(deriveDeployChannelAccess({ ok: false, reason })).toEqual(CLOSED_ACCESS);
    }
  });

  it('AC-pdc-13: owner and administrator publish to production, member does not', async () => {
    const roles = await Promise.all(
      [OWNER_USER_ID, ADMIN_USER_ID, MEMBER_USER_ID].map(async (userId) => {
        const { query } = queryFor(userId);
        return resolveWorkspaceRole(query);
      }),
    );

    expect(roles.map((result) => (result.ok ? result.role : result.reason))).toEqual([
      'OWNER',
      'ADMIN',
      'MEMBER',
    ]);
    expect(roles.map((result) => deriveDeployChannelAccess(result).canPublish)).toEqual([
      true,
      true,
      false,
    ]);
    expect(canPublishToProduction('OWNER')).toBe(true);
    expect(canPublishToProduction('ADMIN')).toBe(true);
    expect(canPublishToProduction('MEMBER')).toBe(false);
  });

  it('AC-pdc-13: a member reads the whole pending list and is blocked by role', async () => {
    const { query } = queryFor(MEMBER_USER_ID);

    const access = deriveDeployChannelAccess(await resolveWorkspaceRole(query));

    expect(access).toEqual({
      visible: true,
      canReadPending: true,
      canPublish: false,
      publishBlockedBy: 'role',
    });
  });

  it('AC-pdc-13: the pending list has no vote in the block, so it can never be blamed', () => {
    // The decision takes the resolved role and nothing else. A surface reading
    // it cannot attribute the missing action to an empty pending list, because
    // no delivery ever enters this function.
    //
    // Arity does not prove that on its own: an optional or rest parameter
    // added later leaves `Function.length` at 1. Offering a pending list as a
    // second argument and demanding the same answer does, because a signature
    // that started reading it would have to answer an empty list and a
    // populated one differently — which is exactly the blame AC-pdc-13 forbids.
    const member: WorkspaceRoleResult = { ok: true, role: 'MEMBER' };
    const baseline = deriveDeployChannelAccess(member);
    const ignoringExtraInput = deriveDeployChannelAccess as (
      ...args: unknown[]
    ) => DeployChannelAccess;

    for (const pendingList of [[], [{ deliveryId: 'dlv_1' }]]) {
      expect(ignoringExtraInput(member, pendingList)).toEqual(baseline);
    }
    expect(baseline.publishBlockedBy).toBe('role');
    expect(baseline.canReadPending).toBe(true);
  });

  it('AC-pdc-13: a rank this panel does not know denies instead of granting', async () => {
    const { query } = queryFor(STRANGER_USER_ID, {
      body: { members: [{ user_id: STRANGER_USER_ID, role: 'GUEST' }] },
    });

    const result = await resolveWorkspaceRole(query);

    expect(result).toEqual({ ok: false, reason: 'unknown_role' });
    expect(deriveDeployChannelAccess(result)).toEqual(CLOSED_ACCESS);
  });

  it('AC-pdc-13: aioson.com unreachable denies the publication instead of assuming a rank', async () => {
    const thrown = queryFor(MEMBER_USER_ID, { throws: new Error('network down') });
    const refused = queryFor(MEMBER_USER_ID, { status: 500, body: { error: 'boom' } });

    expect(await resolveWorkspaceRole(thrown.query)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(await resolveWorkspaceRole(refused.query)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('AC-pdc-11: aioson.com refusing the identity or the read keeps its own cause', async () => {
    const rejected = queryFor(MEMBER_USER_ID, { status: 401, body: { error: 'expired' } });
    const forbidden = queryFor(MEMBER_USER_ID, { status: 403, body: { error: 'not allowed' } });

    expect(await resolveWorkspaceRole(rejected.query)).toEqual({
      ok: false,
      reason: 'unauthenticated',
    });
    expect(await resolveWorkspaceRole(forbidden.query)).toEqual({
      ok: false,
      reason: 'forbidden',
    });
  });

  it('AC-pdc-10: an installation bound to no workspace resolves nobody', async () => {
    const missing = queryFor(MEMBER_USER_ID, { status: 404, body: { error: 'unknown' } });
    const unbound = queryFor(MEMBER_USER_ID, { body: { project_id: null, members: [] } });

    expect(await resolveWorkspaceRole(missing.query)).toEqual({ ok: false, reason: 'unlinked' });
    expect(await resolveWorkspaceRole(unbound.query)).toEqual({ ok: false, reason: 'unlinked' });
  });

  it('AC-pdc-11: a membership answer in an unreadable shape denies', async () => {
    const unparseable = queryFor(MEMBER_USER_ID, { raw: 'not json at all' });
    const unexpected = queryFor(MEMBER_USER_ID, { body: { members: { [MEMBER_USER_ID]: 'ADMIN' } } });

    expect(await resolveWorkspaceRole(unparseable.query)).toEqual({
      ok: false,
      reason: 'invalid_response',
    });
    expect(await resolveWorkspaceRole(unexpected.query)).toEqual({
      ok: false,
      reason: 'invalid_response',
    });
  });

  it('AC-pdc-11: an anonymous identity is denied before any membership read', async () => {
    const { endpoint, query } = queryFor('');

    const result = await resolveWorkspaceRole(query);

    expect(result).toEqual({ ok: false, reason: 'unauthenticated' });
    expect(endpoint.calls).toHaveLength(0);
  });
});

describe('resolveCurrentWorkspaceRole', () => {
  beforeEach(() => {
    mocks.ownerBearer = {
      ok: true,
      bearer: SESSION_BEARER,
      ownerUserId: OWNER_USER_ID,
    };
    mocks.installation = { aiosonPlayId: AIOSON_PLAY_ID, ownerUserId: OWNER_USER_ID };
  });

  it('AC-pdc-13: the owner session publishes even with aioson.com unreachable', async () => {
    const endpoint = membershipEndpoint({ throws: new Error('aioson.com down') });

    const result = await resolveCurrentWorkspaceRole({
      baseUrl: AIOSON_COM,
      fetchImpl: endpoint.fetchImpl,
    });

    expect(result).toEqual({ ok: true, role: 'OWNER' });
    expect(deriveDeployChannelAccess(result).canPublish).toBe(true);
    expect(endpoint.calls).toHaveLength(0);
  });

  it('AC-pdc-10: a member session resolves through the installation on disk', async () => {
    mocks.ownerBearer = { ok: true, bearer: SESSION_BEARER, ownerUserId: MEMBER_USER_ID };
    const endpoint = membershipEndpoint({ body: WORKSPACE_MEMBERS });

    const result = await resolveCurrentWorkspaceRole({
      baseUrl: AIOSON_COM,
      fetchImpl: endpoint.fetchImpl,
    });

    expect(result).toEqual({ ok: true, role: 'MEMBER' });
    expect(endpoint.calls[0]!.url).toBe(MEMBERS_URL);
  });

  it('AC-pdc-11: no panel session resolves no role', async () => {
    mocks.ownerBearer = { ok: false, reason: 'no_session' };

    expect(await resolveCurrentWorkspaceRole()).toEqual({
      ok: false,
      reason: 'unauthenticated',
    });

    mocks.ownerBearer = { ok: false, reason: 'expired' };

    expect(await resolveCurrentWorkspaceRole()).toEqual({
      ok: false,
      reason: 'unauthenticated',
    });
  });

  it('AC-pdc-11: an incomplete configuration keeps its own cause and still denies', async () => {
    mocks.ownerBearer = { ok: false, reason: 'misconfigured' };

    const result = await resolveCurrentWorkspaceRole();

    expect(result).toEqual({ ok: false, reason: 'misconfigured' });
    expect(deriveDeployChannelAccess(result)).toEqual(CLOSED_ACCESS);
  });

  it('AC-pdc-10: an unclaimed installation resolves nobody', async () => {
    mocks.installation = null;

    expect(await resolveCurrentWorkspaceRole()).toEqual({ ok: false, reason: 'unlinked' });
  });
});
