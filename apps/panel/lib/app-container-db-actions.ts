'use server';

import { redirect } from 'next/navigation';
import { mutationCall } from './internal-api.js';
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
