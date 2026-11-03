import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// bancos-gerenciados (AC-bgr-08, AC-bgr-09, AC-bgr-10, BR-bgr-12, BR-bgr-23,
// RULE-bgr-22) — the seal in its two states, the gate that opens it, the
// modal before a write, and the editable grid, with the real pt-BR catalog.

const PANEL_ROOT = join(import.meta.dirname, '..', '..');
const messages = JSON.parse(readFileSync(join(PANEL_ROOT, 'i18n', 'messages', 'pt-BR.json'), 'utf8')) as Record<string, unknown>;

vi.mock('next-intl', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useLocale: () => 'pt-BR',
    useTranslations: (namespace: string) => actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: namespace as never }),
  };
});
vi.mock('../../lib/workbench-actions.js', () => ({}));

import { ReauthDialog, type ReauthDialogProps } from '../../components/features/workbench/ReauthDialog.js';
import { ResultGrid, type GridEditing } from '../../components/features/workbench/ResultGrid.js';
import { editsFor } from '../../components/features/workbench/useGridEdits.js';
import { expiredSeals, sealsFromCatalog } from '../../components/features/workbench/useWriteSeal.js';
import { confirmCopy, WriteConfirmDialog } from '../../components/features/workbench/WriteConfirmDialog.js';
import { remainingLabel, remainingPercent, WriteSeal } from '../../components/features/workbench/WriteSeal.js';
import type { CatalogDatabaseView, ExecuteView } from '../../lib/workbench-actions.js';

const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
const tConfirm = actual.createTranslator({ locale: 'pt-BR', messages: messages as never, namespace: 'workbench.confirm' as never }) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;

const CRM: CatalogDatabaseView = { key: 'app:crm', name: 'aioson_app_crm', origin: 'play_server', engine: 'mariadb', appSlug: 'crm', write: { state: 'protected' } };
const NOW = Date.parse('2026-10-13T12:00:00Z');

function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function seal(write: Parameters<typeof WriteSeal>[0]['write'], now = NOW): string {
  return renderToStaticMarkup(createElement(WriteSeal, { database: CRM, write, now, busy: false, onUnlock: vi.fn(), onLock: vi.fn() }));
}

describe('the write seal (AC-bgr-07, AC-bgr-08)', () => {
  it('protected: silver, "Protegido · só leitura" and "Liberar escrita"', () => {
    const html = seal({ state: 'protected' });
    expect(html).toContain('data-write-seal="protected"');
    expect(html).toContain('before:bg-protected');
    expect(text(html)).toContain('Protegido · só leitura');
    expect(html).toContain('data-workbench-action="unlock"');
  });

  it('unlocked: gold, "Escrita liberada", 10:00 counting on the staff, and "Voltar ao protegido"', () => {
    const until = new Date(NOW + 10 * 60 * 1000).toISOString();
    const html = seal({ state: 'unlocked', until });
    expect(html).toContain('data-write-seal="unlocked"');
    expect(html).toContain('before:bg-primary');
    expect(text(html)).toContain('Escrita liberada');
    expect(html).toMatch(/data-write-countdown="true">10:00</);
    expect(html).toContain('data-write-staff="100"');
    expect(html).toContain('data-workbench-action="lock"');
    expect(seal({ state: 'unlocked', until }, NOW + 330_000)).toMatch(/data-write-countdown="true">04:30</);
  });

  it('counts down and never goes negative', () => {
    const until = new Date(NOW + 90_000).toISOString();
    expect(remainingLabel(until, NOW)).toBe('01:30');
    expect(remainingLabel(until, NOW + 200_000)).toBe('00:00');
    expect(remainingPercent(until, NOW)).toBeCloseTo(15, 5);
    expect(remainingPercent(until, NOW + 200_000)).toBe(0);
  });

  it('BR-bgr-12: the seals start as the core reported and the expired ones are found', () => {
    const until = new Date(NOW + 60_000).toISOString();
    const seals = sealsFromCatalog([CRM, { ...CRM, key: 'app:deck', write: { state: 'unlocked', until } }]);
    expect(seals).toEqual({ 'app:crm': { state: 'protected' }, 'app:deck': { state: 'unlocked', until } });
    expect(expiredSeals(seals, NOW)).toEqual([]);
    expect(expiredSeals(seals, NOW + 60_000)).toEqual(['app:deck']);
  });
});

function gate(overrides: Partial<ReauthDialogProps> = {}): string {
  return renderToStaticMarkup(
    createElement(ReauthDialog, {
      open: true,
      title: 'Liberar escrita em aioson_app_crm?',
      text: 'Por 10 minutos…',
      confirmName: 'aioson_app_crm',
      submitLabel: 'Liberar por 10 minutos',
      mode: 'password',
      busy: false,
      error: null,
      onClose: vi.fn(),
      onSubmit: vi.fn(),
      ...overrides,
    }),
  );
}

