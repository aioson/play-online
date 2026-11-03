// The scheduled call to an app's route (play-vivo, CAP-pv-app-schedules,
// RULE-pv-02, RULE-pv-13, AC-pv-27, AC-pv-28, AC-pv-31, AC-pv-46).
//
// The target is always `http://127.0.0.1:<the app's own 'default' port in
// app_ports>` plus the declared route. The port never comes from the
// declaration, must fall inside the allocator's app pool and is never the
// core's or Caddy's. The route is re-validated (starts with one `/`, no
// scheme, no backslash, at most 512 chars) and the resolved URL must keep the
// base origin. Redirects are not followed (`redirect: 'manual'`): a 3xx fails
// with `redirect_refused`, so no request ever reaches the redirect target.
// The app's background secret goes in `Authorization: Bearer`; the response
// body is read up to a cap and lands in the run output with the status code,
// with the secret redacted should the app echo it.

import type { PrismaClient } from '@prisma/client';

import { POOLS, type PoolRange } from '../port-allocator/pools.js';

import { PLAY_BACKGROUND_SECRET, type AppSecretReader } from './app-secret.js';
import type { RunExecutionResult, RunExecutor } from './engine.js';
import { RUN_OUTPUT_LIMIT_BYTES, type RunFailureReason } from './types.js';

export const APP_ROUTE_HOST = '127.0.0.1';
export const MAX_APP_ROUTE_LENGTH = 512;
const APP_ROUTE_METHODS = ['POST', 'GET'] as const;
const SECRET_REDACTION = '[segredo omitido]';

/** Why a declared route is unusable, or null when it is a plain local path. */
export function appRouteProblem(route: string | null | undefined): string | null {
  if (typeof route !== 'string' || route.length === 0) return 'a rota está vazia';
  if (route.length > MAX_APP_ROUTE_LENGTH) return `a rota passa de ${MAX_APP_ROUTE_LENGTH} caracteres`;
  if (!route.startsWith('/')) return 'a rota não começa com "/"';
  if (route.startsWith('//')) return 'a rota começa com "//" e apontaria para outro host';
  if (route.includes('\\')) return 'a rota contém "\\"';
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(route)) return 'a rota contém espaço ou caractere de controle';
  return null;
}

export type AppTargetResult = { ok: true; url: URL } | { ok: false; reason: string };

/** Builds the call URL on the app's own port, or says why it is refused. */
export function resolveAppTarget(
  port: number | null | undefined,
  route: string | null | undefined,
  opts: { reservedPorts: readonly number[]; portRange?: PoolRange },
): AppTargetResult {
  const range = opts.portRange ?? POOLS.marketplace;
  if (port == null) return { ok: false, reason: 'o app não tem porta registrada' };
  if (!Number.isInteger(port) || port < range.start || port > range.end) {
    return { ok: false, reason: `a porta ${port} está fora da faixa dos apps (${range.start}-${range.end})` };
  }
  if (opts.reservedPorts.includes(port)) {
    return { ok: false, reason: `a porta ${port} é de um serviço do Play` };
  }
  const problem = appRouteProblem(route);
  if (problem) return { ok: false, reason: problem };
  const base = new URL(`http://${APP_ROUTE_HOST}:${port}`);
  let url: URL;
  try {
    url = new URL(route as string, base);
  } catch {
    return { ok: false, reason: 'a rota não forma um endereço válido' };
  }
  if (url.origin !== base.origin) return { ok: false, reason: 'a rota sai do endereço do app' };
  return { ok: true, url };
}

export interface AppRouteCall {
  appId: string;
  appSlug: string;
  route: string | null;
  method: string;
  runId: string;
  scheduledFor: Date;
  attempt: number;
  signal?: AbortSignal;
}

export interface AppRouteCallerOptions {
  /** The app's 'default' port in app_ports; null when it has none. */
  resolvePort(appId: string): Promise<number | null>;
  secrets: Pick<AppSecretReader, 'read'>;
  /** Ports of the Play's own services (core API, Caddy admin): never called. */
  reservedPorts: readonly number[];
  /** Allowed app ports; the allocator's marketplace pool by default. */
  portRange?: PoolRange;
  fetch?: typeof fetch;
  /** Response body bytes kept in the output. */
  maxBodyBytes?: number;
}

export class AppRouteCaller {
  private readonly opts: AppRouteCallerOptions;
  private readonly fetchImpl: typeof fetch;
  private readonly maxBodyBytes: number;

  constructor(opts: AppRouteCallerOptions) {
    this.opts = opts;
    this.fetchImpl = opts.fetch ?? fetch;
    this.maxBodyBytes = opts.maxBodyBytes ?? RUN_OUTPUT_LIMIT_BYTES;
  }

