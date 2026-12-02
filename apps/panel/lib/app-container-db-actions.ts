'use server';

import { redirect } from 'next/navigation';
import { mutationCall, queryCall } from './internal-api.js';
import { resolveOwnerBearer } from './owner-bearer.js';
import { reauthenticate } from './reauth.js';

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
