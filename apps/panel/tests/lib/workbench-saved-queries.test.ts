import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-consultas-salvas, AC-bgr-13, rule
// crud-surface-integrity) — the library of saved queries: the create form, the
// list keyed by the persisted id, and the round trip of create → rename one
// row → update its SQL → delete it through the real Server Actions, against a
// core that keeps the records. The domain rules (required, ≤ 60, unique without
// regard to case) are the core's `SavedQueries`, covered in its own suite; here
// the panel must send every field to the right record and say each refusal
// beside the field.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

interface Row {
  id: string;
  name: string;
  databaseKey: string;
  sql: string;
  updatedAt: string;
}

const mocks = vi.hoisted(() => {
  const state = {
    sessionId: 'sess-owner' as string | undefined,
    rows: [] as Row[],
    seq: 0,
    calls: [] as Array<{ procedure: string; input: unknown }>,
  };
  const fail = (code: string, errorMessage: string) => ({ ok: false as const, errorMessage, code });
  const core = (procedure: string, input: Record<string, string>) => {
    state.calls.push({ procedure, input });
    const taken = (name: string, except?: string) => state.rows.some((row) => row.id !== except && row.name.toLowerCase() === name.trim().toLowerCase());
    const find = (id: string) => state.rows.find((row) => row.id === id);
    const stamp = () => new Date(Date.UTC(2026, 9, 13, 12, 0, state.seq++)).toISOString();
    switch (procedure) {
      case 'sqlWorkbench.savedQueries.list':
        return { ok: true as const, data: [...state.rows].sort((a, b) => a.name.localeCompare(b.name)) };
      case 'sqlWorkbench.savedQueries.create': {
        if (taken(input.name!)) return fail('CONFLICT', 'name taken');
        const row = { id: String(100 + state.rows.length), name: input.name!.trim(), databaseKey: input.databaseKey!, sql: input.sql!, updatedAt: stamp() };
        state.rows.push(row);
        return { ok: true as const, data: { ...row } };
      }
      case 'sqlWorkbench.savedQueries.rename': {
        const row = find(input.id!);
        if (!row) return fail('NOT_FOUND', 'not found');
        if (taken(input.name!, row.id)) return fail('CONFLICT', 'name taken');
        Object.assign(row, { name: input.name!.trim(), updatedAt: stamp() });
        return { ok: true as const, data: { ...row } };
      }
      case 'sqlWorkbench.savedQueries.update': {
        const row = find(input.id!);
        if (!row) return fail('NOT_FOUND', 'not found');
        Object.assign(row, { databaseKey: input.databaseKey!, sql: input.sql!, updatedAt: stamp() });
        return { ok: true as const, data: { ...row } };
      }
      case 'sqlWorkbench.savedQueries.remove': {
        const before = state.rows.length;
        state.rows = state.rows.filter((row) => row.id !== input.id);
        return state.rows.length < before ? { ok: true as const, data: { ok: true } } : fail('NOT_FOUND', 'not found');
      }
      default:
        return fail('NOT_FOUND', `unexpected ${procedure}`);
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
vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) => actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});

import { nameError, QUERY_NAME_MAX, SaveQueryDialog, type SaveQueryError, type SaveQueryMode } from '../../components/features/workbench/SaveQueryDialog.js';
import { SavedQueriesDrawer } from '../../components/features/workbench/SavedQueriesDrawer.js';
import {
  createSavedQueryAction,
  listSavedQueriesAction,
  removeSavedQueryAction,
  renameSavedQueryAction,
  updateSavedQueryAction,
} from '../../lib/workbench-actions.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const tSaved = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'workbench.saved' as never }) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;

function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function dialog(mode: SaveQueryMode, error: SaveQueryError | null = null, initialName = ''): string {
  return renderToStaticMarkup(
    createElement(SaveQueryDialog, {
      open: true,
      mode,
      initialName,
      databaseName: 'aioson_app_crm',
      sql: 'SELECT 1',
      busy: false,
      error,
      onClose: vi.fn(),
      onSave: vi.fn(),
      onUpdate: vi.fn(),
    }),
  );
}

beforeEach(() => {
  mocks.state.sessionId = 'sess-owner';
  mocks.state.rows = [];
  mocks.state.seq = 0;
  mocks.state.calls = [];
});

describe('the create form (AC-bgr-13)', () => {
  it('a required text field of at most 60 characters, naming the database it keeps', () => {
    const html = dialog({ kind: 'new' });
    expect(html).toMatch(/<input[^>]*type="text"[^>]*required=""[^>]*maxLength="60"|<input[^>]*maxLength="60"[^>]*type="text"/i);
    expect(html).toContain('data-save-query-field="name"');
    expect(text(html)).toContain('Banco: aioson_app_crm.');
    expect(QUERY_NAME_MAX).toBe(60);
  });

  it('the name is checked before any call: empty or longer than 60 never leaves the panel', () => {
    expect(nameError('   ', tSaved)).toBe('Dê um nome à consulta.');
    expect(nameError('x'.repeat(61), tSaved)).toBe('Use até 60 caracteres.');
    expect(nameError('Clientes da semana', tSaved)).toBeUndefined();
  });

  it('a taken name is said beside the field, which is marked invalid', () => {
    const html = dialog({ kind: 'new' }, { kind: 'name_taken' }, 'Clientes');
    expect(text(html)).toContain('Já existe uma consulta com esse nome.');
    expect(html).toMatch(/<input[^>]*aria-invalid="true"/);
  });

  it('a tab opened from a saved query offers "Atualizar <nome>" and "Salvar como nova"', () => {
    const html = dialog({ kind: 'from_saved', savedName: 'Clientes da semana' });
    expect(html).toContain('data-save-query-action="update"');
    expect(text(html)).toContain('Atualizar Clientes da semana');
    expect(text(html)).toContain('Salvar como nova');
  });
});

describe('the list (AC-bgr-13)', () => {
  it('each row carries its persisted id, with Abrir, Renomear and Apagar', () => {
    const queries = [
      { id: '101', name: 'Clientes', databaseKey: 'app:crm', sql: 'SELECT 1', updatedAt: '2026-10-13T12:00:00.000Z' },
      { id: '100', name: 'Pedidos', databaseKey: 'app:gone', sql: 'SELECT 2', updatedAt: '2026-10-13T12:00:00.000Z' },
    ];
    const html = renderToStaticMarkup(
      createElement(SavedQueriesDrawer, {
        open: true,
        load: { status: 'ready', queries },
        databaseName: (key: string) => (key === 'app:crm' ? 'aioson_app_crm' : undefined),
        onClose: vi.fn(),
        onOpen: vi.fn(),
        onRename: vi.fn(),
        onRemove: vi.fn(),
      }),
    );
    expect([...html.matchAll(/data-saved-query="(\d+)"/g)].map((match) => match[1])).toEqual(['101', '100']);
    expect(html.match(/data-saved-query-action="open"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Renomear Clientes"');
    expect(html).toContain('aria-label="Apagar Pedidos"');
    expect(text(html)).toContain('banco que o Play não conhece mais');
  });

  it('the rows are keyed by the persisted id, never by position', () => {
    const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'workbench', 'SavedQueriesDrawer.tsx'), 'utf8');
    expect(source).toContain('key={query.id}');
    expect(source).not.toMatch(/key=\{(index|i)\}/);
  });
});

describe('create → rename one row → update its SQL → delete it, through the Server Actions', () => {
  it('every change reaches the record it names, and only that one', async () => {
    const first = await createSavedQueryAction({ name: 'Clientes da semana', databaseKey: 'app:crm', sql: 'SELECT * FROM contatos' });
    const second = await createSavedQueryAction({ name: 'Pedidos abertos', databaseKey: 'app:loja', sql: 'SELECT * FROM pedidos' });
    expect(first).toMatchObject({ ok: true, query: { name: 'Clientes da semana', databaseKey: 'app:crm', sql: 'SELECT * FROM contatos' } });
    if (!first.ok || !second.ok) throw new Error('create failed');

    const renamed = await renameSavedQueryAction({ id: second.query.id, name: 'Pedidos em aberto' });
    expect(renamed).toMatchObject({ ok: true, query: { id: second.query.id, name: 'Pedidos em aberto', sql: 'SELECT * FROM pedidos' } });

    const updated = await updateSavedQueryAction({ id: first.query.id, databaseKey: 'app:crm', sql: 'SELECT nome FROM contatos' });
    expect(updated).toMatchObject({ ok: true, query: { id: first.query.id, name: 'Clientes da semana', sql: 'SELECT nome FROM contatos' } });

    const list = await listSavedQueriesAction();
    expect(list.ok && list.data.map((row) => [row.id, row.name, row.databaseKey, row.sql])).toEqual([
      [first.query.id, 'Clientes da semana', 'app:crm', 'SELECT nome FROM contatos'],
      [second.query.id, 'Pedidos em aberto', 'app:loja', 'SELECT * FROM pedidos'],
    ]);

    expect(await removeSavedQueryAction(first.query.id)).toEqual({ ok: true, data: { ok: true } });
    expect(mocks.state.rows.map((row) => row.id)).toEqual([second.query.id]);
  });

  it('create sends every field it accepts, and edit can change each of them afterwards', async () => {
    const created = await createSavedQueryAction({ name: 'Clientes', databaseKey: 'app:crm', sql: 'SELECT 1' });
    if (!created.ok) throw new Error('create failed');
    await renameSavedQueryAction({ id: created.query.id, name: 'Clientes ativos' });
    await updateSavedQueryAction({ id: created.query.id, databaseKey: 'app:deck', sql: 'SELECT 2' });
    expect(mocks.state.rows[0]).toMatchObject({ name: 'Clientes ativos', databaseKey: 'app:deck', sql: 'SELECT 2' });
    expect(mocks.state.calls.map((call) => [call.procedure, Object.keys(call.input as object).sort()])).toEqual([
      ['sqlWorkbench.savedQueries.create', ['databaseKey', 'name', 'sql']],
      ['sqlWorkbench.savedQueries.rename', ['id', 'name']],
      ['sqlWorkbench.savedQueries.update', ['databaseKey', 'id', 'sql']],
    ]);
  });

  it('a name another query has is refused as name_taken, on create and on rename', async () => {
    await createSavedQueryAction({ name: 'Clientes', databaseKey: 'app:crm', sql: 'SELECT 1' });
    const other = await createSavedQueryAction({ name: 'Pedidos', databaseKey: 'app:crm', sql: 'SELECT 2' });
    expect(await createSavedQueryAction({ name: 'clientes', databaseKey: 'app:crm', sql: 'SELECT 3' })).toMatchObject({ ok: false, reason: 'name_taken' });
    if (!other.ok) throw new Error('create failed');
    expect(await renameSavedQueryAction({ id: other.query.id, name: 'CLIENTES' })).toMatchObject({ ok: false, reason: 'name_taken' });
    expect(mocks.state.rows.map((row) => row.name)).toEqual(['Clientes', 'Pedidos']);
  });

  it('a query that is gone answers not_found', async () => {
    expect(await renameSavedQueryAction({ id: '999', name: 'X' })).toMatchObject({ ok: false, reason: 'not_found' });
  });

  it('without a panel session nothing reaches the core', async () => {
    mocks.state.sessionId = undefined;
    await expect(createSavedQueryAction({ name: 'X', databaseKey: 'app:crm', sql: 'SELECT 1' })).rejects.toMatchObject({ path: '/login' });
    expect(mocks.state.calls).toEqual([]);
  });
});
