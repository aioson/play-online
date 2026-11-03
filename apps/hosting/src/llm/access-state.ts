/**
 * gateway-ia-central Phase 1 (CAP-gic-abuse-limits, RULE-gic-14, AC-gic-28) —
 * a matriz estado × rota, normativa e num lugar só.
 *
 * Toda rota pública de IA responde por aqui: o gateway, a reserva e as rotas
 * que contabilizam o que já aconteceu. Espalhar a decisão pelas rotas foi o que
 * deixou `/ai/usage/*` atendendo credencial revogada; com a tabela abaixo, uma
 * célula nova é uma linha, e o teste parametrizado cobre todas.
 *
 * `settle`, `release` e `balance` seguem atendendo com pausa, assinatura
 * inativa ou limite de taxa porque contabilizam entregas que já aconteceram —
 * pausar não confisca nem esquece recibos (D8). Só a credencial revogada fecha
 * tudo.
 */

export type AccessState =
  | 'active'
  | 'exhausted'
  | 'subscription_inactive'
  | 'operator_suspended'
  | 'rate_limited'
  | 'credential_revoked';

export type DeniedAccessState = Exclude<AccessState, 'active'>;

export type AiRoute = 'generate' | 'embed' | 'memory' | 'reserve' | 'settle' | 'release' | 'balance';

/** Por que a credencial não vale. Vai no `detail` de `credential_revoked`. */
export type CredentialState =
  | 'active'
  | 'revoked'
  | 'orphan'
  | 'tenant_inactive'
  | 'ownership_lost'
  | 'app_not_served';

export type RouteAccess =
  | { allowed: true }
  | { allowed: false; reason: DeniedAccessState; status: number };

type RouteGroup = 'generate' | 'embed_memory' | 'reserve' | 'settle_release' | 'balance';

const GROUP: Record<AiRoute, RouteGroup> = {
  generate: 'generate',
  embed: 'embed_memory',
  memory: 'embed_memory',
  reserve: 'reserve',
  settle: 'settle_release',
  release: 'settle_release',
  balance: 'balance',
};

/** `true` = a rota atende naquele estado. A tabela do PRD, linha a linha. */
const ANSWERS: Record<DeniedAccessState, Record<RouteGroup, boolean>> = {
  exhausted: { generate: false, embed_memory: true, reserve: false, settle_release: true, balance: true },
  subscription_inactive: { generate: false, embed_memory: false, reserve: false, settle_release: true, balance: true },
  operator_suspended: { generate: false, embed_memory: false, reserve: false, settle_release: true, balance: true },
  rate_limited: { generate: false, embed_memory: false, reserve: false, settle_release: true, balance: true },
  credential_revoked: { generate: false, embed_memory: false, reserve: false, settle_release: false, balance: false },
};

/**
 * O status de cada recusa. `rate_limited` é 429 em qualquer rota e a
 * credencial revogada é 403 em todas; os demais mantêm o status que cada rota
 * já tinha — 403 no gateway, 409 na reserva — para não quebrar quem já trata.
 */
function statusFor(reason: DeniedAccessState, group: RouteGroup): number {
  if (reason === 'rate_limited') return 429;
  if (reason === 'credential_revoked') return 403;
  return group === 'reserve' ? 409 : 403;
}

export function resolveRouteAccess(state: AccessState, route: AiRoute): RouteAccess {
  if (state === 'active') return { allowed: true };
  const group = GROUP[route];
  if (ANSWERS[state][group]) return { allowed: true };
  return { allowed: false, reason: state, status: statusFor(state, group) };
}

/**
 * Quando mais de uma condição vale ao mesmo tempo, qual estado responde. A
 * ordem vai do mais permanente ao mais passageiro, e cada estado é pelo menos
 * tão restritivo quanto os que vêm depois dele em toda rota — então escolher
 * o primeiro nunca abre uma célula que outro fecharia. A pausa vem antes da
 * assinatura porque assinar não desfaz uma pausa do fornecedor.
 */
export function pickAccessState(conditions: {
  credentialActive: boolean;
  rateLimited?: boolean;
  operatorSuspended?: boolean;
  subscriptionActive?: boolean;
  exhausted?: boolean;
}): AccessState {
  if (!conditions.credentialActive) return 'credential_revoked';
  if (conditions.rateLimited) return 'rate_limited';
  if (conditions.operatorSuspended) return 'operator_suspended';
  if (conditions.subscriptionActive === false) return 'subscription_inactive';
  if (conditions.exhausted) return 'exhausted';
  return 'active';
}

/** Rotas que consomem o limite por (instalação, app) (OQ-2). */
export function isPairLimited(route: AiRoute): boolean {
  const group = GROUP[route];
  return group === 'generate' || group === 'embed_memory' || group === 'reserve';
}
