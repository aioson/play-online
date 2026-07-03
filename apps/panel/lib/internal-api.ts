// Phase 3 (panel-ui-core, slice 32) — fetch-based client for the core
// internal tRPC API at 127.0.0.1:5181.
//
// Architect Phase 3 round 2: panel calls /trpc/* via Server Components /
// Server Actions only (NEVER from Client Components — INTERNAL_API_SECRET
// must not leak to the browser). We use plain fetch instead of the tRPC
// client to avoid bundling AppRouter types into the panel build — Phase 3
// MVP doesn't need end-to-end type-safety yet; slice 33+ may upgrade to a
// shared `@aioson-play-online/core-trpc` package.
//
// tRPC v11 wire format (no transformer): POST { input: ... } / GET ?input=
// Response shape: { result: { data: T } } | { error: { ... } }

const INTERNAL_API_PORT = process.env.INTERNAL_API_PORT ?? '5181';
const INTERNAL_API_BASE = `http://127.0.0.1:${INTERNAL_API_PORT}`;

// SF-04: atribuição de ator derivada da sessão server-side, nunca de payload
// vindo do browser. `session:<sessionId>` resolve 1:1 para o usuário via
// owner_sessions. Fora de request scope (ex.: build) o header é omitido —
// mutations PaaS sem atribuição são rejeitadas pelo core com BAD_REQUEST.
async function resolveActorUser(): Promise<string | undefined> {
  try {
    const { getSession } = await import('./session.js');
    const session = await getSession();
    return session.sessionId ? `session:${session.sessionId}` : undefined;
  } catch {
    return undefined;
  }
}

export interface InternalApiOk<T> {
  ok: true;
  data: T;
}

export interface InternalApiFail {
  ok: false;
  status: number;
  errorMessage: string;
  code?: string;
}

export type InternalApiResult<T> = InternalApiOk<T> | InternalApiFail;

/**
 * Call a tRPC mutation against the core internal API.
 * Server-only — leaks INTERNAL_API_SECRET if called from a Client Component.
 */
export async function mutationCall<T = unknown>(
  procedure: string,
  input: unknown,
): Promise<InternalApiResult<T>> {
  return call(procedure, input, 'POST');
}

/**
 * Call a tRPC query against the core internal API.
 * Same server-only constraint as mutationCall.
 */
export async function queryCall<T = unknown>(
  procedure: string,
  input: unknown,
): Promise<InternalApiResult<T>> {
  return call(procedure, input, 'GET');
}

async function call<T>(
  procedure: string,
  input: unknown,
  method: 'GET' | 'POST',
): Promise<InternalApiResult<T>> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    return {
      ok: false,
      status: 500,
      errorMessage: 'INTERNAL_API_SECRET missing — refusing to call internal API',
    };
  }

  const url =
    method === 'GET'
      ? `${INTERNAL_API_BASE}/trpc/${procedure}?input=${encodeURIComponent(JSON.stringify(input))}`
      : `${INTERNAL_API_BASE}/trpc/${procedure}`;

  const actorUser = await resolveActorUser();

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-internal-auth': secret,
        ...(actorUser ? { 'x-actor-user': actorUser } : {}),
      },
      ...(method === 'POST' ? { body: JSON.stringify(input) } : {}),
      cache: 'no-store',
    });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      errorMessage: `internal API unreachable: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const json = (await safeJson(res)) as TrpcResponse<T> | null;

  if (!res.ok || (json && 'error' in json)) {
    const errJson = json && 'error' in json ? json.error : null;
    return {
      ok: false,
      status: res.status,
      errorMessage: errJson?.message ?? `internal API ${res.status}`,
      ...(errJson?.data?.code !== undefined ? { code: errJson.data.code } : {}),
    };
  }

  if (!json || !json.result) {
    return {
      ok: false,
      status: 500,
      errorMessage: 'malformed tRPC response',
    };
  }

  return { ok: true, data: json.result.data };
}

interface TrpcResponse<T> {
  result?: { data: T };
  error?: { message: string; data?: { code?: string } };
}

async function safeJson(res: Response): Promise<unknown | null> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}
