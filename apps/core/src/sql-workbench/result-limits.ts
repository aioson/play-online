// bancos-gerenciados (RULE-bgr-06, BR-bgr-17, AC-bgr-03) — the limits of one
// workbench command, the desktop's (`result.rs:13-16`, `execution.rs:16`):
// 500 rows, 1 MB of result, 64 KB per cell, 1 MB of SQL and 30 seconds.
//
// The collector is what stops a large table from filling the core's memory:
// the driver hands it rows one at a time and stops reading the moment it says
// so. A row past the 500th is only proof that there were more; it is never
// kept. A cell above 64 KB comes back as its size, read-only (AC-bgr-03).

export const WORKBENCH_LIMITS = {
  maxRows: 500,
  maxResultBytes: 1024 * 1024,
  maxCellBytes: 64 * 1024,
  maxSqlBytes: 1024 * 1024,
  timeoutMs: 30_000,
} as const;

export type WorkbenchLimits = typeof WORKBENCH_LIMITS;

/** A cell as the grid receives it: text, null, or the size of what was too big to send. */
export type Cell = string | null | { oversized: true; bytes: number };

export type TruncatedBy = 'rows' | 'bytes';

export interface CollectedRows {
  rows: Cell[][];
  truncatedBy?: TruncatedBy;
  /** How many cells came back as their size only. */
  oversizedCells: number;
}

/** Whether the text of a command fits the 1 MB limit. */
export function sqlWithinLimit(sql: string, limits: Pick<WorkbenchLimits, 'maxSqlBytes'> = WORKBENCH_LIMITS): boolean {
  return Buffer.byteLength(sql, 'utf8') <= limits.maxSqlBytes;
}

export class ResultCollector {
  private readonly kept: Cell[][] = [];
  private bytes = 0;
  private oversized = 0;
  private cut: TruncatedBy | undefined;

  constructor(private readonly limits: Pick<WorkbenchLimits, 'maxRows' | 'maxResultBytes' | 'maxCellBytes'> = WORKBENCH_LIMITS) {}

  /** Offers one row; `false` means stop reading — the result is cut. */
  add(raw: readonly unknown[]): boolean {
    if (this.cut) return false;
    if (this.kept.length >= this.limits.maxRows) {
      this.cut = 'rows';
      return false;
    }
    const row: Cell[] = [];
    let rowBytes = 0;
    for (const value of raw) {
      const cell = toCell(value);
      if (typeof cell === 'string') {
        const size = Buffer.byteLength(cell, 'utf8');
        if (size > this.limits.maxCellBytes) {
          this.oversized++;
          row.push({ oversized: true, bytes: size });
          continue;
        }
        rowBytes += size;
      }
      row.push(cell);
    }
    if (this.bytes + rowBytes > this.limits.maxResultBytes) {
      this.cut = 'bytes';
      return false;
    }
    this.bytes += rowBytes;
    this.kept.push(row);
    return true;
  }

  /** Whether the collector already said stop. */
  get stopped(): boolean {
    return this.cut !== undefined;
  }

  result(): CollectedRows {
    return { rows: this.kept, oversizedCells: this.oversized, ...(this.cut ? { truncatedBy: this.cut } : {}) };
  }
}

/**
 * A driver value as text. Binary goes as `\x` hex — the form Postgres prints —
 * so a cell never carries bytes the browser cannot show; numbers and dates are
 * already text by the drivers' configuration.
 */
export function toCell(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (Buffer.isBuffer(value)) return `\\x${value.toString('hex')}`;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}
