'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { expectedDeleteConfirmation } from './database-confirmation.js';
import type { JobViewModel } from './db-server-actions.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// banco-do-app (CAP-bda-settings, RULE-bda-09, AC-bda-17) — the card "Banco do
// app" on the app page. Every action needs an active panel session (owner or
// co-administrator) before it touches the internal API, which stays behind the
// shared secret; without one, the owner goes to the login and nothing runs.
//
// Refoundation Phase 4 (AC-refound-06) created databases in containers, with an
// engine to pick and a credential shown once to paste into the `.env`. That
// creation is gone (decision 4 of the owner): the Play creates the database on
// its own server and writes `DATABASE_URL` itself. Containers created before
// stay listed, usable and removable.

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

/** IF-bda-04 — what the card shows. Never a password, never a URL. */
export interface AppDatabaseStatusView {
  version?: string | null;
  /** bancos-gerenciados: `installed_server` — on a server the Play installed (PostgreSQL, or MySQL beside a PostgreSQL panel). */
  kind: 'play_server' | 'installed_server' | 'container' | 'external' | 'none';
  name?: string;
  engine?: string;
  hostLabel?: string;
  containerId?: string;
  /** The Repository channel created it with the Play's own credential: no user of its own. */
  channel?: 'repository';
  /** bancos-gerenciados (AC-bgr-06, RULE-bgr-02): the key in the workbench — only for a database the Play knows. */
  workbenchKey?: string;
  canCreate: boolean;
  canConnectExternal: boolean;
  playServer: {
    available: boolean;
    reason?: 'no_privilege' | 'legacy_postgres_role' | 'image' | 'helper_missing' | 'file_database';
    /** The engine of the database "Criar banco" would create. */
    engine?: 'mariadb' | 'mysql' | 'postgresql';
  };
  /** bancos-gerenciados (AC-bgr-28): `install_server` — "Criar banco" installs the server first. */
  plan?: 'play_server' | 'managed_server' | 'install_server' | 'external';
  serverKey?: 'postgresql' | 'mysql';
  /** `install_server`: the server's install already running — the card follows it after a reload (QA-BGR-F2). */
  serverJob?: JobViewModel;
  hasMigrations: boolean;
  /** bancos-gerenciados (AC-bgr-19): migrations already applied and the pending ones; absent when the database did not answer. */
  appliedCount?: number;
  pendingMigrations?: string[];
}

export type AppDatabaseStatusState = { ok: true; status: AppDatabaseStatusView } | { ok: false; errorMessage: string };

export async function getAppDatabaseStatusAction(appSlug: string): Promise<AppDatabaseStatusState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<AppDatabaseStatusView>('appDatabases.status', { slug: appSlug });
  return result.ok ? { ok: true, status: result.data } : { ok: false, errorMessage: result.errorMessage };
}

/** IF-bda-05 / IF-bda-06 — the outcome the card turns into text. */
export type AppDatabaseChangeState =
  | { ok: true; applied: number; restarted: boolean }
  /** AC-bgr-28: the server is being installed first; the card follows the job and creates again. */
  | { ok: false; reason: 'server_installing'; job: JobViewModel; message?: string }
  | { ok: false; reason: string; failedMigration?: string; message?: string };

async function change(procedure: string, input: Record<string, unknown>, appSlug: string): Promise<AppDatabaseChangeState> {
  const result = await mutationCall<AppDatabaseChangeState>(procedure, input);
  if (!result.ok) return { ok: false, reason: 'failed', message: result.errorMessage };
  revalidatePath(`/apps/${appSlug}`);
  revalidatePath(`/apps/${appSlug}/env`);
  return result.data;
}

/**
 * "Criar banco" (AC-bda-10): on the Play's server, migrations applied, app
 * restarted. bancos-gerenciados (AC-bgr-28): on the server of the app's
 * engine — and when that server is missing, the answer is the install's job.
 */
export async function createAppDatabaseAction(appSlug: string): Promise<AppDatabaseChangeState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  return change('appDatabases.create', { slug: appSlug, actorUserId: actor }, appSlug);
}

/** "Aplicar migrations" (AC-bda-11): the pending ones, against the app's database. */
export async function applyAppMigrationsAction(appSlug: string): Promise<AppDatabaseChangeState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  return change('appDatabases.applyMigrations', { slug: appSlug, actorUserId: actor }, appSlug);
}

/** The external connection on the card, only when the Play cannot serve the app (RULE-bda-08). */
export async function connectExternalDatabaseAction(appSlug: string, url: string): Promise<AppDatabaseChangeState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  return change('appDatabases.connectExternal', { slug: appSlug, actorUserId: actor, url }, appSlug);
}

/** bancos-gerenciados (RULE-bgr-02, AC-bgr-19): "Registrar para abrir na bancada" — the connection test, then the record. */
export async function registerExternalDatabaseAction(appSlug: string): Promise<AppDatabaseChangeState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  return change('appDatabases.registerExternal', { slug: appSlug, actorUserId: actor }, appSlug);
}

/** IF-bgr-07 — the dump the card then downloads through `/api/dumps/download?id=`. */
export type AppDumpState =
  | { ok: true; dumpId: string; file: string }
  | { ok: false; reason: 'dump_failed' | 'no_database' | 'failed'; cause?: 'disk_full' | 'server_unreachable' | 'client_version' | 'client_missing' | 'failed'; message?: string };

/** bancos-gerenciados (CAP-bgr-dump, AC-bgr-18): "Baixar dump" — audited as an export. */
export async function createAppDumpAction(appSlug: string): Promise<AppDumpState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  const result = await mutationCall<AppDumpState>('appDatabases.dump', { slug: appSlug, actorUserId: actor });
  return result.ok ? result.data : { ok: false, reason: 'failed', message: result.errorMessage };
}

export type AppConnectionTestState =
  | { ok: true; engine: 'mysql' | 'mariadb' | 'postgresql'; host: string; version: string | null }
  | {
      ok: false;
      reason: 'invalid_format' | 'unreachable' | 'auth_failed' | 'database_missing' | 'engine_mismatch' | 'forbidden_target' | 'rate_limited' | 'failed';
    };

/** "Testar conexão" on the card — the core tests from the server and answers a category. */
export async function testAppDatabaseConnectionAction(appSlug: string, url: string): Promise<AppConnectionTestState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');
  const result = await mutationCall<AppConnectionTestState>('appDatabases.testConnection', { slug: appSlug, url });
  return result.ok ? result.data : { ok: false, reason: 'failed' };
}

export interface RemoveDatabaseState {
  ok: boolean;
  errorMessage?: string;
}

/**
 * The removal of a container database created before this feature: the core
 * demands the typed confirmation; the panel refuses a mismatch before calling
 * (defense in depth, the same pattern as the uninstall).
 */
export async function removeDatabaseForAppAction(input: {
  appSlug: string;
  databaseServiceId: string;
  typedConfirmation: string;
}): Promise<RemoveDatabaseState> {
  const expected = expectedDeleteConfirmation(input.appSlug);
  if (input.typedConfirmation.trim() !== expected) {
    return {
      ok: false,
      errorMessage: `confirmation mismatch: type "${expected}" exactly`,
    };
  }

  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall('databases.destructiveAction', {
    databaseServiceId: input.databaseServiceId,
    action: 'delete',
    confirmation: expected,
  });

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  revalidatePath(`/apps/${input.appSlug}`);
  return { ok: true };
}
