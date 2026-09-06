import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// auth-servico-embarcado Phase 1 — a página Serviços contra IF-ase-01 e
// IF-ase-02 simulados: o gate de sessão (AC-ase-29), os estados da página
// (AC-ase-02, incluindo o estado em curso), a composição dos três sinais de
// atenção (AC-ase-03, F13), os dois caminhos do modal de reinício (AC-ase-04,
// RULE-ase-04) e o bloqueio do gerenciador sem HTTPS (AC-ase-30, RULE-ase-13).
// Nenhum Bearer atravessa para o browser (RULE-ase-02).

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    result: { ok: true; data: unknown } | { ok: false; errorMessage: string; code?: string };
    calls: Array<{ procedure: string; input: unknown }>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    result: { ok: true, data: {} },
    calls: [],
  };

  const record = async (procedure: string, input: unknown) => {
    state.calls.push({ procedure, input });
    return state.result;
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(record),
    queryCall: vi.fn(record),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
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

// O card usa `next/link`; fora do runtime do Next o Link vira a âncora que
// ele mesmo renderizaria, preservando o `href` que os testes medem.
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) =>
    createElement('a', { href }, children),
}));

// A cópia que os componentes consomem, espelhando as entradas que esta
// unidade entrega em `i18n/messages/*.json`. Uma chave pedida pelo componente
// e não declarada aqui lança em vez de renderizar o caminho da chave.
const translations = {
  common: { cancel: 'Cancelar' },
  services: {
    auth: {
      name: 'Auth',
      description: 'Serviço de identidade embarcado.',
      state: {
        checking: 'Verificando…',
        active: 'Ativo',
        stopped: 'Parado',
        error: 'Erro',
        awaiting_setup: 'Aguardando setup',
        restarting: 'Reiniciando…',
      },
      meta: {
        version: 'Versão',
        versionUnknown: 'desconhecida',
        domain: 'Domínio',
        domainUnset: 'sem domínio definido',
        httpsOn: 'HTTPS',
        httpsOff: 'HTTP',
        database: 'Banco',
        databaseUnknown: 'desconhecido',
      },
      signals: {
        title: 'Sinais de atenção',
        serviceDown: 'O serviço Auth está fora do ar.',
        databaseDown: 'O banco do Auth está fora do ar.',
        failedBindings: '{count} apps com vínculo falhado',
        httpOnly: '{hostname} está sem HTTPS.',
        httpOnlyNoDomain: 'O domínio do Auth ainda não foi definido — sem HTTPS.',
        managerBlocked: 'Sem HTTPS, o gerenciador fica bloqueado.',
        retryNow: 'Tentar agora',
        retrying: 'Tentando…',
        retryFailed: 'A nova tentativa falhou.',
      },
      actions: {
        restart: 'Reiniciar',
        recover: 'Recuperar conexão',
        openManager: 'Abrir gerenciador',
      },
      restartDialog: {
        title: 'Reiniciar o serviço Auth',
        consequence: 'Logins e sessões ficam indisponíveis por alguns segundos.',
        confirm: 'Reiniciar o serviço',
        restarting: 'Reiniciando…',
      },
      errors: {
        unreachable: 'Não foi possível consultar o estado do Auth.',
        restartFailed: 'O reinício não completou.',
        recoverFailed: 'A recuperação falhou.',
        restart_unavailable: 'Reinício indisponível — reexecute o instalador.',
        unit_failed: 'A unit falhou.',
        caddy_unavailable: 'O Caddy não respondeu.',
      },
    },
  },
};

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
    }, translations);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return interpolate(message, values);
  },
}));

import {
  getAuthServiceStatus,
  recoverAuthConnection,
  restartAuthService,
  retryAuthCertificate,
  type AuthServiceStatus,
} from '../../lib/auth-service-actions.js';

type CardModule = typeof import('../../components/features/AuthServiceCard.js');
type DialogModule = typeof import('../../components/features/AuthServiceRestartDialog.js');

let cardModule: CardModule;
let dialogModule: DialogModule;

