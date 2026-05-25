import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { PrismaPanelAuditEmitter } from '../../lib/audit-emit.js';

// Slice 30 — panel audit emitter against a fake prisma.installAuditLog.
// Tests the fire-and-forget posture (BR-PUC) — failures NEVER throw.

function makeFake(opts: { throwOnCreate?: boolean } = {}) {
  const created: Array<Record<string, unknown>> = [];
  const fakeModel = {
    create: vi
      .fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (opts.throwOnCreate) throw new Error('DB connection lost');
        created.push(data);
        return data;
      }),
  };
  return {
    prisma: { installAuditLog: fakeModel } as unknown as PrismaClient,
    created,
  };
}

describe('PrismaPanelAuditEmitter', () => {
  it('emits panel_first_run with defaults (appSlug=panel, errorMessage=null)', async () => {
    const { prisma, created } = makeFake();
    const emitter = new PrismaPanelAuditEmitter(prisma);
    await emitter.emit({
      action: 'panel_first_run',
      actorUserId: 'usr_owner',
      result: 'success',
    });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      appId: null,
      appSlug: 'panel',
      action: 'panel_first_run',
      actorUserId: 'usr_owner',
      result: 'success',
      errorMessage: null,
    });
    // metadata is omitted (not set to null) — Prisma treats absent field as
    // "no value" which lands as DB NULL via the column default.
    expect('metadata' in created[0]!).toBe(false);
  });

  it('emits panel_login_rejected with custom appSlug + metadata + errorMessage', async () => {
    const { prisma, created } = makeFake();
    const emitter = new PrismaPanelAuditEmitter(prisma);
    await emitter.emit({
      action: 'panel_login_rejected',
      actorUserId: 'usr_intruder',
      result: 'fail',
      appSlug: 'special',
      errorMessage: 'ownership mismatch',
      metadata: { reason: 'ownership_mismatch', attempted_user: 'usr_intruder' },
    });
    expect(created[0]).toMatchObject({
      appSlug: 'special',
      action: 'panel_login_rejected',
      result: 'fail',
      errorMessage: 'ownership mismatch',
      metadata: {
        reason: 'ownership_mismatch',
        attempted_user: 'usr_intruder',
      },
    });
  });

  it('does NOT throw when the underlying create fails', async () => {
    const { prisma } = makeFake({ throwOnCreate: true });
    const emitter = new PrismaPanelAuditEmitter(prisma);
    // Should not reject.
    await expect(
      emitter.emit({
        action: 'panel_login',
        actorUserId: 'usr_x',
        result: 'success',
      }),
    ).resolves.toBeUndefined();
  });
});
