// AIOSON Play Online — as rotas que uma instância chama para usar a IA do
// operador (IF-gic-01, IF-gic-02, IF-gic-04).
// gateway-ia-central Phase 1 (CAP-gic-abuse-limits, CAP-gic-enforced-metering,
// CAP-gic-revocation; RULE-gic-06, RULE-gic-14, RULE-gic-16).
//
// Separadas do servidor de hosting porque vão servir duas superfícies: a
// privada, na rede dos tenants, e — na Fase 3 — a pública, num processo sem
// socket do Docker e sem segredo do operador. As duas registram este mesmo
// arquivo; o que muda é a emissão de credencial, e só a privada aceita o token
// de tenant (`pts1`).
//
// Toda rota passa pela mesma porta (`AiGateway.authorize`): selo da
// credencial, estado dela na política e, nas que consomem IA, o limite por
// (instalação, app). Conta e app saem da credencial, nunca do corpo (AC-08).
// A resposta de cada recusa vem da matriz estado × rota (`access-state.ts`).

import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';

import { resolveRouteAccess, type AiRoute } from '../llm/access-state.js';
import {
  issueAiCredential,
  revokeAiCredentialByCredential,
  type AiAccessClient,
  type AiCredentialClaims,
  type AiGateway,
  type AuthorizeResult,
  type GatewayResult,
} from '../llm/gateway.js';
import type { UsageLedger } from '../llm/usage-ledger.js';
import { verifyTenantServiceToken } from '../provisioner.js';
import type { TenantDirectoryLike } from '../tenant-directory.js';
import { badRequest } from './replies.js';

/** Corpo máximo de qualquer rota do hosting, recusado antes de autenticar (RULE-gic-16). */
export const AI_BODY_LIMIT_BYTES = 1_048_576;

export type AiSurface = 'private' | 'public';

export interface InstanceAiRouteDeps {
  gateway: AiGateway;
  /** Sem ledger as rotas de saldo não existem, e o gateway recusa `generate`. */
  ledger: UsageLedger | null;
  registry: Pick<AiAccessClient, 'appAiCredential'>;
  /** Apps que o operador serve (RULE-gic-17). */
  servedApps: ReadonlySet<string>;
  /**
   * Só na superfície privada: a emissão pelo token de tenant, que nasce do
   * provisionador e nunca atravessa a borda (RULE-gic-19).
   */
  tenantIssuance?: {
    apiKey: string;
    directory: Pick<TenantDirectoryLike, 'findBySlug'>;
  };
}

// ---- Corpos ------------------------------------------------------------------

// Conteúdo: texto, ou as duas partes tipadas que o atendimento manda. Qualquer
// outra forma é 400 antes de chegar ao provedor (RULE-gic-16, AC-gic-31).
const contentPart = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().max(40_000) }),
  z.object({
    type: z.literal('image_url'),
    image_url: z.object({ url: z.string().min(1).max(AI_BODY_LIMIT_BYTES) }),
  }),
]);

const gatewayBody = z.object({
  credential: z.string().min(1).max(4096),
  operation: z.enum(['generate', 'embed', 'memory']),
  systemPrompt: z.string().max(40_000).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.union([z.string().max(40_000), z.array(contentPart).max(50)]),
      }),
    )
    .max(200)
    .optional(),
  text: z.string().max(40_000).optional(),
  reservationId: z.string().trim().min(1).max(128).optional(),
});

const usageBody = z.object({
  credential: z.string().min(1).max(4096),
  reservationId: z.string().trim().min(1).max(128).optional(),
  messageRef: z.string().trim().min(1).max(191).optional(),
});

const revokeBody = z.object({
  credential: z.string().min(1).max(4096),
});

const tenantCredentialBody = z.object({
  /** `pts1.*` - a credencial que o tenant recebeu ao ser provisionado. */
  tenantToken: z.string().min(1).max(4096),
  appSlug: z.string().trim().min(2).max(64),
  installationId: z.string().trim().min(1).max(64),
});

// ---- Rotas -------------------------------------------------------------------

export function registerInstanceAiRoutes(
  fastify: FastifyInstance,
  deps: InstanceAiRouteDeps,
  options: { surface: AiSurface },
): void {
  registerGatewayRoute(fastify, deps.gateway);
  registerCredentialRoutes(fastify, deps, options.surface);
  if (deps.ledger) registerUsageRoutes(fastify, deps.gateway, deps.ledger);
}

function registerGatewayRoute(fastify: FastifyInstance, gateway: AiGateway): void {
  fastify.post('/ai/gateway', async (request, reply) => {
    const body = gatewayBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);

    const result = await gateway.handle(body.data);
    // Recusa e resultado, nao 5xx: a instancia precisa distinguir "sem conexao
    // configurada" de "credencial revogada" para dizer a coisa certa no painel.
    return sendGatewayResult(reply, result);
  });
}

