// AIOSON Play Online — a superfície pública do gateway de IA (IF-gic-01..04).
// gateway-ia-central Phase 3 (CAP-gic-remote-access, CAP-gic-ownership-proof;
// AC-gic-02, AC-gic-06, AC-gic-30, AC-gic-32, AC-gic-33; RULE-gic-15,
// RULE-gic-19, RULE-gic-20).
//
// O que um Play num VPS próprio alcança pela internet, e só isso. Roda num
// processo e container próprios (`hosting-ai`), sem o socket do Docker, sem
// `HOSTING_API_KEY` e sem o bearer do operador: vazar este processo não abre
// o ciclo de vida dos tenants nem forja uma credencial hospedada.
//
// Cinco coisas que ele garante, cada uma por construção:
//
//   - **Só as rotas de app existem.** `/ai/gateway`, `/ai/usage/*`,
//     `/ai/credentials/revoke` e a emissão por prova. Nada de `/admin/*`, da
//     emissão por token de tenant nem de rota de tenant (AC-gic-02).
//   - **Só `pac2`.** O selo desta superfície é o das credenciais de VPS; uma
//     `pac1` hospedada é recusada como credencial inválida (OQ-6).
//   - **Nada de segredo em URL ou log.** Credencial ou prova em query string é
//     400; o log nunca leva query string, corpo ou mensagem de erro que possa
//     ecoar um trecho dele (AC-gic-32).
//   - **Sem CORS.** Nenhuma resposta libera outra origem: o chamador é o core
//     do Play, servidor a servidor, nunca um navegador (AC-gic-32).
//   - **Não sobe incompleto.** Sem ledger, limitador, política de revogação ou
//     verificação de prova, `buildPublicAiApi` recusa montar e diz o que falta
//     (RULE-gic-20, AC-gic-33).

import Fastify, { type FastifyInstance, type FastifyReply, type FastifyServerOptions } from 'fastify';
import { z } from 'zod';

import {
  AiGateway,
  issueVpsAiCredential,
  vpsCredentialSeal,
  type AiAccessClient,
  type AiAccessPolicy,
  type ProviderClient,
} from '../llm/gateway.js';
import { MIN_VPS_CREDENTIAL_KEY_LENGTH } from '../llm/ai-credential.js';
import type { LlmConnectionService } from '../llm/connections.js';
import {
  verifyAiGatewayProof,
  type ProofDenialReason,
  type ProofKeyset,
  type UsedProofStore,
} from '../llm/proof-verifier.js';
import type { AiRateLimiter } from '../llm/rate-limiter.js';
import type { UsageLedger } from '../llm/usage-ledger.js';
import { AI_BODY_LIMIT_BYTES, registerInstanceAiRoutes } from './ai-routes.js';
import { badRequest } from './replies.js';

/** A emissão recebe um envelope pequeno; nada perto do teto das outras rotas. */
const CLAIM_BODY_LIMIT_BYTES = 16_384;

export interface PublicAiDeps {
  connections: Pick<LlmConnectionService, 'resolveForGateway'>;
  provider: ProviderClient;
  /** A política de revogação (`PrismaAiAccessPolicy`). Obrigatória (RULE-gic-20). */
  policy: AiAccessPolicy | null;
  /** O ledger. Obrigatório: sem ele, IA pela internet seria IA sem conta. */
  ledger: UsageLedger | null;
  /** Limites por IP, por (instalação, app) e de emissão. Obrigatório. */
  limiter: AiRateLimiter | null;
  registry: Pick<AiAccessClient, 'appAiCredential'>;
  servedApps: ReadonlySet<string>;
  /** `HOSTING_AI_CREDENTIAL_KEY` — a raiz das `pac2`. */
  credentialKey: string;
  proofs: {
    keyset: ProofKeyset | null;
    /** Origem HTTPS deste gateway: a audiência que a prova precisa trazer. */
    audience: string;
    used: UsedProofStore | null;
  };
  /** Quem pode dizer o IP do cliente (`HOSTING_AI_TRUSTED_PROXY`): a borda. */
  trustedProxy: string[];
  /** Repassado ao Fastify, com os serializers desta superfície por cima. */
  logger?: FastifyServerOptions['logger'];
  now?: () => Date;
}

/** O que falta para a superfície pública subir; vazio quando está completa. */
export function missingPublicAiDependencies(deps: PublicAiDeps): string[] {
  const missing: string[] = [];
  if (!deps.ledger) missing.push('usage ledger');
  if (!deps.limiter) missing.push('rate limiter');
  if (!deps.policy) missing.push('revocation policy');
  if (!deps.proofs.keyset || deps.proofs.keyset.size === 0) missing.push('proof public keys');
  if (!deps.proofs.used) missing.push('used-proof store');
  if (!deps.proofs.audience) missing.push('gateway audience');
  if (deps.credentialKey.length < MIN_VPS_CREDENTIAL_KEY_LENGTH) missing.push('VPS credential key');
  return missing;
}

