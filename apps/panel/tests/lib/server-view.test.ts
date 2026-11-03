import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-visao-servidor, AC-bgr-14 to AC-bgr-16, rule
// crud-surface-integrity) — Dados › Visão do servidor: nothing is listed before
// the reauthentication; then a database and a user are created through the
// real Server Actions, the access of one specific user changes, and both are
// deleted — against a core that keeps the records. The forms check their
// fields beside them; the rows are keyed by the server's own names.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

interface Db {
  name: string;
  appSlug: string | null;
  sizeBytes: number;
  tables: number;
  createdHere: boolean;
}
interface User {
  name: string;
  hosts: string[];
  access: 'read' | 'full';
  database: string;
  appSlug: string | null;
}

const mocks = vi.hoisted(() => {
  const state = {
    sessionId: 'sess-owner' as string | undefined,
    unlocked: false,
    reauth: { ok: true, mode: 'password' } as Record<string, unknown>,
    databases: [] as Db[],
    users: [] as User[],
    calls: [] as Array<{ procedure: string; input: unknown }>,
  };
  const fail = (code: string, errorMessage: string) => ({ ok: false as const, errorMessage, code });
  const core = (procedure: string, input: Record<string, string>) => {
    state.calls.push({ procedure, input });
    if (procedure === 'serverView.status') {
      return { ok: true as const, data: { servers: [{ key: 'play', engine: 'mariadb', version: '10.6.23', counts: { databases: state.databases.length, users: state.users.length }, unlockedUntil: null }], hidden: { databases: ['aioson_play_online', 'aioson_auth'], users: ['aioson', 'aioson_auth'] } } };
    }
    if (procedure === 'serverView.unlock') {
      state.unlocked = true;
      return { ok: true as const, data: { until: '2026-10-13T12:10:00.000Z' } };
    }
    if (!state.unlocked) return fail('FORBIDDEN', 'locked');
    switch (procedure) {
      case 'serverView.databases.list':
        return { ok: true as const, data: state.databases };
      case 'serverView.databases.create': {
        if (state.databases.some((db) => db.name === input.name)) return fail('CONFLICT', 'name_taken');
        const db = { name: input.name!, appSlug: null, sizeBytes: 0, tables: 0, createdHere: true };
        state.databases.push(db);
        return { ok: true as const, data: db };
      }
      case 'serverView.databases.drop': {
        const db = state.databases.find((item) => item.name === input.name);
        if (db?.appSlug) return fail('PRECONDITION_FAILED', `app_database:${db.appSlug}`);
        state.databases = state.databases.filter((item) => item.name !== input.name);
        return { ok: true as const, data: { ok: true, dumpFile: `${input.name}-20261013-120000Z.sql.gz` } };
      }
      case 'serverView.users.list':
        return { ok: true as const, data: state.users };
      case 'serverView.users.create': {
        const user = { name: input.name!, hosts: ['localhost', '127.0.0.1'], access: input.access as 'read', database: input.database!, appSlug: null };
        state.users.push(user);
        return { ok: true as const, data: { user, password: 'Gerada-uma-vez-0123456789' } };
      }
      case 'serverView.users.changeAccess': {
        const user = state.users.find((item) => item.name === input.name)!;
        if (user.appSlug && input.access === 'read') return fail('PRECONDITION_FAILED', `app_user_access:${user.appSlug}`);
        Object.assign(user, { access: input.access, database: input.database });
        return { ok: true as const, data: { ...user } };
      }
      case 'serverView.users.drop':
        state.users = state.users.filter((item) => item.name !== input.name);
        return { ok: true as const, data: { ok: true } };
      default:
        return fail('NOT_FOUND', 'unexpected');
    }
  };
  return {
    state,
    redirect: vi.fn((path: string) => {
      throw Object.assign(new Error('NEXT_REDIRECT'), { path });
    }),
    queryCall: vi.fn(async (procedure: string, input: Record<string, string>) => core(procedure, input)),
    mutationCall: vi.fn(async (procedure: string, input: Record<string, string>) => core(procedure, input)),
  };
});

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({ queryCall: mocks.queryCall, mutationCall: mocks.mutationCall }));
vi.mock('../../lib/session.js', () => ({ getSession: vi.fn(async () => (mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {})) }));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      return sessionId === mocks.state.sessionId ? { ownerUserId: 'usr_owner' } : null;
    }
  },
}));
vi.mock('../../lib/owner-bearer.js', () => ({ resolveOwnerBearer: vi.fn(async () => ({ ok: true, bearer: 'b', ownerUserId: 'usr_owner' })) }));
vi.mock('../../lib/reauth.js', () => ({ reauthMode: vi.fn(async () => 'password'), reauthenticate: vi.fn(async () => mocks.state.reauth) }));
vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) => actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});

