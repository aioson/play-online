import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (AC-bgr-02, AC-bgr-03, AC-bgr-05, AC-bgr-07, AC-bgr-12,
// AC-bgr-46) — the tabs (as a pure reducer and rendered), the result of each
// kind of answer, and the workbench's states, with the real pt-BR catalog.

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
vi.mock('../../lib/workbench-actions.js', () => ({}));

import {
  EMPTY_TABS,
  firstRowsSql,
  isRunShortcut,
  QueryTabs,
  tabForDatabase,
  tabsReducer,
  type TabsState,
} from '../../components/features/workbench/QueryTabs.js';
import { formatBytes, refusalCopy, ResultGrid, resultSummary, type GridEditing, type TabRun } from '../../components/features/workbench/ResultGrid.js';
import { ConnectingState, NoDatabasesState, UnreachableState } from '../../components/features/workbench/WorkbenchStates.js';
import { WriteSeal } from '../../components/features/workbench/WriteSeal.js';
import type { CatalogDatabaseView, ExecuteView } from '../../lib/workbench-actions.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const t = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'workbench' as never }) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;

const CRM: CatalogDatabaseView = { key: 'app:crm', name: 'aioson_app_crm', origin: 'play_server', engine: 'mariadb', appSlug: 'crm', write: { state: 'protected' } };
const DATABASES = new Map([[CRM.key, CRM]]);
const HIDDEN = ['aioson_play_online', 'aioson_auth'];

function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const EDITING: GridEditing = {
  unlocked: false,
  pending: {},
  conflicts: null,
  applying: false,
  onEdit: vi.fn(),
  onApply: vi.fn(),
  onDiscard: vi.fn(),
  onReload: vi.fn(),
};

function result(run: TabRun | undefined, editing: Partial<GridEditing> = {}): string {
  return renderToStaticMarkup(
    createElement(ResultGrid, { run, database: CRM, hiddenSystem: HIDDEN, editing: { ...EDITING, ...editing }, onExportCsv: vi.fn(), onRetry: vi.fn(), onUnlock: vi.fn() }),
  );
}

const ROWS: Extract<ExecuteView, { kind: 'rows' }> = {
  kind: 'rows',
  columns: [
    { name: 'id', type: 'number' },
    { name: 'nome', type: 'text' },
    { name: 'telefone', type: 'text' },
    { name: 'criado_em', type: 'date' },
  ],
  rows: [
    ['1', 'Ana Ribeiro', null, '2026-10-01 08:00:00'],
    ['2', 'Bruno', { oversized: true, bytes: 70 * 1024 }, '2026-10-02 09:00:00'],
  ],
  oversizedCells: 1,
  ms: 7,
  source: { table: 'contatos', primaryKey: 'id' },
};

describe('the query tabs (AC-bgr-02, AC-bgr-06)', () => {
  it('opens tabs, selects, closes only while there is more than one, and keeps each tab its database and SQL', () => {
    let state: TabsState = EMPTY_TABS;
    state = tabsReducer(state, { type: 'open', id: 't-a', databaseKey: 'app:crm', sql: 'SELECT 1', name: 'contatos' });
    expect(tabsReducer(state, { type: 'close', id: 't-a' })).toBe(state);
    state = tabsReducer(state, { type: 'open', id: 't-b', databaseKey: 'container:71', sql: '' });
    expect(state.activeId).toBe('t-b');
    state = tabsReducer(state, { type: 'edit', id: 't-b', sql: 'SELECT 2' });
    state = tabsReducer(state, { type: 'select', id: 't-a' });
    expect(state.tabs.map((tab) => [tab.id, tab.databaseKey, tab.sql])).toEqual([
      ['t-a', 'app:crm', 'SELECT 1'],
      ['t-b', 'container:71', 'SELECT 2'],
    ]);
    state = tabsReducer(state, { type: 'close', id: 't-a' });
    expect(state.tabs.map((tab) => tab.id)).toEqual(['t-b']);
    expect(state.activeId).toBe('t-b');
  });

  it('AC-bgr-06: a database that already has a tab reuses it; the active tab first', () => {
    let state = tabsReducer(EMPTY_TABS, { type: 'open', id: 't-a', databaseKey: 'app:crm', sql: '' });
    state = tabsReducer(state, { type: 'open', id: 't-b', databaseKey: 'app:crm', sql: '' });
    expect(tabForDatabase(state, 'app:crm')?.id).toBe('t-b');
    expect(tabForDatabase(state, 'container:71')).toBeUndefined();
  });

  it('forgets the tabs of a database the Play no longer knows', () => {
    let state = tabsReducer(EMPTY_TABS, { type: 'open', id: 't-a', databaseKey: 'app:gone', sql: '' });
    state = tabsReducer(state, { type: 'open', id: 't-b', databaseKey: 'app:crm', sql: '' });
    state = tabsReducer(state, { type: 'select', id: 't-a' });
    state = tabsReducer(state, { type: 'forget_database', known: new Set(['app:crm']) });
    expect(state.tabs.map((tab) => tab.id)).toEqual(['t-b']);
    expect(state.activeId).toBe('t-b');
  });

  it('opens a table with its first 100 rows, quoted in the dialect', () => {
    expect(firstRowsSql('mariadb', { name: 'contatos' })).toBe('SELECT * FROM `contatos`\nLIMIT 100');
    expect(firstRowsSql('postgresql', { schema: 'crm', name: 'Empresas' })).toBe('SELECT * FROM "crm"."Empresas"\nLIMIT 100');
  });

  it('Ctrl+Enter or ⌘+Enter runs', () => {
    expect(isRunShortcut({ key: 'Enter', ctrlKey: true, metaKey: false })).toBe(true);
    expect(isRunShortcut({ key: 'Enter', ctrlKey: false, metaKey: true })).toBe(true);
    expect(isRunShortcut({ key: 'Enter', ctrlKey: false, metaKey: false })).toBe(false);
  });

  it('AC-bgr-02: "Executar" is disabled while the tab runs, and "Cancelar" appears', () => {
    const state = tabsReducer(EMPTY_TABS, { type: 'open', id: 't-a', databaseKey: 'app:crm', sql: 'SELECT SLEEP(60)', name: 'contatos' });
    const props = {
      state,
      databases: DATABASES,
      onSelect: vi.fn(),
      onAdd: vi.fn(),
      onClose: vi.fn(),
      onEdit: vi.fn(),
      onRun: vi.fn(),
      onCancel: vi.fn(),
      onSave: vi.fn(),
      children: null,
    };
    const idle = renderToStaticMarkup(createElement(QueryTabs, { ...props, runningIds: new Set<string>() }));
    expect(idle).toMatch(/<button[^>]*data-workbench-action="run"/);
    expect(idle).not.toMatch(/data-workbench-action="run"[^>]*disabled|disabled=""[^>]*data-workbench-action="run"/);
    expect(idle).not.toContain('data-workbench-action="cancel"');
    expect(idle).toContain('role="tablist"');
    expect(idle).toContain('aria-label="Abas de consulta"');
    expect(idle).toContain('aria-selected="true"');
    // One tab: no "×".
    expect(idle).not.toContain('Fechar aba');

    const running = renderToStaticMarkup(createElement(QueryTabs, { ...props, runningIds: new Set(['t-a']) }));
    expect(running).toMatch(/<button[^>]*disabled=""[^>]*data-workbench-action="run"/);
    expect(running).toContain('data-workbench-action="cancel"');
    expect(text(running)).toContain('Cancelar');
    expect(text(running)).toContain('limite: 500 linhas · 1 MB · 30 s por comando');
  });
});

describe('the result (AC-bgr-03)', () => {
  it('says rows, time, table, and which limit cut it; oversized cells show only their size', () => {
    expect(resultSummary({ ...ROWS, truncatedBy: 'rows' }, t)).toBe(
      '2 linhas · 7 ms · cortado no limite de 500 linhas · 1 célula acima de 64 KB mostra só o tamanho',
    );
    expect(resultSummary({ ...ROWS, oversizedCells: 0, truncatedBy: 'bytes' }, t)).toBe('2 linhas · 7 ms · cortado no limite de 1 MB');
    const html = result({ running: false, result: ROWS });
    expect(text(html)).toContain('· contatos');
    expect(html).toContain('data-null="true"');
    expect(text(html)).toContain('NULL');
    expect(text(html)).toContain('70 KB · grande demais para mostrar');
    expect(html).toContain('data-workbench-action="csv"');
    expect(html).toContain('data-col="telefone"');
    expect(text(html)).toContain('células só leitura');
  });

  it('becomes read-only cards below 700 px, every value labeled by its column', () => {
    const html = result({ running: false, result: ROWS });
    expect(html).toContain('max-[699px]:before:content-[attr(data-col)]');
    expect(html).toMatch(/<thead class="[^"]*max-\[699px\]:hidden/);
    expect(text(html)).toContain('Numa tela estreita, a grade vira fichas só de leitura.');
  });

  it('a query without rows says so, not an empty grid', () => {
    expect(text(result({ running: false, result: { ...ROWS, rows: [], oversizedCells: 0 } }))).toContain('A consulta não trouxe linhas');
  });

  it('a tab that has run nothing says what to do', () => {
    expect(text(result(undefined))).toContain('Nada executado ainda nesta aba');
  });

  it('a running tab says where it runs', () => {
    expect(text(result({ running: true }))).toContain('Executando em aioson_app_crm…');
  });

  it('AC-bgr-03: a timeout says it was interrupted and nothing changed', () => {
    expect(text(result({ running: false, result: { kind: 'timeout', ms: 30000 } }))).toContain(
      'O comando passou de 30 s e foi interrompido; nada foi alterado',
    );
  });

  it('AC-bgr-02: a cancel says "Consulta cancelada"', () => {
    expect(text(result({ running: false, result: { kind: 'cancelled', ms: 900 } }))).toContain('Consulta cancelada');
  });

  it("AC-bgr-03: a server error shows the server's message beside the result, without taking the screen", () => {
    const html = result({ running: false, result: { kind: 'error', message: "Table 'aioson_app_crm.nope' doesn't exist", ms: 3 } });
    expect(text(html)).toContain('O servidor recusou o comando');
    expect(text(html)).toContain("Table 'aioson_app_crm.nope' doesn't exist");
    expect(html).toContain('role="alert"');
  });
});

