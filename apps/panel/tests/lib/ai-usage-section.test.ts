import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React, { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// gateway-ia-central Phase 1 — a seção Consumo (CAP-gic-operator-usage,
// AC-gic-19, AC-gic-20, AC-gic-21, AC-gic-25).
//
// A cópia é a do catálogo de verdade (`i18n/messages/pt-BR.json`): uma chave
// que o componente pede e o catálogo não tem estoura aqui, em vez de virar
// texto cru na tela do operador.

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

// O componente importa as actions do servidor; aqui elas são espiãs, e o
// teste prova que só a confirmação chega até elas.
const actions = vi.hoisted(() => ({
  pauseAiUsageAction: vi.fn(async () => ({ ok: true as const, row: {} })),
  resumeAiUsageAction: vi.fn(async () => ({ ok: true as const, row: {} })),
}));
vi.mock('../../lib/llm-actions.js', () => actions);

import type { AiUsageRowView } from '../../lib/llm-actions.js';

type SectionModule = typeof import('../../components/features/AiUsageSection.js');
let section: SectionModule;

beforeAll(async () => {
  (globalThis as typeof globalThis & { React: typeof React }).React = React;
  section = await import('../../components/features/AiUsageSection.js');
});

function row(overrides: Partial<AiUsageRowView> = {}): AiUsageRowView {
  return {
    accountId: 'acc-lanchonete',
    email: 'dona@lanchonete.test',
    appSlug: 'atendimento-pwa',
    installations: [{ kind: 'hosted', label: 'lanchonete', lastUsedAt: '2026-09-10T12:30:00.000Z', revoked: false }],
    allowanceTotal: 1000,
    allowanceRemaining: 799,
    extraRemaining: 499,
    pendingDeliveries: 2,
    lastUsedAt: '2026-09-10T12:30:00.000Z',
    state: 'active',
    ...overrides,
  };
}

function renderRow(value: AiUsageRowView) {
  return renderToStaticMarkup(createElement(section.UsageRow, { row: value, onAction: () => {} }));
}

/** Todos os elementos de uma árvore devolvida por um componente sem estado. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elements(props.children)];
}

describe('uma linha por (conta, app) (AC-gic-19)', () => {
  it('AC-gic-19: mostra cliente, app, instalação, franquia usada e total, extras, pendentes e último uso', () => {
    const html = renderRow(row());

    expect(html).toContain('dona@lanchonete.test');
    expect(html).toContain('atendimento-pwa');
    expect(html).toContain('hospedada · lanchonete');
    expect(html).toContain('201 de 1000 usadas');
    expect(html).toContain('>499<');
    expect(html).toContain('>2<');
    expect(html).toContain('2026-09-10 12:30');
    expect(html).toContain('data-usage-row="acc-lanchonete atendimento-pwa"');
  });

  it('AC-gic-19: conta com duas instalações lista as duas, com o rótulo de cada uma', () => {
    const html = renderRow(
      row({
        installations: [
          { kind: 'hosted', label: 'lanchonete', lastUsedAt: null, revoked: false },
          { kind: 'vps', label: 'play-vps-7f2c', lastUsedAt: null, revoked: true },
        ],
      }),
    );

    expect(html).toContain('hospedada · lanchonete');
    expect(html).toContain('VPS · play-vps-7f2c (revogada)');
  });

  it('AC-gic-19: sem e-mail, a linha mostra o id da conta', () => {
    const html = renderRow(row({ email: null, installations: [], lastUsedAt: null }));
    expect(html).toContain('acc-lanchonete');
    expect(html).toContain('nenhuma instalação');
    expect(html).toContain('nunca');
  });

  it.each([
    ['active', 'Ativa', 'Pausar IA'],
    ['paused', 'Pausada', 'Retomar IA'],
    ['subscription_inactive', 'Assinatura inativa', 'Pausar IA'],
    ['exhausted', 'Esgotada', 'Pausar IA'],
    ['revoked', 'Revogada', null],
  ] as const)('AC-gic-21: o estado "%s" aparece em texto — %s — com a ação certa', (state, label, verb) => {
    const html = renderRow(row({ state }));

    expect(html).toContain(`data-usage-state="${state}"`);
    expect(html).toContain(`>${label}<`);
    if (verb) expect(html).toContain(`>${verb}</button>`);
    else expect(html).not.toContain('<button');
  });

  it('AC-gic-21: o botão da linha nomeia cliente e app no nome acessível', () => {
    expect(renderRow(row())).toContain('aria-label="Pausar IA de dona@lanchonete.test em atendimento-pwa"');
    expect(renderRow(row({ state: 'paused' }))).toContain(
      'aria-label="Retomar IA de dona@lanchonete.test em atendimento-pwa"',
    );
  });

  it('AC-gic-20: a linha só mostra os campos que conhece — nada de conteúdo de conversa', () => {
    const rogue = { ...row(), lastPrompt: 'CANARIO-PROMPT', lastReply: 'CANARIO-RESPOSTA' } as AiUsageRowView;
    const html = renderRow(rogue);
    expect(html).not.toContain('CANARIO');
  });
});

describe('lista vazia e leitura que falhou (AC-gic-21)', () => {
  it('AC-gic-21: a lista vazia explica que nenhum app pediu IA ainda', () => {
    const html = renderToStaticMarkup(createElement(section.AiUsageSection, { rows: [] }));
    expect(html).toContain('Nenhum app pediu IA ainda');
  });

  it('a falha de leitura é outro texto, e não é confundida com lista vazia', () => {
    const html = renderToStaticMarkup(
      createElement(section.AiUsageSection, { rows: null, unavailableReason: 'o serviço de hosting não respondeu a tempo' }),
    );
    expect(html).toContain('Não foi possível ler o consumo agora');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('Nenhum app pediu IA ainda');
  });

  it('renderizar a seção com linhas não chama ação nenhuma, e o modal nasce fechado', () => {
    const html = renderToStaticMarkup(createElement(section.AiUsageSection, { rows: [row(), row({ appSlug: 'agenda-pwa' })] }));
    expect(html).toContain('data-open="false"');
    expect(actions.pauseAiUsageAction).not.toHaveBeenCalled();
    expect(actions.resumeAiUsageAction).not.toHaveBeenCalled();
  });
});

describe('o modal de confirmação (AC-gic-21, status-change-confirmation)', () => {
  const baseProps = {
    titleId: 'usage-title',
    row: row(),
    busy: false,
    errorMessage: null,
    onCancel: () => {},
    onConfirm: () => {},
  };

  it('AC-gic-21: título com cliente e app, uma linha dizendo que é reversível, cancelar e o verbo', () => {
    const html = renderToStaticMarkup(createElement(section.UsageConfirmBody, { ...baseProps, kind: 'pause' }));

    expect(html).toContain('id="usage-title"');
    expect(html).toContain('Pausar IA — dona@lanchonete.test · atendimento-pwa');
    expect(html).toContain('É reversível');
    expect(html).toContain('>Cancelar</button>');
    expect(html).toMatch(/data-usage-confirm="pause"[^>]*>Pausar IA<\/button>/);
  });

  it('retomar tem o próprio título, a própria consequência e o próprio verbo', () => {
    const html = renderToStaticMarkup(createElement(section.UsageConfirmBody, { ...baseProps, kind: 'resume' }));
    expect(html).toContain('Retomar IA — dona@lanchonete.test · atendimento-pwa');
    expect(html).toContain('com a franquia e os extras que ele já tinha');
    expect(html).toContain('É reversível');
    expect(html).toMatch(/data-usage-confirm="resume"[^>]*>Retomar IA<\/button>/);
  });

  it('AC-gic-21: o caminho de cancelar chama só onCancel; o de confirmar, só onConfirm', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const tree = section.UsageConfirmBody({ ...baseProps, kind: 'pause', onCancel, onConfirm });
    const buttons = elements(tree).filter((element) => typeof (element.props as { onClick?: unknown }).onClick === 'function');
    const confirmButton = buttons.find((element) => (element.props as Record<string, unknown>)['data-usage-confirm']);
    const cancelButton = buttons.find((element) => element !== confirmButton);

    (cancelButton!.props as { onClick: () => void }).onClick();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    (confirmButton!.props as { onClick: () => void }).onClick();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('enquanto a ação roda, os dois botões ficam desabilitados e o verbo mostra o progresso', () => {
    const html = renderToStaticMarkup(createElement(section.UsageConfirmBody, { ...baseProps, kind: 'pause', busy: true }));
    expect(html).toContain('Pausando…');
    expect(html.match(/<button[^>]*\sdisabled=""/g)).toHaveLength(2);
  });

  it('uma falha aparece no modal como alerta, com o motivo', () => {
    const html = renderToStaticMarkup(
      createElement(section.UsageConfirmBody, { ...baseProps, kind: 'pause', errorMessage: 'HTTP 503' }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Não foi possível concluir: HTTP 503');
  });

  it('AC-gic-21: confirmar chama a action do verbo com a conta e o app da linha', async () => {
    await section.runUsageAction({ kind: 'pause', row: row() });
    expect(actions.pauseAiUsageAction).toHaveBeenCalledWith('acc-lanchonete', 'atendimento-pwa');

    await section.runUsageAction({ kind: 'resume', row: row({ accountId: 'acc-padaria', appSlug: 'agenda-pwa' }) });
    expect(actions.resumeAiUsageAction).toHaveBeenCalledWith('acc-padaria', 'agenda-pwa');
  });

  it('o clique que chega junto com a abertura do modal não confirma — é o fim de um duplo clique', () => {
    expect(section.isConfirmArmed(1_000, 1_000 + section.CONFIRM_ARM_MS - 1)).toBe(false);
    expect(section.isConfirmArmed(1_000, 1_000 + section.CONFIRM_ARM_MS)).toBe(true);
  });

  it('a linha revogada não oferece ação; pausada oferece retomar', () => {
    expect(section.usageActionFor('revoked')).toBeNull();
    expect(section.usageActionFor('paused')).toBe('resume');
    expect(section.usageActionFor('exhausted')).toBe('pause');
  });

  it('o botão da linha dispara o pedido de confirmação com o verbo certo', () => {
    const onAction = vi.fn();
    const tree = section.UsageRow({ row: row({ state: 'paused' }), onAction });
    const button = elements(tree).find((element) => typeof (element.props as { onClick?: unknown }).onClick === 'function');

    (button!.props as { onClick: () => void }).onClick();
    expect(onAction).toHaveBeenCalledWith('resume');
    expect(actions.resumeAiUsageAction).not.toHaveBeenCalledWith('acc-lanchonete', 'atendimento-pwa');
  });
});

describe('paridade de chaves de settings.aiUsage (AC-gic-25)', () => {
  function keyPaths(node: unknown, prefix = ''): string[] {
    if (typeof node !== 'object' || node === null) return [prefix];
    return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
      keyPaths(value, prefix ? `${prefix}.${key}` : key),
    );
  }

  it('AC-gic-25: pt-BR e en declaram exatamente as mesmas chaves', () => {
    const pt = (loadMessages('pt-BR').settings as Record<string, unknown>).aiUsage;
    const en = (loadMessages('en').settings as Record<string, unknown>).aiUsage;

    const ptKeys = keyPaths(pt).sort();
    expect(ptKeys.length).toBeGreaterThan(20);
    expect(keyPaths(en).sort()).toEqual(ptKeys);
  });
});
