import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { authOriginDriftNote } from '../../src/cli/auth-origin-note.js';

// auth-servico-embarcado (AC-ase-14, correção QA-ASE-403) — a CLI mexe no
// Caddy sem alcançar o vínculo no Auth, porque o Bearer do dono só existe no
// servidor do painel (RULE-ase-02). O que se prova aqui é que ela diz isso
// exatamente quando é verdade: um app com vínculo vivo recebe o aviso, e
// nenhum outro caso recebe ruído.

function prismaWith(
  app: { authBindingId: string | null; authBindingStatus: string | null } | null,
): PrismaClient {
  return {
    app: { findUnique: vi.fn().mockResolvedValue(app) },
  } as unknown as PrismaClient;
}

describe('authOriginDriftNote — what the CLI owes the operator (AC-ase-14)', () => {
  it('warns for an app with a live binding: the origins and the hostnames stopped agreeing', async () => {
    const note = await authOriginDriftNote(prismaWith({
      authBindingId: 'cmt_binding',
      authBindingStatus: 'active',
    }), 'flow-deck');

    expect(note).toContain('flow-deck');
    expect(note).toContain('was not touched');
    // O caminho de reconciliação que o painel já oferece (AC-ase-15).
    expect(note).toContain('Recover connection');
  });

  it('warns while the binding is already pending — reconciling is exactly what is owed', async () => {
    await expect(
      authOriginDriftNote(
        prismaWith({ authBindingId: 'cmt_binding', authBindingStatus: 'origin_pending' }),
        'flow-deck',
      ),
    ).resolves.toContain('flow-deck');
  });

  it('stays quiet for an app with no binding — there is nothing to reconcile', async () => {
    await expect(
      authOriginDriftNote(prismaWith({ authBindingId: null, authBindingStatus: null }), 'demo'),
    ).resolves.toBeNull();
  });

  it('stays quiet for embedded authentication — the VPS Auth never takes part', async () => {
    await expect(
      authOriginDriftNote(
        prismaWith({ authBindingId: 'cmt_binding', authBindingStatus: 'embedded' }),
        'demo',
      ),
    ).resolves.toBeNull();
  });

  it('stays quiet for an unknown slug instead of throwing', async () => {
    await expect(authOriginDriftNote(prismaWith(null), 'ghost')).resolves.toBeNull();
  });
});