describe('refusals (AC-bgr-07, AC-bgr-12, AC-bgr-46)', () => {
  it('AC-bgr-07: "<comando> recusado: o banco está protegido"', () => {
    const copy = refusalCopy({ kind: 'refused', class: 'write', word: 'UPDATE', hint: 'unlock' }, CRM, HIDDEN, t);
    expect(copy.title).toBe('UPDATE recusado: o banco está protegido');
    expect(copy.text).toContain('aioson_app_crm');
    expect(text(result({ running: false, result: { kind: 'refused', class: 'write', word: 'UPDATE', hint: 'unlock' } }))).toContain(
      'UPDATE recusado: o banco está protegido',
    );
  });

  it('AC-bgr-12: a system object shows the "Banco do sistema" band and names the hidden databases', () => {
    const html = text(result({ running: false, result: { kind: 'refused', class: 'system', word: 'SELECT', systemReference: 'mysql' } }));
    expect(html).toContain('Banco do sistema');
    expect(html).toContain('aioson_play_online, aioson_auth');
    expect(html).toContain('O comando não foi enviado.');
  });

  it('AC-bgr-46: a forbidden class is named; database and user point to the server view', () => {
    const database = refusalCopy({ kind: 'refused', class: 'database', word: 'DROP DATABASE', hint: 'server_view' }, CRM, HIDDEN, t);
    expect(database.title).toBe('DROP DATABASE recusado');
    expect(database.text).toBe('Criar ou apagar banco não roda na bancada. O comando não foi enviado. Bancos e usuários se administram pela Visão do servidor.');
    const file = refusalCopy({ kind: 'refused', class: 'file', word: 'SELECT' }, CRM, HIDDEN, t);
    expect(file.text).not.toContain('Visão do servidor');
    expect(file.text).toContain('Ler ou gravar arquivo');
  });

  it('AC-bgr-02: two statements are refused as "a aba roda um comando por vez"', () => {
    const copy = refusalCopy({ kind: 'refused', class: 'multiple', word: '' }, CRM, HIDDEN, t);
    expect(copy.title).toBe('a aba roda um comando por vez');
  });

  it('a database the workbench cannot open explains why', () => {
    expect(text(result({ running: false, result: { kind: 'unavailable', reason: 'credential_mismatch' } }))).toContain(
      'Não foi possível abrir este banco',
    );
  });
});

