// AIOSON Play Online — the HTTP surface of the hosting mode (IF-cloud-09).
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09,
// AC-cloud-11, AC-cloud-15).
//
// Two audiences reach this server, and they are separated by one header:
//
//   - **The operator**, through `x-hosting-api-key`: create a Play for an
//     account, read one, suspend it, resume it, remove it. These are the five
//     endpoints `aioson.com`'s dashboard and `play-hosting` drive, and every one
//     of them is a thin delegation to `TenantProvisioner` — the pipeline, the
//     rollback and the `busy` gate live there and are not re-implemented here.
//   - **The edge**, with no key at all: `GET /edge/ask` (Caddy's on-demand TLS
//     question), `GET /blocked/:slug`, `GET /not-found` and `GET /health`. Caddy
//     cannot send a header on `ask`, and the two pages are what a customer sees
//     when there is no instance to proxy to — a key on either would turn a
//     suspended Play into a blank 401.
//
// The unauthenticated half is deliberately incurious. `ask` answers one bit
// about one hostname the caller already had to know, `/blocked/:slug` says
// nothing about any other tenant, and `/not-found` does not even echo the host
// back. Nothing on this port is published to the internet: the compose file
// binds it to the operator's Docker network, where the edge and the tenants
// live, and the edge is the only thing in front of it.
//
// What this file must never grow: a second copy of the lifecycle. If a handler
// starts deciding *when* something is safe to do, that decision belongs in the
// provisioner, next to the rollback it has to survive.

import { verifySharedSecret } from '@aioson-play-online/core';
import type { DockerCommandRunner } from '@aioson-play-online/core';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import { z } from 'zod';

import { EDGE_PAGE_CONTENT_TYPE, renderNotFoundPage, renderSuspendedPage } from '../edge/pages.js';
import {
  LlmConnectionError,
  isAdminSurfaceEnabled,
  type LlmConnectionService,
} from '../llm/connections.js';
import type { AiAccessClient, AiGateway } from '../llm/gateway.js';
import type { AiUsageDirectory } from '../llm/usage-directory.js';
import type { UsageLedger } from '../llm/usage-ledger.js';
import { HOSTING_API_PORT, isHostAllowed, tenantContainerName } from '../edge/routes.js';
import {
  readContainerEnv,
  sha256,
  type CreateTenantInput,
  type LifecycleFailureReason,
  type LifecycleResult,
  type ProvisionResult,
  type RemoveTenantInput,
  type SuspendTenantInput,
  type TenantProbeLike,
} from '../provisioner.js';
import type { TenantDirectoryLike, TenantHostRecord, TenantRecord } from '../tenant-directory.js';
import { AI_BODY_LIMIT_BYTES, registerInstanceAiRoutes } from './ai-routes.js';
import { badRequest } from './replies.js';

/** The operator's key. Absent or wrong on a lifecycle endpoint means 401. */
export const HOSTING_API_KEY_HEADER = 'x-hosting-api-key';

/**
 * The API binds every interface of its container on purpose: the edge and the
 * `aioson.com` dashboard reach it by container name across the operator's Docker
 * network, and a loopback bind would make it unreachable to both. What keeps it
 * private is the network and the absence of a published port
 * (`docker/hosting/docker-compose.yml`), not the bind address.
 */
export const HOSTING_API_BIND_HOST = '0.0.0.0';

export { HOSTING_API_PORT };

// ---- Dependencies ----------------------------------------------------------

/** The provisioner, as this server uses it. `TenantProvisioner` satisfies it. */
export interface TenantProvisionerLike {
  create(input: CreateTenantInput): Promise<ProvisionResult>;
  suspend(input: SuspendTenantInput): Promise<LifecycleResult>;
  resume(slug: string): Promise<LifecycleResult>;
  remove(input: RemoveTenantInput): Promise<LifecycleResult>;
}

/** The address a tenant is reachable at. `EdgeRouter` satisfies it. */
export interface TenantUrlBuilder {
  tenantUrl(slug: string): string;
}

/**
 * The release version a tenant is running, read from the instance itself.
 *
 * Injected rather than done inline because it is the one read in this file that
 * touches Docker and the network: `GET /tenants/:slug` stays answerable in a
 * test — and stays answerable in production when the daemon is slow — because
 * the lookup is a dependency that may return null.
 */