describe('the gate (AC-bgr-08, AC-bgr-36)', () => {
  it('is the design-system modal with a gold border, asking the name typed back', () => {
    const html = gate();
    expect(html).toMatch(/<dialog[^>]*class="[^"]*border-primary\/45/);
    expect(html).toMatch(/data-reauth-field="name"/);
    expect(html).toContain('placeholder="aioson_app_crm"');
    expect(text(html)).toContain('Digite o nome do banco para confirmar');
  });

  it('without 2FA it asks for the password; with 2FA, only the code', () => {
    const password = gate({ mode: 'password' });
    expect(password).toMatch(/type="password"[^>]*autoComplete="current-password"|autocomplete="current-password"/i);
    expect(text(password)).toContain('Sua senha da conta aioson.com');
    const code = gate({ mode: 'totp' });
    expect(code).toMatch(/inputMode="numeric"|inputmode="numeric"/i);
    expect(code).toMatch(/autoComplete="one-time-code"|autocomplete="one-time-code"/i);
    expect(code).toMatch(/maxLength="14"|maxlength="14"/i);
    expect(text(code)).toContain('Código do app autenticador');
    expect(text(code)).not.toContain('senha');
  });

  it('shows each error beside its field', () => {
    expect(text(gate({ error: { kind: 'typed_name' } }))).toContain('O nome não confere. Digite aioson_app_crm.');
    expect(gate({ error: { kind: 'typed_name' } })).toMatch(/data-reauth-field="name"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*data-reauth-field="name"/);
    expect(text(gate({ error: { kind: 'invalid' }, mode: 'totp' }))).toContain('Código inválido');
    expect(text(gate({ error: { kind: 'limited', until: '2026-10-13T12:15:00.000Z' } }))).toMatch(/Novas tentativas pausam até \d{2}:\d{2}\. O login continua funcionando\./);
  });

  it('BR-bgr-09: aioson.com down suggests turning 2FA on, and nothing opens', () => {
    const html = text(gate({ error: { kind: 'aioson_com_unavailable' } }));
    expect(html).toContain('Não foi possível conferir sua senha agora');
    expect(html).toContain('Ative o 2FA');
  });
});

describe('the modal before a write (RULE-bgr-22, AC-bgr-09)', () => {
  it('UPDATE or DELETE without WHERE names how many rows it reaches, as danger', () => {
    const copy = confirmCopy({ statement: 'UPDATE', table: 'contatos', effect: { kind: 'rows_affected', count: 42 } }, 'aioson_app_crm', tConfirm);
    expect(copy).toEqual({
      title: 'UPDATE sem WHERE em contatos?',
      text: 'O UPDATE atinge as 42 linhas de contatos. A bancada não desfaz isso depois de confirmado.',
      action: 'Executar',
      danger: true,
    });
  });

  it('DROP TABLE and TRUNCATE name the rows that go', () => {
    expect(confirmCopy({ statement: 'DROP TABLE', table: 'notas', effect: { kind: 'rows_removed', count: 7 } }, 'aioson_app_crm', tConfirm)).toMatchObject({
      title: 'Apagar a tabela notas?',
      action: 'Apagar tabela',
      danger: true,
    });
    expect(confirmCopy({ statement: 'TRUNCATE', table: 'notas', effect: { kind: 'rows_removed', count: 7 } }, 'aioson_app_crm', tConfirm).text).toContain(
      'As 7 linhas saem de aioson_app_crm',
    );
  });

  it('a write with WHERE is the primary action, still confirmed', () => {
    expect(confirmCopy({ statement: 'UPDATE', table: 'contatos', effect: { kind: 'rows_affected' } }, 'aioson_app_crm', tConfirm)).toMatchObject({
      title: 'Executar UPDATE em contatos?',
      danger: false,
    });
  });

  it('renders both paths: "Cancelar" and the action', () => {
    const html = renderToStaticMarkup(
      createElement(WriteConfirmDialog, {
        preview: { statement: 'DELETE', table: 'contatos', effect: { kind: 'rows_affected', count: 3 } },
        database: 'aioson_app_crm',
        busy: false,
        onClose: vi.fn(),
        onConfirm: vi.fn(),
      }),
    );
    expect(html).toContain('data-write-confirm-action="cancel"');
    expect(html).toContain('data-write-confirm-action="confirm"');
    expect(text(html)).toContain('A auditoria registra quem rodou, quando e a tabela');
  });
});

