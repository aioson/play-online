import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React, { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// gateway-ia-central Phase 2 — o cartão "IA da plataforma" no detalhe do app
// (CAP-gic-owner-state; AC-gic-23, AC-gic-24, AC-gic-25, AC-gic-29).
//
// O cartão renderizado pelo renderer do React com a cópia real do catálogo
// pt-BR; as actions do servidor são as de verdade, com o core, o aioson.com e
// a sessão simulados — é por elas que se prova o que viaja e o que não viaja.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

function loadMessages(locale: 'pt-BR' | 'en'): Record<string, unknown> {
  return JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'));
}

const messages = loadMessages('pt-BR');

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = path.split('.').reduce<unknown>((value, part) => {
      if (typeof value !== 'object' || value === null) return undefined;
      return (value as Record<string, unknown>)[part];
    }, messages);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return Object.entries(values ?? {}).reduce(
      (result, [name, value]) => result.replace(`{${name}}`, String(value)),
      message,
    );
  },
}));

const mocks = vi.hoisted(() => ({
  queryCall: vi.fn(),
  mutationCall: vi.fn(),
  fetchMarketplaceCatalog: vi.fn(),
  resolveOwnerBearer: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { path });
  }),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/internal-api.js', () => ({ queryCall: mocks.queryCall, mutationCall: mocks.mutationCall }));
vi.mock('../../lib/aioson-com-client.js', () => ({ fetchMarketplaceCatalog: mocks.fetchMarketplaceCatalog }));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: mocks.resolveOwnerBearer,
  aiosonComBaseUrl: () => 'https://aioson.com',
}));
vi.mock('../../lib/session.js', () => ({ getSession: vi.fn(async () => ({ sessionId: 'sess-dono' })) }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId() {
      return { ownerUserId: 'usr_dono' };
    }
  },
}));

import type { AiPlatformState, AiPlatformStatusView } from '../../lib/ai-platform-actions.js';

type CardModule = typeof import('../../components/features/AiPlatformCard.js');
type ActionsModule = typeof import('../../lib/ai-platform-actions.js');
let card: CardModule;
let actions: ActionsModule;

beforeAll(async () => {
  (globalThis as typeof globalThis & { React: typeof React }).React = React;
  card = await import('../../components/features/AiPlatformCard.js');
  actions = await import('../../lib/ai-platform-actions.js');
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveOwnerBearer.mockResolvedValue({ ok: true, bearer: 'BEARER-CANARIO-DO-DONO' });
  mocks.fetchMarketplaceCatalog.mockResolvedValue({
    ok: true,
    apps: [{ slug: 'atendimento-pwa', subscribeUrl: 'https://aioson.com/apps/atendimento-pwa/assinar' }],
  });
});

const view = (state: AiPlatformState, subscribeUrl: string | null = null): AiPlatformStatusView => ({ state, subscribeUrl });

function renderCard(status: AiPlatformStatusView, extra: Partial<Parameters<CardModule['AiPlatformCardView']>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(card.AiPlatformCardView, {
      status,
      busy: false,
      failure: null,
      notice: null,
      onReconnect: () => {},
      onVerify: () => {},
      ...extra,
    }),
  );
}

function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  return [node, ...elements((node.props as { children?: ReactNode }).children)];
}

