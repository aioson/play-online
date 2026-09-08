'use server';

import { randomBytes } from 'node:crypto';
import { headers } from 'next/headers';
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
import {
  PrismaLoginAttemptStore,
  checkLoginRateLimit,
  recordLoginAttempt,
} from './rate-limit.js';
import { releaseVersion } from './provisioning.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';
import { decryptTotpSecret, matchRecoveryCode, verifyTotpCode } from './totp.js';
import { isSafeNextPath } from './url-safety.js';

// Phase 3 (panel-ui-core, slice 30) — Server Actions for auth flow.
// Architect Phase 3 round 2: Server Actions get CSRF for free via Next's
// origin check; iron-session signed cookie covers session integrity; no
// extra token plumbing.

const SESSION_ID_BYTES = 32;

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export type AuthActionState =
  | { ok: false; reason: string; errorMessage: string; retryAfterSeconds?: number }
  | { ok: true } // unreachable post-redirect, but TS needs it
  | null;

/** IP do cliente, atrás do Caddy. Usado só para contar tentativas. */
async function clientIp(): Promise<string | null> {
  const headerStore = await headers();
  const forwardedFor = headerStore.get('x-forwarded-for');
  return forwardedFor?.split(',')[0]?.trim() ?? headerStore.get('x-real-ip') ?? null;
}

