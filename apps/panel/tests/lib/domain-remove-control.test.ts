import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// auth-servico-embarcado — o controle de remoção de domínio em Domínios
// (CAP-ase-origin-sync, AC-ase-14 segunda metade, correção QA-ASE-403).
//
// O que estas provas cobrem é exatamente o que faltava quando o QA reprovou:
// a ação de remoção existia e ninguém a alcançava. Aqui os dois caminhos do
// modal são exercitados (`status-change-confirmation` exige os dois), o
// mapeamento do resultado é fixado — inclusive o caso em que o domínio sai e
// a origem não — e a página de Domínios é lida para provar que o controle está
// montado por linha, ligado à action que sincroniza.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

/** As mensagens que o painel realmente embarca — não uma fixture paralela. */
const messages = JSON.parse(
  readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8'),
) as Record<string, unknown>;

function interpolate(message: string, values?: Record<string, unknown>) {
  return Object.entries(values ?? {}).reduce(
    (result, [key, value]) => result.replace(`{${key}}`, String(value)),
    message,
  );
}

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = path.split('.').reduce<unknown>((value, part) => {
      if (typeof value !== 'object' || value === null) return undefined;
      return (value as Record<string, unknown>)[part];
    }, messages);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return interpolate(message, values);
  },
}));

// A server action não é o objeto desta prova; o que importa aqui é que o
// controle a alcance. O comportamento dela — `proxy.unbind` seguido da
// sincronização de origens — vive em `domain-actions.test.ts`.
const unbindDomainAction = vi.hoisted(() => vi.fn());
vi.mock('../../lib/domain-actions.js', () => ({ unbindDomainAction }));

import {
  DomainRemoveControl,
  domainRemoveActions,
  removeOutcome,
  requestDomainRemoval,
} from '../../components/features/DomainRemoveControl.js';

describe('domain removal — the two paths of the modal (AC-ase-14, status-change-confirmation)', () => {
  it('cancelling closes and never removes; confirming removes exactly once', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const actions = domainRemoveActions({ onClose, onConfirm }, { removing: false });

    actions.cancel();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    expect(actions.confirm()).toEqual({ allowed: true, blockedBy: null });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('a removal in flight blocks both paths — no second unbind from a double click', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const actions = domainRemoveActions({ onClose, onConfirm }, { removing: true });

    actions.cancel();
    expect(actions.confirm()).toEqual({ allowed: false, blockedBy: 'removing' });
    expect(onClose).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('the guard never acts on its own — only the confirm path reaches onConfirm', () => {
    const onConfirm = vi.fn();
    expect(requestDomainRemoval({ removing: true }, onConfirm)).toEqual({
      allowed: false,
      blockedBy: 'removing',
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('what the operator is told after the removal (AC-ase-14, AC-ase-15)', () => {
  it('a clean removal is done — the origin left the Auth in the same operation', () => {
    expect(removeOutcome({ ok: true, originSync: { status: 'synced' } })).toEqual({
      kind: 'done',
    });
  });

  it('an app without a binding is done too — there was no origin to retract', () => {
    expect(removeOutcome({ ok: true, originSync: { status: 'skipped' } })).toEqual({
      kind: 'done',
    });
  });

  it('QA-ASE-403: the domain went and the origin did not — the operator is told, not left guessing', () => {
    expect(
      removeOutcome({
        ok: true,
        originSync: { status: 'origin_pending', reason: 'unavailable' },
      }),
    ).toEqual({ kind: 'origin_pending' });
  });

  it('a failed unbind carries its cause', () => {
    expect(removeOutcome({ ok: false, errorMessage: 'caddy admin refused' })).toEqual({
      kind: 'failed',
      errorMessage: 'caddy admin refused',
    });
    expect(removeOutcome({ ok: false })).toEqual({ kind: 'failed' });
  });
});

describe('the confirmation is a design-system modal, never a browser dialog', () => {
  it('names the hostname and the consequence before offering the destructive action', () => {
    const html = renderToStaticMarkup(
      createElement(DomainRemoveControl, {
        slug: 'flow-deck',
        hostname: 'loja.example.com',
      }),
    );

    expect(html).toContain('<dialog');
    expect(html).toContain('Remover loja.example.com?');
    // A consequência nomeia as duas metades de AC-ase-14: o domínio para de
    // responder e o login por ele passa a ser recusado.
    expect(html).toContain('a origem sai do vínculo do app flow-deck no Auth');
    expect(html).toContain('passa a ser recusado');
    expect(html).toContain('Remover domínio');
    expect(html).toContain('Cancelar');
  });

  it('the Domains page mounts the control per row and nothing calls the browser confirm', () => {
    const page = readFileSync(
      join(PANEL_ROOT, 'app', '(panel)', 'domains', 'page.tsx'),
      'utf8',
    );

    expect(page).toContain('DomainRemoveControl');
    expect(page).toMatch(/slug=\{d\.app\.slug\}\s+hostname=\{d\.hostname\}/);

    const control = readFileSync(
      join(PANEL_ROOT, 'components', 'features', 'DomainRemoveControl.tsx'),
      'utf8',
    );
    expect(control).toContain("from '../ui/dialog.js'");
    // Nenhuma chamada global a `confirm`/`alert`/`prompt` — só chamadas com
    // receptor (`actions.confirm()`) escapam, que é o que o modal usa.
    expect(control).not.toMatch(/(^|[^.\w])(confirm|alert|prompt)\s*\(/);
    // A remoção passa pela action que sincroniza as origens, não por
    // `proxy.unbind` cru — é o que separa esta correção do defeito.
    expect(control).toContain('unbindDomainAction');
  });
});