describe('the workbench states (AC-bgr-05) and the seal (AC-bgr-07)', () => {
  it('connecting shows a skeleton with the status', () => {
    const html = renderToStaticMarkup(createElement(ConnectingState));
    expect(html).toContain('aria-busy="true"');
    expect(text(html)).toContain('Conectando ao servidor do Play…');
  });

  it('no database: "Instalar do Catálogo" and "Ver servidores"', () => {
    const html = renderToStaticMarkup(createElement(NoDatabasesState));
    expect(text(html)).toContain('Nenhum banco para abrir ainda');
    expect(html).toContain('href="/install"');
    expect(html).toContain('href="/services"');
  });

  it('a server without answer: host, port, time, "Tentar de novo" and the link to Serviços', () => {
    const html = renderToStaticMarkup(createElement(UnreachableState, { host: '127.0.0.1', port: 3306, at: '2026-10-13T14:05:00.000Z', onRetry: vi.fn() }));
    expect(text(html)).toMatch(/O servidor em 127\.0\.0\.1:3306 recusou a conexão às \d{2}:\d{2}\./);
    expect(text(html)).toContain('Tentar de novo');
    expect(html).toContain('href="/services"');
    expect(result({ running: false, result: { kind: 'unreachable', host: '127.0.0.1', port: 3306, at: '2026-10-13T14:05:00.000Z' } })).toContain(
      'data-workbench-state="error"',
    );
  });

  it('AC-bgr-07: every database opens under the silver seal "Protegido · só leitura"', () => {
    const html = renderToStaticMarkup(
      createElement(WriteSeal, { database: CRM, write: { state: 'protected' }, now: Date.now(), busy: false, onUnlock: vi.fn(), onLock: vi.fn() }),
    );
    expect(html).toContain('data-write-seal="protected"');
    expect(text(html)).toContain('Protegido · só leitura');
    expect(text(html)).toContain('Cada consulta roda numa transação só de leitura, desfeita no fim.');
    expect(text(html)).toContain('servidor do Play (MariaDB)');
    expect(html).toContain('bg-protected/[0.08]');
  });

  it('formats sizes for the grid', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(70 * 1024)).toBe('70 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