export type TenantVersionLookup = (tenant: TenantRecord) => Promise<string | null>;

export interface HostingApiDeps {
  /** `HOSTING_API_KEY`; compared in constant time on every lifecycle endpoint. */
  apiKey: string;
  /** The operator's base domain — the second half of the `ask` answer. */
  baseDomain: string;
  /** gateway-ia-central — the AI gateway's public hostname, also allowed by `ask`. */
  publicAiHostname?: string | null;
  provisioner: TenantProvisionerLike;
  directory: TenantDirectoryLike;
  edge: TenantUrlBuilder;
  version?: TenantVersionLookup;
  /**
   * play-online-service Phase 3 (CAP-04) - a oferta de IA do operador.
   * Ausente, as rotas `/ai/*` e `/admin/llm/*` nao sao registradas: uma
   * instalacao que nao vende IA nao ganha superficie para ela.
   */
  ai?: HostingAiDeps;
  /** Passed straight to Fastify; tests use `false`. */
  logger?: FastifyServerOptions['logger'];
}

export interface HostingAiDeps {
  gateway: AiGateway;
  connections: LlmConnectionService;
  /** Registro das credenciais emitidas; o `AiAccessClient` do gateway serve. */
  registry: Pick<AiAccessClient, 'appAiCredential'>;
  /** `false` fora do deployment administrativo (AC-11). */
  adminSurface?: boolean;
  /** play-online-service Phase 4 (CAP-05) - o ledger de respostas. */
  ledger?: UsageLedger;
  /**
   * gateway-ia-central (RULE-gic-17) — os apps que o operador serve. Sem o
   * app aqui, nada é emitido; lista vazia não serve app nenhum.
   */
  servedApps: ReadonlySet<string>;
  /** gateway-ia-central (CAP-gic-operator-usage) — a seção Consumo. */
  usageDirectory?: AiUsageDirectory;
  env?: NodeJS.ProcessEnv;
}

export interface StartHostingApiOptions extends HostingApiDeps {
  host?: string;
  port?: number;
}

// ---- Request bodies --------------------------------------------------------

// snake_case on the way in, because the caller is `aioson.com` and that is the
// casing of every other body it posts (IF-cloud-09).
const createTenantBody = z.object({
  account_id: z.string().trim().min(1),
  account_email: z.string().trim().min(3).email(),
  project_id: z.string().trim().min(1).optional(),
});

const suspendTenantBody = z.object({
  reason: z.string().trim().max(500).optional(),
  /**
   * Stop an instance whose health probe stopped answering. Off by default: the
   * whole point of BR-cloud-17 is that a suspension waits for an install in
   * flight. Without this the escape hatch would exist only in the CLI, and an
   * operator driving the API would have no way to suspend a wedged instance.
   */
  force: z.boolean().optional(),
});

const removeTenantBody = z.object({
  confirm: z.string().optional(),
});

// gateway-ia-central (IF-gic-05) — pausa e retomada pelo operador.
const usagePairBody = z.object({
  accountId: z.string().trim().min(1).max(64),
  appSlug: z.string().trim().min(2).max(64),
});

const llmConnectionBody = z.object({
  provider: z.string().trim().min(2).max(40),
  label: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(120),
  baseUrl: z.string().trim().max(255).nullable().optional(),
  apiKey: z.string().min(1).max(2048).optional(),
  enabled: z.boolean().optional(),
});

// ---- Responses -------------------------------------------------------------

interface TenantView {
  slug: string;
  status: string;
  url: string | null;
  lastError: string | null;
}

interface FullTenantView extends TenantView {
  hosts: TenantHostRecord[];
  version: string | null;
}

/**
 * HTTP for the reasons the provisioner reports. `busy` is 423 Locked because
 * the state is temporary and the caller should try again once the install in
 * flight finishes; `docker` and `edge` are 502 because the failure is in
 * something the hosting mode depends on, not in the request.
 */
const LIFECYCLE_STATUS: Record<LifecycleFailureReason, number> = {
  not_found: 404,
  invalid_state: 409,
  confirm_mismatch: 409,
  busy: 423,
  docker: 502,
  edge: 502,
};

// ---- The server ------------------------------------------------------------

