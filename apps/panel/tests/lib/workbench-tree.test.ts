import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (CAP-bgr-bancada-sql, AC-bgr-01, AC-bgr-43, RULE-bgr-01)
// — the tree of origins rendered with the real pt-BR catalog: origin headings
// with engine and version, each database with its app or "avulso, sem app"
// and its silver seal, the hidden system databases in the footer, the select
// for a narrow workspace, and a table's columns, keys and indexes.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useFormatter: () => actual.createFormatter({ locale: 'pt-BR' }),
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('../../lib/workbench-actions.js', () => ({}));

import { DatabaseTree, tableKey, type DatabaseTreeProps } from '../../components/features/workbench/DatabaseTree.js';
import type { WorkbenchCatalogView } from '../../lib/workbench-actions.js';

const CATALOG: WorkbenchCatalogView = {
  hiddenSystem: ['aioson_play_online', 'aioson_auth'],
  origins: [
    {
      kind: 'play_server',
      engine: 'mariadb',
      version: '10.11.6',
      host: '127.0.0.1',
      port: 3306,
      databases: [
        { key: 'app:crm', name: 'aioson_app_crm', origin: 'play_server', engine: 'mariadb', appSlug: 'crm', write: { state: 'protected' } },
        { key: 'app:flow-deck', name: 'app_flow_deck', origin: 'play_server', engine: 'mariadb', appSlug: 'flow-deck', write: { state: 'protected' } },
      ],
    },
    {
      kind: 'container',
      databases: [{ key: 'container:71', name: 'reports', origin: 'container', engine: 'postgresql', appSlug: null, write: { state: 'protected' } }],
    },
    {
      kind: 'external',
      databases: [
        { key: 'app:atendimento', name: 'atendimento', origin: 'external', engine: 'postgresql', appSlug: 'atendimento', host: 'db.example.com', write: { state: 'protected' } },
      ],
    },
  ],
};