import { databaseNameError, databaseTokenError, NameField } from '../../components/features/workbench/ServerDatabasesPanel.js';
import { ServerUsersPanel, userNameError, userTokenError } from '../../components/features/workbench/ServerUsersPanel.js';
import { DeniedServer, serverLabel } from '../../components/features/workbench/ServerView.js';
import {
  changeServerUserAccessAction,
  createServerDatabaseAction,
  createServerUserAction,
  dropServerDatabaseAction,
  dropServerUserAction,
  getServerViewStatusAction,
  listServerDatabasesAction,
  listServerUsersAction,
  unlockServerViewAction,
} from '../../lib/server-view-actions.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'serverView' as never }) as unknown as (key: string, values?: Record<string, string | number>) => string;

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  mocks.state.sessionId = 'sess-owner';
  mocks.state.unlocked = false;
  mocks.state.reauth = { ok: true, mode: 'password' };
  mocks.state.databases = [{ name: 'aioson_app_crm', appSlug: 'crm', sizeBytes: 131_072, tables: 5, createdHere: false }];
  mocks.state.users = [{ name: 'aioson_crm_1a2b3c4d', hosts: ['localhost', '127.0.0.1'], access: 'full', database: 'aioson_app_crm', appSlug: 'crm' }];
  mocks.state.calls = [];
});

describe('before the reauthentication (AC-bgr-14)', () => {
  it('the status gives counts and the hidden names; every list is refused as locked', async () => {
    expect(await getServerViewStatusAction()).toMatchObject({ ok: true, servers: [{ key: 'play', counts: { databases: 1, users: 1 } }], hidden: { databases: ['aioson_play_online', 'aioson_auth'] } });
    expect(await listServerDatabasesAction('play')).toEqual({ ok: false, code: 'FORBIDDEN', token: 'locked' });
    expect(await listServerUsersAction('play')).toEqual({ ok: false, code: 'FORBIDDEN', token: 'locked' });
  });

  it('the permission-denied state shows the counts and the request, nothing listed', () => {
    const html = renderToStaticMarkup(createElement(DeniedServer, { server: { key: 'play', engine: 'mariadb', version: '10.6.23', counts: { databases: 4, users: 3 }, unlockedUntil: null }, onConfirm: vi.fn() }));
    expect(html).toContain('data-state="denied"');
    expect(text(html)).toContain('4 bancos e 3 usuários neste servidor');
    expect(html).toContain('data-server-action="unlock"');
    expect(html).not.toContain('data-server-database');
    expect(serverLabel({ key: 'play', engine: 'mariadb', version: '10.6.23' }, t)).toBe('MariaDB do Play');
  });

  it('a failed reauthentication never asks for the grant', async () => {
    mocks.state.reauth = { ok: false, reason: 'invalid', mode: 'password' };
    expect(await unlockServerViewAction({ serverKey: 'play', secret: 'errada' })).toEqual({ ok: false, reason: 'invalid' });
    expect(mocks.state.calls.map((call) => call.procedure)).not.toContain('serverView.unlock');
    mocks.state.reauth = { ok: false, reason: 'limited', until: '2026-10-13T12:15:00.000Z', mode: 'password' };
    expect(await unlockServerViewAction({ serverKey: 'play', secret: 'errada' })).toEqual({ ok: false, reason: 'limited', until: '2026-10-13T12:15:00.000Z' });
  });
});

describe('create a database and a user, change one user, delete both (AC-bgr-15, AC-bgr-16)', () => {
  it('every change reaches the record it names, and only that one', async () => {
    expect(await unlockServerViewAction({ serverKey: 'play', secret: 'certa' })).toEqual({ ok: true, until: '2026-10-13T12:10:00.000Z' });

    expect(await createServerDatabaseAction({ serverKey: 'play', name: 'relatorios_bi' })).toMatchObject({ ok: true, database: { name: 'relatorios_bi', createdHere: true } });
    expect(await createServerDatabaseAction({ serverKey: 'play', name: 'relatorios_bi' })).toEqual({ ok: false, code: 'CONFLICT', token: 'name_taken' });

    const created = await createServerUserAction({ serverKey: 'play', name: 'bi_leitura', database: 'relatorios_bi', access: 'read' });
    expect(created).toMatchObject({ ok: true, user: { name: 'bi_leitura', access: 'read', database: 'relatorios_bi' }, password: 'Gerada-uma-vez-0123456789' });

    expect(await changeServerUserAccessAction({ serverKey: 'play', name: 'bi_leitura', database: 'relatorios_bi', access: 'full' })).toMatchObject({ ok: true, user: { name: 'bi_leitura', access: 'full' } });
    expect(mocks.state.users.find((user) => user.name === 'aioson_crm_1a2b3c4d')).toMatchObject({ access: 'full', database: 'aioson_app_crm' });
    expect(await changeServerUserAccessAction({ serverKey: 'play', name: 'aioson_crm_1a2b3c4d', database: 'aioson_app_crm', access: 'read' })).toEqual({
      ok: false,
      code: 'PRECONDITION_FAILED',
      token: 'app_user_access:crm',
    });

    expect(await dropServerUserAction({ serverKey: 'play', name: 'bi_leitura' })).toEqual({ ok: true });
    expect(await dropServerDatabaseAction({ serverKey: 'play', name: 'aioson_app_crm', typedName: 'aioson_app_crm' })).toEqual({ ok: false, code: 'PRECONDITION_FAILED', token: 'app_database:crm' });
    expect(await dropServerDatabaseAction({ serverKey: 'play', name: 'relatorios_bi', typedName: 'relatorios_bi' })).toEqual({ ok: true, dumpFile: 'relatorios_bi-20261013-120000Z.sql.gz' });

    expect(mocks.state.databases.map((db) => db.name)).toEqual(['aioson_app_crm']);
    expect(mocks.state.users.map((user) => user.name)).toEqual(['aioson_crm_1a2b3c4d']);
  });

  it('create sends every field it accepts, and "Alterar acesso" can change the database and the access afterwards', async () => {
    await unlockServerViewAction({ serverKey: 'play', secret: 'certa' });
    await createServerDatabaseAction({ serverKey: 'play', name: 'relatorios_bi' });
    await createServerUserAction({ serverKey: 'play', name: 'bi_leitura', database: 'aioson_app_crm', access: 'read' });
    await changeServerUserAccessAction({ serverKey: 'play', name: 'bi_leitura', database: 'relatorios_bi', access: 'full' });
    expect(mocks.state.users.find((user) => user.name === 'bi_leitura')).toMatchObject({ database: 'relatorios_bi', access: 'full' });
    const creates = mocks.state.calls.filter((call) => call.procedure === 'serverView.users.create' || call.procedure === 'serverView.users.changeAccess');
    expect(creates.map((call) => Object.keys(call.input as object).sort())).toEqual([
      ['access', 'database', 'name', 'serverKey'],
      ['access', 'database', 'name', 'serverKey'],
    ]);
  });

  it('without a panel session nothing reaches the core', async () => {
    mocks.state.sessionId = undefined;
    await expect(createServerDatabaseAction({ serverKey: 'play', name: 'x_bi' })).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.calls).toEqual([]);
  });
});