beforeAll(async () => {
  // O Vitest do painel preserva JSX e as primitivas contam com o runtime
  // automático do Next. O React global vale só para este renderer Node.
  (globalThis as typeof globalThis & { React: typeof React }).React = React;
  cardModule = await import('../../components/features/AuthServiceCard.js');
  dialogModule = await import('../../components/features/AuthServiceRestartDialog.js');
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.sessionId = 'sess-owner';
  mocks.state.activeSession = { ownerUserId: 'usr_owner' };
  mocks.state.result = { ok: true, data: {} };
  mocks.state.calls = [];
});

function statusWire(overrides: Record<string, unknown> = {}) {
  return {
    state: 'active',
    version: '1.4.2',
    publicUrl: 'https://auth.example.com',
    https: true,
    databaseProvider: 'mariadb',
    signals: [],
    ...overrides,
  };
}

function status(overrides: Partial<AuthServiceStatus> = {}): AuthServiceStatus {
  return {
    state: 'active',
    version: '1.4.2',
    publicUrl: 'https://auth.example.com',
    https: true,
    databaseProvider: 'mariadb',
    signals: [],
    ...overrides,
  };
}

function renderCard(props: Partial<Parameters<CardModule['AuthServiceCard']>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(cardModule.AuthServiceCard, { status: null, ...props }),
  );
}

/** O `disabled` que o React renderiza, separado das utilities `disabled:`. */
function isDisabled(html: string, label: string) {
  const tag = html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];
  if (!tag) throw new Error(`no button labelled "${label}" in the rendered card`);
  return /\sdisabled=""/.test(tag);
}

describe('session gate (AC-ase-29)', () => {
  it('every Serviços action sends whoever has no owner session back to the login', async () => {
    mocks.state.sessionId = undefined;

    await expect(getAuthServiceStatus()).rejects.toMatchObject({ path: '/login' });
    await expect(restartAuthService()).rejects.toMatchObject({ path: '/login' });
    await expect(recoverAuthConnection()).rejects.toMatchObject({ path: '/login' });
    await expect(retryAuthCertificate()).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.queryCall).not.toHaveBeenCalled();
  });

  it('the route itself lives inside the authenticated group whose layout redirects to the login', () => {
    const page = readFileSync(
      join(PANEL_ROOT, 'app', '(panel)', 'services', 'page.tsx'),
      'utf8',
    );
    const layout = readFileSync(join(PANEL_ROOT, 'app', '(panel)', 'layout.tsx'), 'utf8');

    expect(page).toContain('AuthServiceCard');
    expect(layout).toContain("redirect('/login')");
  });
});

describe('service status (AC-ase-02, IF-ase-01)', () => {
  it('maps the active state with version from /health, public URL and database engine from /ready', async () => {
    mocks.state.result = { ok: true, data: statusWire() };

    await expect(getAuthServiceStatus()).resolves.toEqual({
      ok: true,
      status: {
        state: 'active',
        version: '1.4.2',
        publicUrl: 'https://auth.example.com',
        https: true,
        databaseProvider: 'mariadb',
        signals: [],
      },
    });
    expect(mocks.state.calls).toEqual([{ procedure: 'authService.status', input: undefined }]);
  });

  it('a stopped service is a successful answer with the fields that survived, never a crash', async () => {
    mocks.state.result = {
      ok: true,
      data: statusWire({ state: 'stopped', version: null, databaseProvider: null }),
    };

    await expect(getAuthServiceStatus()).resolves.toMatchObject({
      ok: true,
      status: { state: 'stopped', version: null, databaseProvider: null },
    });
  });

  it('awaiting_setup passes through as its own state', async () => {
    mocks.state.result = { ok: true, data: statusWire({ state: 'awaiting_setup' }) };

    await expect(getAuthServiceStatus()).resolves.toMatchObject({
      ok: true,
      status: { state: 'awaiting_setup' },
    });
  });

  it('an unreachable internal API degrades to an error the page can show', async () => {
    mocks.state.result = { ok: false, errorMessage: 'internal API unreachable' };

    await expect(getAuthServiceStatus()).resolves.toEqual({
      ok: false,
      errorMessage: 'internal API unreachable',
    });
  });

  it('RULE-ase-02: fields beyond the mapped contract never cross to the browser — no Bearer, ever', async () => {
    mocks.state.result = {
      ok: true,
      data: statusWire({
        ownerBearer: 'Bearer secret-token',
        internalAdminUrl: 'http://127.0.0.1:9701',
      }),
    };

    const result = await getAuthServiceStatus();
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('Bearer');
    expect(serialized).not.toContain('9701');
    expect(Object.keys(result.status ?? {})).toEqual([
      'state',
      'version',
      'publicUrl',
      'https',
      'databaseProvider',
      'signals',
    ]);
  });
});

