import {
  isPairLimited,
  pickAccessState,
  resolveRouteAccess,
  type AiRoute,
  type CredentialState,
  type DeniedAccessState,
} from './access-state.js';
import type { AiAccessPolicy, AiCredentialClaims, CredentialSeal } from './ai-credential.js';
import {
  LlmConnectionError,
  type LlmConnectionService,
  type ResolvedConnection,
} from './connections.js';
import type { RateLimitVerdict } from './rate-limiter.js';
import type { BalanceView, HoldResult } from './usage-ledger.js';

/**
 * play-online-service Phase 3 (CAP-04, AC-04, AC-08, AC-11) — o gateway de IA
 * do operador.
 *
 * Uma instância nunca recebe chave de provedor. Ela apresenta uma credencial
 * de serviço restrita, que só abre este gateway, e pede uma operação de uma
 * lista fechada. Quem escolhe provedor e modelo é o operador, na sua Conexão
 * LLM; quem escolhe conta e app é a credencial, não o corpo da requisição.
 *
 * Três operações, três limites diferentes. `generate` é a resposta comercial.
 * `embed` e `memory` são internas — não contam como resposta ao cliente final,
 * e por isso mesmo têm teto baixo: sem ele, "memória" viraria um gerador de
 * texto grátis por outro nome.
 *
 * A credencial (formatos `pac1`/`pac2`, registro e revogação) mora em
 * `ai-credential.ts`; este arquivo a re-exporta para quem já importava daqui.
 */

export {
  OWNERSHIP_LOST_REASON,
  PrismaAiAccessPolicy,
  credentialFingerprint,
  hostedCredentialSeal,
  issueAiCredential,
  issueVpsAiCredential,
  mintAiCredential,
  mintVpsAiCredential,
  revokeAiCredentialByCredential,
  verifyAiCredential,
  verifyVpsAiCredential,
  vpsCredentialSeal,
  type AiAccessClient,
  type AiAccessPolicy,
  type AiCredentialClaims,
  type AppAiCredentialDelegate,
  type CredentialSeal,
  type PrismaAiAccessPolicyOptions,
} from './ai-credential.js';

export type GatewayOperation = 'generate' | 'embed' | 'memory';

export type GatewayDenialReason =
  | 'unauthenticated'
  | 'credential_revoked'
  | 'operation_not_allowed'
  | 'input_too_large'
  | 'no_connection'
  | 'provider_unavailable'
  /** Franquia e extras esgotados: a IA pausa, o atendimento manual segue. */
  | 'exhausted'
  /** Assinatura inativa nega nova IA, inclusive com extras (AC-19). */
  | 'subscription_inactive'
  /** gateway-ia-central: o operador pausou a IA deste (conta, app). */
  | 'operator_suspended'
  /** gateway-ia-central: limite de chamadas por (instalação, app) excedido. */
  | 'rate_limited';

export interface GatewayGrantedText {
  ok: true;
  operation: GatewayOperation;
  /** Só `generate` é resposta comercial; o resto é operação interna. */
  billable: boolean;
  text: string;
  model: string;
  attribution: { accountId: string; appSlug: string; installationId: string };
  /** Em `generate`: a reserva que cobriu esta geração (OQ-4). */
  reservationId?: string;
}

export interface GatewayGrantedEmbedding {
  ok: true;
  operation: 'embed';
  billable: false;
  embedding: number[];
  model: string;
  attribution: { accountId: string; appSlug: string; installationId: string };
}

export interface GatewayDenied {
  ok: false;
  reason: GatewayDenialReason;
  /** Em `credential_revoked`: por que a credencial não vale (aditivo). */
  detail?: CredentialState;
  /** Em `rate_limited`: segundos até a janela seguinte. */
  retryAfterSeconds?: number;
  /** Mensagem para log do operador. Nunca contém chave nem credencial. */
  message: string;
}

export type GatewayResult = GatewayGrantedText | GatewayGrantedEmbedding | GatewayDenied;

/** Tetos técnicos por operação (AC-08: o cliente não escolhe o próprio limite). */
export const OPERATION_LIMITS: Record<
  GatewayOperation,
  { maxInputChars: number; maxOutputTokens: number }
> = {
  generate: { maxInputChars: 24_000, maxOutputTokens: 1024 },
  embed: { maxInputChars: 8_000, maxOutputTokens: 0 },
  // Extração de memória é uma frase curta sobre o cliente, não um ensaio.
  memory: { maxInputChars: 8_000, maxOutputTokens: 256 },
};

// ---- Provedor ---------------------------------------------------------------