describe('the forms say each problem beside the field (AC-bgr-15, AC-bgr-16, rule form-fields)', () => {
  it('a database name: required, lowercase, ≤ 64, not reserved, not taken', () => {
    expect(databaseNameError('', [], t)).toBe('Dê um nome ao banco.');
    expect(databaseNameError('Relatorios', [], t)).toBe('Use só minúsculas, números e _, começando com letra.');
    expect(databaseNameError('a'.repeat(65), [], t)).toBe('Use até 64 caracteres.');
    expect(databaseNameError('aioson_bi', [], t)).toBe('Esse nome é reservado ao sistema.');
    expect(databaseNameError('legado', ['legado'], t)).toBe('Já existe um banco com esse nome.');
    expect(databaseNameError('relatorios_bi', [], t)).toBeUndefined();
    expect(databaseTokenError('name_invalid:reserved', t)).toBe('Esse nome é reservado ao sistema.');
  });

  it('a user name: 3 to 32, not reserved; an app user cannot become read-only', () => {
    expect(userNameError('bi', [], t)).toBe('Use de 3 a 32 caracteres: minúsculas, números e _, começando com letra.');
    expect(userNameError('root', [], t)).toBe('Esse nome é reservado ao sistema.');
    expect(userNameError('bi_leitura', [], t)).toBeUndefined();
    expect(userTokenError('app_user_access:crm', t)).toBe('O usuário do app crm precisa de acesso total ao banco do app; o app escreve nele.');
  });

  it('the field is a required text input, at most the limit, with the error tied to it', () => {
    const html = renderToStaticMarkup(
      createElement(NameField, { id: 'f', helpId: 'h', errorId: 'e', label: 'Nome do banco', help: 'ajuda', value: 'X', maxLength: 64, error: 'Use só minúsculas', onChange: vi.fn(), marker: 'database-name' }),
    );
    expect(html).toMatch(/<input[^>]*type="text"[^>]*required=""/);
    expect(html).toMatch(/maxLength="64"|maxlength="64"/i);
    expect(html).toMatch(/aria-invalid="true"/);
    expect(html).toMatch(/aria-describedby="h e"/);
  });

  it('the users list keys its rows by the user name and marks the app users', () => {
    const bench = {
      server: { key: 'play', engine: 'mariadb', version: '10.6.23', counts: { databases: 1, users: 2 }, unlockedUntil: null },
      users: { status: 'ready', rows: [...mocks.state.users, { name: 'bi_leitura', hosts: ['localhost', '127.0.0.1'], access: 'read', database: 'aioson_app_crm', appSlug: null }] },
      databases: { status: 'ready', rows: mocks.state.databases },
      refused: () => false,
      refresh: async () => undefined,
    };
    const html = renderToStaticMarkup(createElement(ServerUsersPanel, { bench: bench as never, serverLabel: 'MariaDB do Play' }));
    expect([...html.matchAll(/data-server-user="([^"]+)"/g)].map((match) => match[1])).toEqual(['aioson_crm_1a2b3c4d', 'bi_leitura']);
    expect(text(html)).toContain('usuário do app crm');
    expect(html.match(/data-server-action="rotate-password"/g)).toHaveLength(1);
    const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'workbench', 'ServerUsersPanel.tsx'), 'utf8');
    expect(source).toContain('key={user.name}');
  });
});
