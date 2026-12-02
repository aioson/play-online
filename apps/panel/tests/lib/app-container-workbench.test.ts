import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import messages from '../../i18n/messages/pt-BR.json';
import { ReachStrip } from '../../components/features/workbench/ReachStrip.js';
import { AppDatabaseAccessState, AppDatabaseEmptyState } from '../../components/features/workbench/WorkbenchStates.js';

vi.mock('next-intl', async (original) => {
  const { createTranslator } = await original<typeof import('next-intl')>();
  return {
    useTranslations: (namespace: keyof typeof messages) => createTranslator({ locale: 'pt-BR', messages, namespace }),
  };
});

describe('Docker workbench states', () => {
  it('AC-vad-04 and AC-vad-32: renders the three reach paths and stacks them in a narrow workspace', () => {
    const html = renderToStaticMarkup(createElement(ReachStrip, { state: 'ready' }));
    expect(html).toContain('Fechado. Nenhuma porta aberta');
    expect(html).toContain('Bancada pela rede do app');
    expect(html).toContain('Túnel SSH');
    expect(html).toContain('@max-[899px]:grid-cols-1');
  });

  it('AC-vad-01 and AC-vad-34: explains the empty catalog and announces preparation', () => {
    const empty = renderToStaticMarkup(createElement(AppDatabaseEmptyState));
    expect(empty).toContain('Nenhum app com banco ainda');
    expect(empty).toContain('Quando você publicar um app');
    const preparing = renderToStaticMarkup(createElement(AppDatabaseAccessState, { state: 'preparing', app: 'Loja', failed: false, onRetry: vi.fn() }));
    expect(preparing).toContain('Preparando o acesso…');
    expect(preparing).toContain('aria-busy="true"');
    expect(preparing).toContain('motion-reduce:animate-none');
  });

  it('AC-vad-12 and AC-vad-34: sends a stopped database to Services and retries unreachable access', () => {
    const stopped = renderToStaticMarkup(createElement(AppDatabaseAccessState, { state: 'stopped', app: 'Loja', failed: false, onRetry: vi.fn() }));
    expect(stopped).toContain('O banco de Loja está parado');
    expect(stopped).toContain('href="/services"');
    expect(stopped).toContain('role="status"');
    const unreachable = renderToStaticMarkup(createElement(AppDatabaseAccessState, { state: 'unreachable', app: 'Loja', failed: false, onRetry: vi.fn() }));
    expect(unreachable).toContain('O banco não respondeu');
    expect(unreachable).toContain('Tentar de novo');
    expect(unreachable).toContain('role="alert"');
  });
});
