// Uma chave Ed25519 de teste e as provas de posse que o aioson.com assinaria
// com ela — o mesmo envelope `{version, kid, payload, signature}` de
// `lib/ai-gateway-proofs.ts` no aioson-com. A chave nasce aqui; nenhuma chave
// real entra no repositório.

import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';

import { parseProofKeyset, type ProofKeyset } from '../../src/llm/proof-verifier.js';

export const PROOF_KID = 'gic-test-1';
export const AUDIENCE = 'https://ia.operadora.test';

export interface ProofPayload {
  typ: string;
  jti: string;
  aioson_play_id: string;
  account_id: string;
  app_slug: string;
  aud: string;
  iat: number;
  exp: number;
  email?: string;
}

export interface ProofEnvelope {
  version: number;
  kid: string;
  payload: string;
  signature: string;
}

export function makeProofKeys(kid = PROOF_KID) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'jwk' }).x as string;
  const keysetJson = JSON.stringify({ keys: [{ kid, publicKey: raw }] });
  const keyset: ProofKeyset = parseProofKeyset(keysetJson);

  /** Assina um payload inteiro, como o aioson.com. */
  const signPayload = (payload: ProofPayload | Record<string, unknown>, signingKid = kid): ProofEnvelope => {
    const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
    return {
      version: 1,
      kid: signingKid,
      payload: bytes.toString('base64url'),
      signature: sign(null, bytes, privateKey).toString('base64url'),
    };
  };

  /** Uma prova válida agora (`nowSeconds`), com o que o teste quiser trocar. */
  const proofFor = (
    input: { installationId: string; accountId: string; appSlug: string },
    overrides: Partial<ProofPayload> = {},
    nowSeconds = Math.floor(Date.now() / 1000),
  ): ProofEnvelope =>
    signPayload({
      typ: 'ai_gateway_proof',
      jti: randomUUID(),
      aioson_play_id: input.installationId,
      account_id: input.accountId,
      app_slug: input.appSlug,
      aud: AUDIENCE,
      iat: nowSeconds,
      exp: nowSeconds + 300,
      ...overrides,
    });

  return { keysetJson, keyset, signPayload, proofFor, rawPublicKey: raw };
}

/** Troca um caractere do payload sem refazer a assinatura. */
export function tamper(envelope: ProofEnvelope): ProofEnvelope {
  const decoded = JSON.parse(Buffer.from(envelope.payload, 'base64url').toString('utf8')) as ProofPayload;
  const forged = Buffer.from(JSON.stringify({ ...decoded, account_id: `${decoded.account_id}x` })).toString('base64url');
  return { ...envelope, payload: forged };
}
