// gateway-ia-central Phase 3 (CAP-gic-ownership-proof; AC-gic-01, AC-gic-07,
// RULE-gic-02, RULE-gic-21) — a prova de posse que acompanha, num VPS, o
// pedido de credencial de IA ao core.
//
// Três passos, na ordem, e nenhum deles lança:
//
//   1. o core diz se há o que provar (`apps.aiProofTarget`): só num VPS com o
//      gateway em `https://`. Hospedado ou sem IA da plataforma: nada;
//   2. o Bearer do dono sai da sessão do painel, como no Catálogo;
//   3. o aioson.com emite a prova para esta instalação, este app e este
//      operador (`requestAiGatewayProof`).
//
// O que desce ao core é a prova — ou por que não houve prova. O Bearer nunca
// entra no input do core, em lugar nenhum (RULE-gic-21). Uma falha em qualquer
// passo não trava a instalação nem a reconexão: o core segue sem credencial e
// o cartão mostra o motivo.

import { requestAiGatewayProof, type AiGatewayProofFailure } from './aioson-com-client.js';
import { queryCall, type InternalApiResult } from './internal-api.js';
import { aiosonComBaseUrl, resolveOwnerBearer, type OwnerBearerResult } from './owner-bearer.js';

export interface AiProofFields {
  aiProof?: string;
  aiProofError?: AiGatewayProofFailure;
}

interface AiProofTarget {
  audience: string;
  aiosonPlayId: string;
}

export interface AiProofDeps {
  queryCall: (procedure: string, input: unknown) => Promise<InternalApiResult<{ target: AiProofTarget | null }>>;
  resolveOwnerBearer: () => Promise<OwnerBearerResult>;
  requestAiGatewayProof: typeof requestAiGatewayProof;
  aiosonComBaseUrl: () => string;
}

// Cada dependência é lida na hora da chamada, não na carga do módulo: quem
// importa as actions sem precisar da prova não paga por ela.
const DEFAULT_DEPS: AiProofDeps = {
  queryCall: (procedure, input) => queryCall<{ target: AiProofTarget | null }>(procedure, input),
  resolveOwnerBearer: () => resolveOwnerBearer(),
  requestAiGatewayProof: (bearer, input, baseUrl, fetchImpl) => requestAiGatewayProof(bearer, input, baseUrl, fetchImpl),
  aiosonComBaseUrl: () => aiosonComBaseUrl(),
};

export async function aiProofFieldsFor(appSlug: string, deps: AiProofDeps = DEFAULT_DEPS): Promise<AiProofFields> {
  try {
    const target = await deps.queryCall('apps.aiProofTarget', {});
    if (!target.ok || !target.data.target) return {};

    const owner = await deps.resolveOwnerBearer();
    if (!owner.ok) return { aiProofError: 'unauthenticated' };

    const proof = await deps.requestAiGatewayProof(
      owner.bearer,
      { aiosonPlayId: target.data.target.aiosonPlayId, appSlug, audience: target.data.target.audience },
      deps.aiosonComBaseUrl(),
    );
    return proof.ok ? { aiProof: proof.proof } : { aiProofError: proof.reason };
  } catch {
    return { aiProofError: 'unavailable' };
  }
}
