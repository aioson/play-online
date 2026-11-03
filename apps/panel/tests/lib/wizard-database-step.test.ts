import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// banco-do-app (CAP-bda-wizard-step, AC-bda-01, AC-bda-02, AC-bda-05) — the
// "Banco de dados" step of the Catalog wizard, rendered with the real pt-BR
// catalog: the step sits between Envs and Auth, says a new database will be
// created on the Play's server naming the engine, asks for nothing, the Envs
// form no longer shows DATABASE_URL, and the Revisão names the database.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');

/** The messages the panel really ships — not a parallel fixture. */
const messages = JSON.parse(
  readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8'),
) as Record<string, unknown>;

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
      (result, [name, value]) => result.split(`{${name}}`).join(String(value)),
      message,
    );
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), redirect: vi.fn() }));
// The flow module imports the server actions; the components rendered here
// never call them.
vi.mock('../../lib/wizard-actions.js', () => ({
  advanceWizardAuthStep: vi.fn(),
  advanceWizardStep: vi.fn(),
  cancelWizardSession: vi.fn(),
  prepareWizardSession: vi.fn(),
}));

import { DatabaseStep, WizardDatabaseStep, databaseCanContinue, engineKey, envFieldsForForm, installStateOf } from '../../components/features/wizard/DatabaseStep.js';
import { EnvsStep, InstallWizardFlow, ReviewStep } from '../../components/features/wizard/InstallWizardFlow.js';
import { WizardStepper, visibleWizardSteps } from '../../components/features/wizard/WizardStepper.js';

const nav = { isPending: false, onCancel: vi.fn() };

function field(key: string, defaultValue = '') {
  return { key, defaultValue, description: null, section: null, isSecret: false, isRequired: false };
}

/** The visible text of a markup, tags out. */
function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('the database step — AC-bda-01', () => {
  it('AC-bda-01: says a new database will be created on the Play server, names the engine, and asks for no choice', () => {
    const html = renderToStaticMarkup(
      createElement(DatabaseStep, { ...nav, plan: 'play_server', serverEngine: 'mariadb', onNext: vi.fn() }),
    );

    expect(text(html)).toContain('Um banco novo será criado para este app no servidor do Play (MariaDB).');
    expect(html).toContain('data-database-plan="play_server"');
    // No choice: no field, no radio, no select — only Cancelar and Continuar.
    expect(html).not.toMatch(/<input|<select|<textarea|type="radio"/);
    expect(text(html)).toContain('Cancelar');
    expect(text(html)).toContain('Continuar');
    expect(html).not.toMatch(/<button[^>]*\sdisabled=""[^>]*>Continuar/);
  });

  it('names MySQL when the Play server is MySQL', () => {
    const html = renderToStaticMarkup(
      createElement(DatabaseStep, { ...nav, plan: 'play_server', serverEngine: 'mysql', onNext: vi.fn() }),
    );
    expect(text(html)).toContain('no servidor do Play (MySQL).');
    expect(engineKey('mariadb')).toBe('mariadb');
    expect(engineKey('oracle')).toBe('unknown');
    expect(engineKey(null)).toBe('unknown');
  });

  it('AC-bda-05: when the Play cannot serve the app, the step says why in text', () => {
    const appPostgres = renderToStaticMarkup(
      createElement(DatabaseStep, { ...nav, plan: 'external', serverEngine: 'mariadb', databaseEngine: 'postgresql', reason: 'helper_missing', onNext: vi.fn() }),
    );
    expect(text(appPostgres)).toContain('Este VPS foi instalado antes dos servidores de banco: rode o install.sh de novo para o Play instalar o PostgreSQL.');
    expect(appPostgres).not.toContain('Um banco novo será criado');

    const noPrivilege = renderToStaticMarkup(
      createElement(DatabaseStep, { ...nav, plan: 'external', serverEngine: 'mariadb', reason: 'no_privilege', onNext: vi.fn() }),
    );
    expect(text(noPrivilege)).toContain('Este Play não tem permissão para criar bancos no servidor.');
    // RULE-bda-05: nothing to continue with until a connection is tested.
    expect(noPrivilege).toMatch(/<button[^>]*\sdisabled=""[^>]*>Continuar/);
  });
});