describe('os estados do cartão (AC-gic-23)', () => {
  it.each([
    ['active', 'Ativa', 'cada resposta entregue conta na franquia', null],
    ['no_subscription', 'Sem assinatura do app', 'assinatura dele não está ativa', 'Assine'],
    ['exhausted', 'Franquia e extras esgotados', 'compra de extras é feita dentro do próprio app', null],
    ['paused', 'Pausada pelo fornecedor', 'O fornecedor da IA pausou este app', null],
    ['not_linked', 'Instalação não vinculada', 'não confirmou esta instalação como sua', null],
    ['no_credential', 'Sem credencial', 'ainda não tem a credencial da IA da plataforma', 'Reconectar IA'],
    ['unavailable', 'Indisponível', 'não está respondendo agora', 'Verificar de novo'],
  ] as const)('AC-gic-23: "%s" mostra o estado em texto, a causa e a ação da tabela', (state, label, cause, action) => {
    const html = renderCard(view(state, state === 'no_subscription' ? 'https://aioson.com/apps/atendimento-pwa/assinar' : null));

    expect(html).toContain(`data-ai-platform-state="${state}"`);
    expect(html).toContain(label);
    expect(html).toContain(cause);
    if (action) expect(html).toContain(`>${action}<`);
    else {
      expect(html).not.toContain('<button');
      expect(html).not.toContain('<a ');
    }
  });

  it('"Assine" leva ao endereço do catálogo; sem ele, o cartão não inventa um link', () => {
    expect(renderCard(view('no_subscription', 'https://aioson.com/apps/atendimento-pwa/assinar'))).toContain(
      'href="https://aioson.com/apps/atendimento-pwa/assinar"',
    );
    const withoutUrl = renderCard(view('no_subscription'));
    expect(withoutUrl).not.toContain('<a ');
    expect(withoutUrl).not.toContain('<button');
  });

  it('AC-gic-29: oculto não renderiza nada', () => {
    expect(renderCard(view('hidden'))).toBe('');
  });

  it('AC-gic-24: o botão mostra o progresso enquanto a ação roda, e a falha aparece como alerta', () => {
    const busy = renderCard(view('no_credential'), { busy: true });
    expect(busy).toContain('Reconectando…');
    expect(busy).toMatch(/<button[^>]*disabled=""/);

    const failed = renderCard(view('no_credential'), { failure: 'O fornecedor da IA não respondeu. Tente de novo em instantes.' });
    expect(failed).toContain('role="alert"');
    expect(failed).toContain('não respondeu');
  });
});