function registerCredentialRoutes(fastify: FastifyInstance, deps: InstanceAiRouteDeps, surface: AiSurface): void {
  /**
   * Revoga pela própria credencial (IF-gic-04). Quem desinstala tem a
   * credencial e mais nada — o token de tenant não existe num VPS, e em
   * hospedagem ele não diria qual das credenciais do app aposentar.
   */
  fastify.post('/ai/credentials/revoke', async (request, reply) => {
    const body = revokeBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);

    if (!deps.gateway.verifySeal(body.data.credential)) {
      return reply.code(401).send({ error: 'unauthorized', message: 'credencial de servico invalida' });
    }
    const { alreadyRevoked } = await revokeAiCredentialByCredential(deps.registry, body.data.credential);
    return reply.code(200).send({ ok: true, alreadyRevoked });
  });

  const issuance = deps.tenantIssuance;
  if (surface !== 'private' || !issuance) return;

  fastify.post('/ai/credentials', async (request, reply) => {
    const body = tenantCredentialBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);

    const tenantClaims = verifyTenantServiceToken(body.data.tenantToken, issuance.apiKey);
    if (!tenantClaims) {
      return reply.code(401).send({ error: 'unauthorized', message: 'tenant service token invalido' });
    }

    // RULE-gic-17: sem o app na lista do operador, nada é emitido — nem
    // para um tenant ativo.
    if (!deps.servedApps.has(body.data.appSlug)) {
      return reply.code(403).send({ error: 'app_not_served', message: 'o operador nao serve este app' });
    }

    const tenant = await issuance.directory.findBySlug(tenantClaims.slug);
    if (!tenant || tenant.status !== 'active') {
      return reply.code(403).send({ error: 'forbidden', message: 'instancia nao esta ativa' });
    }

    const credential = await issueAiCredential(
      deps.registry,
      {
        acc: tenantClaims.accountId,
        tenant: tenantClaims.slug,
        app: body.data.appSlug,
        inst: body.data.installationId,
        iat: Math.floor(Date.now() / 1000),
      },
      issuance.apiKey,
    );

    return reply.code(201).send({ credential });
  });
}

function registerUsageRoutes(fastify: FastifyInstance, gateway: AiGateway, ledger: UsageLedger): void {
  /** Claims da credencial, ou a recusa da matriz já enviada. */
  const authorized = async (
    credential: string,
    route: AiRoute,
    reply: FastifyReply,
  ): Promise<AiCredentialClaims | null> => {
    const auth = await gateway.authorize(credential, route);
    if (auth.ok) return auth.claims;
    sendAuthorizeDenial(reply, auth);
    return null;
  };

  fastify.post('/ai/usage/balance', async (request, reply) => {
    const body = usageBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);
    const claims = await authorized(body.data.credential, 'balance', reply);
    if (!claims) return reply;
    const [balance, connectionReady] = await Promise.all([
      ledger.balance(claims.acc, claims.app),
      gateway.connectionReady(),
    ]);
    return reply.code(200).send({ ok: true, balance, connectionReady });
  });

  fastify.post('/ai/usage/reserve', async (request, reply) => {
    const body = usageBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);
    if (!body.data.reservationId) {
      return reply.code(400).send({ error: 'invalid_request', message: 'reservationId obrigatorio' });
    }
    const claims = await authorized(body.data.credential, 'reserve', reply);
    if (!claims) return reply;

    const result = await ledger.reserve({
      accountId: claims.acc,
      appSlug: claims.app,
      reservationId: body.data.reservationId,
      messageRef: body.data.messageRef ?? null,
    });
    if (result.ok) return reply.code(200).send(result);

    // Recusa e resultado: o app precisa distinguir "esgotado" de "assinatura
    // inativa" de "pausada pelo fornecedor" para dizer a coisa certa e manter
    // o atendimento manual.
    const access = result.reason === 'duplicate_message' ? null : resolveRouteAccess(result.reason, 'reserve');
    return reply.code(access && !access.allowed ? access.status : 409).send(result);
  });

  fastify.post('/ai/usage/settle', async (request, reply) => {
    const body = usageBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);
    const claims = await authorized(body.data.credential, 'settle', reply);
    if (!claims) return reply;

    const result = await ledger.settle({
      accountId: claims.acc,
      appSlug: claims.app,
      ...(body.data.reservationId ? { reservationId: body.data.reservationId } : {}),
      ...(body.data.messageRef ? { messageRef: body.data.messageRef } : {}),
    });
    return reply.code(result.ok ? 200 : 404).send(result);
  });

  fastify.post('/ai/usage/release', async (request, reply) => {
    const body = usageBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);
    if (!body.data.reservationId) {
      return reply.code(400).send({ error: 'invalid_request', message: 'reservationId obrigatorio' });
    }
    const claims = await authorized(body.data.credential, 'release', reply);
    if (!claims) return reply;

    const result = await ledger.release({
      accountId: claims.acc,
      appSlug: claims.app,
      reservationId: body.data.reservationId,
    });
    return reply.code(result.ok ? 200 : 404).send(result);
  });
}

/** A recusa da porta de entrada, no formato de cada motivo (IF-gic-02). */
function sendAuthorizeDenial(reply: FastifyReply, auth: Exclude<AuthorizeResult, { ok: true }>): FastifyReply {
  if (auth.reason === 'unauthenticated') {
    return reply.code(401).send({ error: 'unauthorized', message: 'credencial de servico invalida' });
  }
  if (auth.reason === 'credential_revoked') {
    return reply.code(auth.status).send({
      ok: false,
      reason: 'credential_revoked',
      detail: auth.detail,
      message: 'credencial revogada ou instancia inativa',
    });
  }
  return reply
    .header('retry-after', String(auth.retryAfterSeconds))
    .code(auth.status)
    .send({
      ok: false,
      reason: 'rate_limited',
      retryAfterSeconds: auth.retryAfterSeconds,
      message: 'limite de chamadas por minuto excedido',
    });
}

/** 200 no sucesso, 429 no limite de taxa, 403 em toda outra recusa (IF-gic-01). */
function sendGatewayResult(reply: FastifyReply, result: GatewayResult): FastifyReply {
  if (result.ok) return reply.code(200).send(result);
  if (result.reason === 'rate_limited') {
    return reply
      .header('retry-after', String(result.retryAfterSeconds ?? 60))
      .code(429)
      .send(result);
  }
  return reply.code(403).send(result);
}
