'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from './db.js';
import { mutationCall, type InternalApiResult } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// Phase 3 (panel-ui-core, slice 34) — Server Actions for the Edit `.env`
// page. AC-PUC-09: write `.env`, optionally restart, surface a warning when
// the app is currently running.

export interface EnvFieldInput {
  key: string;
  value: string;
}

export interface EnvSaveResult {
  ok: boolean;
  errorMessage?: string;
  restarted?: 'restarted' | 'skipped_not_running' | 'skipped_by_caller';
  restartError?: string;
}

interface EnvSetResponse {
  slug: string;
  envPath: string;
  fieldCount: number;
  restarted: 'restarted' | 'skipped_not_running' | 'skipped_by_caller';
  restartError?: string;
}

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export async function saveAppEnvAction(
  slug: string,
  fields: EnvFieldInput[],
  restart: boolean,
): Promise<EnvSaveResult> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const values: Record<string, string> = {};
  for (const field of fields) {
    const trimmed = field.key.trim();
    if (trimmed === '') continue;
    values[trimmed] = field.value;
  }

  const response: InternalApiResult<EnvSetResponse> = await mutationCall(
    'apps.env.set',
    { slug, actorUserId: actor, values, restart },
  );

  if (!response.ok) {
    return { ok: false, errorMessage: response.errorMessage };
  }

  revalidatePath(`/apps/${slug}`);
  revalidatePath(`/apps/${slug}/env`);
  return {
    ok: true,
    restarted: response.data.restarted,
    ...(response.data.restartError ? { restartError: response.data.restartError } : {}),
  };
}
