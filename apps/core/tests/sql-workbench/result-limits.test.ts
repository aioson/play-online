import { describe, expect, it } from 'vitest';

import { ResultCollector, sqlWithinLimit, toCell, WORKBENCH_LIMITS } from '../../src/sql-workbench/result-limits.js';

// bancos-gerenciados (RULE-bgr-06, BR-bgr-17, AC-bgr-03) — the grid is cut by
// rows or bytes and says which; a cell above 64 KB comes back as its size.

describe('the limits of one command', () => {
  it('are the desktop limits: 500 rows, 1 MB, 64 KB per cell, 1 MB of SQL, 30 s', () => {
    expect(WORKBENCH_LIMITS).toEqual({
      maxRows: 500,
      maxResultBytes: 1024 * 1024,
      maxCellBytes: 64 * 1024,
      maxSqlBytes: 1024 * 1024,
      timeoutMs: 30_000,
    });
  });

  it('AC-bgr-03: the 501st row cuts the result by rows and is not kept', () => {
    const collector = new ResultCollector();
    let accepted = 0;
    for (let i = 0; i < 600; i++) {
      if (!collector.add([String(i)])) break;
      accepted++;
    }
    const result = collector.result();
    expect(accepted).toBe(500);
    expect(result.rows).toHaveLength(500);
    expect(result.truncatedBy).toBe('rows');
  });

  it('AC-bgr-03: exactly 500 rows are not a cut', () => {
    const collector = new ResultCollector();
    for (let i = 0; i < 500; i++) collector.add([String(i)]);
    expect(collector.result().truncatedBy).toBeUndefined();
  });

  it('AC-bgr-03: the result is cut by bytes before it passes 1 MB', () => {
    const collector = new ResultCollector();
    const cell = 'x'.repeat(60 * 1024);
    let rows = 0;
    while (collector.add([cell])) rows++;
    const result = collector.result();
    expect(result.truncatedBy).toBe('bytes');
    expect(rows).toBe(17);
    expect(result.rows.flat().join('').length).toBeLessThanOrEqual(1024 * 1024);
  });

  it('AC-bgr-03: a cell above 64 KB comes back as its size, and does not count as bytes sent', () => {
    const collector = new ResultCollector();
    collector.add(['ok', 'y'.repeat(70 * 1024), null]);
    const result = collector.result();
    expect(result.rows[0]).toEqual(['ok', { oversized: true, bytes: 70 * 1024 }, null]);
    expect(result.oversizedCells).toBe(1);
    expect(result.truncatedBy).toBeUndefined();
  });

  it('measures SQL in bytes, not characters', () => {
    expect(sqlWithinLimit('a'.repeat(1024 * 1024))).toBe(true);
    expect(sqlWithinLimit('ç'.repeat(600 * 1024))).toBe(false);
  });

  it('turns driver values into text the grid can show; binary as \\x hex', () => {
    expect(toCell(null)).toBeNull();
    expect(toCell(Buffer.from([0xde, 0xad]))).toBe('\\xdead');
    expect(toCell(42n)).toBe('42');
    expect(toCell({ a: 1 })).toBe('{"a":1}');
  });
});
