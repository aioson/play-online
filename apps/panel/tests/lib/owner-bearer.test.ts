import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// AC-refound-09 / RULE-refound-07 — o Catálogo é consultado sob a identidade do
// dono, então o painel precisa saber POR QUE não tem o Bearer em mãos: sem
// sessão e sessão expirada mandam reautenticar, configuração incompleta não.
// Hoje as quatro causas colapsam num `catch {}` em `settings/page.tsx`.
//
// Controle de egress de credencial: nenhuma causa de falha pode devolver o
// segredo — os testes conferem o resultado inteiro, não só o campo esperado.

const OWNER_BEARER = 'header.payload-do-dono.assinatura';
const PANEL_SECRET = 'a'.repeat(32);

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | {
      ownerUserId: string;
      bearerEncrypted: string;
      bearerIv: string;
      bearerAuthTag: string;
    };
  } = { sessionId: 'sess-owner', activeSession: null };

  return { state };
});

vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () =>
    mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {},
  ),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      if (sessionId !== mocks.state.sessionId) return null;
      return mocks.state.activeSession;
    }
  },
}));

import { encryptBearer } from '../../lib/crypto.js';
import { resolveOwnerBearer } from '../../lib/owner-bearer.js';

function storedBearer(secret: string) {
  const sealed = encryptBearer(OWNER_BEARER, secret);
  return {
    ownerUserId: 'usr_owner',
    bearerEncrypted: sealed.ciphertext,
    bearerIv: sealed.iv,
    bearerAuthTag: sealed.authTag,
  };
}

describe('resolveOwnerBearer', () => {
  const originalSecret = process.env.INTERNAL_API_SECRET;

  beforeEach(() => {
    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = storedBearer(PANEL_SECRET);
    process.env.INTERNAL_API_SECRET = PANEL_SECRET;
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.INTERNAL_API_SECRET;
    else process.env.INTERNAL_API_SECRET = originalSecret;
  });

  it('AC-refound-09: returns the owner Bearer when the session is active', async () => {
    const result = await resolveOwnerBearer();

    expect(result).toEqual({ ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' });
  });

  it('AC-refound-09: reports no_session when the cookie carries no session id', async () => {
    delete mocks.state.sessionId;

    const result = await resolveOwnerBearer();

    expect(result).toEqual({ ok: false, reason: 'no_session' });
  });

  it('AC-refound-09: reports expired when the session row is revoked or past its expiry', async () => {
    mocks.state.activeSession = null;

    const result = await resolveOwnerBearer();

    expect(result).toEqual({ ok: false, reason: 'expired' });
  });

  it('AC-refound-09: reports misconfigured when the panel secret is absent', async () => {
    delete process.env.INTERNAL_API_SECRET;

    const result = await resolveOwnerBearer();

    expect(result).toEqual({ ok: false, reason: 'misconfigured' });
  });

  it('AC-refound-09: reports misconfigured when the stored Bearer no longer decrypts', async () => {
    // Segredo rotacionado: o ciphertext em repouso foi selado com outro.
    mocks.state.activeSession = storedBearer('b'.repeat(32));

    const result = await resolveOwnerBearer();

    expect(result).toEqual({ ok: false, reason: 'misconfigured' });
  });

  it('AC-refound-09: never leaks the Bearer through any failure cause', async () => {
    const failures: unknown[] = [];

    delete mocks.state.sessionId;
    failures.push(await resolveOwnerBearer());

    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = null;
    failures.push(await resolveOwnerBearer());

    mocks.state.activeSession = storedBearer(PANEL_SECRET);
    delete process.env.INTERNAL_API_SECRET;
    failures.push(await resolveOwnerBearer());

    process.env.INTERNAL_API_SECRET = PANEL_SECRET;
    mocks.state.activeSession = storedBearer('b'.repeat(32));
    failures.push(await resolveOwnerBearer());

    expect(failures).toHaveLength(4);
    for (const failure of failures) {
      expect(JSON.stringify(failure)).not.toContain(OWNER_BEARER);
      expect(JSON.stringify(failure)).not.toContain(PANEL_SECRET);
    }
  });
});
