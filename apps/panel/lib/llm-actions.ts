'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { prisma } from './db.js';
import { getSession } from './session.js';
import { PrismaOwnerSessionStore } from './session-store.js';

/**
 * play-online-service Phase 3 (CAP-04, AC-04, AC-11) — as Conexões LLM vistas
 * pelo operador.
 *
 * Server Actions e nada além disso: a chave da API de hosting fica no processo
 * do servidor, e a chave do provedor atravessa daqui para o serviço
 * administrativo sem nunca voltar. O que volta é mascarado.
 *
 * A superfície só existe no deployment administrativo. O papel não vem de
 * query, cookie ou configuração de tenant — vem de variáveis que o
 * `provisioner` recusa injetar em instância (`assertNoPrivilegedSecrets`).
 */

export interface LlmConnectionView {
  id: string;
  provider: string;
  label: string;
  model: string;
  baseUrl: string | null;
  enabled: boolean;
  apiKeyMask: string;
}

export interface LlmActionResult {
  ok: boolean;
  errorMessage?: string;
}

/**
 * gateway-ia-central (CAP-gic-operator-usage, IF-gic-05) — uma linha da seção
 * Consumo, como o serviço de hosting a devolve. Datas chegam em ISO: é JSON.
 * Nenhum campo carrega conteúdo de conversa (RULE-gic-10).
 */
export type AiUsageState = 'active' | 'paused' | 'subscription_inactive' | 'exhausted' | 'revoked';

export interface AiUsageInstallationView {
  kind: 'hosted' | 'vps';
  label: string;
  lastUsedAt: string | null;
  revoked: boolean;
}

export interface AiUsageRowView {
  accountId: string;
  email: string | null;
  appSlug: string;
  installations: AiUsageInstallationView[];
  allowanceTotal: number;
  allowanceRemaining: number;
  extraRemaining: number;
  pendingDeliveries: number;
  lastUsedAt: string | null;
  state: AiUsageState;
}

export type AiUsageListResult = { ok: true; rows: AiUsageRowView[] } | { ok: false; errorMessage: string };

export type AiUsageActionResult = { ok: true; row: AiUsageRowView } | { ok: false; errorMessage: string };

const SETTINGS_PATH = '/settings/llm';

/** Nenhuma chamada ao serviço de hosting segura a página por mais que isso. */
const HOSTING_CALL_TIMEOUT_MS = 10_000;

interface AdminEndpoint {
  baseUrl: string;
  apiKey: string;
}

/**
 * `null` quando este deployment não é o administrativo. Quem chama trata
 * ausência de superfície, não erro: num tenant a página simplesmente não é
 * servida.
 */
export async function resolveAdminEndpoint(
  env: NodeJS.ProcessEnv = process.env,
): Promise<AdminEndpoint | null> {
  if (env.HOSTING_ADMIN_SURFACE !== 'true') return null;
  const baseUrl = env.HOSTING_API_URL?.trim();
  const apiKey = env.HOSTING_API_KEY?.trim();
  if (!baseUrl || !apiKey) return null;
  return { baseUrl: baseUrl.replace(/\/$/, ''), apiKey };
}

export async function isLlmAdminEnabled(): Promise<boolean> {
  return (await resolveAdminEndpoint()) !== null;
}

async function requireOperator(): Promise<void> {
  const session = await getSession();
  if (!session.sessionId) redirect('/login');
  const store = new PrismaOwnerSessionStore(prisma);
  const active = await store.findActiveBySessionId(session.sessionId, new Date());
  if (!active) redirect('/login');
}

async function call<T>(
  path: string,
  init: { method: string; body?: unknown },
): Promise<{ ok: true; data: T } | { ok: false; errorMessage: string }> {
  const endpoint = await resolveAdminEndpoint();
  if (!endpoint) return { ok: false, errorMessage: 'superfície administrativa desabilitada' };

  try {
    const response = await fetch(`${endpoint.baseUrl}${path}`, {
      method: init.method,
      headers: {
        'Content-Type': 'application/json',
        'x-hosting-api-key': endpoint.apiKey,
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      cache: 'no-store',
      // gateway-ia-central: um serviço de hosting que aceita a conexão e não
      // responde não pode deixar a tela do operador girando para sempre.
      signal: AbortSignal.timeout(HOSTING_CALL_TIMEOUT_MS),
    });

    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const message = typeof payload.message === 'string' ? payload.message : `HTTP ${response.status}`;
      return { ok: false, errorMessage: message };
    }
    return { ok: true, data: payload as T };
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return { ok: false, errorMessage: 'o serviço de hosting não respondeu a tempo' };
    }
    // A mensagem de rede pode conter a URL interna do serviço; o operador vê
    // o suficiente para agir sem que ela vire conteúdo de página.
    return { ok: false, errorMessage: error instanceof Error ? error.message : 'falha de rede' };
  }
}

