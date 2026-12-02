import type { AuditLogger } from '../audit/index.js';
import { applyCellEdits, type ApplyEditsResult, type CellEdit } from './cell-edits.js';
import { CredentialUnavailableError, dialectOf, type ConnectionResolver, type WorkbenchTarget } from './connection-resolver.js';
import type { CatalogDatabase, DatabaseCatalog } from './database-catalog.js';
import { StatementCancelledError, WorkbenchUnreachableError, type ColumnMeta, type DriverSession, type SqlDriver } from './drivers/session.js';
import { ResultCollector, sqlWithinLimit, WORKBENCH_LIMITS, type Cell, type TruncatedBy } from './result-limits.js';
import { describeTable, listTables, type TableDetail, type TableSummary } from './schema-inspector.js';
import { classifyStatement, type Classification, type StatementClass } from './statement-classifier.js';
import type { SystemObjects } from './system-objects.js';
import type { WriteGrants } from './write-grants.js';
import { measureEffect, type ConfirmTokens, type WriteEffect } from './write-preview.js';

export { sessionKeyOf } from './write-grants.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, CAP-bgr-modo-protegido, RULE-bgr-03,
// RULE-bgr-04, RULE-bgr-06, RULE-bgr-07, RULE-bgr-21, RULE-bgr-22, RULE-bgr-26,
// AC-bgr-02, AC-bgr-03, AC-bgr-07 to AC-bgr-12, AC-bgr-43, AC-bgr-46) — one
// workbench command, from the text to the grid.
//
// The order is the protection: the statement is classified against the
// database's dialect before anything else, and a refusal comes back without a
// credential being resolved, a connection being opened or a byte being sent.
// A read runs inside a read-only transaction that is rolled back. A write
// (Phase 2) needs three things, checked here in the core: the seal open for
// this session on this database, a confirmation token for this exact SQL, and
// then it runs in a transaction of its own, committed when it ends. Each tab
// runs one command at a time; only the tab's own session can cancel it; the
// 30-second clock cancels on the server and the transaction goes with it.

export type ExecuteResult =
  | {
      kind: 'rows';
      columns: ColumnMeta[];
      rows: Cell[][];
      truncatedBy?: TruncatedBy;
      oversizedCells: number;
      ms: number;
      source?: { schema?: string; table: string; primaryKey: string | null };
    }
  | { kind: 'refused'; class: StatementClass; word: string; hint?: 'unlock' | 'server_view'; systemReference?: string }
  | { kind: 'confirm'; statement: string; table: string | null; effect: WriteEffect; confirmToken: string }
  | { kind: 'write'; statement: string; table: string | null; affected: number; audited: true; ms: number }
  | { kind: 'timeout'; ms: number }
  | { kind: 'cancelled'; ms: number }
  | { kind: 'error'; message: string; ms: number }
  | { kind: 'unreachable'; host: string; port: number; at: string }
  | { kind: 'unavailable'; reason: CredentialUnavailableError['reason'] };

export type InspectResult =
  | { kind: 'tables'; tables: TableSummary[] }
  | { kind: 'table'; table: TableDetail | null }
  | { kind: 'unreachable'; host: string; port: number; at: string }
  | { kind: 'unavailable'; reason: CredentialUnavailableError['reason'] }
  | { kind: 'error'; message: string };

/** A request the router turns into an error code (see `sql-workbench.ts`). */
export class WorkbenchRequestError extends Error {
  constructor(
    readonly code: 'sql_too_large' | 'tab_busy' | 'not_found' | 'write_locked' | 'token_invalid' | 'typed_name_mismatch',
    message: string,
  ) {
    super(message);
    this.name = 'WorkbenchRequestError';
  }
}

export interface QueryRunnerDeps {
  catalog: Pick<DatabaseCatalog, 'find'>;
  resolver: Pick<ConnectionResolver, 'resolve'>;
  drivers: { mysql: SqlDriver; postgresql: SqlDriver };
  system: SystemObjects;
  audit: AuditLogger;
  grants: Pick<WriteGrants, 'active' | 'grant' | 'revoke'>;
  tokens: Pick<ConfirmTokens, 'issue' | 'verify'>;
  limits?: typeof WORKBENCH_LIMITS;
  now?: () => number;
}

interface RunningCommand {
  target: WorkbenchTarget | null;
  backendId: number | null;
  stoppedBy: 'user' | 'timeout' | null;
}

interface Who {
  sessionKey: string;
  actorUserId: string;
}

export class QueryRunner {
  private readonly running = new Map<string, RunningCommand>();
  private readonly limits: typeof WORKBENCH_LIMITS;
  private readonly now: () => number;

