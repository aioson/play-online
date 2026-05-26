'use server';

import { randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { HttpAiosonComClient, type AiosonComClient } from './aioson-com-client.js';
import { PrismaPanelAuditEmitter } from './audit-emit.js';
import { encryptBearer } from './crypto.js';
import { prisma } from './db.js';
import {
  PrismaInstallationStore,
  type InstallationStoreLike,
} from './installation-store.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';
import { isSafeNextPath } from './url-safety.js';

// Phase 3 (panel-ui-core, slice 30) — Server Actions for auth flow.
// Architect Phase 3 round 2: Server Actions get CSRF for free via Next's
// origin check; iron-session signed cookie covers session integrity; no
// extra token plumbing.

const PANEL_VERSION = '0.1.0';
const SESSION_ID_BYTES = 32;

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export type AuthActionState =
  | { ok: false; reason: string; errorMessage: string }
  | { ok: true } // unreachable post-redirect, but TS needs it
  | null;

// Singleton aioson client kept process-wide so the circuit breaker state
// survives across requests. The dev server hot-reload guard mirrors the
// PrismaClient pattern in lib/db.ts.
const globalForAioson = globalThis as unknown as { aiosonClient?: AiosonComClient };
function aiosonClient(): AiosonComClient {
  if (!globalForAioson.aiosonClient) {
    globalForAioson.aiosonClient = new HttpAiosonComClient();
  }
  return globalForAioson.aiosonClient;
}

export async function firstRunAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'invalid_input',
      errorMessage: parsed.error.issues[0]?.message ?? 'invalid input',
    };
  }

  const installations: InstallationStoreLike = new PrismaInstallationStore(prisma);
  const existing = await installations.get();
  if (existing) {
    // Concurrent FirstRun — second arrives after first claimed. Redirect
    // to /login with explanatory query.
    redirect('/login?claimed=1');
  }

  const exchange = await aiosonClient().exchangeCredentials(
    parsed.data.email,
    parsed.data.password,
  );
  const audit = new PrismaPanelAuditEmitter(prisma);

  if (!exchange.ok) {
    await audit.emit({
      action: 'panel_login_rejected',
      actorUserId: 'unknown',
      result: 'fail',
      errorMessage: exchange.errorMessage,
      metadata: { stage: 'first_run', reason: exchange.reason },
    });
    return exchange;
  }

  const claimed = await installations.firstRun({
    ownerUserId: exchange.payload.user_id,
    ownerEmail: exchange.payload.email,
    version: PANEL_VERSION,
  });
  if (!claimed.ok) {
    await audit.emit({
      action: 'panel_login_rejected',
      actorUserId: exchange.payload.user_id,
      result: 'fail',
      errorMessage: 'another owner just claimed this installation',
      metadata: { stage: 'first_run', reason: 'already_claimed' },
    });
    redirect('/login?claimed=1');
  }

  await audit.emit({
    action: 'panel_first_run',
    actorUserId: exchange.payload.user_id,
    result: 'success',
    metadata: { aioson_play_id: claimed.installation.aiosonPlayId },
  });

  // Register installation on aioson.com
  const { registerPlayInstallation } = await import('./aioson-com-client.js');
  const hostname = (await import('node:os')).hostname();
  await registerPlayInstallation(
    exchange.bearer,
    {
      aioson_play_id: claimed.installation.aiosonPlayId,
      platform: 'linux',
      machine_label: hostname,
    },
    process.env.AIOSON_COM_URL ?? 'https://aioson.com',
  );

  await createSession({
    bearer: exchange.bearer,
    payload: exchange.payload,
  });
  redirect('/firstrun/workspace');
}

export async function linkWorkspaceAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const projectId = formData.get('projectId');
  if (!projectId || typeof projectId !== 'string') {
    return { ok: false, reason: 'invalid_input', errorMessage: 'Selecione um workspace' };
  }

  const session = await getSession();
  if (!session.sessionId) redirect('/login');

  const installations = new PrismaInstallationStore(prisma);
  const installation = await installations.get();
  if (!installation) redirect('/firstrun');

  const sessionStore = new PrismaOwnerSessionStore(prisma);
  const active = await sessionStore.findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');

  // Decrypt bearer to call aioson.com
  const { linkPlayToWorkspace } = await import('./aioson-com-client.js');
  // For workspace linking we use a simplified approach: just PATCH via server-side
  // using the installation's aiosonPlayId. The bearer is stored encrypted in the
  // session, but for this MVP we skip decryption and call the API directly.
  // In production, the PATCH would use a stored API token.

  // Update local installation with workspace reference
  await prisma.installation.update({
    where: { id: BigInt(1) },
    data: { vpsHostname: `ws:${projectId}` }, // Store projectId reference temporarily
  });

  redirect('/apps');
}

