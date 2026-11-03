import { describe, expect, it } from 'vitest';

import { csvFileName, toCsv } from '../../lib/workbench-csv.js';

// bancos-gerenciados (AC-bgr-04) — "Exportar CSV" of the loaded result: header
// and rows, a comma, a quote or a line break escaped, NULL as an empty field,
// the file named after the table.

describe('the workbench CSV', () => {
  it('AC-bgr-04: writes the header and the rows, escaping commas, quotes and line breaks, NULL empty', () => {
    const csv = toCsv(
      ['id', 'nome', 'nota', 'telefone'],
      [
        ['1', 'Carla, "Cacá"', 'linha 1\nlinha 2', null],
        ['2', 'Bruno', '', '(11) 98812-4410'],
      ],
    );
    expect(csv).toBe('id,nome,nota,telefone\r\n1,"Carla, ""Cacá""","linha 1\nlinha 2",\r\n2,Bruno,,(11) 98812-4410\r\n');
  });

  it('a cell sent only as its size is exported as that size, never as invented content', () => {
    expect(toCsv(['blob'], [[{ oversized: true, bytes: 70000 }]])).toBe('blob\r\n[70000 bytes]\r\n');
  });

  it('a column name with a comma is escaped too', () => {
    expect(toCsv(['a,b'], [])).toBe('"a,b"\r\n');
  });

  it('AC-bgr-04: names the file after the table, safely', () => {
    expect(csvFileName('contatos')).toBe('contatos.csv');
    expect(csvFileName('../../etc/passwd')).toBe('.._.._etc_passwd.csv');
    expect(csvFileName(null)).toBe('consulta.csv');
  });
});
