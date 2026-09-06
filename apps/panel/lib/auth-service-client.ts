import type { FetchLike } from './aioson-com-client.js';
import { prisma } from './db.js';
import { PrismaInstallationStore } from './installation-store.js';
import { resolveOwnerBearer } from './owner-bearer.js';

// auth-servico-embarcado Phase 2 (CAP-ase-owner-handoff, IF-ase-03, IF-ase-04,
// IF-ase-05) — o cliente server-side do Auth embarcado. Toda chamada
// administrativa resolve o Bearer do dono via `resolveOwnerBearer` e envia
// `X-Aioson-Play-Id` da instalação; o Bearer nunca aparece em retorno nem em
// mensagem de erro (RULE-ase-02, AC-ase-09) — as falhas são só a causa tipada.
// `owner-bearer.ts` e `workspace-role.ts` são o padrão seguido: causas em vez
// de boolean, nenhum segredo em nenhum ramo.

export type AuthServiceClientFailure =
  /** Cookie sem `session_id` — ninguém autenticado nesta instalação. */
  | 'no_session'
  /** A sessão do dono venceu ou foi revogada no banco do painel. */
  | 'expired'
  /** `AIOSON_AUTH_URL`, a instalação ou o segredo do Bearer não resolvem. */
  | 'misconfigured'
  /** O Auth não respondeu (rede, timeout, 5xx ou resposta ilegível). */
  | 'unavailable'
  /** O Auth respondeu e recusou (400–499): Bearer inválido, posse, origem. */
  | 'rejected';

export type AuthServiceClientResult<T> =
  | ({ ok: true } & T)
  | { ok: false; reason: AuthServiceClientFailure };

export interface AuthServiceClientOptions {
  baseUrl?: string;
  fetchImpl?: FetchLike;
}

const REQUEST_TIMEOUT_MS = 10_000;

/** Base interna do Auth (`AIOSON_AUTH_URL`), a mesma do instalador. */
function trimmedUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * The public address of the Auth (`https://auth.<domain>`) — what the browser
 * and the installed apps use. Never a loopback address: the bundle runs on
 * the person's machine.
 */
export function authServicePublicUrl(): string | null {
  return trimmedUrl(process.env.AIOSON_AUTH_URL);
}

/**
 * Where the panel's own server-side calls go. The internal address wins when
 * the installer wrote one (`AIOSON_AUTH_INTERNAL_URL`, loopback, no TLS):
 * the public route passes through Caddy, and until its certificate is real —
 * or on a simulation with an internal CA — Node refuses the chain.
 */
export function authServiceBaseUrl(): string | null {
  return trimmedUrl(process.env.AIOSON_AUTH_INTERNAL_URL) ?? authServicePublicUrl();
}

/**
 * Uma origem válida é exatamente `scheme://host[:porta]` em http(s) — nada de
 * caminho, query, credencial ou esquema exótico. A validação roda antes de
 * qualquer requisição: uma origem malformada nunca chega ao Auth (espelha o
 * 422 de IF-ase-04/IF-ase-05).
 */
export function isValidPublicOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  return url.origin === value;
}

type WirePayload = Record<string, unknown>;

type AdminRequestResult =
  | { ok: true; payload: WirePayload }
  | { ok: false; reason: AuthServiceClientFailure };

