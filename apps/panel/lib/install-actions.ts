'use server';


import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';



import {
  authServicePublicUrl,
  createBinding,
  isValidPublicOrigin,
  type AuthServiceClientFailure,
} from './auth-service-client.js';
import { prisma } from './db.js';

import { mutationCall, queryCall } from './internal-api.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';



const APP_SLUG_PATTERN = /^[a-z][a-z0-9-]{0,62}[a-z0-9]$/;

async function getOwnerUserId(): Promise<string | null> {
  const session = await getSession();
  if (!session.sessionId) return null;
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  return active?.ownerUserId ?? null;
}

export async function installFromGitHub(data: {
  repoUrl: string;
  branch: string;
  slug: string;
}): Promise<{ ok: boolean; errorMessage?: string; step?: string }> {
  const actorUserId = await getOwnerUserId();
  if (!actorUserId) redirect('/login');
  let safeSlug = data.slug;
  let lease: string | null = null;
  let appId: bigint | null = null;
  let step = 'validate';
  let finishing = false;
  try {
    assertGitInput(data.repoUrl, data.branch);
    safeSlug = normalizeSlug(data.slug);
    step = 'git_clone';
    const prepared = await repositoryCall<{ appId: string; lease: string; commit: string; facts: ManifestAuthFacts }>('begin', {
      slug: safeSlug, repoUrl: data.repoUrl, branch: data.branch, actorUserId,
    });
    lease = prepared.lease;
    appId = BigInt(prepared.appId);
    step = 'auth_binding';
    const authUrl = authServicePublicUrl();
    let bindingId: string | null = null;
    const bindingStatus: 'embedded' | 'origin_pending' = prepared.facts.requiresAuthEmbedded ? 'embedded' : 'origin_pending';
    if (!prepared.facts.requiresAuthEmbedded) {
      const binding = await createBinding({ appSlug: safeSlug, appName: prepared.facts.name ?? safeSlug, acceptedRoles: ['admin', 'operator'], allowedOrigins: [] });
      if (!binding.ok) throw new Error(`vínculo com o Auth falhou (${binding.reason}): ${AUTH_BINDING_FAILURE_HINTS[binding.reason]}`);
      bindingId = binding.bindingId;
    }
    step = 'install';
    finishing = true;
    await repositoryCall('finish', { slug: safeSlug, lease, actorUserId, bindingId, bindingStatus, authUrl: authUrl || null });
    await logInstallAudit({ actorUserId, appId, appSlug: safeSlug, result: 'success', metadata: { source: 'github', repoUrl: data.repoUrl, branch: data.branch, commit: prepared.commit, healthy: true, authBinding: bindingStatus } });
    revalidatePath('/apps');
    return { ok: true };
  } catch (error) {
    let recovery = '';
    if (lease && !finishing) {
      const aborted = await mutationCall<{ ok: boolean }>('repositoryInstall.abort', { slug: safeSlug, lease, actorUserId }).catch(() => null);
      if (aborted?.ok && aborted.data.ok) appId = null;
      else recovery = ' A limpeza está pendente; confira o app antes de tentar novamente.';
    } else if (finishing) {
      // A timed-out request may still be migrating data. Never cancel it with
      // a second mutation carrying the same install lease.
      recovery = ' Confira o estado do app; uma operação em andamento precisa terminar antes de uma nova tentativa.';
    }
    const message = error instanceof Error ? error.message : String(error);
    await logInstallAudit({ actorUserId, appId, appSlug: safeSlug, result: appId ? 'partial' : 'fail', errorMessage: `[${step}] ${message}`, metadata: { source: 'github', failedStep: step } });
    return { ok: false, errorMessage: `[${step}] ${message}${recovery}`, step };
  }
}
async function repositoryCall<T>(procedure: string, input: Record<string, unknown>): Promise<T> {
  const result = await mutationCall<T>(`repositoryInstall.${procedure}`, input);
  if (!result.ok) throw new Error(result.errorMessage);
  return result.data;
}

// ─── helpers ──────────────────────────────────────────────────────────────────

async function logInstallAudit(input: {
  actorUserId: string;
  appId: bigint | null;
  appSlug: string;
  result: 'success' | 'partial' | 'fail';
  errorMessage?: string;
  metadata: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.installAuditLog.create({
      data: {
        ...(input.appId !== null ? { appId: input.appId } : {}),
        appSlug: input.appSlug,
        action: 'install',
        actorUserId: input.actorUserId,
        result: input.result,
        ...(input.errorMessage !== undefined ? { errorMessage: input.errorMessage } : {}),
        metadata: input.metadata as object,
      },
    });
  } catch {
    // Install audit logging is best-effort.
  }
}

// ─── auth binding (CAP-ase-app-binding) ───────────────────────────────────────

export type AuthBindingStatus = 'active' | 'failed' | 'origin_pending' | 'embedded';

/**
 * AC-ase-11 — a causa tipada do cliente vira texto com "tente de novo".
 * Nenhum ramo carrega o Bearer nem detalhe interno do Auth (RULE-ase-02).
 */
