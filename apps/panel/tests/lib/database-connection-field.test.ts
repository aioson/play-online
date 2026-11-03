import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// banco-do-app (CAP-bda-external, AC-bda-05, AC-bda-06, AC-bda-17) — the
// external connection field of the "Banco de dados" step, rendered with the
// real pt-BR catalog in each of its states, and the server action behind
// "Testar conexão" with the core and the session simulated.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', () => ({
  useLocale: () => 'pt-BR',
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) => {
    const path = `${namespace}.${key}`;
    const message = path.split('.').reduce<unknown>((value, part) => {
      if (typeof value !== 'object' || value === null) return undefined;
      return (value as Record<string, unknown>)[part];
    }, messages);
    if (typeof message !== 'string') throw new Error(`missing message: ${path}`);
    return Object.entries(values ?? {}).reduce((result, [name, value]) => result.split(`{${name}}`).join(String(value)), message);
  },
}));

const mocks = vi.hoisted(() => ({
  sessionId: 'sess-owner' as string | undefined,
  mutationCall: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { path });
  }),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../lib/internal-api.js', () => ({ mutationCall: mocks.mutationCall, queryCall: vi.fn() }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => (mocks.sessionId ? { sessionId: mocks.sessionId } : {})),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === mocks.sessionId ? { ownerUserId: 'usr_owner' } : null;
    }
  },
}));
vi.mock('../../lib/owner-bearer.js', () => ({ resolveOwnerBearer: vi.fn(), aiosonComBaseUrl: () => 'https://aioson.com' }));

import {
  DatabaseConnectionField,
  looksLikeDatabaseUrl,
  type ConnectionFieldState,
} from '../../components/features/wizard/DatabaseConnectionField.js';
import { DatabaseStep, WizardDatabaseStep } from '../../components/features/wizard/DatabaseStep.js';
import { testWizardDatabaseConnection } from '../../lib/wizard-actions.js';

const URL_WITH_PASSWORD = 'mysql://owner:Senha-Canario-123@db.exemplo.com:3306/loja';

function field(state: ConnectionFieldState, value = URL_WITH_PASSWORD) {
  return renderToStaticMarkup(
    createElement(DatabaseConnectionField, {
      value,
      onChange: vi.fn(),
      state,
      onTest: vi.fn(),
      onInvalid: vi.fn(),
      appEngine: 'postgresql',
    }),
  );
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function inputOf(html: string): string {
  return /<input[^>]*>/.exec(html)?.[0] ?? '';
}

describe('the connection field — AC-bda-06', () => {
  it('AC-bda-06: masked by default, with a reveal button, no autocomplete, no spell check, 2 048 at most', () => {
    const html = field({ kind: 'idle' });
    const input = inputOf(html);

    expect(input).toContain('type="password"');
    expect(input).toMatch(/autocomplete="off"/i);
    expect(input).toMatch(/spellcheck="false"/i);
    expect(input).toMatch(/maxlength="2048"/i);
    expect(input).toMatch(/inputmode="url"/i);
    expect(html).toContain('aria-label="Revelar valor"');
    // The format is named next to the field.
    expect(text(html)).toContain('Formato: mysql://usuário:senha@host:porta/banco ou postgresql://usuário:senha@host:porta/banco.');
  });

  it('AC-bda-06: the error is tied to the field by aria-invalid and aria-describedby, and names the format', () => {
    const html = field({ kind: 'failed', reason: 'invalid_format' }, 'mysql//quebrado');
    const input = inputOf(html);

    expect(input).toContain('aria-invalid="true"');
    const describedBy = /aria-describedby="([^"]+)"/.exec(input)?.[1]?.split(' ') ?? [];
    expect(describedBy).toHaveLength(2);
    for (const id of describedBy) expect(html).toContain(`id="${id}"`);
    expect(text(html)).toContain('Formato inválido. Use mysql://usuário:senha@host:porta/banco ou postgresql://usuário:senha@host:porta/banco.');
    expect(html).toContain('data-connection-result="invalid_format"');
  });

  it('AC-bda-06: "Testar conexão" shows its loading state and cannot be pressed twice', () => {
    const html = field({ kind: 'testing' });
    expect(text(html)).toContain('Testando conexão…');
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>.*Testando conexão/);
    expect(inputOf(html)).toContain('aria-invalid="false"');
  });

  it('AC-bda-06: success names the engine and the host — never the password', () => {
    const html = field({ kind: 'ok', engine: 'postgresql', host: 'db.exemplo.com', version: '16' });
    expect(text(html)).toContain('Conectado: PostgreSQL 16 em db.exemplo.com');
    // The only place the value exists is the masked input the owner typed into.
    expect(text(html)).not.toContain('Senha-Canario-123');
  });

  it.each([
    ['unreachable', 'O servidor de banco não respondeu nesse endereço.'],
    ['auth_failed', 'O servidor recusou o usuário ou a senha.'],
    ['database_missing', 'Esse banco não existe no servidor, ou o usuário não tem acesso a ele.'],
    ['engine_mismatch', 'Essa conexão é de outro motor. Este app usa PostgreSQL.'],
    ['forbidden_target', 'Esse endereço não pode ser usado: é o banco do próprio Play ou um endereço reservado da rede.'],
    ['rate_limited', 'Muitos testes seguidos. Espere um minuto e teste de novo.'],
    ['failed', 'O teste de conexão falhou. Tente de novo.'],
  ] as const)('AC-bda-06: %s has its own text next to the field', (reason, message) => {
    const html = field({ kind: 'failed', reason });
    expect(text(html)).toContain(message);
    expect(inputOf(html)).toContain('aria-invalid="true"');
  });

  it('the format check the field runs before sending anything', () => {
    expect(looksLikeDatabaseUrl(URL_WITH_PASSWORD)).toBe(true);
    expect(looksLikeDatabaseUrl('postgresql://u:p@h:5432/loja')).toBe(true);
    expect(looksLikeDatabaseUrl('mysql://h:3306/loja')).toBe(false);
    expect(looksLikeDatabaseUrl('mysql://u:p@h:3306/')).toBe(false);
    expect(looksLikeDatabaseUrl('https://u:p@h/loja')).toBe(false);
    expect(looksLikeDatabaseUrl(`mysql://u:p@h/${'d'.repeat(2048)}`)).toBe(false);
  });
});

