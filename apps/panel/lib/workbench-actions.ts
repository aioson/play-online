'use server';

import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { resolveOwnerBearer } from './owner-bearer.js';
import { reauthenticate, reauthMode } from './reauth.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// bancos-gerenciados (CAP-bgr-bancada-sql, RULE-bgr-05, AC-bgr-37) — the
// Server Actions of Dados › Bancada. Each one needs an active panel session
// (owner or co-administrator) before it touches the internal API; without one
// the owner goes to the login and nothing runs. The tab a command runs in
// belongs to that session: the internal client sends it as `x-actor-user`,
// never anything the browser chose.

async function requireOwner(): Promise<string> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');
  const active = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');
  return active.ownerUserId;
}

export type WorkbenchEngine = 'mysql' | 'mariadb' | 'postgresql';
export type DatabaseOrigin = 'play_server' | 'managed_server' | 'container' | 'external' | 'app_container';

/** IF-bgr-01 — a database in the tree. Never a credential, a URL or an internal id. */
export interface CatalogDatabaseView {
  key: string;
  name: string;
  origin: DatabaseOrigin;
  engine: WorkbenchEngine;
  appSlug: string | null;
  appLabel?: string;
  credential?: { workbenchUser: string; legacyMysql: boolean; administrator: boolean };
  state?: 'running' | 'stopped' | 'unreachable';
  version?: string | null;
  sizeBytes?: number | null;
  host?: string;
  write: { state: 'protected' | 'unlocked'; until?: string };
}

export interface CatalogOriginView {
  kind: DatabaseOrigin;
  engine?: WorkbenchEngine;
  version?: string;
  host?: string;
  port?: number;
  databases: CatalogDatabaseView[];
}

export interface WorkbenchCatalogView {
  origins: CatalogOriginView[];
  hiddenSystem: string[];
  platformReason?: 'platform_protected';
}

export interface TableSummaryView {
  schema?: string;
  name: string;
  kind: 'table' | 'view';
  rowsEstimate: number | null;
}

export interface TableDetailView {
  schema?: string;
  name: string;
  columns: Array<{ name: string; type: string; nullable: boolean; default: string | null }>;
  primaryKey: string[];
  foreignKeys: Array<{ name: string; columns: string[]; references: string }>;
  indexes: Array<{ name: string; columns: string[]; unique: boolean }>;
}

export type UnavailableReason = 'credential_missing' | 'credential_mismatch' | 'system_credential' | 'container_unpublished' | 'needs_install_rerun'
  | 'database_stopped' | 'database_unreachable' | 'access_failed';

export type InspectView =
  | { kind: 'tables'; tables: TableSummaryView[] }
  | { kind: 'table'; table: TableDetailView | null }
  | { kind: 'unreachable'; host: string; port: number; at: string }
  | { kind: 'unavailable'; reason: UnavailableReason }
  | { kind: 'error'; message: string };

export type CellView = string | null | { oversized: true; bytes: number };
export type ColumnTypeView = 'number' | 'text' | 'date' | 'binary' | 'json' | 'bool' | 'other';
export type RefusedClass =
  | 'write'
  | 'ddl'
  | 'database'
  | 'user'
  | 'privilege'
  | 'server'
  | 'file'
  | 'procedure'
  | 'extension'
  | 'transaction'
  | 'system'
  | 'multiple'
  | 'empty'
  | 'unknown';

/** IF-bgr-02 — what one command answered. */
export type ExecuteView =
  | {
      kind: 'rows';
      columns: Array<{ name: string; type: ColumnTypeView }>;
      rows: CellView[][];
      truncatedBy?: 'rows' | 'bytes';
      oversizedCells: number;
      ms: number;
      source?: { schema?: string; table: string; primaryKey: string | null };
    }
  | { kind: 'refused'; class: RefusedClass; word: string; hint?: 'unlock' | 'server_view'; systemReference?: string }
  | {
      kind: 'confirm';
      statement: string;
      table: string | null;
      effect: { kind: 'rows_affected'; count?: number } | { kind: 'rows_removed'; count?: number } | { kind: 'ddl' };
      confirmToken: string;
    }
  | { kind: 'write'; statement: string; table: string | null; affected: number; audited: true; ms: number }
  | { kind: 'timeout'; ms: number }
  | { kind: 'cancelled'; ms: number }
  | { kind: 'error'; message: string; ms: number }
  | { kind: 'unreachable'; host: string; port: number; at: string }
  | { kind: 'unavailable'; reason: UnavailableReason };

export type ActionResult<T> = { ok: true; data: T } | { ok: false; errorMessage: string };

function answer<T>(result: { ok: true; data: T } | { ok: false; errorMessage: string }): ActionResult<T> {
  return result.ok ? { ok: true, data: result.data } : { ok: false, errorMessage: result.errorMessage };
}

/** The tree (AC-bgr-01). */
export async function getWorkbenchCatalogAction(): Promise<ActionResult<WorkbenchCatalogView>> {
  await requireOwner();
  return answer(await queryCall<WorkbenchCatalogView>('sqlWorkbench.catalog', undefined));
}

/** A database's tables, or one table's columns, keys and indexes (AC-bgr-43). */
export async function inspectDatabaseAction(
  databaseKey: string,
  table?: { schema?: string; name: string },
): Promise<ActionResult<InspectView>> {
  await requireOwner();
  return answer(await queryCall<InspectView>('sqlWorkbench.inspect', { databaseKey, ...(table ? { table } : {}) }));
}

// One command and its "Cancelar" are not Server Actions: Next.js runs a
// client's actions one after another, and a cancel would wait for the command
// it stops. They are the route handlers `/api/workbench/execute` and
// `/api/workbench/cancel` (lib/workbench-route.ts), with the same session check.

