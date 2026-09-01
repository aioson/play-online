import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import {
  PrismaInstallationStore,
  type InstallationRow,
} from '../../lib/installation-store.js';

// Slice 30 — Installation singleton CRUD against fake prisma.installation.
// Only models the methods PrismaInstallationStore actually uses.

function makeFake() {
  let row: InstallationRow | null = null;

  const fakeModel = {
    findFirst: async () => row,
    create: async ({ data }: { data: Partial<InstallationRow> }) => {
      if (row) {
        const err = new Error('Unique constraint failed') as Error & {
          code?: string;
        };
        err.code = 'P2002';
        throw err;
      }
      row = {
        id: data.id ?? 1n,
        aiosonPlayId: data.aiosonPlayId!,
        ownerUserId: data.ownerUserId!,
        ownerEmail: data.ownerEmail!,
        vpsHostname: data.vpsHostname!,
        version: data.version!,
        installedAt: new Date(),
        updatedAt: new Date(),
        totpSecretEncrypted: null,
        totpSecretIv: null,
        totpSecretAuthTag: null,
        totpEnabledAt: null,
      };
      return row;
    },
  };
  return {
    prisma: { installation: fakeModel } as unknown as PrismaClient,
    getRow: () => row,
    setRowDirect: (r: InstallationRow | null) => {
      row = r;
    },
  };
}

describe('PrismaInstallationStore', () => {
  it('get returns null when no installation exists', async () => {
    const { prisma } = makeFake();
    const store = new PrismaInstallationStore(prisma);
    expect(await store.get()).toBeNull();
  });

  it('firstRun creates the singleton row with uuidv7 and hostname', async () => {
    const { prisma, getRow } = makeFake();
    const store = new PrismaInstallationStore(prisma);
    const result = await store.firstRun({
      ownerUserId: 'usr_owner',
      ownerEmail: 'owner@example.com',
      version: '0.1.0',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.installation.id).toBe(1n);
    expect(result.installation.ownerUserId).toBe('usr_owner');
    expect(result.installation.ownerEmail).toBe('owner@example.com');
    // UUIDv7 is 36 chars with dashes.
    expect(result.installation.aiosonPlayId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(typeof result.installation.vpsHostname).toBe('string');
    expect(result.installation.vpsHostname.length).toBeGreaterThan(0);
    expect(getRow()).not.toBeNull();
  });

  it('firstRun returns already_claimed when pre-check finds an installation', async () => {
    const { prisma, setRowDirect } = makeFake();
    setRowDirect({
      id: 1n,
      aiosonPlayId: 'existing-id',
      ownerUserId: 'usr_existing',
      ownerEmail: 'existing@example.com',
      vpsHostname: 'host',
      version: '0.1.0',
      installedAt: new Date(),
      updatedAt: new Date(),
      totpSecretEncrypted: null,
      totpSecretIv: null,
      totpSecretAuthTag: null,
      totpEnabledAt: null,
    });
    const store = new PrismaInstallationStore(prisma);
    const result = await store.firstRun({
      ownerUserId: 'usr_new',
      ownerEmail: 'new@example.com',
      version: '0.1.0',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('already_claimed');
  });

  it('firstRun returns already_claimed on race (P2002 from create)', async () => {
    // Simulate a race: pre-check sees null, but create throws P2002 because
    // another process inserted between findFirst and create. We force this by
    // making findFirst return null on the first call (default) but have
    // create throw immediately.
    let firstCheckDone = false;
    const fakeModel = {
      findFirst: async () => {
        if (!firstCheckDone) {
          firstCheckDone = true;
          return null; // pre-check passes
        }
        return null;
      },
      create: async () => {
        const err = new Error('Unique constraint failed') as Error & {
          code?: string;
        };
        err.code = 'P2002';
        throw err;
      },
    };
    const prisma = { installation: fakeModel } as unknown as PrismaClient;
    const store = new PrismaInstallationStore(prisma);
    const result = await store.firstRun({
      ownerUserId: 'usr_new',
      ownerEmail: 'new@example.com',
      version: '0.1.0',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('already_claimed');
  });

  it('firstRun re-throws non-P2002 errors (unexpected DB failure)', async () => {
    const fakeModel = {
      findFirst: async () => null,
      create: async () => {
        throw new Error('connection refused');
      },
    };
    const prisma = { installation: fakeModel } as unknown as PrismaClient;
    const store = new PrismaInstallationStore(prisma);
    await expect(
      store.firstRun({
        ownerUserId: 'usr',
        ownerEmail: 'x',
        version: '0.1.0',
      }),
    ).rejects.toThrow(/connection refused/);
  });
});
