'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { expectedDeleteConfirmation } from './database-confirmation.js';
import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// Refoundation Phase 4 (AC-refound-06) — banco gerenciado no detalhe do app.
// A credencial volta UMA única vez, na criação; depois disso o painel só
// mostra os metadados. Toda action exige sessão de owner antes de tocar a API
// interna, que segue atrás do shared-secret.

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export type DatabaseEngine = 'postgres' | 'mysql' | 'mariadb';

export interface AppDatabaseSummary {
  id: string;
  engine: DatabaseEngine;
  databaseName: string;
  username: string;
  internalHostname: string;
  publicPort: number | null;
  createdAt: string;
}

export interface ListDatabasesState {
  ok: boolean;
  databases?: AppDatabaseSummary[];
  errorMessage?: string;
}

export async function listDatabasesForAppAction(appSlug: string): Promise<ListDatabasesState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await queryCall<
    Array<{
      id: string;
      engine: DatabaseEngine;
      databaseName: string;
      username: string;
      internalHostname: string;
      publicPort: number | null;
      createdAt: string;
    }>
  >('databases.listByApp', { appSlug });

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  return {
    ok: true,
    databases: result.data.map((row) => ({
      id: row.id,
      engine: row.engine,
      databaseName: row.databaseName,
      username: row.username,
      internalHostname: row.internalHostname,
      publicPort: row.publicPort,
      createdAt: row.createdAt,
    })),
  };
}

export interface CreateDatabaseState {
  ok: boolean;
  errorMessage?: string;
  /** Exibidos uma única vez logo após a criação. */
  credentials?: {
    databaseName: string;
    username: string;
    password: string;
    connectionString: string;
    envVarName: string;
  };
}

export async function createDatabaseForAppAction(input: {
  appSlug: string;
  engine: DatabaseEngine;
  databaseName: string;
  username: string;
}): Promise<CreateDatabaseState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<{
    database: { databaseName: string; username: string };
    password: string;
    connectionString: string;
    envVarName: string;
  }>('databases.createForApp', input);

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  revalidatePath(`/apps/${input.appSlug}`);
  return {
    ok: true,
    credentials: {
      databaseName: result.data.database.databaseName,
      username: result.data.database.username,
      password: result.data.password,
      connectionString: result.data.connectionString,
      envVarName: result.data.envVarName,
    },
  };
}

export interface RemoveDatabaseState {
  ok: boolean;
  errorMessage?: string;
}

/**
 * Remoção destrutiva: o core exige a confirmação digitada; o painel a
 * recusa localmente antes de chamar (defense in depth, mesmo padrão do
 * UninstallConfirm).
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
      errorMessage: `confirmation mismatch — type "${expected}" exactly`,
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

export interface InjectEnvState {
  ok: boolean;
  errorMessage?: string;
  restarted?: string;
}

/**
 * Injeta a connection string no `.env` do app pela mesma boundary do editor
 * de envs, preservando as demais chaves.
 */
export async function injectDatabaseEnvAction(input: {
  appSlug: string;
  envVarName: string;
  connectionString: string;
  restart: boolean;
}): Promise<InjectEnvState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const current = await queryCall<{ fields: Array<{ key: string; value: string }> }>(
    'apps.env.get',
    { slug: input.appSlug },
  );
  const values: Record<string, string> = {};
  if (current.ok) {
    for (const field of current.data.fields) values[field.key] = field.value;
  }
  values[input.envVarName] = input.connectionString;

  const result = await mutationCall<{ restarted: string }>('apps.env.set', {
    slug: input.appSlug,
    actorUserId: actor,
    values,
    restart: input.restart,
  });

  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }

  revalidatePath(`/apps/${input.appSlug}`);
  revalidatePath(`/apps/${input.appSlug}/env`);
  return { ok: true, restarted: result.data.restarted };
}
