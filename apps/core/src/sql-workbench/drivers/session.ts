import type { WorkbenchTarget } from '../connection-resolver.js';
import type { Cell, ResultCollector, TruncatedBy } from '../result-limits.js';

// bancos-gerenciados (CAP-bgr-bancada-sql) — the contract between the query
// runner and the two engine drivers. One session is one connection, opened for
// one command and closed after it (the plan's executor: "cada execução abre a
// sua conexão, roda e fecha").

export type ColumnType = 'number' | 'text' | 'date' | 'binary' | 'json' | 'bool' | 'other';

export interface ColumnMeta {
  name: string;
  type: ColumnType;
}

export interface ReadOutcome {
  columns: ColumnMeta[];
  rows: Cell[][];
  truncatedBy?: TruncatedBy;
  oversizedCells: number;
  /** The single table every column came from, and its single-column primary key if it has one. */
  source?: { schema?: string; table: string; primaryKey: string | null };
}

export interface DriverSession {
  /** The server's id of this connection (MySQL thread id, Postgres pid), for the cancel. */
  readonly backendId: number | null;
  /** Runs the user's statement inside a read-only transaction that is rolled back. */
  read(sql: string, collector: ResultCollector): Promise<ReadOutcome>;
  /** The workbench's own catalog query, parameterized, inside a read-only transaction. */
  meta<T extends Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /**
   * Phase 2 (AC-bgr-09): the user's write statement in a transaction of its
   * own, committed when it ends; rolled back if it fails or is cancelled.
   */
  write(sql: string): Promise<{ affected: number }>;
  /**
   * Phase 2 (AC-bgr-10): a read-write transaction for the workbench's own,
   * parameterized statements. Committed when `fn` answers `commit: true`,
   * rolled back otherwise or when it throws.
   */
  transaction<T>(fn: (tx: TransactionRunner) => Promise<{ commit: boolean; result: T }>): Promise<T>;
  close(): Promise<void>;
}

export interface TransactionRunner {
  /** Rows as the server's text, like the grid shows them. */
  rows(sql: string, params: unknown[]): Promise<Cell[][]>;
  /** A statement; answers the rows it changed. */
  exec(sql: string, params: unknown[]): Promise<number>;
}

export interface SqlDriver {
  open(target: WorkbenchTarget): Promise<DriverSession>;
  /** Interrupts the statement running on `backendId`, from a second connection of the same user. */
  cancel(target: WorkbenchTarget, backendId: number): Promise<void>;
}

/** The database's server did not answer (BR-bgr-19, AC-bgr-05). Never carries a credential. */
export class WorkbenchUnreachableError extends Error {
  constructor(
    readonly host: string,
    readonly port: number,
    readonly cause_: string,
  ) {
    super(`the database server at ${host}:${port} did not answer (${cause_})`);
    this.name = 'WorkbenchUnreachableError';
  }
}

/** The server interrupted the statement: our cancel, our 30 s clock, or its own statement timeout. */
export class StatementCancelledError extends Error {
  constructor() {
    super('the statement was interrupted');
    this.name = 'StatementCancelledError';
  }
}