/** Recusa de boot (RULE-gic-20): o motivo vai para o log do operador. */
export class PublicAiBootError extends Error {
  readonly missing: string[];

  constructor(missing: string[]) {
    super(`the public AI surface will not serve without: ${missing.join(', ')}`);
    this.name = 'PublicAiBootError';
    this.missing = missing;
  }
}

// ---- Corpo da emissão ------------------------------------------------------------

// A prova vai inteira para o verificador: um envelope adulterado precisa ser
// recusado como `proof_invalid`, não como corpo malformado.
const claimBody = z.object({
  proof: z.record(z.unknown()),
  installationId: z.string().trim().min(1).max(64),
  appSlug: z.string().trim().min(2).max(64),
  /** A conta dona que o Play conhece; precisa ser a da prova (AC-gic-06). */
  accountId: z.string().trim().min(1).max(64),
});

type ClaimInput = z.infer<typeof claimBody>;

type ClaimRefusal = {
  ok: false;
  reason: ProofDenialReason | 'app_not_served';
  detail?: 'installation' | 'account' | 'app';
};

const CLAIM_MESSAGES: Record<ClaimRefusal['reason'], string> = {
  proof_invalid: 'prova de posse inválida',
  proof_expired: 'prova de posse vencida',
  proof_reused: 'prova de posse já usada',
  proof_wrong_audience: 'prova de posse endereçada a outro operador',
  proof_mismatch: 'prova de posse de outra instalação, conta ou app',
  app_not_served: 'o operador não serve este app',
};

// ---- O servidor -------------------------------------------------------------------

export function buildPublicAiApi(deps: PublicAiDeps): FastifyInstance {
  const missing = missingPublicAiDependencies(deps);
  if (missing.length > 0) throw new PublicAiBootError(missing);
  const limiter = deps.limiter!;

  const fastify = Fastify({
    logger: publicLogger(deps.logger),
    bodyLimit: AI_BODY_LIMIT_BYTES,
    trustProxy: deps.trustedProxy,
  });

  fastify.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found' }));
  // A mensagem de um erro de parse pode trazer um trecho do corpo — e o
  // corpo carrega a credencial. Nem a resposta nem o log a repetem.
  fastify.setErrorHandler((error: { statusCode?: number; code?: string }, request, reply) => {
    const status = error.statusCode && error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 500;
    request.log.warn({ statusCode: status, code: error.code }, 'public AI request failed');
    return reply.code(status).send({ error: status === 413 ? 'payload_too_large' : status < 500 ? 'invalid_request' : 'internal_error' });
  });

  fastify.addHook('onRequest', async (request, reply) => {
    if (carriesSecretInQuery(request.url)) {
      return reply.code(400).send({
        error: 'credential_in_query',
        message: 'credencial e prova vão no corpo, nunca na URL',
      });
    }
    const verdict = limiter.hitIp(request.ip);
    if (!verdict.allowed) {
      return reply
        .header('retry-after', String(verdict.retryAfterSeconds))
        .code(429)
        .send({ ok: false, reason: 'rate_limited', retryAfterSeconds: verdict.retryAfterSeconds });
    }
    return undefined;
  });

  const gateway = new AiGateway({
    seal: vpsCredentialSeal(deps.credentialKey),
    connections: deps.connections,
    provider: deps.provider,
    policy: deps.policy!,
    usage: deps.ledger,
    limiter,
    logger: { warn: (message) => fastify.log.warn(message) },
  });

  registerInstanceAiRoutes(
    fastify,
    { gateway, ledger: deps.ledger, registry: deps.registry, servedApps: deps.servedApps },
    { surface: 'public' },
  );
  registerClaimRoute(fastify, deps, limiter);
  return fastify;
}