  constructor(private readonly deps: QueryRunnerDeps) {
    this.limits = deps.limits ?? WORKBENCH_LIMITS;
    this.now = deps.now ?? Date.now;
  }

  async execute(input: { databaseKey: string; tabId: string; sql: string; confirmToken?: string } & Who): Promise<ExecuteResult> {
    if (!sqlWithinLimit(input.sql, this.limits)) throw new WorkbenchRequestError('sql_too_large', 'the command is larger than 1 MB');
    const tab = tabKey(input.sessionKey, input.tabId);
    if (this.running.has(tab)) throw new WorkbenchRequestError('tab_busy', 'this tab is already running a command');

    const entry = await this.requireEntry(input.databaseKey);
    const classification = classifyStatement(input.sql, dialectOf(entry.engine), this.deps.system);
    if (classification.class === 'read') return this.track(tab, entry, (session) => this.read(session, input.sql));
    if (classification.class !== 'write' && classification.class !== 'ddl') return refusal(classification);

    if (!(await this.deps.grants.active(input.sessionKey, { kind: 'database', key: entry.key }))) return refusal(classification);
    const subject = { sessionKey: input.sessionKey, databaseKey: entry.key, sql: input.sql };
    if (!input.confirmToken) return this.preview(entry, classification, subject);
    if (!this.deps.tokens.verify(input.confirmToken, subject)) {
      throw new WorkbenchRequestError('token_invalid', 'the confirmation expired or belongs to another command; preview it again');
    }
    return this.track(tab, entry, (session) => this.write(session, classification, input), (result) => this.auditWrite(entry, classification, result, input.actorUserId));
  }

  /** IF-bgr-03 "preview": what a write does, and the token that lets it run. */
  async previewWrite(input: { databaseKey: string; sql: string } & Who): Promise<ExecuteResult> {
    const entry = await this.requireEntry(input.databaseKey);
    const classification = classifyStatement(input.sql, dialectOf(entry.engine), this.deps.system);
    if (classification.class !== 'write' && classification.class !== 'ddl') return refusal(classification);
    if (!(await this.deps.grants.active(input.sessionKey, { kind: 'database', key: entry.key }))) {
      throw new WorkbenchRequestError('write_locked', 'the database is protected for this session');
    }
    return this.preview(entry, classification, { sessionKey: input.sessionKey, databaseKey: entry.key, sql: input.sql });
  }

  /** "Cancelar": only the tab's own session can stop it (AC-bgr-02). */
  async cancel(input: { tabId: string; sessionKey: string }): Promise<{ cancelled: boolean }> {
    const command = this.running.get(tabKey(input.sessionKey, input.tabId));
    if (!command) return { cancelled: false };
    await this.stop(command, 'user');
    return { cancelled: true };
  }

  /** "Liberar escrita" (AC-bgr-08): after the panel reauthenticated the person, for this session only. */
  async unlock(input: { databaseKey: string; typedName: string } & Who): Promise<{ until: Date }> {
    const entry = await this.requireEntry(input.databaseKey);
    if (input.typedName.trim() !== entry.name) {
      throw new WorkbenchRequestError('typed_name_mismatch', 'the typed name is not the name of the database');
    }
    const granted = await this.deps.grants.grant(input.sessionKey, { kind: 'database', key: entry.key }, input.actorUserId);
    this.audit(entry, 'db_write_unlock', input.actorUserId, 'success', { until: granted.until.toISOString(), ...(entry.origin === 'app_container' ? { source: 'panel' } : {}) });
    return granted;
  }

  /** "Voltar ao protegido". */
  async lock(input: { databaseKey: string; sessionKey: string }): Promise<void> {
    const entry = await this.requireEntry(input.databaseKey);
    await this.deps.grants.revoke(input.sessionKey, { kind: 'database', key: entry.key });
  }

  async writeStatus(input: { databaseKey: string; sessionKey: string }): Promise<{ state: 'protected' } | { state: 'unlocked'; until: Date }> {
    const entry = await this.requireEntry(input.databaseKey);
    const active = await this.deps.grants.active(input.sessionKey, { kind: 'database', key: entry.key });
    return active ? { state: 'unlocked', until: active.until } : { state: 'protected' };
  }