/** "Exportar CSV" goes to the audit trail (AC-bgr-04, RULE-bgr-07). */
export async function recordExportAction(input: { databaseKey: string; table: string | null; rows: number }): Promise<ActionResult<{ ok: true }>> {
  await requireOwner();
  return answer(await mutationCall<{ ok: true }>('sqlWorkbench.recordExport', input));
}

// ─── Phase 2 — the write seal, the grid's edits and the saved queries ───────

export type ReauthModeView = 'totp' | 'password';

/** Which secret "Liberar escrita" asks for: the 2FA code when it is on, the password otherwise (RULE-bgr-04). */
export async function getReauthModeAction(): Promise<ReauthModeView> {
  return reauthMode({}, await requireOwner());
}

export type UnlockState =
  | { ok: true; until: string }
  | { ok: false; reason: 'typed_name' | 'invalid' | 'aioson_com_unavailable' | 'failed'; message?: string }
  | { ok: false; reason: 'limited'; until: string };

/**
 * "Liberar escrita" (AC-bgr-08, AC-bgr-36): the typed name is checked first,
 * so a wrong name spends no attempt and no recovery code; then the person of
 * this session reauthenticates; then the core opens the seal for this session
 * and this database only.
 */
export async function unlockWriteAction(input: { databaseKey: string; typedName: string; secret: string }): Promise<UnlockState> {
  await requireOwner();
  const catalog = await queryCall<WorkbenchCatalogView>('sqlWorkbench.catalog', undefined);
  if (!catalog.ok) return { ok: false, reason: 'failed', message: catalog.errorMessage };
  const database = catalog.data.origins.flatMap((origin) => origin.databases).find((item) => item.key === input.databaseKey);
  if (!database || input.typedName.trim() !== database.name) return { ok: false, reason: 'typed_name' };

  const owner = await resolveOwnerBearer();
  if (!owner.ok) redirect('/login');
  const reauth = await reauthenticate({ ownerUserId: owner.ownerUserId, bearer: owner.bearer, secret: input.secret });
  if (!reauth.ok) return reauth.reason === 'limited' ? { ok: false, reason: 'limited', until: reauth.until } : { ok: false, reason: reauth.reason };

  const granted = await mutationCall<{ until: string }>('sqlWorkbench.grantWrite', { databaseKey: input.databaseKey, typedName: input.typedName.trim() });
  return granted.ok ? { ok: true, until: granted.data.until } : { ok: false, reason: 'failed', message: granted.errorMessage };
}

/** "Voltar ao protegido". */
export async function lockWriteAction(databaseKey: string): Promise<ActionResult<{ state: 'protected' }>> {
  await requireOwner();
  return answer(await mutationCall<{ state: 'protected' }>('sqlWorkbench.revokeWrite', { databaseKey }));
}

export type ApplyEditsView = { kind: 'applied'; applied: number; rows: number } | { kind: 'conflicts'; conflicts: string[] };

/** "Aplicar alterações" of the grid (AC-bgr-10). */
export async function applyEditsAction(input: {
  databaseKey: string;
  table: { schema?: string; name: string };
  primaryKey: string;
  edits: Array<{ pk: string; column: string; original: string | null; value: string | null }>;
}): Promise<ActionResult<ApplyEditsView> & { code?: string }> {
  await requireOwner();
  const result = await mutationCall<ApplyEditsView>('sqlWorkbench.applyEdits', input);
  return result.ok ? { ok: true, data: result.data } : { ok: false, errorMessage: result.errorMessage, ...(result.code ? { code: result.code } : {}) };
}

export interface SavedQueryViewModel {
  id: string;
  name: string;
  databaseKey: string;
  sql: string;
  updatedAt: string;
}

export type SavedQueryChange = { ok: true; query: SavedQueryViewModel } | { ok: false; reason: 'name_taken' | 'invalid' | 'not_found' | 'failed'; message?: string };

function savedQueryChange(result: { ok: true; data: SavedQueryViewModel } | { ok: false; errorMessage: string; code?: string }): SavedQueryChange {
  if (result.ok) return { ok: true, query: result.data };
  const reason = result.code === 'CONFLICT' ? 'name_taken' : result.code === 'NOT_FOUND' ? 'not_found' : result.code === 'BAD_REQUEST' ? 'invalid' : 'failed';
  return { ok: false, reason, message: result.errorMessage };
}

/** The library (AC-bgr-13). */
export async function listSavedQueriesAction(): Promise<ActionResult<SavedQueryViewModel[]>> {
  await requireOwner();
  return answer(await queryCall<SavedQueryViewModel[]>('sqlWorkbench.savedQueries.list', undefined));
}

export async function createSavedQueryAction(input: { name: string; databaseKey: string; sql: string }): Promise<SavedQueryChange> {
  await requireOwner();
  return savedQueryChange(await mutationCall<SavedQueryViewModel>('sqlWorkbench.savedQueries.create', input));
}

/** "Atualizar <nome>": replaces the SQL and the database it keeps. */
export async function updateSavedQueryAction(input: { id: string; databaseKey: string; sql: string }): Promise<SavedQueryChange> {
  await requireOwner();
  return savedQueryChange(await mutationCall<SavedQueryViewModel>('sqlWorkbench.savedQueries.update', input));
}

export async function renameSavedQueryAction(input: { id: string; name: string }): Promise<SavedQueryChange> {
  await requireOwner();
  return savedQueryChange(await mutationCall<SavedQueryViewModel>('sqlWorkbench.savedQueries.rename', input));
}

export async function removeSavedQueryAction(id: string): Promise<ActionResult<{ ok: true }>> {
  await requireOwner();
  return answer(await mutationCall<{ ok: true }>('sqlWorkbench.savedQueries.remove', { id }));
}
