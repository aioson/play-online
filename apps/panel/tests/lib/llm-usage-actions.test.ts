import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// gateway-ia-central Phase 1 — as actions da seção Consumo e a fronteira do
// deployment administrativo (CAP-gic-operator-usage, AC-gic-18, AC-gic-22,
// RULE-gic-11).
//
// A superfície não existe num Play de cliente: sem `HOSTING_ADMIN_SURFACE`, a
// página é 404, o menu não ganha item e nenhuma chamada sai deste processo —
// nem para descobrir que ela não existe.

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    const err = new Error('NEXT_REDIRECT');
    Object.assign(err, { path });
    throw err;
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  revalidatePath: vi.fn(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: mocks.notFound }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('../../lib/session.js', () => ({ getSession: vi.fn(async () => ({ sessionId: 'sess-operador' })) }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === 'sess-operador' ? { sessionId } : null;
    }
  },
}));

import { listAiUsage, pauseAiUsageAction, resumeAiUsageAction } from '../../lib/llm-actions.js';
import { resolveChannelConfig } from '../../lib/channel-config.js';
import { LLM_ADMIN_ITEM, navItemsFor } from '../../lib/nav-items.js';

const ROW = {
  accountId: 'acc-lanchonete',
  email: 'dona@lanchonete.test',
  appSlug: 'atendimento-pwa',
  installations: [],
  allowanceTotal: 1000,
  allowanceRemaining: 999,
  extraRemaining: 0,
  pendingDeliveries: 0,
  lastUsedAt: null,
  state: 'paused',
};

const fetchMock = vi.fn();
const savedEnv = { ...process.env };

function adminEnv() {
  process.env.HOSTING_ADMIN_SURFACE = 'true';
  process.env.HOSTING_API_URL = 'http://hosting-api:5191/';
  process.env.HOSTING_API_KEY = 'operator-key-0123456789abcdef';
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  delete process.env.HOSTING_ADMIN_SURFACE;
  delete process.env.HOSTING_API_URL;
  delete process.env.HOSTING_API_KEY;
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...savedEnv };
});

describe('fora do deployment administrativo (AC-gic-22, RULE-gic-11)', () => {
  it('AC-gic-22: nenhuma chamada sai — listar, pausar e retomar respondem sem superfície', async () => {
    expect(await listAiUsage()).toMatchObject({ ok: false });
    expect(await pauseAiUsageAction('acc-lanchonete', 'atendimento-pwa')).toMatchObject({ ok: false });
    expect(await resumeAiUsageAction('acc-lanchonete', 'atendimento-pwa')).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('AC-gic-22: a página de Conexões LLM, que carrega a seção Consumo, responde 404', async () => {
    const { default: LlmConnectionsPage } = await import('../../app/(panel)/settings/llm/page.js');
    await expect(LlmConnectionsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AC-gic-22: o menu não ganha item — nem num Play de cliente, nem no do operador', () => {
    const config = resolveChannelConfig({});
    const client = navItemsFor(config);
    const operator = navItemsFor(config, { llmAdmin: true });

    expect(client.map((item) => item.href)).not.toContain(LLM_ADMIN_ITEM.href);
    // No deployment do operador a seção vive dentro de Conexões LLM: a única
    // entrada a mais é a que já existia.
    expect(operator.length - client.length).toBe(1);
    expect(operator.filter((item) => item.href.startsWith('/settings/llm'))).toEqual([LLM_ADMIN_ITEM]);
  });
});

describe('no deployment administrativo (AC-gic-18, IF-gic-05)', () => {
  it('lista o consumo pela rota administrativa, com a chave e com tempo máximo', async () => {
    adminEnv();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ rows: [ROW] }), { status: 200 }));

    const result = await listAiUsage();

    expect(result).toEqual({ ok: true, rows: [ROW] });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://hosting-api:5191/admin/ai/usage');
    expect(init).toMatchObject({ method: 'GET', headers: { 'x-hosting-api-key': 'operator-key-0123456789abcdef' } });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('AC-gic-18: pausar e retomar mandam só conta e app, e atualizam a página', async () => {
    adminEnv();
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ row: ROW }), { status: 200 }));

    expect(await pauseAiUsageAction('acc-lanchonete', 'atendimento-pwa')).toEqual({ ok: true, row: ROW });
    expect(await resumeAiUsageAction('acc-lanchonete', 'atendimento-pwa')).toEqual({ ok: true, row: ROW });

    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)]);
    expect(calls).toEqual([
      ['http://hosting-api:5191/admin/ai/usage/pause', 'POST', { accountId: 'acc-lanchonete', appSlug: 'atendimento-pwa' }],
      ['http://hosting-api:5191/admin/ai/usage/resume', 'POST', { accountId: 'acc-lanchonete', appSlug: 'atendimento-pwa' }],
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/settings/llm');
  });

  it('uma recusa do serviço volta como motivo, sem atualizar a página', async () => {
    adminEnv();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'not_found', message: 'nenhum consumo registrado para esta conta e app' }), {
        status: 404,
      }),
    );

    expect(await pauseAiUsageAction('acc-nada', 'atendimento-pwa')).toEqual({
      ok: false,
      errorMessage: 'nenhum consumo registrado para esta conta e app',
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('um serviço que não responde a tempo vira mensagem legível, não uma tela girando', async () => {
    adminEnv();
    fetchMock.mockRejectedValue(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));

    expect(await listAiUsage()).toEqual({ ok: false, errorMessage: 'o serviço de hosting não respondeu a tempo' });
  });

  it('sem sessão viva, manda para o login antes de qualquer chamada', async () => {
    adminEnv();
    const { getSession } = await import('../../lib/session.js');
    vi.mocked(getSession).mockResolvedValueOnce({ sessionId: undefined } as never);

    await expect(pauseAiUsageAction('acc-lanchonete', 'atendimento-pwa')).rejects.toMatchObject({ path: '/login' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