describe('the step indicator — AC-bda-01 / AC-bda-02', () => {
  it('AC-bda-01: shows "Banco de dados" between Envs and Auth for a build that needs a database', () => {
    expect(visibleWizardSteps(false, true)).toEqual(['url', 'envs', 'database', 'auth', 'review']);

    const html = renderToStaticMarkup(createElement(WizardStepper, { current: 'database', hasDatabaseStep: true }));
    expect(text(html)).toBe('URL Envs Banco de dados Auth Revisão');
    expect(html).toMatch(/data-step="database" data-state="current"/);
  });

  it('AC-bda-02: without a database the indicator is the one of today', () => {
    expect(visibleWizardSteps(false, false)).toEqual(['url', 'envs', 'auth', 'review']);
    expect(visibleWizardSteps(true, false)).toEqual(['url', 'envs', 'review']);
    expect(visibleWizardSteps(true, true)).toEqual(['url', 'envs', 'database', 'review']);

    const html = renderToStaticMarkup(createElement(WizardStepper, { current: 'envs' }));
    expect(text(html)).toBe('URL Envs Auth Revisão');
  });
});

describe('the Envs step and the Revisão — AC-bda-01 / AC-bda-02', () => {
  const fields = [field('DATABASE_URL'), field('APP_KEY', 'changeme')];

  it('AC-bda-01: with a database planned, Envs does not show DATABASE_URL', () => {
    const shown = envFieldsForForm(fields, 'play_server');
    expect(shown.map((f) => f.key)).toEqual(['APP_KEY']);

    const html = renderToStaticMarkup(
      createElement(EnvsStep, {
        ...nav,
        preparing: false,
        prepared: null,
        fields: shown,
        values: { APP_KEY: 'changeme' },
        onValueChange: vi.fn(),
        onNext: vi.fn(),
      }),
    );
    expect(html).toContain('aria-label="APP_KEY"');
    expect(html).not.toContain('DATABASE_URL');
  });

  it('AC-bda-02: without a plan, DATABASE_URL stays a field as today', () => {
    expect(envFieldsForForm(fields, null).map((f) => f.key)).toEqual(['DATABASE_URL', 'APP_KEY']);
  });

  it('AC-bda-01: the Revisão shows "Banco: novo, no servidor do Play (MariaDB)"', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewStep, {
        ...nav,
        appSlug: 'db-probe',
        version: '0.1.0',
        hostname: '',
        values: { APP_KEY: 'changeme' },
        checksum: null,
        database: { plan: 'play_server', engine: 'mariadb' },
        onStartInstall: vi.fn(),
      }),
    );
    expect(text(html)).toContain('Banco novo, no servidor do Play (MariaDB)');
  });

  it('AC-bda-02: a build without a database has no database line in the Revisão', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewStep, {
        ...nav,
        appSlug: 'flow-deck',
        version: '0.1.5',
        hostname: '',
        values: {},
        checksum: null,
        database: null,
        onStartInstall: vi.fn(),
      }),
    );
    expect(text(html)).not.toContain('Banco');
  });
});

