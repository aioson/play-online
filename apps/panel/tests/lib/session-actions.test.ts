import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const PANEL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

// licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-14) — a
// superfície que corta o painel de um co-administrador rebaixado antes de a
// sessão vencer sozinha.
//
// O que precisa ficar provado aqui: revogar tira a sessão da consulta seguinte
// (é o que "cortar o acesso na requisição seguinte" significa), só o dono da
// instalação revoga, a própria sessão em curso não é cortada por este caminho,
// e a trilha registra quem cortou a sessão de quem.

const mocks = vi.hoisted(() => {
  interface Row {
    id: bigint;
    sessionId: string;
    ownerUserId: string;
    expiresAt: Date;
    lastSeen: Date | null;
    revokedAt: Date | null;
    userAgent: string | null;
    ipAddress: string | null;
    createdAt: Date;
    bearerEncrypted: string;
    bearerIv: string;
    bearerAuthTag: string;
  }

  const state: {
    rows: Row[];
    currentSessionId: string | undefined;
    installation: { ownerUserId: string } | null;
    auditEvents: Array<Record<string, unknown>>;
  } = {
    rows: [],
    currentSessionId: 'sess-owner',
    installation: { ownerUserId: 'usr_owner' },
    auditEvents: [],
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
  };
});

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));

vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => ({ sessionId: mocks.state.currentSessionId })),
}));

vi.mock('../../lib/db.js', () => ({
  prisma: {
    installation: {
      findFirst: vi.fn(async () => mocks.state.installation),
    },
  },
}));

vi.mock('../../lib/audit-emit.js', () => ({
  PrismaPanelAuditEmitter: class {
    async emit(event: Record<string, unknown>) {
      mocks.state.auditEvents.push(event);
    }
  },
}));

// A store real é exercitada pelo próprio `session-store.test.ts`; aqui o fake
// só precisa manter a semântica de "viva" e de soft-delete, que é o que a ação
// depende.
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string, now: Date) {
      return (
        mocks.state.rows.find(
          (row) =>
            row.sessionId === sessionId &&
            row.revokedAt === null &&
            row.expiresAt.getTime() > now.getTime(),
        ) ?? null
      );
    }

    async listActive(now: Date) {
      return mocks.state.rows
        .filter((row) => row.revokedAt === null && row.expiresAt.getTime() > now.getTime())
        .map(({ bearerEncrypted, bearerIv, bearerAuthTag, revokedAt, ...summary }) => {
          void bearerEncrypted;
          void bearerIv;
          void bearerAuthTag;
          void revokedAt;
          return summary;
        });
    }

    async revoke(id: bigint) {
      const row = mocks.state.rows.find((candidate) => candidate.id === id);
      if (row) row.revokedAt = new Date();
    }
  },
}));

import {
  listPanelSessionsForOwner,
  revokePanelSessionAction,
  type PanelSessionView,
} from '../../lib/session-actions.js';
import {
  buildSessionDirectory,
  sessionLabel,
} from '../../lib/session-directory.js';

const FUTURE = new Date(Date.now() + 60 * 60 * 1000);
const PAST = new Date(Date.now() - 60 * 60 * 1000);

/**
 * A leitura do dono. `listPanelSessionsForOwner` devolve `null` para quem não é
 * dono da instalação, então quem chama por aqui está afirmando que o dono é
 * quem olha — o ramo do co-administrador tem teste próprio.
 */
async function liveSessions(): Promise<PanelSessionView[]> {
  const sessions = await listPanelSessionsForOwner();
  expect(sessions).not.toBeNull();
  return sessions as PanelSessionView[];
}

function row(overrides: Partial<{ id: bigint; sessionId: string; ownerUserId: string; expiresAt: Date }>) {
  return {
    id: 1n,
    sessionId: 'sess-owner',
    ownerUserId: 'usr_owner',
    expiresAt: FUTURE,
    lastSeen: null,
    revokedAt: null,
    userAgent: 'Mozilla/5.0',
    ipAddress: '192.0.2.1',
    createdAt: new Date('2026-05-20T10:00:00Z'),
    bearerEncrypted: 'ct',
    bearerIv: 'iv',
    bearerAuthTag: 'tag',
    ...overrides,
  };
}

