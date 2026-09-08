import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// O pré-passo real de `startCatalogInstall` é dirigido com o core e o banco
// stubados — o que se prova aqui é a ação de produção, não uma cópia da
// lógica: a negação acontece ANTES de `installWizard.create` (RULE-cloud-10)
// e deixa a linha `install_denied_quota` pelo emissor real de auditoria.
const mocks = vi.hoisted(() => {
  const state: {
    freeCount: number;
    audits: Array<Record<string, unknown>>;
    mutations: Array<{ procedure: string; input: unknown }>;
  } = { freeCount: 0, audits: [], mutations: [] };

  const prisma = {
    app: { count: vi.fn(async () => state.freeCount) },
    installAuditLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.audits.push(data);
        return data;
      }),
    },
  };

  return {
    state,
    prisma,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      return { ok: true as const, data: { sessionId: 'sess-1', step: 'url' } };
    }),
    queryCall: vi.fn(async () => ({ ok: true as const, data: {} })),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: mocks.prisma }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => ({ sessionId: 'sess-owner', save: async () => {} })),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === 'sess-owner' ? { ownerUserId: 'usr_owner' } : null;
    }
  },
}));

import { resolveFreeAppQuota } from '../../lib/free-app-quota.js';
import { startCatalogInstall } from '../../lib/wizard-actions.js';

// AC-cloud-13 (CAP-cloud-free-quota) — `PLAY_FREE_APP_QUOTA` no `.env`
// (IF-cloud-07) limita quantos apps FREE uma conta hospedada instala. Ausente
// = sem limite (VPS auto-hospedado). Um valor inválido resolve fail-closed em
// `limit: 0`: a variável presente diz que o operador quis limitar, e um typo
// virando "sem limite" seria a direção perigosa (mesmo raciocínio de
// `resolveChannelConfig`). Apps PAID nunca entram em `installedFreeCount` —
// quem chama conta só `catalogPricing = 'free'` (AC-cloud-13); `allowed` nega
// ANTES de qualquer download, então nenhum estado parcial nasce
// (RULE-cloud-10).

describe('resolveFreeAppQuota (AC-cloud-13)', () => {
  it('returns unlimited when PLAY_FREE_APP_QUOTA is absent (self-hosted VPS)', () => {
    expect(resolveFreeAppQuota({}, 0)).toBe('unlimited');
    expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: undefined }, 7)).toBe('unlimited');
  });

  it('treats an empty or blank value as absent', () => {
    for (const raw of ['', '   ']) {
      expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: raw }, 3)).toBe('unlimited');
    }
  });

  it('allows an install below the limit', () => {
    expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: '3' }, 1)).toEqual({
      limit: 3,
      used: 1,
      allowed: true,
    });
  });

  it('denies the next FREE install for an account at the limit (RULE-cloud-10)', () => {
    // `PLAY_FREE_APP_QUOTA=1` é a configuração do smoke da Phase 4: o segundo
    // FREE é negado antes de qualquer download.
    expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: '1' }, 1)).toEqual({
      limit: 1,
      used: 1,
      allowed: false,
    });
  });

  it('denies above the limit and reports the real usage', () => {
    // `used > limit` acontece quando o operador reduz a quota de uma conta que
    // já instalou mais: os apps existentes seguem rodando, só o próximo é negado.
    expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: '2' }, 5)).toEqual({
      limit: 2,
      used: 5,
      allowed: false,
    });
  });

  it('accepts zero as a paid-only plan', () => {
    expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: '0' }, 0)).toEqual({
      limit: 0,
      used: 0,
      allowed: false,
    });
  });

  it('tolerates surrounding whitespace on a valid value', () => {
    expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: ' 2 ' }, 1)).toEqual({
      limit: 2,
      used: 1,
      allowed: true,
    });
  });

  it('fails closed to limit 0 on an invalid value', () => {
    for (const raw of ['abc', '-1', '2.5', '1e2', '3,0', 'unlimited', 'NaN']) {
      expect(resolveFreeAppQuota({ PLAY_FREE_APP_QUOTA: raw }, 1)).toEqual({
        limit: 0,
        used: 1,
        allowed: false,
      });
    }
  });
});