describe('the server of the app engine — AC-bgr-26, AC-bgr-27, AC-bgr-29', () => {
  const JOB = {
    id: '4',
    serverKey: 'postgresql' as const,
    operation: 'install' as const,
    state: 'running' as const,
    step: 'package' as const,
    steps: [
      { step: 'requested' as const, at: '', detail: '' },
      { step: 'package' as const, at: '', detail: 'postgresql' },
    ],
    error: null,
    createdAt: '',
    finishedAt: null,
  };
  const base = { ...nav, serverEngine: 'mariadb', databaseEngine: 'postgresql', databaseName: 'aioson_app_queue_probe', onNext: vi.fn() };

  it('AC-bgr-26: PostgreSQL missing — "Instalar PostgreSQL e continuar", the way to an external database, and Continuar off', () => {
    const html = renderToStaticMarkup(createElement(DatabaseStep, { ...base, plan: 'install_server', canContinue: false }));
    expect(text(html)).toContain('Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play');
    expect(html).toContain('data-database-action="install-server"');
    expect(text(html)).toContain('Instalar PostgreSQL e continuar');
    expect(text(html)).toContain('Prefiro informar um banco externo');
    expect(text(html)).toContain('O servidor fica no Play mesmo se você cancelar esta instalação.');
    expect(html).toMatch(/data-database-action="next"[^>]*disabled=""|disabled=""[^>]*data-database-action="next"/);
  });

  it('AC-bgr-26: the install in progress shows its steps; Continuar stays off until the end', () => {
    const html = renderToStaticMarkup(createElement(DatabaseStep, { ...base, plan: 'install_server', install: { kind: 'running', job: JOB }, canContinue: databaseCanContinue('install_server', { kind: 'running', job: JOB }, false) }));
    expect(text(html)).toContain('Instalando o PostgreSQL neste Play');
    expect(text(html)).toContain('Pedido ao auxiliar de instalação');
    expect(text(html)).toContain('Instalando o pacote postgresql da distribuição');
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/data-database-action="next"[^>]*disabled=""|disabled=""[^>]*data-database-action="next"/);
  });

  it('AC-bgr-21 (QA-BGR-F2): reloaded during the install, the step starts from the running job the prepare brings — no install button, Continuar off', () => {
    const html = renderToStaticMarkup(
      createElement(WizardDatabaseStep, { ...base, sessionId: 's-1', plan: 'install_server', appEngine: 'postgresql', installJob: JOB }),
    );
    expect(html).toContain('data-database-install="running"');
    expect(text(html)).toContain('Instalando o PostgreSQL neste Play');
    expect(text(html)).toContain('Instalando o pacote postgresql da distribuição');
    expect(html).not.toContain('data-database-action="install-server"');
    expect(html).toMatch(/data-database-action="next"[^>]*disabled=""|disabled=""[^>]*data-database-action="next"/);
  });

  it('AC-bgr-21 (QA-BGR-F2): reloaded on the step, nothing offers "Instalar" before the prepare brings the running install', () => {
    const html = renderToStaticMarkup(
      createElement(InstallWizardFlow, {
        sessionId: 's-1',
        appSlug: 'queue-probe',
        version: '0.2.0',
        initialStep: 'database',
        requiresAuthEmbedded: false,
        initialHostname: 'queue-probe.example.test',
        initialDatabasePlan: 'install_server',
        initialDatabaseEngine: 'postgresql',
      }),
    );
    expect(html).not.toContain('data-database-action="install-server"');
    expect(text(html)).toContain('Baixando e verificando o build publicado');
  });

  it('AC-bgr-30 (QA-BGR-F2): the Redis block starts from the running install of a missing server, too', () => {
    const redisJob = { ...JOB, id: '9', serverKey: 'redis-cache' as const, step: 'starting' as const, steps: [{ step: 'requested' as const, at: '', detail: '' }] };
    const html = renderToStaticMarkup(
      createElement(WizardDatabaseStep, {
        ...base,
        sessionId: 's-1',
        plan: null,
        appEngine: null,
        redis: { needed: true, plan: 'install', username: 'queue-probe', prefix: 'queue-probe:', missing: ['redis-cache', 'redis-queue'], installJob: redisJob },
      }),
    );
    expect(html).toContain('data-redis-install="running"');
    expect(html).not.toContain('data-redis-action="install-server"');
    expect(html).toMatch(/data-database-action="next"[^>]*disabled=""|disabled=""[^>]*data-database-action="next"/);
  });

  it('AC-bgr-27 (BR-bgr-05): a failed install says why, with "Tentar de novo" and "Usar uma conexão externa"; nothing was created', () => {
    const failed = { ...JOB, state: 'failed' as const, error: { class: 'helper_failed', message: 'apt-get install failed: E: Unable to locate package postgresql' } };
    const html = renderToStaticMarkup(createElement(DatabaseStep, { ...base, plan: 'install_server', install: { kind: 'failed', job: failed }, canContinue: false }));
    expect(html).toContain('role="alert"');
    expect(text(html)).toContain('A instalação do PostgreSQL falhou');
    expect(text(html)).toContain('Nenhum banco foi criado.');
    expect(text(html)).toContain('Falhou: apt-get install failed');
    expect(html).toContain('data-server-action="retry"');
    expect(html).toContain('data-database-action="use-external"');
  });

  it('AC-bgr-26: installed — "Um banco novo será criado no PostgreSQL deste Play", naming the database, and Continuar on', () => {
    const done = { ...JOB, state: 'succeeded' as const, steps: [...JOB.steps, { step: 'done' as const, at: '', detail: '' }] };
    expect(databaseCanContinue('install_server', { kind: 'done', job: done }, false)).toBe(true);
    const html = renderToStaticMarkup(createElement(DatabaseStep, { ...base, plan: 'install_server', install: { kind: 'done', job: done }, canContinue: true }));
    expect(text(html)).toContain('Um banco novo será criado no PostgreSQL deste Play');
    expect(text(html)).toContain('Banco aioson_app_queue_probe e usuário só dele, sem acesso a outros bancos.');
    expect(html).not.toMatch(/data-database-action="next"[^>]*disabled=""/);
    // a server the Play already installed: the same, no choice (BR-bgr-01)
    expect(text(renderToStaticMarkup(createElement(DatabaseStep, { ...base, plan: 'managed_server' })))).toContain('Um banco novo será criado no PostgreSQL deste Play');
    expect(installStateOf(done).kind).toBe('done');
    expect(installStateOf({ ...JOB, state: 'interrupted' as const }).kind).toBe('failed');
  });

  it('AC-bgr-27: an external connection the owner chose offers the way back to installing on the Play', () => {
    const html = renderToStaticMarkup(createElement(DatabaseStep, { ...base, plan: 'external', reason: 'chosen', onBackToPlay: vi.fn() }));
    expect(text(html)).toContain('Conexão externa: o Play não cria nem apaga este banco');
    expect(html).toContain('data-database-action="back-to-play"');
    const image = renderToStaticMarkup(createElement(DatabaseStep, { ...base, plan: 'external', reason: 'image', onBackToPlay: vi.fn() }));
    expect(image).not.toContain('data-database-action="back-to-play"');
  });

  it('AC-bgr-29 (BR-bgr-21): a PostgreSQL Play from before this version says to run install.sh again', () => {
    const html = renderToStaticMarkup(createElement(DatabaseStep, { ...base, serverEngine: 'postgresql', plan: 'external', reason: 'legacy_postgres_role' }));
    expect(text(html)).toContain('rode o install.sh de novo para o Play criar bancos nele');
  });

  it('AC-bgr-26: the Revisão names the new database on the server the Play installed', () => {
    const html = renderToStaticMarkup(
      createElement(ReviewStep, {
        ...nav,
        appSlug: 'queue-probe',
        version: '0.1.0',
        hostname: 'queue-probe.exemplo.com',
        values: {},
        checksum: null,
        database: { plan: 'managed_server', engine: 'postgresql', database: 'aioson_app_queue_probe' },
        onStartInstall: vi.fn(),
      }),
    );
    expect(text(html)).toContain('novo, no PostgreSQL deste Play (aioson_app_queue_probe)');
  });
});

describe('BR-bgr-07 — the MySQL a distribution brings', () => {
  it('AC-bgr-29: a MySQL app on a Debian PostgreSQL Play is offered the MariaDB the distribution brings, named as such', () => {
    const html = renderToStaticMarkup(
      createElement(DatabaseStep, { ...nav, plan: 'install_server', serverEngine: 'postgresql', databaseEngine: 'mariadb', appEngine: 'mysql', canContinue: false, onNext: vi.fn() }),
    );
    expect(text(html)).toContain('Este app usa MySQL, e o MySQL desta distribuição (MariaDB) ainda não está instalado neste Play');
    expect(text(html)).toContain('Instalar MariaDB e continuar');
  });
});
