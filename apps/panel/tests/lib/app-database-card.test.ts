import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// banco-do-app (CAP-bda-settings, AC-bda-09, AC-bda-10, AC-bda-11) — the card
// "Banco do app" rendered with the real pt-BR catalog: the four origins, never
// a password; "Criar banco" only without a database and without an engine to
// pick; every change behind a design-system modal whose two paths are proven;
// the progress and the outcome in text.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useFormatter: () => actual.createFormatter({ locale: 'pt-BR', timeZone: 'UTC' }),
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), redirect: vi.fn() }));
vi.mock('../../lib/database-actions.js', () => ({
  applyAppMigrationsAction: vi.fn(),
  connectExternalDatabaseAction: vi.fn(),
  createAppDatabaseAction: vi.fn(),
  createAppDumpAction: vi.fn(),
  registerExternalDatabaseAction: vi.fn(),
  removeDatabaseForAppAction: vi.fn(),
  testAppDatabaseConnectionAction: vi.fn(),
}));

import { confirmActions, CreateDatabaseDialog, ApplyMigrationsDialog, RemoveContainerDialog } from '../../components/features/AppDatabaseDialogs.js';
import { dumpDownloadHref, ManagedDatabaseCard, migrationsSummary, outcomeText } from '../../components/features/ManagedDatabaseCard.js';
import type { AppDatabaseStatusView } from '../../lib/database-actions.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'apps.detail.database' as never }) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;
const tWizard = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'wizard' as never }) as unknown as typeof t;

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function card(status: AppDatabaseStatusView | null) {
  return renderToStaticMarkup(createElement(ManagedDatabaseCard, { appSlug: 'db-probe', status }));
}

const NONE: AppDatabaseStatusView = {
  kind: 'none',
  canCreate: true,
  canConnectExternal: false,
  playServer: { available: true, engine: 'mariadb' },
  hasMigrations: true,
};

describe('the card — the four origins (AC-bda-09)', () => {
  it('AC-bda-09: the card is "Banco do app" now, and an app without a database offers "Criar banco" with no engine to pick', () => {
    const html = card(NONE);
    expect(text(html)).toContain('Banco do app');
    expect(text(html)).not.toContain('Banco gerenciado');
    expect(text(html)).toContain('Este app ainda não tem banco.');
    expect(html).toContain('data-app-database-action="create"');
    expect(html).not.toMatch(/<select/);
  });

  it('AC-bda-09: a database the Play created — name, engine and "servidor do Play", and no "Criar banco"', () => {
    const html = card({
      kind: 'play_server',
      name: 'aioson_app_db_probe',
      engine: 'mariadb',
      hostLabel: '127.0.0.1',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: true,
    });
    expect(text(html)).toContain('Banco aioson_app_db_probe');
    expect(text(html)).toContain('Motor MariaDB');
    expect(text(html)).toContain('Onde fica servidor do Play');
    expect(html).not.toContain('data-app-database-action="create"');
    expect(html).toContain('data-app-database-action="apply"');
  });

  it('AC-bda-09 (QA-BDA-01): the app_<slug> the Repository channel created is on "servidor do Play" too — not a connection the Play did not create', () => {
    const html = card({
      kind: 'play_server',
      name: 'app_db_probe',
      engine: 'mariadb',
      hostLabel: '127.0.0.1',
      channel: 'repository',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: true,
    });
    expect(html).toContain('data-kind="play_server"');
    expect(text(html)).toContain('Banco app_db_probe');
    expect(text(html)).toContain('Onde fica servidor do Play');
    expect(text(html)).not.toContain('conexão que o Play não criou');
    expect(html).not.toContain('data-app-database-action="create"');
  });

  it('AC-bda-09: a container created before this feature is "container gerenciado" and removable', () => {
    const html = card({
      kind: 'container',
      name: 'app_flow_deck',
      engine: 'postgresql',
      hostLabel: 'aioson-db-flow-deck-db',
      containerId: '30',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: false,
    });
    expect(text(html)).toContain('Onde fica container gerenciado');
    expect(text(html)).toContain('Motor PostgreSQL');
    expect(html).toContain('data-app-database-action="remove"');
    expect(html).not.toContain('data-app-database-action="apply"');
  });

  it('AC-bda-09: a DATABASE_URL the Play did not create is named by its host only', () => {
    const html = card({
      kind: 'external',
      name: 'loja',
      engine: 'mysql',
      hostLabel: 'db.exemplo.com',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: true,
    });
    expect(text(html)).toContain('conexão que o Play não criou, em db.exemplo.com');
    expect(html).not.toMatch(/mysql:\/\//);
  });

  it('RULE-bda-08: a Play that cannot create databases offers the external connection, with the reason', () => {
    const html = card({ kind: 'none', canCreate: false, canConnectExternal: true, playServer: { available: false, reason: 'no_privilege', engine: 'mariadb' }, hasMigrations: true });
    expect(text(html)).toContain('Este Play não tem permissão para criar bancos no servidor.');
    expect(html).toContain('data-database-connection-field');
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*data-app-database-action="connect"/);
    expect(html).not.toContain('data-app-database-action="create"');
  });

  it('a SQLite app says it needs no database server; a core that did not answer does not break the page', () => {
    expect(text(card({ kind: 'none', canCreate: false, canConnectExternal: false, playServer: { available: false, reason: 'file_database' }, hasMigrations: false }))).toContain(
      'Este app guarda os dados num arquivo (SQLite)',
    );
    expect(text(card(null))).toContain('Não foi possível ler o banco deste app agora.');
  });
});

