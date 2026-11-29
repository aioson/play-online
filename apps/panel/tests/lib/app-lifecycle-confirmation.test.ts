import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import pt from '../../i18n/messages/pt-BR.json';
import en from '../../i18n/messages/en.json';

function translator(namespace: string, bundle = pt) {
  return (key: string, values?: Record<string, string>) => {
    const result = `${namespace}.${key}`.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown>)[part], bundle);
    if (typeof result !== 'string') throw new Error(`missing translation ${namespace}.${key}`);
    return Object.entries(values ?? {}).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, value), result);
  };
}
vi.mock('next-intl', () => ({ useTranslations: (namespace: string) => translator(namespace) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => createElement('a', { href }, children) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const actions = vi.hoisted(() => ({ startAppAction: vi.fn(), stopAppAction: vi.fn(), restartAppAction: vi.fn() }));
vi.mock('../../lib/app-actions.js', () => actions);
import { AppActionsMenu, appActionConfirmCopy } from '../../components/features/AppActionsMenu.js';
import { DeploySection } from '../../components/features/DeploySection.js';
import { BackgroundConfirmDialog, confirmDialogActions } from '../../components/features/background/BackgroundConfirmDialog.js';

describe('app lifecycle confirmation (AC-CRP-09)', () => {
  it.each(['start', 'stop', 'restart'] as const)('names %s and the selected app in both locales', (action) => {
    for (const bundle of [pt, en]) {
      const copy = appActionConfirmCopy(action, 'flow-deck', translator('apps.actions', bundle));
      const html = renderToStaticMarkup(createElement(BackgroundConfirmDialog, { open: true, ...copy, onCancel: vi.fn(), onConfirm: vi.fn() }));
      expect(html).toContain('<dialog');
      expect(html).toContain('flow-deck');
      expect(html).toContain(copy.consequence);
      expect(html).toMatch(/data-act="confirm-ok"[^>]*disabled/);
    }
  });

  it('cancel and the shared close path keep the backend untouched; confirm fires once when armed', () => {
    const close = vi.fn();
    const mutation = vi.fn();
    const unarmed = confirmDialogActions({ onCancel: close, onConfirm: mutation }, { armed: false, pending: false });
    unarmed.cancel();
    unarmed.confirm();
    expect(close).toHaveBeenCalledTimes(1);
    expect(mutation).not.toHaveBeenCalled();
    confirmDialogActions({ onCancel: close, onConfirm: mutation }, { armed: true, pending: false }).confirm();
    expect(mutation).toHaveBeenCalledTimes(1);
    confirmDialogActions({ onCancel: close, onConfirm: mutation }, { armed: true, pending: true }).confirm();
    expect(mutation).toHaveBeenCalledTimes(1);
  });

  it('rendering app and redeploy controls never emits a mutation', () => {
    const deploy = vi.fn();
    renderToStaticMarkup(createElement(AppActionsMenu, { slug: 'flow-deck', status: 'running' }));
    const html = renderToStaticMarkup(createElement(DeploySection, { slug: 'flow-deck', gitRepoUrl: 'https://github.com/acme/flow-deck', gitBranch: 'main', gitLastCommit: null, deployHistory: [], deployAction: deploy }));
    expect(html).toContain('Publicar novamente flow-deck?');
    expect(deploy).not.toHaveBeenCalled();
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
  });
});