export function buildHostingApi(deps: HostingApiDeps): FastifyInstance {
  const fastify = Fastify({
    logger: deps.logger ?? { level: process.env.LOG_LEVEL ?? 'info' },
    // gateway-ia-central (RULE-gic-16): o teto é declarado, não herdado do
    // padrão do Fastify. Corpo maior é 413 antes de qualquer handler — antes,
    // portanto, de autenticar e de chegar ao provedor.
    bodyLimit: AI_BODY_LIMIT_BYTES,
  });

  // `POST /tenants/:slug/resume` carries no body, and an HTTP client that sends
  // `content-type: application/json` anyway — which most of them do by default —
  // would get a 400 out of Fastify's parser instead of a resumed Play. An empty
  // body reads as an empty object; anything else still has to be valid JSON.
  fastify.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (_request, body, done) => {
      const raw = typeof body === 'string' ? body.trim() : '';
      if (raw === '') return done(null, {});
      try {
        done(null, JSON.parse(raw));
      } catch (error) {
        // Fastify's own parser stamps the status on the error; a bare
        // `SyntaxError` would leave the caller with a 500 for their own typo.
        const failure = error as Error & { statusCode?: number };
        failure.statusCode = 400;
        done(failure, undefined);
      }
    },
  );

  const requireApiKey = makeApiKeyGuard(deps.apiKey);

  const view = (tenant: TenantRecord): TenantView => ({
    slug: tenant.slug,
    status: tenant.status,
    url: deps.edge.tenantUrl(tenant.slug),
    lastError: tenant.lastError,
  });

  // ---- Operator surface (key required) -------------------------------------

  fastify.post('/tenants', async (request, reply) => {
    if (!requireApiKey(request, reply)) return reply;

    const body = createTenantBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);

    const input: CreateTenantInput = {
      accountId: body.data.account_id,
      accountEmail: body.data.account_email,
      ...(body.data.project_id ? { projectId: body.data.project_id } : {}),
    };
    const result = await deps.provisioner.create(input);

    if (result.ok) {
      // 201 only when this call built the Play. A second "Criar meu Play" for
      // the same account is a 200 pointing at the one that already exists —
      // that difference is what RULE-cloud-12 looks like over HTTP.
      return reply.code(result.created ? 201 : 200).send({
        ...view(result.tenant),
        url: result.url,
      });
    }

    // A provisioning failure is a completed request: the pipeline rolled back,
    // nothing was left behind, and the outcome is the body (IF-cloud-09). The
    // dashboard shows `lastError` as the reason (AC-cloud-09), which it could
    // not do if this were a 5xx with an error envelope.
    return reply.code(200).send({
      slug: result.tenant?.slug ?? null,
      status: result.tenant?.status ?? 'failed',
      url: null,
      lastError: result.tenant?.lastError ?? result.message,
      reason: result.reason,
    });
  });

  fastify.get<{ Params: { slug: string } }>('/tenants/:slug', async (request, reply) => {
    if (!requireApiKey(request, reply)) return reply;

    const tenant = await deps.directory.findBySlug(request.params.slug);
    if (!tenant) return notFound(reply, request.params.slug);

    const full: FullTenantView = {
      ...view(tenant),
      hosts: tenant.hosts,
      version: await readVersion(deps, tenant, request),
    };
    return reply.code(200).send(full);
  });

  fastify.post<{ Params: { slug: string } }>('/tenants/:slug/suspend', async (request, reply) => {
    if (!requireApiKey(request, reply)) return reply;

    const body = suspendTenantBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);

    const result = await deps.provisioner.suspend({
      slug: request.params.slug,
      reason: body.data.reason ?? '',
      ...(body.data.force ? { force: true } : {}),
    });
    return sendLifecycle(reply, result, request.params.slug, view);
  });

  fastify.post<{ Params: { slug: string } }>('/tenants/:slug/resume', async (request, reply) => {
    if (!requireApiKey(request, reply)) return reply;

    const result = await deps.provisioner.resume(request.params.slug);
    return sendLifecycle(reply, result, request.params.slug, view);
  });

  fastify.delete<{ Params: { slug: string } }>('/tenants/:slug', async (request, reply) => {
    if (!requireApiKey(request, reply)) return reply;

    // A missing or unreadable body is not a 400 here: it is exactly the case
    // AC-cloud-15 cares about — a removal that was not confirmed — and the
    // provisioner is the one that decides what confirmation means. It answers
    // `confirm_mismatch`, which is the 409 below, and touches nothing.
    const body = removeTenantBody.safeParse(request.body ?? {});
    const confirm = body.success ? (body.data.confirm ?? '') : '';

    const result = await deps.provisioner.remove({ slug: request.params.slug, confirm });
    if (!result.ok) return sendLifecycle(reply, result, request.params.slug, view);

    // `remove` resolves with a null tenant: the row is gone, and so is every
    // route that named it. `removed` is not a `TenantStatus` for that reason —
    // it describes the outcome of this call, not a row anybody can read back.
    return reply.code(200).send({
      slug: request.params.slug,
      status: 'removed',
      url: null,
      lastError: null,
    });
  });

  // ---- Edge surface (no key) -----------------------------------------------

  /**
   * Caddy's on-demand TLS question (RULE-cloud-13). Any 2xx issues a
   * certificate; anything else refuses it. Caddy sends no headers of ours here,
   * which is why this endpoint answers one bit and nothing more: whether *this*
   * hostname belongs to a tenant. It never lists, counts or names one.
   */
  fastify.get<{ Querystring: { domain?: string } }>('/edge/ask', async (request, reply) => {
    reply.header('cache-control', 'no-store');

    const domain = typeof request.query.domain === 'string' ? request.query.domain : '';
    if (!domain) return reply.code(404).send();

    let allowed = false;
    try {
      allowed = await isHostAllowed(deps.directory, domain, deps.baseDomain, {
        publicAiHostname: deps.publicAiHostname ?? null,
      });
    } catch (error) {
      // Refusing while the directory is unreadable is the safe failure: issued
      // certificates keep serving (RULE-cloud-07) and only a brand-new hostname
      // waits for the next request.
      request.log.warn({ err: error }, 'ask: the tenant directory could not be read');
      allowed = false;
    }

    return allowed ? reply.code(200).send() : reply.code(404).send();
  });

  /**
   * The page a suspended Play answers with, in place of its panel (AC-cloud-15).
   * The reason is the operator's own text, kept in the directory and escaped by
   * `renderSuspendedPage`.
   */
  fastify.get<{ Params: { slug: string } }>('/blocked/:slug', async (request, reply) => {
    let tenant: TenantRecord | null = null;
    try {
      tenant = await deps.directory.findBySlug(request.params.slug);
    } catch (error) {
      // The block route exists, so the tenant does. A customer standing in front
      // of it gets the page rather than a stack trace; the reason is what is
      // lost, not the answer.
      request.log.warn({ err: error }, 'blocked: the tenant directory could not be read');
      return sendPage(reply, 503, renderSuspendedPage());
    }

    if (!tenant) return sendPage(reply, 404, renderNotFoundPage());

    // `lastError` carries the suspension reason only while the tenant is
    // suspended; on any other status it is a provisioning failure, which is the
    // operator's to read and not the customer's.
    const reason = tenant.status === 'suspended' ? tenant.lastError : null;
    return sendPage(reply, 503, renderSuspendedPage({ reason }));
  });

  /** Every host that reached no tenant (BR-cloud-12, AC-cloud-11). */
  fastify.get('/not-found', async (_request, reply) => sendPage(reply, 404, renderNotFoundPage()));

  /**
   * Liveness, and only liveness. Deliberately independent of the directory: the
   * container healthcheck hangs off this, and restarting the hosting API
   * because MariaDB is slow would help nobody — the tenants are not in this
   * process's serving path (RULE-cloud-07).
   */
  registerAiRoutes(fastify, deps);

  fastify.get('/health', async () => ({ ok: true, service: 'hosting-api' }));

  return fastify;
}