  async call(input: AppRouteCall): Promise<RunExecutionResult> {
    const method = input.method.toUpperCase();
    if (!(APP_ROUTE_METHODS as readonly string[]).includes(method)) {
      return refused(`Chamada recusada: método ${input.method} não permitido.`);
    }
    const port = await this.opts.resolvePort(input.appId);
    const target = resolveAppTarget(port, input.route, {
      reservedPorts: this.opts.reservedPorts,
      ...(this.opts.portRange ? { portRange: this.opts.portRange } : {}),
    });
    if (!target.ok) return refused(`Chamada recusada: ${target.reason}.`);

    const secret = await this.opts.secrets.read(input.appSlug);
    if (!secret) {
      return failure('error', `Chamada não feita: o app não tem ${PLAY_BACKGROUND_SECRET} no .env.`);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(target.url, {
        method,
        redirect: 'manual',
        headers: {
          authorization: `Bearer ${secret}`,
          'x-play-run-id': input.runId,
          'x-play-scheduled-for': input.scheduledFor.toISOString(),
          'x-play-attempt': String(input.attempt),
        },
        ...(input.signal ? { signal: input.signal } : {}),
      });
    } catch (err) {
      return failure('error', redact(`Sem resposta do app: ${describeFetchError(err)}`, secret));
    }

    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get('location');
      return {
        ok: false,
        httpStatus: response.status,
        failureReason: 'redirect_refused',
        output: redact(
          `Redirecionamento recusado: HTTP ${response.status}${location ? ` para ${location}` : ''}. O Play não segue redirecionamentos.`,
          secret,
        ),
      };
    }

    const body = await readCapped(response, this.maxBodyBytes).catch((err: unknown) => ({
      text: `(corpo não lido: ${describeFetchError(err)})`,
      truncated: false,
    }));
    const ok = response.status >= 200 && response.status < 300;
    const output = redact(`HTTP ${response.status}${body.text ? `\n${body.text}` : ''}`, secret);
    return {
      ok,
      httpStatus: response.status,
      output,
      outputTruncated: body.truncated,
      ...(ok ? {} : { failureReason: 'error' as const }),
    };
  }

  /** The engine executor for origin `app`. */
  executor(): RunExecutor {
    return async ({ run, schedule, attempt, signal }) => {
      if (!schedule) return failure('error', 'A agenda foi removida; nada foi chamado.');
      if (schedule.origin !== 'app' || !run.appId || !run.appSlug) {
        return refused('Chamada recusada: a execução não pertence a um app.');
      }
      // AC-pv-46: the call only ever goes to the port of the app that owns the schedule.
      if (schedule.appId !== run.appId) return refused('Chamada recusada: a agenda é de outro app.');
      return this.call({
        appId: run.appId,
        appSlug: run.appSlug,
        route: schedule.route,
        method: schedule.method,
        runId: run.id,
        scheduledFor: run.scheduledFor,
        attempt,
        signal,
      });
    };
  }
}

function failure(reason: RunFailureReason, output: string): RunExecutionResult {
  return { ok: false, failureReason: reason, output, httpStatus: null };
}

function refused(output: string): RunExecutionResult {
  return failure('target_refused', output);
}

function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join(SECRET_REDACTION) : text;
}

function describeFetchError(err: unknown): string {
  if (err instanceof Error) {
    const cause = (err as Error & { cause?: unknown }).cause;
    if (cause instanceof Error) {
      const code = (cause as Error & { code?: string }).code;
      return code ? `${code} (${cause.message})` : cause.message;
    }
    return err.message;
  }
  return String(err);
}

async function readCapped(response: Response, maxBytes: number): Promise<{ text: string; truncated: boolean }> {
  if (!response.body) return { text: '', truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = maxBytes - size;
    if (value.byteLength > room) {
      if (room > 0) chunks.push(value.subarray(0, room));
      size = maxBytes;
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    size += value.byteLength;
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // `fatal: false` turns a code point cut at the cap into U+FFFD instead of throwing.
  return { text: new TextDecoder('utf-8', { fatal: false }).decode(bytes).trimEnd(), truncated };
}

/** Production port lookup: the app's 'default' row in app_ports. */
export function prismaAppPortResolver(prisma: Pick<PrismaClient, 'appPort'>): (appId: string) => Promise<number | null> {
  return async (appId) => {
    const row = await prisma.appPort.findUnique({
      where: { appId_processName: { appId: BigInt(appId), processName: 'default' } },
      select: { port: true },
    });
    return row?.port ?? null;
  };
}