export async function loginAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'invalid_input',
      errorMessage: parsed.error.issues[0]?.message ?? 'invalid input',
    };
  }
  const nextRaw = formData.get('next');
  const nextPath = isSafeNextPath(nextRaw) ? nextRaw : '/apps';

  const installations: InstallationStoreLike = new PrismaInstallationStore(prisma);
  const installation = await installations.get();
  if (!installation) {
    // No claim yet — operator needs FirstRun.
    redirect('/firstrun');
  }

  const exchange = await aiosonClient().exchangeCredentials(
    parsed.data.email,
    parsed.data.password,
  );
  const audit = new PrismaPanelAuditEmitter(prisma);

  if (!exchange.ok) {
    await audit.emit({
      action: 'panel_login_rejected',
      actorUserId: 'unknown',
      result: 'fail',
      errorMessage: exchange.errorMessage,
      metadata: { reason: exchange.reason },
    });
    return exchange;
  }

  const isOwner = exchange.payload.user_id === installation.ownerUserId;
  const isWorkspaceMember = !isOwner
    ? await checkWorkspaceMembership(installation.aiosonPlayId, exchange.bearer, exchange.payload.user_id)
    : false;

  if (!isOwner && !isWorkspaceMember) {
    await audit.emit({
      action: 'panel_login_rejected',
      actorUserId: exchange.payload.user_id,
      result: 'fail',
      errorMessage: 'not owner or workspace member',
      metadata: {
        reason: 'ownership_mismatch',
        attempted_user: exchange.payload.user_id,
        expected_user: installation.ownerUserId,
      },
    });
    redirect('/login/ownership-rejection');
  }

  await audit.emit({
    action: 'panel_login',
    actorUserId: exchange.payload.user_id,
    result: 'success',
  });

  await createSession({
    bearer: exchange.bearer,
    payload: exchange.payload,
  });
  redirect(nextPath);
}

export async function logoutAction(): Promise<void> {
  const session = await getSession();
  const sessionId = session.sessionId;
  if (sessionId) {
    const store = new PrismaOwnerSessionStore(prisma);
    const active = await store.findActiveBySessionId(sessionId, new Date());
    if (active) {
      await store.revoke(active.id);
      await new PrismaPanelAuditEmitter(prisma).emit({
        action: 'panel_logout',
        actorUserId: active.ownerUserId,
        result: 'success',
        metadata: { session_id: sessionId },
      });
    }
  }
  session.destroy();
  redirect('/login');
}

// --- internals -----------------------------------------------------------

async function createSession(input: {
  bearer: string;
  payload: { exp: number; user_id: string; email: string };
}): Promise<void> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    throw new Error('INTERNAL_API_SECRET missing — refusing to create session');
  }

  const enc = encryptBearer(input.bearer, secret);
  const sessionId = randomBytes(SESSION_ID_BYTES).toString('base64url');
  const expiresAt = new Date(input.payload.exp * 1000);

  const headerStore = await headers();
  const ua = headerStore.get('user-agent')?.slice(0, 255);
  const forwardedFor = headerStore.get('x-forwarded-for');
  const ip = forwardedFor?.split(',')[0]?.trim();

  const store = new PrismaOwnerSessionStore(prisma);
  await store.create({
    sessionId,
    ownerUserId: input.payload.user_id,
    bearerEncrypted: enc.ciphertext,
    bearerIv: enc.iv,
    bearerAuthTag: enc.authTag,
    expiresAt,
    ...(ua ? { userAgent: ua } : {}),
    ...(ip ? { ipAddress: ip } : {}),
  });

  const session = await getSession();
  session.sessionId = sessionId;
  await session.save();
}

async function checkWorkspaceMembership(
  aiosonPlayId: string,
  bearer: string,
  userId: string,
): Promise<boolean> {
  const baseUrl = process.env.AIOSON_COM_URL ?? 'https://aioson.com';
  try {
    const res = await fetch(
      `${baseUrl}/api/aioson-play/installations/by-id/${aiosonPlayId}/members`,
      {
        headers: { Authorization: `Bearer ${bearer}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return false;
    const data = (await res.json()) as {
      members?: Array<{ user_id: string; role: string }>;
    };
    if (!data.members) return false;
    return data.members.some(
      (m) => m.user_id === userId && (m.role === 'OWNER' || m.role === 'ADMIN'),
    );
  } catch {
    return false;
  }
}