/** Builds the API and binds it. Returns after Fastify is accepting connections. */
export async function startHostingApi(opts: StartHostingApiOptions): Promise<FastifyInstance> {
  const fastify = buildHostingApi(opts);
  await fastify.listen({
    host: opts.host ?? HOSTING_API_BIND_HOST,
    port: opts.port ?? HOSTING_API_PORT,
  });
  return fastify;
}

/**
 * The default `TenantVersionLookup`: ask the instance what it is running.
 *
 * The version is not a column of the directory on purpose — the instance is the
 * only thing that knows which image it came up with, and a column would start
 * lying the moment an operator recreated a container from a newer tag. The token
 * is read back from the container that carries it and checked against the hash
 * the directory holds, the same way the provisioner and the reconciler do it: a
 * container whose token does not match the row is not the container the row
 * describes, and its version is not this tenant's version.
 *
 * Exported because `play-hosting tenant-list` needs exactly this, and a second
 * implementation of it would be a second thing to keep honest.
 */
export function createTenantVersionLookup(deps: {
  docker: DockerCommandRunner;
  probe: TenantProbeLike;
}): TenantVersionLookup {
  return async (tenant) => {
    if (tenant.status !== 'active') return null;

    const container = tenant.containerRef ?? tenantContainerName(tenant.slug);
    let env: Record<string, string>;
    try {
      env = await readContainerEnv(deps.docker, container);
    } catch {
      return null;
    }

    const token = env.PLAY_PROBE_TOKEN;
    if (!token) return null;
    if (tenant.probeTokenHash && sha256(token) !== tenant.probeTokenHash) return null;

    const result = await deps.probe.health({ host: container, token });
    return result.ok ? result.health.version : null;
  };
}