describe('the external step — RULE-bda-05 / AC-bda-05', () => {
  it('RULE-bda-05: "Continuar" stays disabled until a test passes, and says why', () => {
    const blocked = renderToStaticMarkup(
      createElement(DatabaseStep, {
        plan: 'external',
        serverEngine: 'mariadb',
        reason: 'no_privilege',
        isPending: false,
        onCancel: vi.fn(),
        onNext: vi.fn(),
        canContinue: false,
      }),
    );
    expect(blocked).toMatch(/<button[^>]*\sdisabled=""[^>]*>Continuar/);
    expect(text(blocked)).toContain('Teste a conexão para continuar.');

    const allowed = renderToStaticMarkup(
      createElement(DatabaseStep, {
        plan: 'external',
        serverEngine: 'mariadb',
        reason: 'no_privilege',
        isPending: false,
        onCancel: vi.fn(),
        onNext: vi.fn(),
        canContinue: true,
      }),
    );
    expect(allowed).not.toMatch(/<button[^>]*\sdisabled=""[^>]*>Continuar/);
    expect(text(allowed)).not.toContain('Teste a conexão para continuar.');
  });

  it('AC-bda-05: the wizard step on the external plan shows the reason and the connection field, untested', () => {
    const html = renderToStaticMarkup(
      createElement(WizardDatabaseStep, {
        sessionId: 'sess-1',
        plan: 'external',
        serverEngine: 'mariadb',
        reason: 'image',
        databaseEngine: 'postgresql',
        appEngine: 'postgresql',
        isPending: false,
        onCancel: vi.fn(),
        onNext: vi.fn(),
      }),
    );
    expect(text(html)).toContain('Esta instância não instala servidores de banco, e este app usa PostgreSQL. Informe um banco PostgreSQL externo');
    expect(html).toContain('data-database-connection-field');
    expect(html).toMatch(/<button[^>]*\sdisabled=""[^>]*>Continuar/);
  });

  it('RULE-bda-08: on the Play server plan the connection field does not exist', () => {
    const html = renderToStaticMarkup(
      createElement(WizardDatabaseStep, {
        sessionId: 'sess-1',
        plan: 'play_server',
        serverEngine: 'mariadb',
        appEngine: 'mysql',
        isPending: false,
        onCancel: vi.fn(),
        onNext: vi.fn(),
      }),
    );
    expect(html).not.toContain('data-database-connection-field');
    expect(html).not.toMatch(/<input/);
  });
});

describe('testWizardDatabaseConnection — the server action (AC-bda-06, AC-bda-17)', () => {
  beforeEach(() => {
    mocks.sessionId = 'sess-owner';
    mocks.mutationCall.mockReset();
  });

  it('AC-bda-06: asks the core to test, and hands back only what the core answered', async () => {
    mocks.mutationCall.mockResolvedValue({ ok: true, data: { ok: true, engine: 'mariadb', host: 'db.exemplo.com', version: '10.11' } });

    const result = await testWizardDatabaseConnection('sess-1', URL_WITH_PASSWORD);

    expect(mocks.mutationCall).toHaveBeenCalledWith('installWizard.testDatabaseConnection', { sessionId: 'sess-1', url: URL_WITH_PASSWORD });
    expect(result).toEqual({ ok: true, engine: 'mariadb', host: 'db.exemplo.com', version: '10.11' });
  });

  it('a core that refused the call is a failed test, not a crash', async () => {
    mocks.mutationCall.mockResolvedValue({ ok: false, errorMessage: 'this install session has no external database plan' });
    expect(await testWizardDatabaseConnection('sess-1', URL_WITH_PASSWORD)).toEqual({ ok: false, reason: 'failed' });
  });

  it('AC-bda-17: without an owner session nothing is dialed and the owner goes to the login', async () => {
    mocks.sessionId = undefined;
    await expect(testWizardDatabaseConnection('sess-1', URL_WITH_PASSWORD)).rejects.toMatchObject({ path: '/login' });
    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });
});