function render(overrides: Partial<DatabaseTreeProps> = {}): string {
  const props: DatabaseTreeProps = {
    catalog: CATALOG,
    selectedKey: null,
    expanded: new Set(),
    tables: {},
    details: {},
    openDetails: new Set(),
    onOpenDatabase: vi.fn(),
    onOpenTable: vi.fn(),
    onToggleTable: vi.fn(),
    ...overrides,
  };
  return renderToStaticMarkup(createElement(DatabaseTree, props));
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

it('AC-vad-01 and AC-vad-02: shows the app label, database status and protected platform explanation', () => {
  const html = render({ catalog: {
    platformReason: 'platform_protected', hiddenSystem: ['aioson_play_online'],
    origins: [{ kind: 'app_container', databases: [{
      key: 'app:shop', name: 'shop', origin: 'app_container', engine: 'postgresql', appSlug: 'shop', appLabel: 'Loja de teste',
      state: 'running', version: '16.7', sizeBytes: 2 * 1024 * 1024, write: { state: 'protected' },
    }] }],
  } });
  const visible = text(html);
  expect(visible).toContain('Bancos dos apps');
  expect(visible).toContain('Loja de teste');
  expect(visible).toContain('PostgreSQL 16.7 · No ar');
  expect(visible).toMatch(/2\s*MB/);
  expect(visible).toContain('Por quê?');
  expect(visible).toContain('Esse banco guarda os dados do painel e do Auth.');
  expect(visible).not.toContain('aioson_play_online');
});

describe('the tree of origins (AC-bgr-01)', () => {
  it('groups databases under their origin: the Play server with engine and version, the container, the external connection', () => {
    const html = render();
    expect(text(html)).toContain('Servidor do Play · MariaDB 10.11.6');
    expect(text(html)).toContain('Container · criado antes dos servidores');
    expect(text(html)).toContain('Conexão externa');
    const order = ['data-workbench-origin="play_server"', 'data-workbench-origin="container"', 'data-workbench-origin="external"'].map((marker) =>
      html.indexOf(marker),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('names the app of each database, "avulso, sem app" when it has none, and the host of an external connection', () => {
    const html = text(render());
    expect(html).toContain('aioson_app_crm app crm');
    expect(html).toContain('reports avulso, sem app');
    expect(html).toContain('atendimento app atendimento · db.example.com');
  });

  it('shows every database protected, and the footer names the hidden system databases', () => {
    const html = render();
    expect((html.match(/aria-label="Protegido"/g) ?? []).length).toBe(4);
    expect(text(html)).toContain('Ocultos: aioson_play_online, aioson_auth. A bancada não abre bancos do sistema.');
  });

  it('becomes a select with the same origins when the workspace is narrower than 980 px', () => {
    const html = render({ selectedKey: 'app:crm' });
    expect(html).toMatch(/data-workbench-tree-list[^>]*class="[^"]*@max-\[979px\]:hidden|class="[^"]*@max-\[979px\]:hidden[^"]*"[^>]*data-workbench-tree-list/);
    expect(html).toContain('data-workbench-tree-select');
    expect(html).toContain('<optgroup label="Servidor do Play · MariaDB 10.11.6">');
    expect(html).toMatch(/<option value="app:crm" selected="">aioson_app_crm<\/option>/);
    expect(text(html)).toContain('Ocultos: os bancos do painel e do Auth.');
  });

  it('marks the selected database and says whether it is expanded', () => {
    const html = render({ selectedKey: 'app:crm', expanded: new Set(['app:crm']), tables: { 'app:crm': { status: 'loading' } } });
    expect(html).toMatch(/aria-current="true"[^>]*aria-expanded="true"[^>]*data-workbench-database="app:crm"/);
    expect(text(html)).toContain('Lendo as tabelas…');
  });

  it('BR-bgr-18: an install without databases says so in the tree', () => {
    const html = text(render({ catalog: { hiddenSystem: ['aioson_play_online', 'aioson_auth'], origins: [{ kind: 'play_server', engine: 'mariadb', databases: [] }] } }));
    expect(html).toContain('Nenhum app deste Play tem banco ainda.');
  });
});

describe('tables, columns, keys and indexes (AC-bgr-43)', () => {
  it('lists the tables of an expanded database with an estimate, and views apart', () => {
    const html = render({
      selectedKey: 'app:crm',
      expanded: new Set(['app:crm']),
      tables: {
        'app:crm': {
          status: 'ready',
          tables: [
            { name: 'contatos', kind: 'table', rowsEstimate: 24 },
            { name: 'resumo', kind: 'view', rowsEstimate: null },
          ],
        },
      },
    });
    expect(html).toContain('data-workbench-table="app:crm|.contatos"');
    expect(text(html)).toContain('contatos ~24');
    expect(html).toContain('aria-label="view"');
  });

  it('groups the tables by schema on PostgreSQL', () => {
    const html = text(
      render({
        selectedKey: 'container:71',
        expanded: new Set(['container:71']),
        tables: {
          'container:71': {
            status: 'ready',
            tables: [
              { schema: 'crm', name: 'empresas', kind: 'table', rowsEstimate: 1 },
              { schema: 'public', name: 'contatos', kind: 'table', rowsEstimate: 3 },
            ],
          },
        },
      }),
    );
    expect(html).toMatch(/crm .*empresas.* public .*contatos/);
  });

  it('an expanded table shows its columns (name, type, null, default), primary key, foreign keys and indexes', () => {
    const table = { name: 'contatos', kind: 'table' as const, rowsEstimate: 24 };
    const key = tableKey('app:crm', table);
    const html = text(
      render({
        selectedKey: 'app:crm',
        expanded: new Set(['app:crm']),
        tables: { 'app:crm': { status: 'ready', tables: [table] } },
        openDetails: new Set([key]),
        details: {
          [key]: {
            status: 'ready',
            detail: {
              name: 'contatos',
              columns: [
                { name: 'id', type: 'int(11)', nullable: false, default: null },
                { name: 'email', type: 'varchar(120)', nullable: true, default: 'NULL' },
              ],
              primaryKey: ['id'],
              foreignKeys: [{ name: 'contatos_empresa_fk', columns: ['empresa_id'], references: 'empresas(id)' }],
              indexes: [{ name: 'contatos_email_idx', columns: ['email'], unique: false }, { name: 'PRIMARY', columns: ['id'], unique: true }],
            },
          },
        },
      }),
    );
    expect(text(html)).toContain('Colunas id int(11) não nulo email varchar(120) nulo padrão NULL');
    expect(html).toContain('Chave primária id');
    expect(html).toContain('Chaves estrangeiras empresa_id → empresas(id)');
    expect(html).toContain('Índices contatos_email_idx (email) PRIMARY (id) · único');
  });

  it('a database the workbench cannot open says why, in place of its tables', () => {
    const html = text(render({ selectedKey: 'app:crm', expanded: new Set(['app:crm']), tables: { 'app:crm': { status: 'unavailable', reason: 'container_unpublished' } } }));
    expect(html).toContain('O container deste banco não publica porta local');
  });
});
