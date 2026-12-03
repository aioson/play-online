'use server';

import { redirect } from 'next/navigation';
import { mutationCall, queryCall } from './internal-api.js';
import { resolveOwnerBearer } from './owner-bearer.js';
import { reauthenticate, reauthMode } from './reauth.js';

export interface RevealedCredential { user: string; database: string; password: string; administrator: boolean }
type Failure = { ok: false; reason: 'invalid' | 'aioson_com_unavailable' | 'failed' } | { ok: false; reason: 'limited'; until: string };
type Result<T> = { ok: true; data: T } | Failure;

async function authorized(databaseKey: string, secret: string, operation: 'reveal' | 'rotate'): Promise<Failure | null> {
  const owner = await resolveOwnerBearer();
  if (!owner.ok) redirect('/login');
  if (typeof databaseKey !== 'string' || !/^app:[a-z0-9][a-z0-9-]{0,63}$/.test(databaseKey)) return { ok: false, reason: 'failed' };
  if (typeof secret !== 'string' || secret.length > 256) return { ok: false, reason: 'invalid' };
  const result = await reauthenticate({ ownerUserId: owner.ownerUserId, bearer: owner.bearer, secret, sixDigitCode: true });
  if (result.ok) return null;
  await mutationCall('appContainerDatabases.recordDenied', { databaseKey, operation });
  return result.reason === 'limited' ? { ok: false, reason: 'limited', until: result.until } : { ok: false, reason: result.reason };
}

export async function revealAppCredentialAction(databaseKey: string, secret: string): Promise<Result<RevealedCredential>> {
  const denied = await authorized(databaseKey, secret, 'reveal');
  if (denied) return denied;
  const result = await mutationCall<RevealedCredential>('appContainerDatabases.revealAppCredential', { databaseKey });
  return result.ok ? { ok: true, data: result.data } : { ok: false, reason: 'failed' };
}

export async function rotateWorkbenchPasswordAction(databaseKey: string, secret: string): Promise<Result<null>> {
  const denied = await authorized(databaseKey, secret, 'rotate');
  if (denied) return denied;
  const result = await mutationCall('appContainerDatabases.rotateWorkbenchPassword', { databaseKey });
  return result.ok ? { ok: true, data: null } : { ok: false, reason: 'failed' };
}

export interface DatabaseCopy { id: string; createdAt: string; reason: string; file: string; bytes: number }
export interface RemovedCopyView { id: string; slug: string; label: string; createdAt: string; bytes: number; files: { name: string; bytes: number }[] }
type CopyResult = { ok: true; id: string } | { ok: false; reason: 'disk_low'; needed: number; available: number }
  | { ok: false; reason: 'operation_busy'; operation: string } | { ok: false; reason: 'memory_low' | 'database_unavailable' | 'failed' };
type CopyFailure = Extract<CopyResult, { ok: false }>;

type RestoreResult = { ok: true; operationId: string } | CopyFailure | Failure
  | { ok: false; reason: 'typed_name' | 'backup_not_found' | 'forbidden' };
export interface RestoreProgress {
  state: 'running' | 'succeeded' | 'failed';
  steps: { id: string; state: 'pending' | 'running' | 'done' | 'failed' | 'skipped' }[];
  result: {
    selected?: string;
    before?: string;
    outcome?: 'failed' | 'rolled_back' | 'rollback_failed' | 'start_failed' | 'rollback_start_failed' | 'stop_failed' | 'interrupted';
    code?: string;
    needed?: number;
    available?: number;
  } | null;
}

async function requireCopySession() {
  if (!(await resolveOwnerBearer()).ok) redirect('/login');
}

export async function listAppCopies(databaseKey: string) {
  await requireCopySession();
  const result = await queryCall<DatabaseCopy[]>('appContainerDatabases.listCopies', { databaseKey });
  return result.ok ? result.data : null;
}

export async function createAppCopy(databaseKey: string): Promise<CopyResult> {
  await requireCopySession();
  const result = await mutationCall<CopyResult>('appContainerDatabases.createCopy', { databaseKey });
  return result.ok ? result.data : { ok: false, reason: 'failed' };
}

export async function appRestoreAccess() {
  const session = await resolveOwnerBearer();
  if (!session.ok) redirect('/login');
  const access = await queryCall<{ isOwner: boolean }>('appContainerDatabases.restoreAccess', null);
  if (!access.ok) return null;
  return { isOwner: access.data.isOwner, mode: access.data.isOwner ? await reauthMode({}, session.ownerUserId) : 'password' as const };
}

export async function startAppRestore(databaseKey: string, id: string, input: { typedName: string; secret: string }): Promise<RestoreResult> {
  const session = await resolveOwnerBearer();
  if (!session.ok) redirect('/login');
  if (typeof databaseKey !== 'string' || !/^app:[a-z0-9][a-z0-9-]{0,63}$/.test(databaseKey)
    || typeof id !== 'string' || !/^\d{1,19}$/.test(id)) return { ok: false, reason: 'failed' };
  if (typeof input?.typedName !== 'string' || !input.typedName.trim() || input.typedName.length > 128) return { ok: false, reason: 'typed_name' };
  const access = await queryCall<{ isOwner: boolean }>('appContainerDatabases.restoreAccess', null);
  if (!access.ok) return { ok: false, reason: 'failed' };
  if (!access.data.isOwner) {
    await mutationCall('appContainerDatabases.recordRestoreDenied', { databaseKey });
    return { ok: false, reason: 'forbidden' };
  }
  if (typeof input.secret !== 'string' || !input.secret.trim() || input.secret.length > 256) return { ok: false, reason: 'invalid' };
  const reauth = await reauthenticate({ ownerUserId: session.ownerUserId, bearer: session.bearer, secret: input.secret, sixDigitCode: true });
  if (!reauth.ok) {
    await mutationCall('appContainerDatabases.recordRestoreDenied', { databaseKey });
    return reauth.reason === 'limited' ? { ok: false, reason: 'limited', until: reauth.until } : { ok: false, reason: reauth.reason };
  }
  const result = await mutationCall<RestoreResult>('appContainerDatabases.restore', { databaseKey, id, typedName: input.typedName.trim() });
  return result.ok ? result.data : { ok: false, reason: result.status === 403 ? 'forbidden' : 'failed' };
}

export async function appRestoreStatus(databaseKey: string, operationId: string) {
  await requireCopySession();
  const result = await queryCall<RestoreProgress | null>('appContainerDatabases.restoreStatus', { databaseKey, operationId });
  if (result.ok) return result.data ?? 'closed';
  return result.status === 403 ? 'closed' : null;
}

export async function copyDownloadUrl(target: { databaseKey: string; id: string } | { id: string; name: string }) {
  await requireCopySession();
  const path = 'databaseKey' in target ? 'copyLink' : 'removedLink';
  const result = await mutationCall<{ token: string } | null>(`appContainerDatabases.${path}`, target);
  return result.ok && result.data ? `/api/copies/download?token=${encodeURIComponent(result.data.token)}` : null;
}

export async function listRemovedCopies() {
  await requireCopySession();
  const result = await queryCall<{ entries: RemovedCopyView[]; isOwner: boolean }>('appContainerDatabases.listRemoved', null);
  return result.ok ? result.data : null;
}

export async function deleteRemovedCopy(id: string, typedName: string) {
  await requireCopySession();
  const result = await mutationCall<{ ok: boolean }>('appContainerDatabases.deleteRemoved', { id, typedName });
  return result.ok && result.data.ok;
}