/**
 * play-online-service Phase 3 (CAP-04, AC-04, AC-08, AC-11) - as duas
 * superficies da oferta de IA, deliberadamente separadas do ciclo de
 * provisionamento acima.
 *
 *   - `/ai/*` e chamada por uma instancia, que autentica com a credencial
 *     restrita que recebeu. Nao aceita a chave de operador: um app que
 *     precisasse dela teria o PaaS inteiro.
 *   - `/admin/llm/*` e do operador, e so existe quando este deployment e o
 *     administrativo. O papel vem do ambiente do servico - nao de query, nao
 *     de cookie, nao de configuracao de tenant.
 */
function registerAiRoutes(fastify: FastifyInstance, deps: HostingApiDeps): void {
  const ai = deps.ai;
  if (!ai) return;

  const env = ai.env ?? process.env;
  const adminSurface = ai.adminSurface ?? isAdminSurfaceEnabled(env);
  const requireApiKey = makeApiKeyGuard(deps.apiKey);

  // ---- Superficie da instancia --------------------------------------------
  // gateway-ia-central: as rotas de instancia moram em `ai-routes.ts`, porque
  // a superficie publica (Fase 3) registra as mesmas. Aqui e a privada, a
  // unica que aceita o token de tenant.
  registerInstanceAiRoutes(
    fastify,
    {
      gateway: ai.gateway,
      ledger: ai.ledger ?? null,
      registry: ai.registry,
      servedApps: ai.servedApps,
      tenantIssuance: { apiKey: deps.apiKey, directory: deps.directory },
    },
    { surface: 'private' },
  );

  // ---- Superficie do operador ---------------------------------------------

  const requireAdmin = (request: FastifyRequest, reply: FastifyReply): boolean => {
    if (!adminSurface) {
      // 404 e nao 403: fora do deployment administrativo a rota simplesmente
      // nao existe, e dizer "proibido" ja contaria que ela existe em algum
      // lugar.
      reply.code(404).send({ error: 'not_found' });
      return false;
    }
    return requireApiKey(request, reply);
  };

  fastify.get('/admin/llm/connections', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    return reply.code(200).send({ connections: await ai.connections.list() });
  });

  fastify.post('/admin/llm/connections', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    const body = llmConnectionBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);
    try {
      return reply.code(201).send({ connection: await ai.connections.create(body.data) });
    } catch (error) {
      return sendConnectionError(reply, error);
    }
  });

  fastify.patch<{ Params: { id: string } }>(
    '/admin/llm/connections/:id',
    async (request, reply) => {
      if (!requireAdmin(request, reply)) return reply;
      const body = llmConnectionBody.partial().safeParse(request.body ?? {});
      if (!body.success) return badRequest(reply, body.error);
      try {
        return reply
          .code(200)
          .send({ connection: await ai.connections.update(request.params.id, body.data) });
      } catch (error) {
        return sendConnectionError(reply, error);
      }
    },
  );

  fastify.delete<{ Params: { id: string } }>(
    '/admin/llm/connections/:id',
    async (request, reply) => {
      if (!requireAdmin(request, reply)) return reply;
      try {
        await ai.connections.remove(request.params.id);
        return reply.code(200).send({ ok: true });
      } catch (error) {
        return sendConnectionError(reply, error);
      }
    },
  );

  // ---- Consumo (gateway-ia-central, IF-gic-05) ----------------------------
  // Uma linha por (conta, app), e a alavanca do operador sobre ela. Mesmo
  // `requireAdmin` das Conexoes LLM: fora do deployment administrativo as
  // rotas nao existem (RULE-gic-11).

  const directory = ai.usageDirectory;
  if (!directory) return;

  fastify.get('/admin/ai/usage', async (request, reply) => {
    if (!requireAdmin(request, reply)) return reply;
    return reply.code(200).send({ rows: await directory.listAccountAppUsage() });
  });

  const setPaused = (paused: boolean) => async (request: FastifyRequest, reply: FastifyReply) => {
    if (!requireAdmin(request, reply)) return reply;
    const body = usagePairBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);

    const row = await directory.setPaused(body.data.accountId, body.data.appSlug, paused);
    if (!row) {
      return reply.code(404).send({ error: 'not_found', message: 'nenhum consumo registrado para esta conta e app' });
    }
    request.log.info(
      { accountId: body.data.accountId, appSlug: body.data.appSlug, paused },
      paused ? 'operator paused AI for account/app' : 'operator resumed AI for account/app',
    );
    return reply.code(200).send({ row });
  };

  fastify.post('/admin/ai/usage/pause', setPaused(true));
  fastify.post('/admin/ai/usage/resume', setPaused(false));
}