const AUTH_BINDING_FAILURE_HINTS: Record<AuthServiceClientFailure, string> = {
  no_session: 'sem sessão do dono nesta instalação — entre de novo e tente de novo.',
  expired: 'a sessão do dono expirou — entre de novo e tente de novo.',
  misconfigured: 'o serviço de Auth não está configurado nesta instalação — verifique em Serviços.',
  unavailable: 'o Auth não respondeu — verifique o serviço em Serviços e tente de novo.',
  rejected: 'o Auth recusou a credencial do dono ou a origem — tente de novo.',
};

/**
 * RULE-ase-06 — o `manifest.json` do repositório clonado decide o contrato:
 * `requires_auth_embedded` mantém o modo embedded e não recebe vínculo
 * (AC-ase-13). Sem manifest (repo livre), o app entra no contrato do serviço.
 */
interface ManifestAuthFacts {
  requiresAuthEmbedded: boolean;
  /** The display name the manager shows for the binding; absent when the manifest has none. */
  name: string | null;
}

async function readManifestAuthFacts(slug: string): Promise<ManifestAuthFacts> {
  const result = await queryCall<ManifestAuthFacts>('repositoryInstall.authFacts', { slug });
  return result.ok ? result.data : { requiresAuthEmbedded: false, name: null };
}

export interface RecreateAuthBindingResult {
  ok: boolean;
  status?: AuthBindingStatus;
  reason?: AuthServiceClientFailure;
  errorMessage?: string;
}

/**
 * "Recriar vínculo" do card do detalhe (AC-ase-10, AC-ase-11). IF-ase-04 é
 * idempotente por slug: reencontra o vínculo no Auth com as origens públicas
 * atuais do app e persiste id + status via `apps.setAuthBinding`. A falha
 * volta como causa tipada; vira `failed` no registro quando a causa é do Auth
 * — não quando é a sessão do operador, que se resolve reautenticando.
 */
export async function recreateAuthBinding(slug: string): Promise<RecreateAuthBindingResult> {
  const actorUserId = await getOwnerUserId();
  if (!actorUserId) redirect('/login');

  let safeSlug: string;
  try {
    safeSlug = normalizeSlug(slug);
  } catch (err) {
    return { ok: false, errorMessage: err instanceof Error ? err.message : String(err) };
  }

  const domains = await queryCall<Array<{ hostname: string; scheme: string }>>(
    'proxy.status',
    { slug: safeSlug, includeRemoved: false },
  );
  const origins = domains.ok
    ? domains.data
        .map((d) => `${d.scheme}://${d.hostname}`.toLowerCase())
        .filter(isValidPublicOrigin)
    : [];

  // The display name: the snapshot the install kept, or the manifest on disk.
  const installed = await prisma.app.findUnique({
    where: { slug: safeSlug },
    select: { installDir: true, manifestSnapshot: true },
  });
  const snapshotName = (installed?.manifestSnapshot as { name?: unknown } | null)?.name;
  const appName = typeof snapshotName === 'string' && snapshotName.trim()
    ? snapshotName.trim()
    : installed?.installDir
      ? (await readManifestAuthFacts(safeSlug)).name ?? safeSlug
      : safeSlug;

  const binding = await createBinding({
    appSlug: safeSlug,
    appName,
    acceptedRoles: ['admin', 'operator'],
    allowedOrigins: origins,
  });

  if (!binding.ok) {
    if (binding.reason !== 'no_session' && binding.reason !== 'expired') {
      await mutationCall('apps.setAuthBinding', { slug: safeSlug, status: 'failed' });
    }
    return { ok: false, reason: binding.reason };
  }

  const status: AuthBindingStatus = origins.length > 0 ? 'active' : 'origin_pending';
  const persisted = await mutationCall('apps.setAuthBinding', {
    slug: safeSlug,
    bindingId: binding.bindingId,
    status,
  });
  if (!persisted.ok) {
    return { ok: false, errorMessage: persisted.errorMessage };
  }

  revalidatePath(`/apps/${safeSlug}`);
  return { ok: true, status };
}

// SF-canal-repositorio-03 — o token tem escopo `repo` na conta inteira do dono, e
// o git o entrega a quem responder pela URL. A tela só oferece github.com, mas a
// Server Action aceita qualquer valor: a checagem precisa estar aqui, no host exato.
const GITHUB_REPO_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GIT_BRANCH = /^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]+$/;

function assertGitInput(repoUrl: string, branch: string): void {
  if (!GITHUB_REPO_URL.test(repoUrl)) {
    throw new Error('Repositório inválido: use https://github.com/<dono>/<repositório>.');
  }
  if (!GIT_BRANCH.test(branch)) throw new Error('Branch inválida.');
}

function normalizeSlug(slug: string): string {
  const normalized = slug.trim();
  if (!APP_SLUG_PATTERN.test(normalized)) {
    throw new Error('Slug inválido. Use letras minúsculas, números e hífens (2-64 caracteres).');
  }
  return normalized;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const stderr = (error as { stderr?: unknown }).stderr;
    if (typeof stderr === 'string') {
      return stderr;
    }
    return error.message;
  }
  return String(error);
}

function sanitizeCommandError(message: string, token: string | null): string {
  if (!token) return message;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return message
    .replaceAll(new RegExp(escaped, 'g'), '[REDACTED_TOKEN]')
    .replaceAll(/https:\/\/x-access-token:[^@]+@/g, 'https://x-access-token:[REDACTED]@');
}
