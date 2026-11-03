'use server';

import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { resolveOwnerBearer } from './owner-bearer.js';
import { reauthenticate } from './reauth.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// bancos-gerenciados (CAP-bgr-visao-servidor, IF-bgr-06, AC-bgr-14 to
// AC-bgr-16) — the Server Actions of Dados › Visão do servidor. Every one needs
// an active panel session; the unlock checks the 2FA code (or the password at
// aioson.com) before asking the core for the 10-minute grant, the same gate as
// the write seal (RULE-bgr-04). A refusal comes back as a token the panel
// turns into copy beside the field: `locked`, `name_invalid:<problem>`,
// `name_taken`, `app_database:<slug>`, `app_user:<slug>`, `app_user_access:<slug>`,
// `typed_name`, `not_found`.

async function requireOwner(): Promise<void> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');
  const active = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');
}

export type ServerEngineView = 'mysql' | 'mariadb' | 'postgresql';

export interface ServerStatusView {
  key: string;
  engine: ServerEngineView;
  version: string | null;
  counts: { databases: number; users: number };
  unlockedUntil: string | null;
}

export interface ServerDatabaseRow {
  name: string;
  appSlug: string | null;
  sizeBytes: number | null;
  tables: number | null;
  createdHere: boolean;
}

export type UserAccessView = 'read' | 'full';

export interface ServerUserRow {
  name: string;
  hosts: string[];
  access: UserAccessView | 'other' | null;
  database: string | null;
  appSlug: string | null;
}

/** A refusal of the core: the tRPC code and the token of `server-view.ts`. */
export type ServerViewRefusal = { ok: false; code: string; token: string };
export type ServerViewAnswer<T> = ({ ok: true } & T) | ServerViewRefusal;

function refusal(result: { ok: false; errorMessage: string; code?: string }): ServerViewRefusal {
  return { ok: false, code: result.code ?? 'INTERNAL_SERVER_ERROR', token: result.code ? result.errorMessage : 'failed' };
}

export interface ServerViewStatus {
  servers: ServerStatusView[];
  /** RULE-bgr-01: the system's databases and users the view never shows (the footer names them). */
  hidden: { databases: string[]; users: string[] };
}

export async function getServerViewStatusAction(): Promise<ServerViewAnswer<ServerViewStatus>> {
  await requireOwner();
  const result = await queryCall<ServerViewStatus>('serverView.status', undefined);
  return result.ok ? { ok: true, ...result.data } : refusal(result);
}

export type ServerUnlockState =
  | { ok: true; until: string }
  | { ok: false; reason: 'invalid' | 'aioson_com_unavailable' | 'failed'; message?: string }
  | { ok: false; reason: 'limited'; until: string };

/** "Confirmar e abrir" (AC-bgr-14): the reauthentication first, the grant only after. */
export async function unlockServerViewAction(input: { serverKey: string; secret: string }): Promise<ServerUnlockState> {
  await requireOwner();
  const owner = await resolveOwnerBearer();
  if (!owner.ok) redirect('/login');
  const reauth = await reauthenticate({ ownerUserId: owner.ownerUserId, bearer: owner.bearer, secret: input.secret });
  if (!reauth.ok) return reauth.reason === 'limited' ? { ok: false, reason: 'limited', until: reauth.until } : { ok: false, reason: reauth.reason };
  const granted = await mutationCall<{ until: string }>('serverView.unlock', { serverKey: input.serverKey });
  return granted.ok ? { ok: true, until: granted.data.until } : { ok: false, reason: 'failed', message: granted.errorMessage };
}

export async function listServerDatabasesAction(serverKey: string): Promise<ServerViewAnswer<{ databases: ServerDatabaseRow[] }>> {
  await requireOwner();
  const result = await queryCall<ServerDatabaseRow[]>('serverView.databases.list', { serverKey });
  return result.ok ? { ok: true, databases: result.data } : refusal(result);
}

export async function createServerDatabaseAction(input: { serverKey: string; name: string }): Promise<ServerViewAnswer<{ database: ServerDatabaseRow }>> {
  await requireOwner();
  const result = await mutationCall<ServerDatabaseRow>('serverView.databases.create', input);
  return result.ok ? { ok: true, database: result.data } : refusal(result);
}

export type DropDatabaseAnswer =
  | { ok: true; dumpFile: string }
  | { ok: false; reason: 'dump_failed'; cause: string; message: string }
  | ServerViewRefusal;

/** "Gerar dump e apagar" (AC-bgr-15): the core dumps first; a failed dump drops nothing. */
export async function dropServerDatabaseAction(input: { serverKey: string; name: string; typedName: string }): Promise<DropDatabaseAnswer> {
  await requireOwner();
  const result = await mutationCall<{ ok: true; dumpFile: string } | { ok: false; reason: 'dump_failed'; cause: string; message: string }>('serverView.databases.drop', input);
  return result.ok ? result.data : refusal(result);
}

export async function listServerUsersAction(serverKey: string): Promise<ServerViewAnswer<{ users: ServerUserRow[] }>> {
  await requireOwner();
  const result = await queryCall<ServerUserRow[]>('serverView.users.list', { serverKey });
  return result.ok ? { ok: true, users: result.data } : refusal(result);
}

/** "Criar usuário" (AC-bgr-16): the generated password comes back once, here. */
export async function createServerUserAction(input: {
  serverKey: string;
  name: string;
  database: string;
  access: UserAccessView;
}): Promise<ServerViewAnswer<{ user: ServerUserRow; password: string }>> {
  await requireOwner();
  const result = await mutationCall<{ user: ServerUserRow; password: string }>('serverView.users.create', input);
  return result.ok ? { ok: true, ...result.data } : refusal(result);
}

export async function changeServerUserPasswordAction(input: { serverKey: string; name: string }): Promise<ServerViewAnswer<{ password: string }>> {
  await requireOwner();
  const result = await mutationCall<{ password: string }>('serverView.users.changePassword', input);
  return result.ok ? { ok: true, password: result.data.password } : refusal(result);
}

export async function changeServerUserAccessAction(input: {
  serverKey: string;
  name: string;
  database: string;
  access: UserAccessView;
}): Promise<ServerViewAnswer<{ user: ServerUserRow }>> {
  await requireOwner();
  const result = await mutationCall<ServerUserRow>('serverView.users.changeAccess', input);
  return result.ok ? { ok: true, user: result.data } : refusal(result);
}

export async function dropServerUserAction(input: { serverKey: string; name: string }): Promise<ServerViewAnswer<Record<never, never>>> {
  await requireOwner();
  const result = await mutationCall<{ ok: true }>('serverView.users.drop', input);
  return result.ok ? { ok: true } : refusal(result);
}