/**
 * Conteúdo de uma mensagem: texto, ou partes tipadas — as duas que o
 * atendimento manda (RULE-gic-16). Qualquer outra forma é recusada na rota com
 * 400, antes de chegar aqui.
 */
export type GatewayContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface GatewayMessage {
  role: 'user' | 'assistant';
  content: string | GatewayContentPart[];
}

export interface ProviderRequest {
  connection: ResolvedConnection;
  systemPrompt: string;
  messages: GatewayMessage[];
  maxOutputTokens: number;
}

export interface ProviderClient {
  generate(request: ProviderRequest): Promise<string>;
  embed(input: { connection: ResolvedConnection; text: string }): Promise<number[]>;
}

const OPENAI_COMPAT_BASE: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  deepseek: 'https://api.deepseek.com/v1',
};

const EMBEDDING_MODEL = 'text-embedding-3-small';

/**
 * Cliente HTTP mínimo, sem SDK: o hosting não precisa carregar dois SDKs para
 * falar o dialeto OpenAI-compat e o da Anthropic, e um cliente próprio mantém
 * a chave dentro deste arquivo.
 */
export class HttpProviderClient implements ProviderClient {
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = fetch) {
    this.fetchImpl = fetchImpl;
  }

  async generate(request: ProviderRequest): Promise<string> {
    const { connection } = request;
    if (connection.provider === 'anthropic') {
      const response = await this.fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': connection.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: connection.model,
          max_tokens: request.maxOutputTokens,
          system: request.systemPrompt,
          messages: request.messages,
        }),
      });
      if (!response.ok) throw new Error(`provider responded ${response.status}`);
      const data = (await response.json()) as { content?: Array<{ type: string; text?: string }> };
      const first = data.content?.find((part) => part.type === 'text');
      return first?.text ?? '';
    }

    const baseUrl = connection.baseUrl ?? OPENAI_COMPAT_BASE[connection.provider];
    if (!baseUrl) throw new Error(`provider ${connection.provider} has no base URL configured`);

    const response = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${connection.apiKey}`,
      },
      body: JSON.stringify({
        model: connection.model,
        max_tokens: request.maxOutputTokens,
        messages: [{ role: 'system', content: request.systemPrompt }, ...request.messages],
      }),
    });
    if (!response.ok) throw new Error(`provider responded ${response.status}`);
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? '';
  }

  async embed(input: { connection: ResolvedConnection; text: string }): Promise<number[]> {
    const baseUrl = input.connection.baseUrl ?? OPENAI_COMPAT_BASE[input.connection.provider] ?? OPENAI_COMPAT_BASE.openai;
    const response = await this.fetchImpl(`${baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.connection.apiKey}`,
      },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: input.text, encoding_format: 'float' }),
    });
    if (!response.ok) throw new Error(`provider responded ${response.status}`);
    const data = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
    return data.data?.[0]?.embedding ?? [];
  }
}

// ---- Gateway ----------------------------------------------------------------

export interface GatewayRequest {
  credential: string;
  operation: GatewayOperation;
  systemPrompt?: string;
  messages?: GatewayMessage[];
  /** Só para `embed`. */
  text?: string;
  /** Em `generate`: a reserva que o app quer que cubra esta geração (OQ-4). */
  reservationId?: string;
}

/**
 * gateway-ia-central (CAP-gic-enforced-metering) — o que o gateway precisa do
 * ledger. `UsageLedger` satisfaz esta interface.
 */
export interface GenerationMeter {
  balance(
    accountId: string,
    appSlug: string,
  ): Promise<Pick<BalanceView, 'subscriptionActive' | 'operatorSuspended' | 'exhausted'>>;
  holdForGeneration(input: {
    accountId: string;
    appSlug: string;
    reservationId?: string | null;
  }): Promise<HoldResult>;
  releaseGeneration(input: { accountId: string; appSlug: string; reservationId: string }): Promise<void>;
}

/** O limite por (instalação, app). `AiRateLimiter` satisfaz esta interface. */
export interface PairRateLimiter {
  hitPair(installationId: string, appSlug: string): RateLimitVerdict;
}

export interface AiGatewayDeps {
  /**
   * Quem assinou a credencial: `pac1` na rede privada, `pac2` na superfície
   * pública (`hostedCredentialSeal` / `vpsCredentialSeal`). Uma superfície
   * aceita um formato só (OQ-6).
   */
  seal: CredentialSeal;
  connections: Pick<LlmConnectionService, 'resolveForGateway'>;
  provider: ProviderClient;
  policy: AiAccessPolicy;
  /**
   * O ledger. Obrigatório de declarar: `null` é uma decisão explícita, e um
   * gateway sem ledger recusa toda `generate` (RULE-gic-04, AC-gic-08) — antes,
   * a ausência significava "responde sem contabilidade", o que numa máquina
   * que o operador não controla é IA de graça.
   */
  usage: GenerationMeter | null;
  limiter: PairRateLimiter;
  /** Log do operador. Nunca recebe prompt, resposta nem credencial. */
  logger?: { warn(message: string): void };
}

/** Resultado de `authorize`: as claims, ou a recusa já com o status da matriz. */
export type AuthorizeResult =
  | { ok: true; claims: AiCredentialClaims }
  | { ok: false; reason: 'unauthenticated' }
  | { ok: false; reason: 'credential_revoked'; detail: CredentialState; status: number }
  | { ok: false; reason: 'rate_limited'; retryAfterSeconds: number; status: number };

const DENIAL_MESSAGES: Record<DeniedAccessState, string> = {
  credential_revoked: 'credencial revogada ou instância inativa',
  rate_limited: 'limite de chamadas por minuto excedido',
  operator_suspended: 'IA pausada pelo operador',
  subscription_inactive: 'assinatura inativa',
  exhausted: 'franquia e extras esgotados',
};

export class AiGateway {
  private readonly deps: AiGatewayDeps;

  constructor(deps: AiGatewayDeps) {
    this.deps = deps;
  }

  /**
   * Só o selo: quem assinou esta credencial. Sem política e sem limite — é o
   * que a revogação precisa, porque revogar o que já está revogado tem de
   * continuar respondendo "confirmado" (RULE-gic-09).
   */
  verifySeal(credential: string): AiCredentialClaims | null {
    return this.deps.seal.verify(credential);
  }

  /**
   * gateway-ia-central (AC-gic-23) — há uma Conexão LLM habilitada que abre?
   * Sem chamar o provedor: é o que o cartão do dono precisa para dizer
   * "Indisponível" em vez de "Ativa" quando o operador não configurou nada.
   */
  async connectionReady(): Promise<boolean> {
    try {
      await this.deps.connections.resolveForGateway();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * A porta de toda rota de instância: selo da credencial, estado dela na
   * política e, nas rotas que consomem IA, o limite por (instalação, app).
   * Conta e app saem daqui, nunca do corpo (AC-08). Recusa por limite não toca
   * no saldo (RULE-gic-07): o ledger nem é consultado.
   */
  async authorize(credential: string, route: AiRoute): Promise<AuthorizeResult> {
    const claims = this.deps.seal.verify(credential);
    if (!claims) return { ok: false, reason: 'unauthenticated' };

    const credentialState = await this.deps.policy.resolve(claims, credential);
    if (credentialState !== 'active') {
      const access = resolveRouteAccess('credential_revoked', route);
      return {
        ok: false,
        reason: 'credential_revoked',
        detail: credentialState,
        status: access.allowed ? 403 : access.status,
      };
    }

    if (isPairLimited(route)) {
      const verdict = this.deps.limiter.hitPair(claims.inst, claims.app);
      if (!verdict.allowed) {
        const access = resolveRouteAccess('rate_limited', route);
        return {
          ok: false,
          reason: 'rate_limited',
          retryAfterSeconds: verdict.retryAfterSeconds,
          status: access.allowed ? 429 : access.status,
        };
      }
    }

    return { ok: true, claims };
  }

  async handle(request: GatewayRequest): Promise<GatewayResult> {
    const limits = OPERATION_LIMITS[request.operation];
    if (!limits) {
      return { ok: false, reason: 'operation_not_allowed', message: 'operação fora da lista permitida' };
    }

    const auth = await this.authorize(request.credential, request.operation);
    if (!auth.ok) return authorizeDenial(auth);
    const { claims } = auth;

    // Tetos antes de qualquer contabilidade: entrada recusada não segura nem
    // consome saldo (RULE-gic-07, AC-gic-31).
    const inputSize = measureInput(request);
    if (inputSize > limits.maxInputChars) {
      return {
        ok: false,
        reason: 'input_too_large',
        message: `entrada de ${inputSize} caracteres excede o limite de ${limits.maxInputChars} para ${request.operation}`,
      };
    }

    const owner = { accountId: claims.acc, appSlug: claims.app };
    const cover = await this.cover(request, owner);
    if (!cover.ok) return cover;

    const result = await this.callProvider(request, claims, limits.maxOutputTokens, cover.reservationId);
    if (!result.ok) {
      // `generate` que não gerou não segura unidade (RULE-gic-05, AC-gic-10).
      if (cover.reservationId && this.deps.usage) {
        await this.deps.usage.releaseGeneration({ ...owner, reservationId: cover.reservationId });
      }
      return result;
    }

    try {
      await this.deps.policy.recordUse?.(request.credential);
    } catch {
      // Último uso é informação para o operador, não condição de resposta.
    }
    return result;
  }

  /**
   * O estado do (conta, app) para esta operação. `generate` sai daqui coberto
   * por uma unidade; embedding e memória só conferem a matriz — seguem com a
   * franquia zerada, senão o atendimento manual perderia busca e contexto
   * junto com a IA (AC-09, AC-17), mas não com pausa nem assinatura inativa,
   * porque aí virariam IA grátis por outro nome (RULE-gic-06).
   */
  private async cover(
    request: GatewayRequest,
    owner: { accountId: string; appSlug: string },
  ): Promise<{ ok: true; reservationId: string | null } | GatewayDenied> {
    const usage = this.deps.usage;
    if (request.operation === 'generate') {
      if (!usage) {
        this.deps.logger?.warn('gateway sem ledger ligado: generate recusado (RULE-gic-04)');
        return { ok: false, reason: 'provider_unavailable', message: 'contabilidade de IA indisponível' };
      }
      const hold = await usage.holdForGeneration({ ...owner, reservationId: request.reservationId ?? null });
      return hold.ok ? { ok: true, reservationId: hold.reservationId } : denied(hold.reason);
    }

    if (usage) {
      const balance = await usage.balance(owner.accountId, owner.appSlug);
      const access = resolveRouteAccess(
        pickAccessState({
          credentialActive: true,
          operatorSuspended: balance.operatorSuspended,
          subscriptionActive: balance.subscriptionActive,
          exhausted: balance.exhausted,
        }),
        request.operation,
      );
      if (!access.allowed) return denied(access.reason);
    }
    return { ok: true, reservationId: null };
  }

  /** Conexão do operador e provedor. Nenhuma recusa daqui carrega chave. */
  private async callProvider(
    request: GatewayRequest,
    claims: AiCredentialClaims,
    maxOutputTokens: number,
    reservationId: string | null,
  ): Promise<GatewayResult> {
    let connection: ResolvedConnection;
    try {
      connection = await this.deps.connections.resolveForGateway();
    } catch (error) {
      const reason: GatewayDenialReason =
        error instanceof LlmConnectionError && error.code === 'no_connection'
          ? 'no_connection'
          : 'provider_unavailable';
      // A mensagem do erro de cifra pode nomear a variável de ambiente; nada
      // disso atravessa para quem chamou.
      return { ok: false, reason, message: 'nenhuma conexão LLM disponível' };
    }

    const attribution = { accountId: claims.acc, appSlug: claims.app, installationId: claims.inst };
    try {
      if (request.operation === 'embed') {
        const embedding = await this.deps.provider.embed({ connection, text: request.text ?? '' });
        return { ok: true, operation: 'embed', billable: false, embedding, model: connection.model, attribution };
      }
      const text = await this.deps.provider.generate({
        connection,
        systemPrompt: request.systemPrompt ?? '',
        messages: request.messages ?? [],
        maxOutputTokens,
      });
      return {
        ok: true,
        operation: request.operation,
        billable: request.operation === 'generate',
        text,
        model: connection.model,
        attribution,
        ...(reservationId ? { reservationId } : {}),
      };
    } catch {
      // O erro do provedor pode carregar a chave em uma URL ou header ecoado.
      return { ok: false, reason: 'provider_unavailable', message: 'provedor de IA indisponível' };
    }
  }
}

function authorizeDenial(auth: Exclude<AuthorizeResult, { ok: true }>): GatewayDenied {
  if (auth.reason === 'unauthenticated') {
    return { ok: false, reason: 'unauthenticated', message: 'credencial de serviço inválida' };
  }
  if (auth.reason === 'credential_revoked') return denied('credential_revoked', { detail: auth.detail });
  return denied('rate_limited', { retryAfterSeconds: auth.retryAfterSeconds });
}

function denied(
  reason: DeniedAccessState,
  extra: { detail?: CredentialState; retryAfterSeconds?: number } = {},
): GatewayDenied {
  return { ok: false, reason, ...extra, message: DENIAL_MESSAGES[reason] };
}

function measureInput(request: GatewayRequest): number {
  if (request.operation === 'embed') return (request.text ?? '').length;
  const prompt = request.systemPrompt ?? '';
  const body = JSON.stringify(request.messages ?? []);
  return prompt.length + body.length;
}