describe('panel sessions surface (AC-lpw-14)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.currentSessionId = 'sess-owner';
    mocks.state.installation = { ownerUserId: 'usr_owner' };
    mocks.state.auditEvents = [];
    mocks.state.rows = [
      row({}),
      row({ id: 2n, sessionId: 'sess-coadmin', ownerUserId: 'usr_admin' }),
      row({ id: 3n, sessionId: 'sess-expired', ownerUserId: 'usr_old', expiresAt: PAST }),
    ];
  });

  it('lists the live sessions and marks the one looking at the screen', async () => {
    const sessions = await liveSessions();

    expect(sessions.map((s) => s.id)).toEqual(['1', '2']);
    expect(sessions.find((s) => s.id === '1')?.current).toBe(true);
    expect(sessions.find((s) => s.id === '2')?.current).toBe(false);
    expect(sessions.find((s) => s.id === '2')?.ownerUserId).toBe('usr_admin');
  });

  it('never carries a bearer field to the screen', async () => {
    const sessions = await liveSessions();

    for (const session of sessions) {
      for (const field of ['bearerEncrypted', 'bearerIv', 'bearerAuthTag']) {
        expect(session, field).not.toHaveProperty(field);
      }
    }
    expect(JSON.stringify(sessions)).not.toContain('ct');
  });

  it('revoking a co-administrator cuts the access on the next lookup', async () => {
    expect((await liveSessions()).map((s) => s.id)).toContain('2');

    const result = await revokePanelSessionAction('2');

    expect(result).toEqual({ ok: true });
    expect((await liveSessions()).map((s) => s.id)).toEqual(['1']);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('the revocation is on the trail: who cut whose session', async () => {
    await revokePanelSessionAction('2');

    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_session_revoked',
        actorUserId: 'usr_owner',
        result: 'success',
        metadata: expect.objectContaining({
          revoked_user_id: 'usr_admin',
          revoked_session_row_id: '2',
        }),
      }),
    );
  });

  it('refuses to cut the caller own session — that is what logout is for', async () => {
    const result = await revokePanelSessionAction('1');

    expect(result).toMatchObject({ ok: false, reason: 'own_session' });
    expect((await liveSessions()).map((s) => s.id)).toContain('1');
    expect(mocks.state.auditEvents).toEqual([]);
  });

  it('a session that is already gone is refused, not silently accepted', async () => {
    const result = await revokePanelSessionAction('3');

    expect(result).toMatchObject({ ok: false, reason: 'not_found' });
    expect(mocks.state.auditEvents).toEqual([]);
  });

  // QA-LPW-01 — a regressão que esta correção fecha. A leitura devolvia
  // `redirect('/login/ownership-rejection')` do corpo de `settings/page.tsx`, e
  // o co-administrador — que esta feature acabou de colocar dentro do painel —
  // perdia Configurações inteira ao clicar no item que a barra lateral mostra
  // para ele, lendo que "outro owner já reivindicou este VPS".
  it('a co-administrator gets no session list — and no redirect off the page', async () => {
    mocks.state.currentSessionId = 'sess-coadmin';

    await expect(listPanelSessionsForOwner()).resolves.toBeNull();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('a co-administrator still cannot revoke anyone', async () => {
    mocks.state.currentSessionId = 'sess-coadmin';

    // A escrita continua fechada: o card sumir da tela não é a fronteira.
    await expect(revokePanelSessionAction('1')).rejects.toMatchObject({
      path: '/login/ownership-rejection',
    });
    expect(mocks.state.rows.find((r) => r.id === 1n)?.revokedAt).toBeNull();
  });

  it('a dead session is sent back to the login instead of listing anything', async () => {
    mocks.state.currentSessionId = 'sess-expired';

    await expect(listPanelSessionsForOwner()).rejects.toMatchObject({ path: '/login' });
  });

  it('the card hides the revoke control exactly where the action refuses', async () => {
    const { canRevoke, formatSessionTime } = await import(
      '../../components/features/PanelSessionsCard.js'
    );
    const sessions = await liveSessions();
    const own = sessions.find((s) => s.current)!;
    const other = sessions.find((s) => !s.current)!;

    expect(canRevoke(own)).toBe(false);
    expect(canRevoke(other)).toBe(true);
    // E o botão escondido bate com a recusa do servidor — nada de tela e ação
    // discordando sobre quem pode ser cortado.
    await expect(revokePanelSessionAction(own.id)).resolves.toMatchObject({
      reason: 'own_session',
    });

    expect(formatSessionTime('2026-05-20T10:00:00.000Z')).toBe('2026-05-20 10:00:00');
    expect(formatSessionTime(null)).toBeNull();
  });

  // QA-LPW-02 — a lista mostrava `local-c8ddf7d157dc` e o card de Workspace,
  // logo acima, `admin@simulacao.test`. Nada ligava os dois, e escolher qual
  // sessão cortar sobrava para agente e IP.
  describe('who each live session belongs to', () => {
    const directory = buildSessionDirectory({
      owner: { userId: 'usr_owner', email: 'dono@simulacao.test' },
      members: [
        { userId: 'usr_owner', email: 'dono@simulacao.test', role: 'OWNER' },
        { userId: 'usr_admin', email: 'admin@simulacao.test', role: 'ADMIN' },
      ],
    });

    it('names the workspace member behind the opaque id', () => {
      expect(sessionLabel('usr_admin', directory)).toBe('admin@simulacao.test');
      expect(directory.usr_admin?.role).toBe('ADMIN');
    });

    it('falls back to the raw id when the person is unknown', () => {
      expect(sessionLabel('local-c8ddf7d157dc', directory)).toBe('local-c8ddf7d157dc');
      expect(sessionLabel('usr_admin', undefined)).toBe('usr_admin');
    });

    it('names the installation owner with no workspace linked at all', () => {
      const soloDirectory = buildSessionDirectory({
        owner: { userId: 'usr_owner', email: 'dono@simulacao.test' },
        members: [],
      });

      expect(sessionLabel('usr_owner', soloDirectory)).toBe('dono@simulacao.test');
      expect(soloDirectory.usr_owner?.role).toBeNull();
    });

    // QA-LPW-03 — o nome acessível do botão é o alvo de quem automatiza. Com
    // rótulos repetidos, o modo estrito do Playwright reprova por casar com N
    // botões e a mensagem parece defeito de produto.
    it('gives every live session a distinct revoke target', async () => {
      const labels = (await liveSessions()).map((session) =>
        sessionLabel(session.ownerUserId, directory),
      );

      expect(labels).toEqual(['dono@simulacao.test', 'admin@simulacao.test']);
      expect(new Set(labels).size).toBe(labels.length);
    });
  });
});