const ROWS: Extract<ExecuteView, { kind: 'rows' }> = {
  kind: 'rows',
  columns: [
    { name: 'id', type: 'number' },
    { name: 'nome', type: 'text' },
    { name: 'telefone', type: 'text' },
  ],
  rows: [
    ['1', 'Ana', null],
    ['2', 'Bruno', '(11) 9000-0000'],
  ],
  oversizedCells: 0,
  ms: 4,
  source: { table: 'contatos', primaryKey: 'id' },
};

function grid(result: ExecuteView, editing: Partial<GridEditing>): string {
  const base: GridEditing = { unlocked: false, pending: {}, conflicts: null, applying: false, onEdit: vi.fn(), onApply: vi.fn(), onDiscard: vi.fn(), onReload: vi.fn() };
  return renderToStaticMarkup(
    createElement(ResultGrid, { run: { running: false, result }, database: CRM, hiddenSystem: [], editing: { ...base, ...editing }, onExportCsv: vi.fn(), onRetry: vi.fn(), onUnlock: vi.fn() }),
  );
}

describe('the editable grid (AC-bgr-10, BR-bgr-23)', () => {
  it('protected: the cells are read-only and say so', () => {
    const html = grid(ROWS, { unlocked: false });
    expect(text(html)).toContain('células só leitura');
    expect(html).not.toContain('data-editable="true"');
  });

  it('unlocked, from a table with a one-column key: editable cells (not the key), how to edit', () => {
    const html = grid(ROWS, { unlocked: true });
    expect(html).toContain('data-editable="true"');
    expect(html).toMatch(/<td[^>]*data-col="nome"[^>]*tabindex="0"|<td[^>]*tabindex="0"[^>]*data-col="nome"/i);
    expect(html).not.toMatch(/<td[^>]*data-col="id"[^>]*tabindex="0"/i);
    expect(text(html)).toContain('Dois cliques numa célula (ou Enter) para editar.');
  });

  it('rows and the cell being typed in follow the primary key, never the position (rule crud-surface-integrity)', () => {
    const html = grid(ROWS, { unlocked: true });
    expect([...html.matchAll(/<tr[^>]*data-row="([^"]+)"/g)].map((match) => match[1])).toEqual(['1', '2']);
    const source = readFileSync(join(PANEL_ROOT, 'components', 'features', 'workbench', 'ResultGrid.tsx'), 'utf8');
    expect(source).toContain('key={pkText !== null ? `pk:${pkText}` : `row:${index}`}');
    expect(source).toContain('cell?.pk === pkText');
    expect(source).not.toMatch(/<tr\s+key=\{index\}/);
  });

  it('a result without a one-column key is never editable', () => {
    const html = grid({ ...ROWS, source: { table: 'contatos', primaryKey: null } }, { unlocked: true });
    expect(html).not.toContain('data-editable="true"');
  });

  it('pending edits are marked and wait for "Aplicar alterações" or "Descartar"', () => {
    const html = grid(ROWS, { unlocked: true, pending: { '1': { telefone: '(11) 98812-4410' } } });
    expect(html).toMatch(/data-pending="true"/);
    expect(text(html)).toContain('(11) 98812-4410');
    expect(text(html)).toContain('1 alteração pendente em contatos. Nada mudou no banco ainda.');
    expect(html).toContain('data-workbench-action="apply"');
    expect(html).toContain('data-workbench-action="discard"');
  });

  it('BR-bgr-23: a conflict names the rows and offers "Recarregar"', () => {
    const html = grid(ROWS, { unlocked: true, conflicts: ['2'] });
    expect(text(html)).toContain('As linhas 2 mudaram ou sumiram desde que a grade as leu. Nada foi aplicado.');
    expect(html).toContain('data-workbench-action="reload"');
  });

  it('AC-bgr-09: a write that ran says how many rows changed and that the trail recorded it', () => {
    const html = text(grid({ kind: 'write', statement: 'UPDATE', table: 'contatos', affected: 42, audited: true, ms: 9 }, {}));
    expect(html).toContain('42 linhas alteradas em contatos');
    expect(html).toContain('A auditoria registrou o comando');
  });

  it('AC-bgr-07: the protected refusal carries "Liberar escrita"', () => {
    expect(grid({ kind: 'refused', class: 'write', word: 'UPDATE', hint: 'unlock' }, {})).toContain('data-workbench-action="unlock-from-refusal"');
  });

  it('sends each pending cell with the value the grid read, for the core to compare', () => {
    expect(editsFor(ROWS, { '1': { telefone: '(11) 98812-4410' }, '2': { nome: 'Bruno C.' } })).toEqual({
      table: { name: 'contatos' },
      primaryKey: 'id',
      edits: [
        { pk: '1', column: 'telefone', original: null, value: '(11) 98812-4410' },
        { pk: '2', column: 'nome', original: 'Bruno', value: 'Bruno C.' },
      ],
    });
  });
});