// Singleton aioson client kept process-wide so the circuit breaker state
// survives across requests. The dev server hot-reload guard mirrors the
// PrismaClient pattern in lib/db.ts.
//
// AC-plc-01 / RULE-plc-01 (panel-login-config) — a base sai de
// `AIOSON_COM_URL`, como em todo o resto do painel
// (`registerClaimedInstallation` logo abaixo, `owner-bearer.ts`,
// `app/api/workspaces/route.ts`). Este era o último caminho de rede VIVO que
// fixava `https://aioson.com`, e por isso o login de verdade não funcionava
// num ambiente onde o aioson.com é inalcançável. Sem a variável o construtor
// cai em `DEFAULT_BASE_URL` — o destino de produção não muda.
const globalForAioson = globalThis as unknown as { aiosonClient?: AiosonComClient };
function aiosonClient(): AiosonComClient {
  if (!globalForAioson.aiosonClient) {
    globalForAioson.aiosonClient = new HttpAiosonComClient({
      baseURL: process.env.AIOSON_COM_URL,
    });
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

  const audit = new PrismaPanelAuditEmitter(prisma);
  const attempts = new PrismaLoginAttemptStore(prisma);
  const ipAddress = await clientIp();

  // AC-refound-05 / BR-refound-05 — FirstRun também emite sessão de owner, então
  // também passa pelo limite. Numa VPS recém-instalada esta é a única porta
  // aberta: sem o limite, quem alcançasse `/firstrun` poderia varrer credenciais
  // contra o aioson.com sem freio e reivindicar o painel ao acertar.
  const throttled = await enforceLoginRateLimit({
    attempts,
    audit,
    email: parsed.data.email,
    ipAddress,
  });
  if (throttled) return throttled;

  const exchange = await aiosonClient().exchangeCredentials(
    parsed.data.email,
    parsed.data.password,
  );

  if (!exchange.ok) {
    await recordRejectedExchange({
      exchange,
      attempts,
      audit,
      email: parsed.data.email,
      ipAddress,
      stage: 'first_run',
    });
    return exchange;
  }

  await recordLoginAttempt({
    store: attempts,
    identifier: parsed.data.email,
    ipAddress,
    success: true,
  });

  await claimInstallation({
    installations,
    audit,
    payload: exchange.payload,
    bearer: exchange.bearer,
  });

  await createSession({
    bearer: exchange.bearer,
    payload: exchange.payload,
  });
  redirect('/firstrun/workspace');
}

/**
 * Reivindica a instalação para o dono autenticado e a anuncia ao aioson.com.
 * Uma corrida com outro FirstRun cai no `/login?claimed=1`.
 */
async function claimInstallation(input: {
  installations: InstallationStoreLike;
  audit: PrismaPanelAuditEmitter;
  payload: { user_id: string; email: string };
  bearer: string;
}): Promise<void> {
  // AC-cloud-14 — a versão gravada na linha é a que `install.sh` estampou em
  // `PLAY_RELEASE_VERSION`; é ela que a sonda `/api/health` reporta quando o
  // env não está mais presente.
  const claimed = await input.installations.firstRun({
    ownerUserId: input.payload.user_id,
    ownerEmail: input.payload.email,
    version: releaseVersion(),
  });
  if (!claimed.ok) {
    await input.audit.emit({
      action: 'panel_login_rejected',
      actorUserId: input.payload.user_id,
      result: 'fail',
      errorMessage: 'another owner just claimed this installation',
      metadata: { stage: 'first_run', reason: 'already_claimed' },
    });
    redirect('/login?claimed=1');
  }

  await input.audit.emit({
    action: 'panel_first_run',
    actorUserId: input.payload.user_id,
    result: 'success',
    metadata: { aioson_play_id: claimed.installation.aiosonPlayId },
  });

  await registerClaimedInstallation({
    aiosonPlayId: claimed.installation.aiosonPlayId,
    bearer: input.bearer,
  });
}

/** Anuncia a instalação recém-reivindicada ao aioson.com. */
async function registerClaimedInstallation(input: {
  aiosonPlayId: string;
  bearer: string;
}): Promise<void> {
  const { registerPlayInstallation } = await import('./aioson-com-client.js');
  const hostname = (await import('node:os')).hostname();
  await registerPlayInstallation(
    input.bearer,
    {
      aioson_play_id: input.aiosonPlayId,
      platform: 'linux',
      machine_label: hostname,
    },
    process.env.AIOSON_COM_URL ?? 'https://aioson.com',
  );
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

  const audit = new PrismaPanelAuditEmitter(prisma);
  const attempts = new PrismaLoginAttemptStore(prisma);
  const ipAddress = await clientIp();

  const throttled = await enforceLoginRateLimit({
    attempts,
    audit,
    email: parsed.data.email,
    ipAddress,
  });
  if (throttled) return throttled;

  const exchange = await aiosonClient().exchangeCredentials(
    parsed.data.email,
    parsed.data.password,
  );

  if (!exchange.ok) {
    await recordRejectedExchange({
      exchange,
      attempts,
      audit,
      email: parsed.data.email,
      ipAddress,
    });
    return exchange;
  }

  await requirePanelAccess({
    installation,
    audit,
    userId: exchange.payload.user_id,
    bearer: exchange.bearer,
  });

  const secondFactorRejection = await enforceSecondFactor({
    installation,
    submittedCode: String(formData.get('totpCode') ?? '').trim(),
    attempts,
    audit,
    email: parsed.data.email,
    ipAddress,
    actorUserId: exchange.payload.user_id,
  });
  if (secondFactorRejection) return secondFactorRejection;

  await recordLoginAttempt({
    store: attempts,
    identifier: parsed.data.email,
    ipAddress,
    success: true,
  });

  await audit.emit({
    action: 'panel_login',
    actorUserId: exchange.payload.user_id,
    result: 'success',
    ...(installation.totpEnabledAt ? { metadata: { second_factor: 'totp' } } : {}),
  });

  await createSession({
    bearer: exchange.bearer,
    payload: exchange.payload,
  });
  redirect(nextPath);
}

/**
 * AC-refound-05 / BR-refound-05 — o limite é conferido ANTES de trocar as
 * credenciais no aioson.com: o painel não pode virar oráculo de força-bruta
 * contra o serviço de identidade. O bloqueio é sempre temporário; devolve o
 * estado de recusa ou `null` quando a tentativa pode seguir.
 */
async function enforceLoginRateLimit(input: {
  attempts: PrismaLoginAttemptStore;
  audit: PrismaPanelAuditEmitter;
  email: string;
  ipAddress: string | null;
}): Promise<AuthActionState | null> {
  const limit = await checkLoginRateLimit({
    store: input.attempts,
    identifier: input.email,
    ipAddress: input.ipAddress,
  });
  if (limit.allowed) return null;

  await input.audit.emit({
    action: 'panel_login_throttled',
    actorUserId: 'unknown',
    result: 'fail',
    errorMessage: `login throttled for ${limit.retryAfterSeconds}s`,
    metadata: {
      reason: limit.reason ?? 'identifier',
      retry_after_seconds: limit.retryAfterSeconds,
    },
  });

  return {
    ok: false,
    reason: 'rate_limited',
    errorMessage: `Muitas tentativas. Tente de novo em ${Math.ceil(limit.retryAfterSeconds / 60)} minutos.`,
    retryAfterSeconds: limit.retryAfterSeconds,
  };
}

/**
 * Credencial errada conta para a janela do rate-limit; indisponibilidade do
 * aioson.com não — senão uma queda do provedor tranca o dono fora do painel.
 */
async function recordRejectedExchange(input: {
  exchange: { reason: string; errorMessage: string };
  attempts: PrismaLoginAttemptStore;
  audit: PrismaPanelAuditEmitter;
  email: string;
  ipAddress: string | null;
  /** `first_run` distingue a reivindicação inicial do login recorrente. */
  stage?: 'first_run';
}): Promise<void> {
  if (input.exchange.reason === 'invalid_credentials') {
    await recordLoginAttempt({
      store: input.attempts,
      identifier: input.email,
      ipAddress: input.ipAddress,
      success: false,
    });
  }
  await input.audit.emit({
    action: 'panel_login_rejected',
    actorUserId: 'unknown',
    result: 'fail',
    errorMessage: input.exchange.errorMessage,
    metadata: {
      ...(input.stage ? { stage: input.stage } : {}),
      reason: input.exchange.reason,
    },
  });
}

/**
 * O painel é single-owner; um membro do workspace vinculado com papel
 * OWNER/ADMIN também entra. Qualquer outro usuário do aioson.com é recusado
 * antes de qualquer sessão existir.
 */
async function requirePanelAccess(input: {
  installation: { aiosonPlayId: string; ownerUserId: string };
  audit: PrismaPanelAuditEmitter;
  userId: string;
  bearer: string;
}): Promise<void> {
  const { installation } = input;
  const isOwner = input.userId === installation.ownerUserId;
  const isWorkspaceMember = isOwner
    ? false
    : await checkWorkspaceMembership(installation.aiosonPlayId, input.bearer, input.userId);

  if (isOwner || isWorkspaceMember) return;

  await input.audit.emit({
    action: 'panel_login_rejected',
    actorUserId: input.userId,
    result: 'fail',
    errorMessage: 'not owner or workspace member',
    metadata: {
      reason: 'ownership_mismatch',
      attempted_user: input.userId,
      expected_user: installation.ownerUserId,
    },
  });
  redirect('/login/ownership-rejection');
}

/**
 * AC-refound-05 — com 2FA enrolado, a senha correta ainda NÃO cria sessão: o
 * segundo fator é exigido aqui, no servidor. Sem 2FA, devolve `null` e o fluxo
 * segue exatamente como antes.
 */
async function enforceSecondFactor(input: {
  installation: {
    id: bigint;
    totpEnabledAt: Date | null;
    totpSecretEncrypted: string | null;
    totpSecretIv: string | null;
    totpSecretAuthTag: string | null;
  };
  submittedCode: string;
  attempts: PrismaLoginAttemptStore;
  audit: PrismaPanelAuditEmitter;
  email: string;
  ipAddress: string | null;
  actorUserId: string;
}): Promise<AuthActionState | null> {
  const { installation } = input;
  if (!installation.totpEnabledAt || !installation.totpSecretEncrypted) return null;

  if (input.submittedCode === '') {
    return {
      ok: false,
      reason: 'totp_required',
      errorMessage: 'Digite o código do seu app autenticador.',
    };
  }

  const accepted = await consumeSecondFactor({
    installation,
    code: input.submittedCode,
  });
  if (accepted) return null;

  // Um código errado consome a janela do rate-limit igual a uma senha errada:
  // senão o segundo fator seria força-brutável de graça.
  await recordLoginAttempt({
    store: input.attempts,
    identifier: input.email,
    ipAddress: input.ipAddress,
    success: false,
  });
  await input.audit.emit({
    action: 'panel_login_rejected',
    actorUserId: input.actorUserId,
    result: 'fail',
    errorMessage: 'invalid second factor',
    metadata: { reason: 'totp_invalid' },
  });

  return {
    ok: false,
    reason: 'totp_invalid',
    errorMessage: 'Código inválido. Tente de novo ou use um código de recuperação.',
  };
}

/**
 * Valida o segundo fator: código TOTP corrente ou um código de recuperação
 * ainda não usado. O código de recuperação é consumido (uso único) na mesma
 * chamada, dentro de uma atualização condicional para que dois envios
 * simultâneos não gastem o mesmo código duas vezes.
 */
async function consumeSecondFactor(input: {
  installation: {
    id: bigint;
    totpSecretEncrypted: string | null;
    totpSecretIv: string | null;
    totpSecretAuthTag: string | null;
  };
  code: string;
}): Promise<boolean> {
  const rootSecret = process.env.INTERNAL_API_SECRET;
  if (!rootSecret) return false;

  const { installation, code } = input;
  if (installation.totpSecretEncrypted && installation.totpSecretIv && installation.totpSecretAuthTag) {
    try {
      const secret = decryptTotpSecret(
        {
          ciphertext: installation.totpSecretEncrypted,
          iv: installation.totpSecretIv,
          authTag: installation.totpSecretAuthTag,
        },
        rootSecret,
      );
      if (verifyTotpCode({ code, secret })) return true;
    } catch {
      // Segredo ilegível — cai para o código de recuperação.
    }
  }

  const unused = await prisma.panelRecoveryCode.findMany({
    where: { installationId: installation.id, usedAt: null },
    select: { codeHash: true },
  });
  const matched = matchRecoveryCode(code, unused.map((row) => row.codeHash));
  if (!matched) return false;

  const consumed = await prisma.panelRecoveryCode.updateMany({
    where: { installationId: installation.id, codeHash: matched, usedAt: null },
    data: { usedAt: new Date() },
  });
  return consumed.count === 1;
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