// A recusa e o card são superfícies traduzidas: uma chave que existe só num
// locale vira texto cru na tela do outro.
describe('locale key parity for the workspace and sessions copy (AC-lpw-10, AC-lpw-14)', () => {
  function keyPaths(node: unknown, prefix = ''): string[] {
    if (typeof node !== 'object' || node === null) return [prefix];
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
      keyPaths(value, prefix ? `${prefix}.${key}` : key),
    );
  }

  function subtree(locale: 'pt-BR' | 'en', path: string): unknown {
    const dict = JSON.parse(
      readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'),
    ) as Record<string, unknown>;
    return path
      .split('.')
      .reduce<unknown>(
        (acc, key) =>
          typeof acc === 'object' && acc !== null
            ? (acc as Record<string, unknown>)[key]
            : undefined,
        dict,
      );
  }

  it.each(['settings.workspace', 'settings.sessions'])(
    'pt-BR and en declare the exact same keys under %s',
    (path) => {
      const ptKeys = keyPaths(subtree('pt-BR', path)).sort();
      const enKeys = keyPaths(subtree('en', path)).sort();

      expect(ptKeys.length).toBeGreaterThan(0);
      expect(enKeys).toEqual(ptKeys);
    },
  );

  it('AC-lpw-11: "no workspace linked" and the linked state are different copy', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const workspace = subtree(locale, 'settings.workspace') as Record<string, string>;
      // A tela antiga chamava "lista vazia" de "nenhum workspace vinculado" e
      // "falha de leitura" da mesma coisa. Os três estados são textos distintos.
      expect(
        new Set([workspace.empty, workspace.unavailable, workspace.linkedLabel]).size,
      ).toBe(3);
      expect(workspace.linkCta).toBeTruthy();
    }
  });
});