function registerClaimRoute(fastify: FastifyInstance, deps: PublicAiDeps, limiter: AiRateLimiter): void {
  /**
   * IF-gic-03 — a prova de posse vira credencial `pac2`. O limite de emissão é
   * por instalação, com espera que dobra depois de falhas seguidas (AC-gic-30);
   * uma recusa não mexe na credencial em uso da instalação (BR-gic-11).
   */
  fastify.post('/ai/credentials/claim', { bodyLimit: CLAIM_BODY_LIMIT_BYTES }, async (request, reply) => {
    const body = claimBody.safeParse(request.body ?? {});
    if (!body.success) return badRequest(reply, body.error);

    const installationId = body.data.installationId;
    const gate = limiter.issuance.attempt(installationId);
    if (!gate.allowed) return sendRateLimited(reply, gate.retryAfterSeconds);

    const outcome = await claimVpsCredential(deps, body.data);
    if (!outcome.ok) {
      limiter.issuance.recordFailure(installationId);
      // Motivo e ids, nunca a prova (AC-gic-32).
      request.log.info({ reason: outcome.reason, detail: outcome.detail, appSlug: body.data.appSlug }, 'AI credential claim refused');
      return reply.code(403).send({
        ok: false,
        reason: outcome.reason,
        ...(outcome.detail ? { detail: outcome.detail } : {}),
        message: CLAIM_MESSAGES[outcome.reason],
      });
    }

    limiter.issuance.recordSuccess(installationId);
    return reply.code(201).send({ credential: outcome.credential });
  });
}

/**
 * Prova do aioson.com, para este operador, desta instalação, desta conta e
 * deste app; app servido; `jti` nunca visto. Só então a emissão — e conta,
 * instalação e app da credencial saem da prova, não do corpo.
 */
async function claimVpsCredential(
  deps: PublicAiDeps,
  input: ClaimInput,
): Promise<{ ok: true; credential: string } | ClaimRefusal> {
  const now = deps.now?.() ?? new Date();
  const verification = verifyAiGatewayProof(input.proof, {
    keyset: deps.proofs.keyset!,
    audience: deps.proofs.audience,
    now,
  });
  if (!verification.ok) return verification;
  const proof = verification.proof;

  if (proof.aiosonPlayId !== input.installationId) return { ok: false, reason: 'proof_mismatch', detail: 'installation' };
  if (proof.accountId !== input.accountId) return { ok: false, reason: 'proof_mismatch', detail: 'account' };
  if (proof.appSlug !== input.appSlug) return { ok: false, reason: 'proof_mismatch', detail: 'app' };
  // RULE-gic-17: sem o app na lista do operador, nada é emitido.
  if (!deps.servedApps.has(proof.appSlug)) return { ok: false, reason: 'app_not_served' };

  // Por último, para uma prova recusada por outro motivo não ser queimada.
  if (!(await deps.proofs.used!.markUsed(proof, now))) return { ok: false, reason: 'proof_reused' };

  const credential = await issueVpsAiCredential(
    deps.registry,
    {
      acc: proof.accountId,
      inst: proof.aiosonPlayId,
      app: proof.appSlug,
      iat: Math.floor(now.getTime() / 1000),
      email: proof.email,
    },
    deps.credentialKey,
  );
  return { ok: true, credential };
}

function sendRateLimited(reply: FastifyReply, retryAfterSeconds: number): FastifyReply {
  return reply
    .header('retry-after', String(retryAfterSeconds))
    .code(429)
    .send({ ok: false, reason: 'rate_limited', retryAfterSeconds });
}

// ---- Log e URL -------------------------------------------------------------------

const SECRET_QUERY_KEY = /credential|proof|token|secret|key/i;
const SECRET_QUERY_VALUE = /^(pac1|pac2|pts1)\./;

/** Credencial ou prova em query string — pelo nome ou pelo formato do valor. */
export function carriesSecretInQuery(url: string): boolean {
  const index = url.indexOf('?');
  if (index < 0) return false;
  const params = new URLSearchParams(url.slice(index + 1));
  for (const [key, value] of params) {
    if (SECRET_QUERY_KEY.test(key) || SECRET_QUERY_VALUE.test(value)) return true;
  }
  return false;
}

function pathOnly(url: string): string {
  const index = url.indexOf('?');
  return index < 0 ? url : url.slice(0, index);
}

/**
 * O logger do Fastify com os serializers desta superfície: pedido é método,
 * caminho sem query string e IP; resposta é o status. Nenhum cabeçalho, nenhum
 * corpo (AC-gic-32).
 */
function publicLogger(option: FastifyServerOptions['logger']): FastifyServerOptions['logger'] {
  if (option === false) return false;
  const base = typeof option === 'object' && option !== null ? option : { level: process.env.LOG_LEVEL ?? 'info' };
  return {
    ...base,
    serializers: {
      req: (request: { method?: string; url?: string; ip?: string }) => ({
        method: request.method,
        url: pathOnly(request.url ?? ''),
        remoteAddress: request.ip,
      }),
      res: (reply: { statusCode?: number }) => ({ statusCode: reply.statusCode }),
    },
  };
}
