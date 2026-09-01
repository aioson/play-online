'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from './db.js';
import { mutationCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

// Phase 3 (panel-ui-core, slice 32) — Per-app actions.
// Server Actions invoked from AppActionsMenu / UninstallConfirm. Each
// action:
//   1. requireSession (BR-PUC-07) — RSC layout already gates, but Server
//      Actions can be invoked from cached pages, so we re-check.
//   2. delegate to core tRPC via lib/internal-api.ts.
//   3. revalidatePath('/apps') and the detail page so the next render
//      reflects the new status without waiting for the 5s poll.

export interface AppActionState {
  ok: boolean;
  errorMessage?: string;
}

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

async function invoke(
  slug: string,
  procedure: 'apps.start' | 'apps.stop' | 'apps.restart' | 'apps.uninstall',
): Promise<AppActionState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall(procedure, { slug, actorUserId: actor });
  if (!result.ok) {
    return { ok: false, errorMessage: result.errorMessage };
  }
  revalidatePath('/apps');
  revalidatePath(`/apps/${slug}`);
  return { ok: true };
}

export async function startAppAction(slug: string): Promise<AppActionState> {
  return invoke(slug, 'apps.start');
}

export interface UpdateAppState extends AppActionState {
  /** True quando o update falhou e a versão anterior voltou a servir. */
  restored?: boolean;
}

/**
 * Refoundation Phase 1 (AC-refound-02) — "Atualizar" do canal Catálogo.
 * O core busca o build publicado da versão-alvo (checksum verificado), roda
 * o LifecycleUpdate preservando a porta e, em falha, restaura o backup —
 * `restored` sinaliza isso na UI (BR-refound-03).
 */
export async function updateAppAction(
  slug: string,
  version: string,
): Promise<UpdateAppState> {
  const actor = await getOwnerUserId();
  if (!actor) redirect('/login');

  const result = await mutationCall<{ ok: true; slug: string }>(
    'apps.updateFromMarketplace',
    { slug, version, actorUserId: actor },
  );

  if (!result.ok) {
    return {
      ok: false,
      errorMessage: result.errorMessage,
      restored: result.errorMessage.includes('versão anterior restaurada'),
    };
  }

  revalidatePath('/apps');
  revalidatePath(`/apps/${slug}`);
  return { ok: true };
}

export async function stopAppAction(slug: string): Promise<AppActionState> {
  return invoke(slug, 'apps.stop');
}

export async function restartAppAction(slug: string): Promise<AppActionState> {
  return invoke(slug, 'apps.restart');
}

/**
 * Uninstall — typed-confirm pattern (AC-PUC-07): caller must pass the
 * slug as `typedConfirmation` matching the app's actual slug. Mismatch
 * returns an error WITHOUT touching the backend.
 */
export async function uninstallAppAction(
  slug: string,
  typedConfirmation: string,
): Promise<AppActionState> {
  if (typedConfirmation !== slug) {
    return {
      ok: false,
      errorMessage: `confirmation mismatch — type the slug "${slug}" exactly`,
    };
  }

  // Drop the app's dedicated database before uninstalling
  await dropAppDatabase(slug);

  const state = await invoke(slug, 'apps.uninstall');
  if (state.ok) {
    redirect('/apps');
  }
  return state;
}

async function dropAppDatabase(slug: string): Promise<void> {
  const dbName = `app_${slug.replace(/[^a-z0-9_]/g, '_').slice(0, 48)}`;
  try {
    const playDbUrl = process.env.DATABASE_URL;
    if (!playDbUrl) return;
    if (playDbUrl.startsWith('mysql')) {
      await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS \`${dbName}\``);
    } else if (playDbUrl.startsWith('postgres')) {
      await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}"`);
    }
  } catch {
    // Best-effort — don't fail uninstall if DB drop fails
  }
}