// O pré-passo dentro da action de produção: a quota só vale se ela negar antes
// de `installWizard.create`, porque a sessão do wizard é o que baixa o build.
describe('startCatalogInstall free-app quota pre-step (AC-cloud-13, RULE-cloud-10)', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    mocks.state.freeCount = 0;
    mocks.state.audits = [];
    mocks.state.mutations = [];
    mocks.prisma.app.count.mockClear();
  });

  it('denies the second FREE app of a hosted tenant with PLAY_FREE_APP_QUOTA=1 before creating the wizard session', async () => {
    vi.stubEnv('PLAY_FREE_APP_QUOTA', '1');
    mocks.state.freeCount = 1;

    const result = await startCatalogInstall('demo-app', '1.2.0', false, 'free');

    expect(result).toEqual({ ok: false, quota: { limit: 1, used: 1 } });
    // Nenhuma sessão de wizard: nada foi baixado, nenhum estado parcial nasceu.
    expect(mocks.state.mutations).toEqual([]);
    expect(mocks.redirect).not.toHaveBeenCalled();
    // Só apps precificados FREE pelo Catálogo entram na conta.
    expect(mocks.prisma.app.count).toHaveBeenCalledWith({ where: { catalogPricing: 'free' } });
  });

  it('leaves the install_denied_quota trail with the limit and the usage', async () => {
    vi.stubEnv('PLAY_FREE_APP_QUOTA', '2');
    mocks.state.freeCount = 3;

    await startCatalogInstall('demo-app', '1.2.0', false, 'free');

    expect(mocks.state.audits).toHaveLength(1);
    expect(mocks.state.audits[0]).toMatchObject({
      action: 'install_denied_quota',
      actorUserId: 'usr_owner',
      result: 'fail',
      appSlug: 'demo-app',
      metadata: { limit: 2, used: 3 },
    });
  });

  it('installs a PAID app on a tenant already at the FREE limit — paid apps never count', async () => {
    vi.stubEnv('PLAY_FREE_APP_QUOTA', '1');
    mocks.state.freeCount = 1;

    await expect(startCatalogInstall('pro-app', '3.0.0', false, 'paid')).rejects.toThrow(
      'NEXT_REDIRECT',
    );

    expect(mocks.prisma.app.count).not.toHaveBeenCalled();
    expect(mocks.state.audits).toEqual([]);
    expect(mocks.state.mutations.at(-1)).toMatchObject({
      procedure: 'installWizard.create',
      input: { appSlug: 'pro-app', pricing: 'paid' },
    });
    expect(mocks.redirect).toHaveBeenCalledWith('/install/wizard?sessionId=sess-1');
  });

  it('installs a FREE app below the limit', async () => {
    vi.stubEnv('PLAY_FREE_APP_QUOTA', '3');
    mocks.state.freeCount = 1;

    await expect(startCatalogInstall('demo-app', '1.2.0', false, 'free')).rejects.toThrow(
      'NEXT_REDIRECT',
    );

    expect(mocks.state.audits).toEqual([]);
    expect(mocks.state.mutations.at(-1)).toMatchObject({
      procedure: 'installWizard.create',
      input: { appSlug: 'demo-app', pricing: 'free' },
    });
  });

  it('a self-hosted VPS without the variable installs FREE apps without counting anything', async () => {
    mocks.state.freeCount = 42;

    await expect(startCatalogInstall('demo-app', '1.2.0', false, 'free')).rejects.toThrow(
      'NEXT_REDIRECT',
    );

    expect(mocks.state.audits).toEqual([]);
    expect(mocks.state.mutations.at(-1)).toMatchObject({ procedure: 'installWizard.create' });
  });
});

// A negação precisa de texto publicado nos dois dicionários: um card que cai
// na chave crua não explica limite nenhum (AC-cloud-13).
describe('quota copy (AC-cloud-13)', () => {
  const KEYS = ['usage', 'exceeded.title', 'exceeded.body', 'exceeded.removeCta', 'exceeded.subscribeCta'];

  for (const locale of ['pt-BR', 'en'] as const) {
    it(`publishes the quota copy in ${locale}`, () => {
      const dict = JSON.parse(
        readFileSync(join(__dirname, '..', '..', 'i18n', 'messages', `${locale}.json`), 'utf8'),
      ) as Record<string, unknown>;
      for (const key of KEYS) {
        const value = `catalog.quota.${key}`
          .split('.')
          .reduce<unknown>(
            (acc, part) =>
              typeof acc === 'object' && acc !== null
                ? (acc as Record<string, unknown>)[part]
                : undefined,
            dict,
          );
        expect(typeof value === 'string' && value.trim().length > 0).toBe(true);
      }
    });
  }
});
