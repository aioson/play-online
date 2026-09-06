// tRPC `apps.setAuthBinding` — IF-ase-06 (AC-ase-10, AC-ase-11, AC-ase-13).
//
// createCaller against a stubbed AppServices with an in-memory `app` table,
// no HTTP layer: the production procedure, its input validation, the
// protected gate, the state update and the audit boundary the panel relies
// on when it persists the binding step of an install.

import { TRPCError } from '@trpc/server';
import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';

const ACTOR_USER_ID = 'operator-42';

interface AppRow {
  id: bigint;
  slug: string;
  authBindingId: string | null;
  authBindingStatus: string | null;
}

function makeServices(rows: AppRow[]): { services: AppServices; rows: AppRow[] } {
  const prisma = {
    app: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => rows.find((row) => row.slug === where.slug) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Partial<AppRow> }) => {
        const row = rows.find((candidate) => candidate.id === where.id);
        if (!row) throw new Error('row not found');
        Object.assign(row, data);
        return row;
      }),
    },
  };
  const services = {
    prisma,
    audit: { log: vi.fn(), logAwait: vi.fn(), flush: vi.fn() },
  } as unknown as AppServices;
  return { services, rows };
}

function makeCtx(services: AppServices, authenticated = true, actorUserId: string | null = ACTOR_USER_ID): Context {
  return {
    services,
    auth: { authenticated },
    actor: { kind: 'panel', ...(actorUserId !== null ? { userId: actorUserId } : {}) },
  };
}

describe('apps.setAuthBinding — gate and validation', () => {
  it('rejects a caller without a session and an unattributed mutation', async () => {
    const { services } = makeServices([{ id: 1n, slug: 'flow-deck', authBindingId: null, authBindingStatus: null }]);
    await expect(
      appRouter.createCaller(makeCtx(services, false)).apps.setAuthBinding({ slug: 'flow-deck', status: 'active', bindingId: 'b-1' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(
      appRouter.createCaller(makeCtx(services, true, null)).apps.setAuthBinding({ slug: 'flow-deck', status: 'active', bindingId: 'b-1' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('answers NOT_FOUND for an app that does not exist and refuses an overlong binding id', async () => {
    const { services } = makeServices([]);
    const caller = appRouter.createCaller(makeCtx(services));
    await expect(caller.apps.setAuthBinding({ slug: 'ghost', status: 'active', bindingId: 'b-1' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      caller.apps.setAuthBinding({ slug: 'ghost', status: 'active', bindingId: 'x'.repeat(65) }),
    ).rejects.toBeInstanceOf(TRPCError);
  });

  it('an active binding needs an id, and embedded refuses one (RULE-ase-06)', async () => {
    const { services } = makeServices([{ id: 1n, slug: 'flow-deck', authBindingId: null, authBindingStatus: null }]);
    const caller = appRouter.createCaller(makeCtx(services));
    await expect(caller.apps.setAuthBinding({ slug: 'flow-deck', status: 'active' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(caller.apps.setAuthBinding({ slug: 'flow-deck', status: 'embedded', bindingId: 'b-1' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('apps.setAuthBinding — state and audit (AC-ase-10, AC-ase-11, AC-ase-13)', () => {
  it('persists an active binding and audits auth_binding_created', async () => {
    const { services, rows } = makeServices([{ id: 1n, slug: 'flow-deck', authBindingId: null, authBindingStatus: null }]);
    const caller = appRouter.createCaller(makeCtx(services));

    await expect(caller.apps.setAuthBinding({ slug: 'flow-deck', status: 'active', bindingId: 'binding-1' })).resolves.toEqual({
      ok: true, slug: 'flow-deck', authBindingId: 'binding-1', authBindingStatus: 'active',
    });
    expect(rows[0]).toMatchObject({ authBindingId: 'binding-1', authBindingStatus: 'active' });
    expect(services.audit.log).toHaveBeenCalledWith(expect.objectContaining({
      appId: 1n, appSlug: 'flow-deck', action: 'auth_binding_created', actorUserId: ACTOR_USER_ID, result: 'success',
      metadata: expect.objectContaining({ binding_status: 'active', binding_id: 'binding-1' }),
    }));
  });

  it('a failed re-bind keeps the stored id, records the cause and audits auth_binding_failed', async () => {
    const { services, rows } = makeServices([{ id: 1n, slug: 'flow-deck', authBindingId: 'binding-1', authBindingStatus: 'active' }]);
    const caller = appRouter.createCaller(makeCtx(services));

    await caller.apps.setAuthBinding({ slug: 'flow-deck', status: 'failed', reason: 'unavailable' });
    expect(rows[0]).toMatchObject({ authBindingId: 'binding-1', authBindingStatus: 'failed' });
    expect(services.audit.log).toHaveBeenCalledWith(expect.objectContaining({
      action: 'auth_binding_failed', result: 'fail', errorMessage: 'unavailable',
      metadata: expect.objectContaining({ reason: 'unavailable' }),
    }));
  });

  it('origin_pending needs a binding, from the input or from the row, and audits auth_origin_synced as partial', async () => {
    const { services, rows } = makeServices([
      { id: 1n, slug: 'flow-deck', authBindingId: 'binding-1', authBindingStatus: 'active' },
      { id: 2n, slug: 'bare', authBindingId: null, authBindingStatus: null },
    ]);
    const caller = appRouter.createCaller(makeCtx(services));

    await caller.apps.setAuthBinding({ slug: 'flow-deck', status: 'origin_pending' });
    expect(rows[0]).toMatchObject({ authBindingId: 'binding-1', authBindingStatus: 'origin_pending' });
    expect(services.audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth_origin_synced', result: 'partial' }));
    await expect(caller.apps.setAuthBinding({ slug: 'bare', status: 'origin_pending' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('embedded clears the id and writes no audit row (nothing was created in the Auth)', async () => {
    const { services, rows } = makeServices([{ id: 1n, slug: 'embedded-app', authBindingId: 'stale', authBindingStatus: 'failed' }]);
    const caller = appRouter.createCaller(makeCtx(services));

    await caller.apps.setAuthBinding({ slug: 'embedded-app', status: 'embedded', bindingId: null });
    expect(rows[0]).toMatchObject({ authBindingId: null, authBindingStatus: 'embedded' });
    expect(services.audit.log).not.toHaveBeenCalled();
  });

  it('is idempotent: the same input twice leaves the same row', async () => {
    const { services, rows } = makeServices([{ id: 1n, slug: 'flow-deck', authBindingId: null, authBindingStatus: null }]);
    const caller = appRouter.createCaller(makeCtx(services));
    await caller.apps.setAuthBinding({ slug: 'flow-deck', status: 'active', bindingId: 'binding-1' });
    await caller.apps.setAuthBinding({ slug: 'flow-deck', status: 'active', bindingId: 'binding-1' });
    expect(rows[0]).toMatchObject({ authBindingId: 'binding-1', authBindingStatus: 'active' });
  });
});