describe('attention signals (AC-ase-03, F13)', () => {
  it('composes the three signals: availability, failed bindings with the apps, and the HTTP-only domain', async () => {
    mocks.state.result = {
      ok: true,
      data: statusWire({
        state: 'stopped',
        https: false,
        signals: [
          { kind: 'service_down', cause: 'service_unreachable' },
          { kind: 'binding_failed', count: 2, apps: ['flow-deck', 'notas'] },
          { kind: 'domain_insecure', cause: 'certificate_pending' },
        ],
      }),
    };

    await expect(getAuthServiceStatus()).resolves.toMatchObject({
      ok: true,
      status: {
        signals: [
          { kind: 'service_down', cause: 'service_unreachable' },
          { kind: 'binding_failed', count: 2, apps: ['flow-deck', 'notas'] },
          { kind: 'domain_insecure', cause: 'certificate_pending' },
        ],
      },
    });
  });

  it('an absent signal is absent — and an unknown or empty one is dropped instead of rendered', async () => {
    mocks.state.result = {
      ok: true,
      data: statusWire({
        signals: [
          { kind: 'future_signal', detail: 'x' },
          { kind: 'binding_failed', count: 0, apps: [] },
        ],
      }),
    };

    await expect(getAuthServiceStatus()).resolves.toMatchObject({
      ok: true,
      status: { signals: [] },
    });
  });
});