async function adminRequest(
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
  opts?: AuthServiceClientOptions,
): Promise<AdminRequestResult> {
  const baseUrl = opts?.baseUrl ?? authServiceBaseUrl();
  if (!baseUrl) return { ok: false, reason: 'misconfigured' };

  const bearer = await resolveOwnerBearer();
  if (!bearer.ok) return { ok: false, reason: bearer.reason };

  const installation = await new PrismaInstallationStore(prisma).get();
  if (!installation) return { ok: false, reason: 'misconfigured' };

  const doFetch: FetchLike =
    opts?.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));

  let response: Response;
  try {
    response = await doFetch(`${baseUrl}${path}`, {
      method,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${bearer.bearer}`,
        'x-aioson-play-id': installation.aiosonPlayId,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: 'unavailable' };
  }

  if (!response.ok) {
    // 5xx (inclusive o 503 `validation_unavailable`) é indisponibilidade;
    // 4xx é recusa. O corpo da resposta fica aqui — nenhum detalhe do Auth
    // (muito menos um Bearer ecoado) atravessa na falha.
    return { ok: false, reason: response.status >= 500 ? 'unavailable' : 'rejected' };
  }

  try {
    const payload = (await response.json()) as WirePayload;
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export interface HandoffCode {
  /** Código base64url de uso único; expira em no máximo 120 s (AC-ase-09). */
  code: string;
  expiresInSeconds: number;
}

/**
 * IF-ase-03: pede ao Auth um código de handoff para o dono da sessão atual.
 * O retorno carrega só o código e o TTL — o Bearer que autenticou a emissão
 * fica no servidor do painel (RULE-ase-02).
 */
export async function issueHandoffCode(
  opts?: AuthServiceClientOptions,
): Promise<AuthServiceClientResult<HandoffCode>> {
  const result = await adminRequest('POST', '/api/auth/admin/dashboard-context', undefined, opts);
  if (!result.ok) return result;

  const code = result.payload['owner_context'];
  if (typeof code !== 'string' || code.length === 0) {
    return { ok: false, reason: 'unavailable' };
  }
  const ttl = result.payload['expires_in_seconds'];
  return {
    ok: true,
    code,
    expiresInSeconds: typeof ttl === 'number' ? ttl : 120,
  };
}

export interface CreateBindingInput {
  appSlug: string;
  appName: string;
  acceptedRoles: string[];
  allowedOrigins: string[];
}

/** IF-ase-04: cria (ou reencontra) o vínculo de um app, com as origens. */
export async function createBinding(
  input: CreateBindingInput,
  opts?: AuthServiceClientOptions,
): Promise<AuthServiceClientResult<{ bindingId: string }>> {
  if (!input.allowedOrigins.every(isValidPublicOrigin)) {
    return { ok: false, reason: 'rejected' };
  }

  const result = await adminRequest(
    'POST',
    '/api/auth/admin/bindings',
    {
      app_slug: input.appSlug,
      app_name: input.appName,
      accepted_roles: input.acceptedRoles,
      allowed_origins: input.allowedOrigins,
    },
    opts,
  );
  if (!result.ok) return result;

  const bindingId = result.payload['binding_id'];
  if (typeof bindingId !== 'string' || bindingId.length === 0) {
    return { ok: false, reason: 'unavailable' };
  }
  return { ok: true, bindingId };
}

/**
 * IF-ase-05: substitui as origens permitidas de um vínculo existente. O corpo
 * é `{origins}` e a resposta também — a rota valida
 * `z.object({origins}).strict()`, o mesmo corpo que o gerenciador do Auth
 * envia. `allowed_origins` é o vocabulário da criação (IF-ase-04); aqui ele
 * dava 400 `validation_failed` em toda sincronização (QA-ASE-402).
 */
export async function updateBindingOrigins(
  bindingId: string,
  origins: string[],
  opts?: AuthServiceClientOptions,
): Promise<AuthServiceClientResult<{ origins: string[] }>> {
  if (!origins.every(isValidPublicOrigin)) {
    return { ok: false, reason: 'rejected' };
  }

  const result = await adminRequest(
    'PUT',
    `/api/auth/admin/bindings/${encodeURIComponent(bindingId)}/origins`,
    { origins },
    opts,
  );
  if (!result.ok) return result;

  const normalized = result.payload['origins'];
  return {
    ok: true,
    origins: Array.isArray(normalized)
      ? normalized.filter((origin): origin is string => typeof origin === 'string')
      : origins,
  };
}

export interface AuthServiceReadiness {
  ready: boolean;
  version: string | null;
  databaseProvider: string | null;
}

/**
 * `GET /ready` — a sonda de prontidão que o Auth responde sem Bearer
 * (AC-ase-05). Serve aos fluxos server-side que precisam saber se vale a
 * pena tentar uma chamada administrativa; nenhuma credencial viaja aqui.
 */
export async function getStatus(
  opts?: AuthServiceClientOptions,
): Promise<AuthServiceClientResult<AuthServiceReadiness>> {
  const baseUrl = opts?.baseUrl ?? authServiceBaseUrl();
  if (!baseUrl) return { ok: false, reason: 'misconfigured' };

  const doFetch: FetchLike =
    opts?.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));

  let response: Response;
  try {
    response = await doFetch(`${baseUrl}/ready`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, reason: 'unavailable' };
  }

  if (!response.ok) {
    return { ok: false, reason: response.status >= 500 ? 'unavailable' : 'rejected' };
  }

  let payload: WirePayload;
  try {
    payload = (await response.json()) as WirePayload;
  } catch {
    return { ok: false, reason: 'unavailable' };
  }

  return {
    ok: true,
    ready: payload['status'] === 'ready',
    version: typeof payload['version'] === 'string' ? payload['version'] : null,
    databaseProvider:
      typeof payload['databaseProvider'] === 'string' ? payload['databaseProvider'] : null,
  };
}
