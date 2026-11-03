import type { CellView } from './workbench-actions.js';

// bancos-gerenciados (AC-bgr-04) — "Exportar CSV" of the result already on
// screen: the header and the rows, a value with a comma, a quote or a line
// break quoted (RFC 4180), NULL as an empty field, CRLF between records so a
// spreadsheet opens it as one table. A cell the core sent only as its size
// (above 64 KB) is exported as that size, never as made-up content.

export function toCsv(columns: readonly string[], rows: readonly CellView[][]): string {
  const lines = [columns.map(field).join(',')];
  for (const row of rows) lines.push(row.map((cell) => field(cellText(cell))).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** The file is named after the table the result came from (AC-bgr-04). */
export function csvFileName(table: string | null | undefined): string {
  const base = (table ?? '').replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '');
  return `${base || 'consulta'}.csv`;
}

function cellText(cell: CellView): string | null {
  if (cell === null) return null;
  if (typeof cell === 'string') return cell;
  return `[${cell.bytes} bytes]`;
}

function field(value: string | null): string {
  if (value === null) return '';
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