export async function listLlmConnections(): Promise<LlmConnectionView[]> {
  await requireOperator();
  const result = await call<{ connections: LlmConnectionView[] }>('/admin/llm/connections', {
    method: 'GET',
  });
  return result.ok ? result.data.connections : [];
}

export async function saveLlmConnectionAction(formData: FormData): Promise<LlmActionResult> {
  await requireOperator();

  const id = String(formData.get('id') ?? '').trim();
  const apiKey = String(formData.get('apiKey') ?? '').trim();
  const body: Record<string, unknown> = {
    provider: String(formData.get('provider') ?? '').trim(),
    label: String(formData.get('label') ?? '').trim(),
    model: String(formData.get('model') ?? '').trim(),
    baseUrl: String(formData.get('baseUrl') ?? '').trim() || null,
    enabled: formData.get('enabled') === 'on',
  };
  // Campo em branco significa "mantenha a chave que está", nunca "apague".
  if (apiKey.length > 0) body.apiKey = apiKey;

  const result = id
    ? await call(`/admin/llm/connections/${encodeURIComponent(id)}`, { method: 'PATCH', body })
    : await call('/admin/llm/connections', { method: 'POST', body });

  if (!result.ok) return { ok: false, errorMessage: result.errorMessage };
  revalidatePath(SETTINGS_PATH);
  return { ok: true };
}

export async function deleteLlmConnectionAction(formData: FormData): Promise<LlmActionResult> {
  await requireOperator();

  const id = String(formData.get('id') ?? '').trim();
  if (!id) return { ok: false, errorMessage: 'id obrigatório' };

  const result = await call(`/admin/llm/connections/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!result.ok) return { ok: false, errorMessage: result.errorMessage };
  revalidatePath(SETTINGS_PATH);
  return { ok: true };
}

// ---- Consumo (gateway-ia-central, CAP-gic-operator-usage) --------------------

/**
 * A lista de consumo por (conta, app). Falha de leitura é um resultado, não
 * uma lista vazia: "nenhum app pediu IA" e "não consegui perguntar" são textos
 * diferentes na tela.
 */
export async function listAiUsage(): Promise<AiUsageListResult> {
  await requireOperator();
  const result = await call<{ rows: AiUsageRowView[] }>('/admin/ai/usage', { method: 'GET' });
  return result.ok ? { ok: true, rows: result.data.rows ?? [] } : result;
}

async function setAiUsagePaused(
  action: 'pause' | 'resume',
  accountId: string,
  appSlug: string,
): Promise<AiUsageActionResult> {
  await requireOperator();
  if (!accountId || !appSlug) return { ok: false, errorMessage: 'conta e app são obrigatórios' };

  const result = await call<{ row: AiUsageRowView }>(`/admin/ai/usage/${action}`, {
    method: 'POST',
    body: { accountId, appSlug },
  });
  if (!result.ok) return result;
  revalidatePath(SETTINGS_PATH);
  return { ok: true, row: result.data.row };
}

/** "Pausar IA": o app do cliente passa a receber `operator_suspended` (AC-gic-18). */
export async function pauseAiUsageAction(accountId: string, appSlug: string): Promise<AiUsageActionResult> {
  return setAiUsagePaused('pause', accountId, appSlug);
}

/** "Retomar IA": volta a atender sem mexer na franquia nem nos extras. */
export async function resumeAiUsageAction(accountId: string, appSlug: string): Promise<AiUsageActionResult> {
  return setAiUsagePaused('resume', accountId, appSlug);
}

/**
 * `<form action>` exige uma action que devolva `void`. Estes invólucros
 * existem só para isso — e para que uma falha vire mensagem na tela em vez de
 * um formulário que parece ter salvado.
 */
export async function saveLlmConnectionFormAction(formData: FormData): Promise<void> {
  const result = await saveLlmConnectionAction(formData);
  if (!result.ok) redirect(`${SETTINGS_PATH}?error=${encodeURIComponent(result.errorMessage ?? 'falha ao salvar')}`);
  redirect(SETTINGS_PATH);
}

export async function deleteLlmConnectionFormAction(formData: FormData): Promise<void> {
  const result = await deleteLlmConnectionAction(formData);
  if (!result.ok) redirect(`${SETTINGS_PATH}?error=${encodeURIComponent(result.errorMessage ?? 'falha ao remover')}`);
  redirect(SETTINGS_PATH);
}