/**
 * A mensagem de `no_encryption_key` nomeia a variavel de ambiente do operador;
 * ela e util no log dele e inutil - ou pior - para qualquer outro leitor.
 */
function sendConnectionError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof LlmConnectionError) {
    const status = error.code === 'not_found' ? 404 : error.code === 'invalid_input' ? 400 : 503;
    return reply.code(status).send({ error: error.code, message: error.message });
  }
  return reply.code(500).send({ error: 'internal_error' });
}

// ---- Internals -------------------------------------------------------------

/**
 * Constant-time key check, on `verifySharedSecret` — the repository's one
 * implementation of "compare a secret from a header", already used by the
 * internal API of every instance.
 */
function makeApiKeyGuard(apiKey: string) {
  return (request: FastifyRequest, reply: FastifyReply): boolean => {
    const header = request.headers[HOSTING_API_KEY_HEADER];
    const value = Array.isArray(header) ? header[0] : header;
    if (verifySharedSecret(value, apiKey)) return true;

    reply.code(401).send({ error: 'unauthorized' });
    return false;
  };
}

function sendLifecycle(
  reply: FastifyReply,
  result: LifecycleResult,
  slug: string,
  view: (tenant: TenantRecord) => TenantView,
): FastifyReply {
  if (result.ok) {
    return reply.code(200).send(result.tenant ? view(result.tenant) : { slug, status: 'removed' });
  }
  return reply.code(LIFECYCLE_STATUS[result.reason]).send({
    error: result.reason,
    message: result.message,
    ...(result.tenant ? { slug: result.tenant.slug, status: result.tenant.status } : {}),
  });
}

async function readVersion(
  deps: HostingApiDeps,
  tenant: TenantRecord,
  request: FastifyRequest,
): Promise<string | null> {
  if (!deps.version) return null;
  try {
    return await deps.version(tenant);
  } catch (error) {
    // A tenant that cannot be asked its version is still a tenant the operator
    // has to be able to read.
    request.log.warn({ err: error, slug: tenant.slug }, 'could not read the instance version');
    return null;
  }
}

function notFound(reply: FastifyReply, slug: string): FastifyReply {
  return reply.code(404).send({
    error: 'not_found',
    message: `no Play named '${slug}' is hosted here`,
  });
}

function sendPage(reply: FastifyReply, status: number, html: string): FastifyReply {
  return reply
    .code(status)
    .type(EDGE_PAGE_CONTENT_TYPE)
    .header('cache-control', 'no-store')
    .send(html);
}
