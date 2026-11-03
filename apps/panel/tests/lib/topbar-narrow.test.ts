import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// play-vivo (CAP-pv-runs-screen, AC-pv-43) — at 360 px a long VPS hostname is
// cut with an ellipsis inside the topbar instead of widening the page; the
// full name stays available on hover. Measured end to end by the runs-screen
// walkthrough at 360 px on the dev-vps bench.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('../../components/features/UserMenu.js', () => ({ UserMenu: () => null }));

import { Topbar } from '../../components/features/Topbar.js';

describe('Topbar at narrow widths (AC-pv-43)', () => {
  it('lets the hostname shrink and truncate, keeping the full name in its title', () => {
    const hostname = 'vps-muito-longo-de-um-cliente-com-dominio-enorme.exemplo.com.br';
    const html = renderToStaticMarkup(createElement(Topbar, { hostname }));
    expect(html).toMatch(/class="flex min-w-0 items-center gap-2"/);
    expect(html).toMatch(/class="min-w-0 truncate text-sm text-muted"[^>]*title="vps-muito-longo/);
    expect(html).toMatch(/class="shrink-0 font-semibold"/);
  });

  it('wraps the header instead of widening the page', () => {
    const html = renderToStaticMarkup(createElement(Topbar, { hostname: 'vps' }));
    expect(html).toMatch(/<header class="flex min-h-14 flex-wrap /);
  });
});
