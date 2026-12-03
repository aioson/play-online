'use server';

import type { DockerServicesViewResult } from '@aioson-play-online/shared';
import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { mutationCall, queryCall } from './internal-api.js';
import { requireSessionId } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

async function requireActiveSession() {
  const sessionId = await requireSessionId();
  const session = await new PrismaOwnerSessionStore(prisma).findActiveBySessionId(sessionId, new Date());
  if (!session) redirect('/login');
}

export async function readDockerServices(): Promise<DockerServicesViewResult> {
  await requireActiveSession();
  const result = await queryCall<DockerServicesViewResult>('dockerServices.view', null);
  return result.ok ? result.data : { kind: 'unavailable' };
}

export async function startDockerAuth(): Promise<boolean> {
  await requireActiveSession();
  const result = await mutationCall<{ ok: boolean }>('dockerServices.startAuth', null);
  return result.ok && result.data.ok;
}
