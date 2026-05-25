import { describe, expect, it, vi } from 'vitest';

import {
  PrismaWizardSessionStore,
  type InstallSessionRow,
} from '../../src/install-wizard/session-store.js';

function makeFakePrisma() {
  const rows: Map<string, Record<string, unknown>> = new Map();

  return {
    installSession: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: 1n,
          ...data,
          hostname: null,
          dnsStatus: null,
          formDataEncrypted: null,
          formDataIv: null,
          formDataAuthTag: null,
          resourceEstimate: null,
          tarballPath: null,
          tarballChecksum: null,
          errorMessage: null,
          errorStep: null,
          appId: null,
          startedAt: new Date(),
          completedAt: null,
          updatedAt: new Date(),
        };
        rows.set(data.sessionId as string, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: { where: { sessionId: string } }) => {
        return rows.get(where.sessionId) ?? null;
      }),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        for (const row of rows.values()) {
          if (row.appSlug === where.appSlug && row.ownerUserId === where.ownerUserId) {
            const notIn = (where.step as { notIn?: string[] })?.notIn ?? [];
            if (!notIn.includes(row.step as string)) return row;
          }
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: { where: { sessionId: string }; data: Record<string, unknown> }) => {
        const row = rows.get(where.sessionId);
        if (row) Object.assign(row, data);
        return row;
      }),
    },
    _rows: rows,
  };
}

describe('PrismaWizardSessionStore', () => {
  it('creates a session with UUID v7 session_id', async () => {
    const prisma = makeFakePrisma();
    const store = new PrismaWizardSessionStore(prisma as never);

    const session = await store.create({
      appSlug: 'demo-app',
      manifestVersion: '1.0.0',
      ownerUserId: 'usr_123',
      requiresAuthEmbedded: false,
    });

    expect(session.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(session.step).toBe('url');
    expect(session.appSlug).toBe('demo-app');
    expect(session.ownerUserId).toBe('usr_123');
    expect(session.requiresAuthEmbedded).toBe(false);
  });

  it('finds a session by sessionId', async () => {
    const prisma = makeFakePrisma();
    const store = new PrismaWizardSessionStore(prisma as never);

    const created = await store.create({
      appSlug: 'demo-app',
      manifestVersion: '1.0.0',
      ownerUserId: 'usr_123',
      requiresAuthEmbedded: true,
    });

    const found = await store.findBySessionId(created.sessionId);
    expect(found).not.toBeNull();
    expect(found!.appSlug).toBe('demo-app');
  });

  it('returns null for non-existent sessionId', async () => {
    const prisma = makeFakePrisma();
    const store = new PrismaWizardSessionStore(prisma as never);

    const found = await store.findBySessionId('nonexistent');
    expect(found).toBeNull();
  });

  it('finds active session by slug (not terminal)', async () => {
    const prisma = makeFakePrisma();
    const store = new PrismaWizardSessionStore(prisma as never);

    await store.create({
      appSlug: 'demo-app',
      manifestVersion: '1.0.0',
      ownerUserId: 'usr_123',
      requiresAuthEmbedded: false,
    });

    const active = await store.findActiveBySlug('demo-app', 'usr_123');
    expect(active).not.toBeNull();
    expect(active!.step).toBe('url');
  });

  it('updateStep changes the step field', async () => {
    const prisma = makeFakePrisma();
    const store = new PrismaWizardSessionStore(prisma as never);

    const created = await store.create({
      appSlug: 'demo-app',
      manifestVersion: '1.0.0',
      ownerUserId: 'usr_123',
      requiresAuthEmbedded: false,
    });

    await store.updateStep(created.sessionId, 'envs', { hostname: 'app.example.com', dnsStatus: 'resolved' });

    expect(prisma.installSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sessionId: created.sessionId },
        data: expect.objectContaining({ step: 'envs', hostname: 'app.example.com' }),
      }),
    );
  });

  it('complete sets terminal step and completedAt', async () => {
    const prisma = makeFakePrisma();
    const store = new PrismaWizardSessionStore(prisma as never);

    const created = await store.create({
      appSlug: 'demo-app',
      manifestVersion: '1.0.0',
      ownerUserId: 'usr_123',
      requiresAuthEmbedded: false,
    });

    await store.complete(created.sessionId, 'done', { appId: 42n });

    expect(prisma.installSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          step: 'done',
          completedAt: expect.any(Date),
          app: { connect: { id: 42n } },
        }),
      }),
    );
  });
});