  /** "Aplicar alterações" of the grid (AC-bgr-10). */
  async applyEdits(input: { databaseKey: string; table: { schema?: string; name: string }; primaryKey: string; edits: CellEdit[] } & Who): Promise<ApplyEditsResult> {
    const entry = await this.requireEntry(input.databaseKey);
    if (!(await this.deps.grants.active(input.sessionKey, { kind: 'database', key: entry.key }))) {
      throw new WorkbenchRequestError('write_locked', 'the database is protected for this session');
    }
    const result = await this.withSession(entry, (session) =>
      applyCellEdits(session, dialectOf(entry.engine), { table: input.table, primaryKey: input.primaryKey, edits: input.edits }),
    );
    if (result.kind === 'applied') {
      const columns = [...new Set(input.edits.map((edit) => edit.column))];
      this.audit(entry, 'db_workbench_cells_apply', input.actorUserId, 'success', { table: input.table.name, columns, cells: result.applied, rows: result.rows });
    }
    return result;
  }

  /** The tree: the tables of a database, or one table's columns, keys and indexes (AC-bgr-43). */
  async inspect(input: { databaseKey: string; table?: { schema?: string; name: string } }): Promise<InspectResult> {
    const entry = await this.requireEntry(input.databaseKey);
    try {
      return await this.withSession(entry, async (session): Promise<InspectResult> => {
        const dialect = dialectOf(entry.engine);
        if (input.table) return { kind: 'table', table: await describeTable(session, dialect, input.table) };
        return { kind: 'tables', tables: await listTables(session, dialect) };
      });
    } catch (err) {
      if (err instanceof WorkbenchUnreachableError) return unreachable(err, this.now());
      if (err instanceof CredentialUnavailableError) return { kind: 'unavailable', reason: err.reason };
      return { kind: 'error', message: err instanceof Error ? err.message : String(err) };
    }
  }

  /** "Exportar CSV" (AC-bgr-04): the export itself happens in the browser; the trail records it. */
  async recordExport(input: { databaseKey: string; table: string | null; rows: number; actorUserId: string }): Promise<void> {
    const entry = await this.requireEntry(input.databaseKey);
    this.audit(entry, 'db_export', input.actorUserId, 'success', { format: 'csv', table: input.table, rows: input.rows });
  }

  // ─── internals ────────────────────────────────────────────────────────────

  private async read(session: DriverSession, sql: string): Promise<ExecuteResult> {
    const outcome = await session.read(sql, new ResultCollector(this.limits));
    return { kind: 'rows', ...outcome, ms: 0 };
  }

  private async write(session: DriverSession, classification: Classification, input: { sql: string }): Promise<ExecuteResult> {
    const { affected } = await session.write(input.sql);
    return { kind: 'write', statement: classification.word, table: classification.table?.name ?? null, affected, audited: true, ms: 0 };
  }

  private async preview(entry: CatalogDatabase, classification: Classification, subject: { sessionKey: string; databaseKey: string; sql: string }): Promise<ExecuteResult> {
    try {
      const effect = await this.withSession(entry, (session) => measureEffect(session, dialectOf(entry.engine), classification));
      return { kind: 'confirm', statement: classification.word, table: classification.table?.name ?? null, effect, confirmToken: this.deps.tokens.issue(subject) };
    } catch (err) {
      return this.failure(err, { target: null, backendId: null, stoppedBy: null }, this.now());
    }
  }

  /**
   * Runs one command in a tab: registers it so it can be cancelled, arms the
   * 30-second clock, and turns every way it can end into a result. A write the
   * server committed stays a write even if a stop arrived after it.
   */
  private async track(
    tab: string,
    entry: CatalogDatabase,
    run: (session: DriverSession) => Promise<ExecuteResult>,
    after?: (result: ExecuteResult) => void,
  ): Promise<ExecuteResult> {
    const command: RunningCommand = { target: null, backendId: null, stoppedBy: null };
    this.running.set(tab, command);
    const started = this.now();
    let session: DriverSession | null = null;
    let clock: NodeJS.Timeout | null = null;
    let result: ExecuteResult;
    try {
      const target = await this.deps.resolver.resolve(entry);
      command.target = target;
      session = await this.openSession(entry, target);
      command.backendId = session.backendId;
      if (command.stoppedBy) {
        result = { kind: 'cancelled', ms: this.now() - started };
      } else {
        clock = setTimeout(() => void this.stop(command, 'timeout'), this.limits.timeoutMs);
        result = this.settle(await run(session), command, started);
      }
    } catch (err) {
      result = this.failure(err, command, started);
    } finally {
      if (clock) clearTimeout(clock);
      this.running.delete(tab);
      await session?.close().catch(() => undefined);
    }
    after?.(result);
    return result;
  }