describe('restart and recover (AC-ase-04, IF-ase-02)', () => {
  it('confirming restarts through the audited procedure — the actor travels on the transport, never in the body (SF-04)', async () => {
    mocks.state.result = { ok: true, data: { ok: true, state: 'active' } };

    await expect(restartAuthService()).resolves.toEqual({ ok: true, state: 'active' });
    expect(mocks.state.calls).toEqual([
      { procedure: 'authService.restart', input: undefined },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/services');
  });

  it('surfaces each refusal reason instead of pretending the restart happened (BR-ase-17)', async () => {
    mocks.state.result = { ok: true, data: { ok: false, reason: 'restart_unavailable' } };
    await expect(restartAuthService()).resolves.toEqual({
      ok: false,
      reason: 'restart_unavailable',
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    mocks.state.result = { ok: true, data: { ok: false, reason: 'unit_failed', message: 'Job failed' } };
    await expect(restartAuthService()).resolves.toEqual({
      ok: false,
      reason: 'unit_failed',
      errorMessage: 'Job failed',
    });

    mocks.state.result = { ok: false, errorMessage: 'internal API unreachable' };
    await expect(restartAuthService()).resolves.toEqual({
      ok: false,
      errorMessage: 'internal API unreachable',
    });
  });

  it('recover republishes the route through its own audited procedure', async () => {
    mocks.state.result = { ok: true, data: { ok: true, state: 'active' } };

    await expect(recoverAuthConnection()).resolves.toEqual({ ok: true, state: 'active' });
    expect(mocks.state.calls).toEqual([
      { procedure: 'authService.recover', input: undefined },
    ]);
  });

  it('AC-ase-30: "tentar agora" triggers the certificate retry that already exists', async () => {
    mocks.state.result = { ok: true, data: { job: { outcome: 'processed' } } };

    await expect(retryAuthCertificate()).resolves.toEqual({ ok: true });
    expect(mocks.state.calls).toEqual([{ procedure: 'certs.refresh', input: undefined }]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/services');
  });
});

describe('restart dialog — the two paths (AC-ase-04, RULE-ase-04)', () => {
  it('cancelling closes and never acts; confirming acts exactly once', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const actions = dialogModule.restartDialogActions(
      { onClose, onConfirm },
      { restarting: false },
    );

    actions.cancel();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    expect(actions.confirm()).toEqual({ allowed: true, blockedBy: null });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('an in-flight restart blocks both paths — no double restart from a second click', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const actions = dialogModule.restartDialogActions(
      { onClose, onConfirm },
      { restarting: true },
    );

    actions.cancel();
    expect(actions.confirm()).toEqual({ allowed: false, blockedBy: 'restarting' });
    expect(onClose).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('names the service and the consequence in the design-system modal', () => {
    const html = renderToStaticMarkup(
      createElement(dialogModule.AuthServiceRestartDialog, {
        open: true,
        restarting: false,
        onClose: () => {},
        onConfirm: () => {},
      }),
    );

    expect(html).toMatch(/^<dialog[^>]*data-open="true"/);
    expect(html).toContain('Reiniciar o serviço Auth');
    expect(html).toContain('Logins e sessões ficam indisponíveis por alguns segundos.');
    expect(html).toContain('Cancelar</button>');
    expect(html).toContain('Reiniciar o serviço</button>');
  });

  it('never falls back to a native browser dialog', () => {
    for (const file of [
      'components/features/AuthServiceRestartDialog.tsx',
      'components/features/AuthServiceCard.tsx',
    ]) {
      const source = readFileSync(join(PANEL_ROOT, ...file.split('/')), 'utf8');
      expect(source, `${file} must not fall back to a native dialog`).not.toMatch(
        /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/,
      );
    }
  });
});

describe('service card (AC-ase-02, AC-ase-03, AC-ase-30)', () => {
  it('with no status yet, the card shows the query in progress', () => {
    const html = renderCard();
    expect(html).toContain('data-state="checking"');
    expect(html).toContain('Verificando…');
  });

  it('active: version, domain with HTTPS, and the database engine are on screen', () => {
    const html = renderCard({ status: status() });

    expect(html).toContain('data-state="active"');
    expect(html).toContain('1.4.2');
    expect(html).toContain('https://auth.example.com');
    expect(html).toContain('>HTTPS</span>');
    expect(html).toContain('mariadb');
  });

  it('stopped: the card says so with the fields that survived, and does not break', () => {
    const html = renderCard({
      status: status({ state: 'stopped', version: null, databaseProvider: null }),
    });

    expect(html).toContain('data-state="stopped"');
    expect(html).toContain('Parado');
    expect(html).toContain('desconhecida');
  });

  it('AC-ase-03: each present signal renders, the failed-binding count leads to the app', () => {
    const html = renderCard({
      status: status({
        signals: [
          { kind: 'service_down', cause: 'database_unreachable' },
          { kind: 'binding_failed', count: 2, apps: ['flow-deck'] },
        ],
      }),
    });

    expect(html).toContain('data-signal="service-down"');
    expect(html).toContain('O banco do Auth está fora do ar.');
    expect(html).toContain('data-signal="binding-failed"');
    expect(html).toContain('2 apps com vínculo falhado');
    expect(html).toContain('href="/apps/flow-deck"');
  });

  it('AC-ase-03: an absent signal takes no space at all', () => {
    const html = renderCard({ status: status({ signals: [] }) });

    expect(html).not.toContain('data-signals');
    expect(html).not.toContain('data-signal=');
    expect(html).not.toContain('Sinais de atenção');
  });

  it('AC-ase-30: without HTTPS the manager is blocked with the warning and the retry at hand', () => {
    const html = renderCard({
      status: status({
        publicUrl: 'http://auth.example.com',
        https: false,
        signals: [{ kind: 'domain_insecure', cause: 'certificate_pending' }],
      }),
      onOpenManager: () => {},
    });

    expect(isDisabled(html, 'Abrir gerenciador')).toBe(true);
    const managerTag = html.match(/<button[^>]*>Abrir gerenciador<\/button>/)?.[0] ?? '';
    expect(managerTag).toContain('aria-describedby=');
    expect(html).toContain('auth.example.com está sem HTTPS.');
    expect(html).toContain('Sem HTTPS, o gerenciador fica bloqueado.');
    expect(html).toContain('Tentar agora</button>');
    expect(html).toContain('>HTTP</span>');
  });

  it('with HTTPS but no handoff wired yet, the manager stays disabled without the HTTP warning', () => {
    const html = renderCard({ status: status() });

    expect(isDisabled(html, 'Abrir gerenciador')).toBe(true);
    const managerTag = html.match(/<button[^>]*>Abrir gerenciador<\/button>/)?.[0] ?? '';
    expect(managerTag).not.toContain('aria-describedby=');
    expect(html).not.toContain('data-signal="domain-insecure"');
  });

  it('derives the view: restarting wins, then the state, then error, then checking', () => {
    const { deriveCardView, canOpenManager } = cardModule;

    expect(deriveCardView(status(), null, true)).toBe('restarting');
    expect(deriveCardView(status({ state: 'stopped' }), null, false)).toBe('stopped');
    expect(deriveCardView(null, 'internal API unreachable', false)).toBe('error');
    expect(deriveCardView(null, null, false)).toBe('checking');

    expect(canOpenManager(status({ https: false }), true)).toBe(false);
    expect(canOpenManager(status(), false)).toBe(false);
    expect(canOpenManager(status(), true)).toBe(true);
  });
});

// AC-ase-01 — a entrada e a página existem nos dois locales ao mesmo tempo.
describe('locale bundles (AC-ase-01)', () => {
  const bundle = (locale: 'pt-BR' | 'en') =>
    JSON.parse(
      readFileSync(join(PANEL_ROOT, 'i18n', 'messages', `${locale}.json`), 'utf8'),
    ) as Record<string, unknown>;

  const keyPaths = (value: unknown, prefix = ''): string[] => {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([key, child]) =>
      keyPaths(child, prefix ? `${prefix}.${key}` : key),
    );
  };

  it('both locales name the Serviços nav entry and carry the services namespace in key parity', () => {
    const ptBR = bundle('pt-BR');
    const en = bundle('en');

    expect((ptBR.shell as { nav: Record<string, string> }).nav.services).toBe('Serviços');
    expect((en.shell as { nav: Record<string, string> }).nav.services).toBe('Services');

    expect(keyPaths(ptBR.services).sort()).toEqual(keyPaths(en.services).sort());
  });

  it('the bundles carry every state and signal the card can show', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const services = bundle(locale).services as Record<string, never>;
      const paths = keyPaths(services);

      for (const state of [
        'checking',
        'active',
        'stopped',
        'error',
        'awaiting_setup',
        'restarting',
      ]) {
        expect(paths, `${locale}: auth.state.${state}`).toContain(`auth.state.${state}`);
      }
      for (const signal of ['serviceDown', 'databaseDown', 'failedBindings', 'httpOnly']) {
        expect(paths, `${locale}: auth.signals.${signal}`).toContain(`auth.signals.${signal}`);
      }
    }
  });

  // BR-ase-17 / AC-ase-04: the "restart unavailable" cause names the installer
  // and never the unit; the sudoers cause of the superseded mechanism is gone.
  it('both locales carry the restart_unavailable cause asking for the installer, and no sudo_denied', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const errors = (bundle(locale).services as { auth: { errors: Record<string, string> } })
        .auth.errors;
      expect(errors.restart_unavailable, `${locale}: restart_unavailable`).toMatch(
        locale === 'pt-BR' ? /reexecute o instalador/i : /re-run the installer/i,
      );
      expect(errors.restart_unavailable).not.toMatch(/unit/i);
      expect(errors).not.toHaveProperty('sudo_denied');
    }
  });
});