describe('"Reconectar IA" — o modal (AC-gic-24, status-change-confirmation)', () => {
  const baseProps = { titleId: 'ai-title', appSlug: 'atendimento-pwa', busy: false, onCancel: () => {}, onConfirm: () => {} };

  it('AC-gic-24: o modal avisa que o app vai reiniciar, e o verbo vem depois de cancelar', () => {
    const html = renderToStaticMarkup(createElement(card.ReconnectConfirmBody, baseProps));

    expect(html).toContain('Reconectar IA — atendimento-pwa');
    expect(html).toContain('reinicia o app');
    expect(html).toContain('nenhum dado se perde');
    expect(html).toMatch(/>Cancelar<\/button>.*data-ai-platform-confirm=""[^>]*>Reconectar IA<\/button>/s);
  });

  it('AC-gic-24: cancelar chama só onCancel; confirmar, só onConfirm', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const buttons = elements(card.ReconnectConfirmBody({ ...baseProps, onCancel, onConfirm })).filter(
      (element) => typeof (element.props as { onClick?: unknown }).onClick === 'function',
    );
    const confirmButton = buttons.find((element) => 'data-ai-platform-confirm' in (element.props as object))!;
    const cancelButton = buttons.find((element) => element !== confirmButton)!;

    (cancelButton.props as { onClick: () => void }).onClick();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    (confirmButton.props as { onClick: () => void }).onClick();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('o botão do cartão pede a confirmação; o de verificar vai direto, sem modal', () => {
    const onReconnect = vi.fn();
    const onVerify = vi.fn();
    const find = (state: AiPlatformState) =>
      elements(card.AiPlatformCardView({ status: view(state), busy: false, failure: null, notice: null, onReconnect, onVerify })).find(
        (element) => typeof (element.props as { onClick?: unknown }).onClick === 'function',
      )!;

    (find('no_credential').props as { onClick: () => void }).onClick();
    (find('unavailable').props as { onClick: () => void }).onClick();

    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(onVerify).toHaveBeenCalledTimes(1);
  });

  it('AC-gic-24: o resultado da reconexão vira o estado novo, o aviso de reinício ou o motivo', () => {
    const current = view('no_credential');

    expect(card.applyReconnectResult(current, { ok: true, restarted: true, status: view('active') })).toMatchObject({
      status: { state: 'active' },
      noticeKey: 'reconnected',
    });
    expect(card.applyReconnectResult(current, { ok: true, restarted: false, status: view('no_subscription') })).toMatchObject({
      noticeKey: 'reconnectedNotRunning',
    });
    // AC-gic-29: o operador não serve o app — o cartão some.
    expect(card.applyReconnectResult(current, { ok: false, reason: 'not_served', errorMessage: 'x' }).status.state).toBe('hidden');
    expect(card.applyReconnectResult(current, { ok: false, reason: 'unavailable', errorMessage: 'sem resposta' })).toEqual({
      status: current,
      noticeKey: null,
      failureKey: 'failure.unavailable',
      failureDetail: 'sem resposta',
    });
  });

  it('a ação oferecida segue a tabela do PRD', () => {
    expect(card.aiPlatformActionFor(view('no_credential'))).toBe('reconnect');
    expect(card.aiPlatformActionFor(view('unavailable'))).toBe('verify');
    expect(card.aiPlatformActionFor(view('no_subscription', 'https://x'))).toBe('subscribe');
    for (const state of ['active', 'exhausted', 'paused', 'not_linked'] as const) {
      expect(card.aiPlatformActionFor(view(state))).toBeNull();
    }
  });
});

describe('as actions do cartão (AC-gic-23, AC-gic-24, RULE-gic-01)', () => {
  it('o estado vem do core; "Assine" vem do catálogo, só quando falta assinatura', async () => {
    mocks.queryCall.mockResolvedValue({ ok: true, data: { state: 'no_subscription' } });
    expect(await actions.getAiPlatformStatus('atendimento-pwa')).toEqual({
      state: 'no_subscription',
      subscribeUrl: 'https://aioson.com/apps/atendimento-pwa/assinar',
    });

    mocks.queryCall.mockResolvedValue({ ok: true, data: { state: 'active' } });
    mocks.fetchMarketplaceCatalog.mockClear();
    expect(await actions.getAiPlatformStatus('atendimento-pwa')).toEqual({ state: 'active', subscribeUrl: null });
    expect(mocks.fetchMarketplaceCatalog).not.toHaveBeenCalled();
  });

  it('core fora do ar é "Indisponível", nunca um cartão que some', async () => {
    mocks.queryCall.mockResolvedValue({ ok: false, status: 0, errorMessage: 'ECONNREFUSED' });
    expect(await actions.getAiPlatformStatus('atendimento-pwa')).toEqual({ state: 'unavailable', subscribeUrl: null });
  });

  it('AC-gic-24: reconectar manda ao core só o app e o dono — nenhum Bearer atravessa', async () => {
    mocks.mutationCall.mockResolvedValue({ ok: true, data: { ok: true, restarted: true, state: 'active' } });

    const result = await actions.reconnectAiPlatformAction('atendimento-pwa');

    expect(result).toEqual({ ok: true, restarted: true, status: { state: 'active', subscribeUrl: null } });
    expect(mocks.mutationCall).toHaveBeenCalledWith('apps.reconnectAiPlatform', { slug: 'atendimento-pwa', actorUserId: 'usr_dono' });
    expect(JSON.stringify(mocks.mutationCall.mock.calls)).not.toContain('BEARER-CANARIO-DO-DONO');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/atendimento-pwa');
  });

  it('AC-gic-24: a recusa do core volta como motivo tipado', async () => {
    mocks.mutationCall.mockResolvedValue({ ok: true, data: { ok: false, reason: 'unavailable', message: 'o fornecedor da IA não respondeu a tempo' } });

    expect(await actions.reconnectAiPlatformAction('atendimento-pwa')).toEqual({
      ok: false,
      reason: 'unavailable',
      errorMessage: 'o fornecedor da IA não respondeu a tempo',
    });
  });

  it('AC-gic-24: "Verificar de novo" só lê — nenhuma mutação sai', async () => {
    mocks.queryCall.mockResolvedValue({ ok: true, data: { state: 'active' } });

    expect(await actions.verifyAiPlatformAction('atendimento-pwa')).toEqual({ state: 'active', subscribeUrl: null });
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });
});

describe('paridade de chaves de apps.aiPlatform (AC-gic-25)', () => {
  function keyPaths(node: unknown, prefix = ''): string[] {
    if (typeof node !== 'object' || node === null) return [prefix];
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
      keyPaths(value, prefix ? `${prefix}.${key}` : key),
    );
  }

  it('AC-gic-25: pt-BR e en declaram exatamente as mesmas chaves', () => {
    const pt = ((loadMessages('pt-BR').apps as Record<string, unknown>).aiPlatform) as unknown;
    const en = ((loadMessages('en').apps as Record<string, unknown>).aiPlatform) as unknown;

    const ptKeys = keyPaths(pt).sort();
    expect(ptKeys.length).toBeGreaterThan(20);
    expect(keyPaths(en).sort()).toEqual(ptKeys);
  });
});