  /** A read the server let finish after a stop (MariaDB's SLEEP returns 1 when killed) is still stopped. */
  private settle(answer: ExecuteResult, command: RunningCommand, started: number): ExecuteResult {
    const ms = this.now() - started;
    if (answer.kind === 'write') return { ...answer, ms };
    if (command.stoppedBy === 'timeout') return { kind: 'timeout', ms };
    if (command.stoppedBy === 'user') return { kind: 'cancelled', ms };
    return answer.kind === 'rows' ? { ...answer, ms } : answer;
  }

  private async withSession<T>(entry: CatalogDatabase, fn: (session: DriverSession) => Promise<T>): Promise<T> {
    const target = await this.deps.resolver.resolve(entry);
    const session = await this.openSession(entry, target);
    try {
      return await fn(session);
    } finally {
      await session.close().catch(() => undefined);
    }
  }

  private async openSession(entry: CatalogDatabase, target: WorkbenchTarget): Promise<DriverSession> {
    try {
      return await this.driverFor(target).open(target);
    } catch (error) {
      if (entry.ref.kind === 'app_container' && error instanceof WorkbenchUnreachableError) {
        throw new CredentialUnavailableError('database_unreachable', 'The app database cannot be reached');
      }
      throw error;
    }
  }

  private async requireEntry(key: string): Promise<CatalogDatabase> {
    const entry = await this.deps.catalog.find(key);
    if (!entry) throw new WorkbenchRequestError('not_found', `the Play knows no database '${key}'`);
    return entry;
  }

  private driverFor(target: WorkbenchTarget): SqlDriver {
    return target.engine === 'postgresql' ? this.deps.drivers.postgresql : this.deps.drivers.mysql;
  }

  private async stop(command: RunningCommand, by: 'user' | 'timeout'): Promise<void> {
    if (command.stoppedBy) return;
    command.stoppedBy = by;
    if (command.target && command.backendId !== null) {
      await this.driverFor(command.target).cancel(command.target, command.backendId).catch(() => undefined);
    }
  }

  private failure(err: unknown, command: RunningCommand, started: number): ExecuteResult {
    const ms = this.now() - started;
    if (err instanceof WorkbenchUnreachableError) return unreachable(err, this.now());
    if (err instanceof CredentialUnavailableError) return { kind: 'unavailable', reason: err.reason };
    if (command.stoppedBy === 'timeout') return { kind: 'timeout', ms };
    if (command.stoppedBy === 'user') return { kind: 'cancelled', ms };
    // The server's own statement timeout (Postgres) is the same 30 s limit.
    if (err instanceof StatementCancelledError) return { kind: 'timeout', ms };
    return { kind: 'error', message: err instanceof Error ? err.message : String(err), ms };
  }

  private auditWrite(entry: CatalogDatabase, classification: Classification, result: ExecuteResult, actorUserId: string): void {
    const action = classification.class === 'ddl' ? 'db_workbench_ddl' : 'db_workbench_write';
    const base = { statement: classification.word, table: classification.table?.name ?? null };
    if (result.kind === 'write') this.audit(entry, action, actorUserId, 'success', { ...base, affected: result.affected });
    else this.audit(entry, action, actorUserId, 'fail', { ...base, errorClass: result.kind });
  }

  /** RULE-bgr-07: who, when, the database and the kind of action — never SQL, values or the server's message. */
  private audit(
    entry: CatalogDatabase,
    action: 'db_write_unlock' | 'db_workbench_write' | 'db_workbench_ddl' | 'db_workbench_cells_apply' | 'db_export',
    actorUserId: string,
    result: 'success' | 'fail',
    metadata: Record<string, unknown>,
  ): void {
    this.deps.audit.log({
      appId: entry.appId,
      appSlug: entry.appSlug ?? '__workbench__',
      action,
      actorUserId,
      result,
      metadata: { database: entry.name, origin: entry.origin, ...metadata },
    });
  }
}

function refusal(classification: Classification): ExecuteResult {
  return {
    kind: 'refused',
    class: classification.class,
    word: classification.word,
    ...(classification.class === 'write' || classification.class === 'ddl' ? { hint: 'unlock' as const } : {}),
    ...(['database', 'user', 'privilege'].includes(classification.class) ? { hint: 'server_view' as const } : {}),
    ...(classification.systemReference ? { systemReference: classification.systemReference } : {}),
  };
}

function tabKey(sessionKey: string, tabId: string): string {
  return `${sessionKey}\u0000${tabId}`;
}

function unreachable(err: WorkbenchUnreachableError, now: number): { kind: 'unreachable'; host: string; port: number; at: string } {
  return { kind: 'unreachable', host: err.host, port: err.port, at: new Date(now).toISOString() };
}