describe('the modals — both paths (AC-bda-10, AC-bda-11, status-change-confirmation)', () => {
  it('cancelling closes and never acts; confirming acts once; a running action blocks both', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    const idle = confirmActions({ onClose, onConfirm }, { busy: false });
    idle.cancel();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(idle.confirm()).toBe(true);
    expect(onConfirm).toHaveBeenCalledOnce();

    const running = confirmActions({ onClose, onConfirm }, { busy: true });
    running.cancel();
    expect(running.confirm()).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
    expect(onConfirm).toHaveBeenCalledOnce();

    // The typed confirmation gates the removal.
    expect(confirmActions({ onClose, onConfirm }, { busy: false, allowed: false }).confirm()).toBe(false);
    expect(onConfirm).toHaveBeenCalledOnce();

    // The second click of the double click that opened the modal does not confirm it.
    expect(confirmActions({ onClose, onConfirm }, { busy: false, isArmed: () => false }).confirm()).toBe(false);
    expect(confirmActions({ onClose, onConfirm }, { busy: false, isArmed: () => true }).confirm()).toBe(true);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('AC-bda-10: "Criar banco para db-probe?" names the app and the consequence, on the design-system modal', () => {
    const html = renderToStaticMarkup(createElement(CreateDatabaseDialog, { open: true, appSlug: 'db-probe', busy: false, onClose: vi.fn(), onConfirm: vi.fn() }));
    expect(html).toContain('<dialog');
    expect(text(html)).toContain('Criar banco para db-probe?');
    expect(text(html)).toContain('Um banco novo é criado no servidor do Play, as migrations do app são aplicadas e o app reinicia.');
    expect(text(html)).toContain('Cancelar');
    expect(html).toContain('data-app-database-confirm="create"');
  });

  // QA-BDA-03: with nothing pending nothing is applied and the app keeps
  // running — the consequence says when it restarts.
  it('AC-bda-11: "Aplicar migrations" says the change is not undone automatically and the app restarts when one is applied', () => {
    const html = renderToStaticMarkup(createElement(ApplyMigrationsDialog, { open: true, appSlug: 'db-probe', busy: false, onClose: vi.fn(), onConfirm: vi.fn() }));
    expect(text(html)).toContain('Aplicar migrations em db-probe?');
    expect(text(html)).toContain('não são desfeitas automaticamente');
    expect(text(html)).toContain('O app reinicia se alguma migration for aplicada.');
  });

  it('AC-bda-09: removing a container asks for the name typed before the destructive verb is enabled', () => {
    const blocked = renderToStaticMarkup(
      createElement(RemoveContainerDialog, { open: true, appSlug: 'flow-deck', databaseName: 'app_flow_deck', typed: '', onTypedChange: vi.fn(), busy: false, onClose: vi.fn(), onConfirm: vi.fn() }),
    );
    expect(text(blocked)).toContain('Remover o banco app_flow_deck?');
    expect(text(blocked)).toContain('DELETE flow-deck-db');
    expect(blocked).toMatch(/<button[^>]*\sdisabled=""[^>]*data-app-database-confirm="remove"/);

    const typed = renderToStaticMarkup(
      createElement(RemoveContainerDialog, { open: true, appSlug: 'flow-deck', databaseName: 'app_flow_deck', typed: 'DELETE flow-deck-db', onTypedChange: vi.fn(), busy: false, onClose: vi.fn(), onConfirm: vi.fn() }),
    );
    expect(typed).not.toMatch(/<button[^>]*\sdisabled=""[^>]*data-app-database-confirm="remove"/);
  });

  it('no browser dialog anywhere in the card or its modals', () => {
    for (const file of ['ManagedDatabaseCard.tsx', 'AppDatabaseDialogs.tsx']) {
      const source = readFileSync(join(PANEL_ROOT, 'components', 'features', file), 'utf8');
      expect(source, file).not.toMatch(/(^|[^.\w])(confirm|alert|prompt)\s*\(/);
    }
  });
});

describe('what the card says after a change (AC-bda-10, AC-bda-11)', () => {
  it('AC-bda-10: "Banco criado e migrations aplicadas"', () => {
    expect(outcomeText('create', { ok: true, applied: 1, restarted: true }, t, tWizard)).toEqual({ tone: 'success', text: 'Banco criado e migrations aplicadas' });
  });

  it('AC-bda-11: the count of applied migrations, or "Nenhuma migration pendente"', () => {
    expect(outcomeText('apply', { ok: true, applied: 3, restarted: true }, t, tWizard)).toEqual({ tone: 'success', text: '3 migrations aplicadas' });
    expect(outcomeText('apply', { ok: true, applied: 1, restarted: true }, t, tWizard)).toEqual({ tone: 'success', text: '1 migration aplicada' });
    expect(outcomeText('apply', { ok: true, applied: 0, restarted: false }, t, tWizard)).toEqual({ tone: 'success', text: 'Nenhuma migration pendente' });
  });

  it('AC-bda-11: a failed migration is named with its error; the create failure says nothing was left behind', () => {
    expect(
      outcomeText('apply', { ok: false, reason: 'migration_failed', failedMigration: '20260911000003_broken', message: 'syntax error near NOT VALID' }, t, tWizard),
    ).toEqual({ tone: 'error', text: 'A migration 20260911000003_broken falhou. syntax error near NOT VALID' });
    expect(outcomeText('create', { ok: false, reason: 'already_exists' }, t, tWizard)).toEqual({ tone: 'error', text: 'Este app já tem banco.' });
    expect(outcomeText('apply', { ok: false, reason: 'targets_play_database' }, t, tWizard)?.text).toContain('aponta para o banco do próprio Play');
  });

  it('a stopped app is told it will use the database on its next start', () => {
    expect(outcomeText('create', { ok: true, applied: 1, restarted: false }, t, tWizard)?.text).toBe(
      'Banco criado e migrations aplicadas. O app não está rodando e usa o banco no próximo início.',
    );
  });
});

describe('"Abrir na bancada" (bancos-gerenciados, AC-bgr-06, RULE-bgr-02)', () => {
  it('AC-bgr-06: a database the Play knows links to the workbench with that database selected', () => {
    const html = card({
      kind: 'play_server',
      name: 'aioson_app_db_probe',
      engine: 'mariadb',
      hostLabel: '127.0.0.1',
      workbenchKey: 'app:db-probe',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: true,
    });
    expect(html).toMatch(/<a[^>]*data-app-database-action="workbench"[^>]*>/);
    expect(html).toContain('href="/workbench?db=app%3Adb-probe"');
    expect(text(html)).toContain('Abrir na bancada');
  });

  it('AC-bgr-47: a container database created before the servers opens in the workbench too', () => {
    const html = card({
      kind: 'container',
      name: 'appdb',
      engine: 'postgresql',
      hostLabel: 'demo-db.db.internal',
      containerId: '70',
      workbenchKey: 'container:70',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: false,
    });
    expect(html).toContain('href="/workbench?db=container%3A70"');
  });

  it('RULE-bgr-02: a DATABASE_URL the Play never registered has no key, so no link', () => {
    const html = card({
      kind: 'external',
      name: 'crm',
      engine: 'postgresql',
      hostLabel: 'db.example.com',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: true,
    });
    expect(html).not.toContain('data-app-database-action="workbench"');
    expect(text(html)).not.toContain('Abrir na bancada');
  });
});

// bancos-gerenciados (CAP-bgr-card-app, AC-bgr-18, AC-bgr-19, RULE-bgr-02):
// the migrations applied and pending, "Aplicar migrations" off without a
// pending one, "Baixar dump" for a database the Play keeps, and "Registrar
// para abrir na bancada" for a DATABASE_URL it never recorded.
describe('the card — migrations, dump and register (AC-bgr-18, AC-bgr-19)', () => {
  const KEPT: AppDatabaseStatusView = {
    kind: 'play_server',
    name: 'aioson_app_db_probe',
    engine: 'mariadb',
    hostLabel: '127.0.0.1',
    workbenchKey: 'app:db-probe',
    canCreate: false,
    canConnectExternal: false,
    playServer: { available: false },
    hasMigrations: true,
    appliedCount: 1,
    pendingMigrations: ['20260911000002_note_done', '20260911000003_tags'],
  };

  it('AC-bgr-19: counts the applied migrations and names the pending ones, with the apply on', () => {
    const html = card(KEPT);
    expect(text(html)).toContain('1 aplicada · 2 pendentes');
    expect(html).toContain('data-app-database-pending="2"');
    expect(text(html)).toContain('20260911000002_note_done');
    expect(text(html)).toContain('20260911000003_tags');
    expect(html).not.toMatch(/data-app-database-action="apply"[^>]*disabled/);
  });

  it('AC-bgr-19: without a pending migration, "Aplicar migrations" is off and says so', () => {
    const html = card({ ...KEPT, appliedCount: 3, pendingMigrations: [] });
    expect(text(html)).toContain('3 aplicadas · nenhuma pendente');
    expect(text(html)).toContain('Nenhuma migration pendente');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-app-database-action="apply"|<button[^>]*data-app-database-action="apply"[^>]*disabled=""/);
  });

  it('AC-bgr-19: a database that did not answer has no invented count', () => {
    expect(migrationsSummary({}, t)).toBe('não foi possível ler agora');
    expect(text(card({ ...KEPT, appliedCount: undefined, pendingMigrations: undefined } as AppDatabaseStatusView))).toContain('não foi possível ler agora');
  });

  it('AC-bgr-18: "Baixar dump" for a database the Play keeps, never for one it does not', () => {
    expect(card(KEPT)).toContain('data-app-database-action="dump"');
    expect(text(card(KEPT))).toContain('Baixar dump');
    const external = card({ ...KEPT, kind: 'external', workbenchKey: 'app:db-probe' });
    expect(external).not.toContain('data-app-database-action="dump"');
    expect(dumpDownloadHref('42')).toBe('/api/dumps/download?id=42');
  });

  it('RULE-bgr-02: a DATABASE_URL the Play never recorded offers "Registrar para abrir na bancada"', () => {
    const html = card({ ...KEPT, kind: 'external', workbenchKey: undefined, hostLabel: 'db.example.com' } as AppDatabaseStatusView);
    expect(html).toContain('data-app-database-action="register"');
    expect(text(html)).toContain('Registrar para abrir na bancada');
    expect(html).not.toContain('data-app-database-action="workbench"');
  });

  it('AC-bgr-19: the modal of "Aplicar migrations" names what it applies', () => {
    const html = renderToStaticMarkup(createElement(ApplyMigrationsDialog, { open: true, appSlug: 'db-probe', pending: KEPT.pendingMigrations ?? null, busy: false, onClose: vi.fn(), onConfirm: vi.fn() }));
    expect(html).toContain('data-app-database-dialog-pending="2"');
    expect(text(html)).toContain('20260911000003_tags');
  });

  it('a registered connection says it opens in the workbench now', () => {
    expect(outcomeText('register', { ok: true, applied: 0, restarted: false }, t, tWizard)).toEqual({ tone: 'success', text: 'Banco registrado. Ele já abre na bancada.' });
  });
});

describe('"Criar banco" on the server of the app engine (bancos-gerenciados, AC-bgr-28)', () => {
  it('AC-bgr-28: with PostgreSQL missing, the card says "Criar banco" installs it first, and the modal says so', () => {
    const html = card({ ...NONE, plan: 'install_server', serverKey: 'postgresql', playServer: { available: true, engine: 'postgresql' } });
    expect(text(html).replace(/&quot;/g, '"')).toContain('Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play. "Criar banco" instala antes.');
    expect(html).toContain('data-app-database-action="create"');
    const dialog = renderToStaticMarkup(
      createElement(CreateDatabaseDialog, { open: true, appSlug: 'queue-probe', busy: false, onClose: vi.fn(), onConfirm: vi.fn(), installEngine: 'PostgreSQL' }),
    );
    expect(text(dialog)).toContain('O Play instala o PostgreSQL (pacote da distribuição, escutando só em 127.0.0.1), cria nele um banco e um usuário só deste app');
  });

  it('AC-bgr-28 (QA-BGR-F2): reloaded while the server installs, the card shows that install from where it is', () => {
    const serverJob = {
      id: '28',
      serverKey: 'postgresql' as const,
      operation: 'install' as const,
      state: 'running' as const,
      step: 'package' as const,
      steps: [{ step: 'requested' as const, at: '', detail: '' }, { step: 'package' as const, at: '', detail: 'postgresql' }],
      error: null,
      createdAt: '',
      finishedAt: null,
    };
    const html = card({ ...NONE, plan: 'install_server', serverKey: 'postgresql', playServer: { available: true, engine: 'postgresql' }, serverJob });
    expect(html).toContain('data-app-database-install');
    expect(text(html)).toContain('Instalando o pacote postgresql da distribuição');
  });

  it('AC-bgr-26: a database on the server the Play installed reads "PostgreSQL deste Play" and opens in the workbench', () => {
    const html = card({
      kind: 'installed_server',
      name: 'aioson_app_queue_probe',
      engine: 'postgresql',
      hostLabel: '127.0.0.1',
      workbenchKey: 'app:queue-probe',
      canCreate: false,
      canConnectExternal: false,
      playServer: { available: false },
      hasMigrations: true,
    });
    expect(text(html)).toContain('PostgreSQL deste Play');
    expect(html).toContain('href="/workbench?db=app%3Aqueue-probe"');
  });

  it('AC-bgr-27: on the image, only the external connection, with the reason and the app engine', () => {
    const html = card({ ...NONE, canCreate: false, canConnectExternal: true, plan: 'external', playServer: { available: false, reason: 'image', engine: 'postgresql' } });
    expect(text(html)).toContain('Esta instância não instala servidores de banco, e este app usa PostgreSQL.');
    expect(html).toContain('data-app-database-action="connect"');
  });
});

it('AC-vad-14 AC-vad-15 opens the exact app database and offers its container backup', () => {
  const html = card({ ...NONE, kind: 'container', name: 'db_probe', engine: 'postgresql', version: '16.4', workbenchKey: 'app:db-probe' });
  expect(text(html)).toContain('Banco do app (contêiner)');
  expect(text(html)).toContain('16.4');
  expect(text(html)).toContain('Baixar cópia');
  expect(html).toContain('/workbench?db=app%3Adb-probe');
});
