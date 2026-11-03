import { createPublicKey, verify, type KeyObject } from 'node:crypto';

/**
 * gateway-ia-central Phase 3 (CAP-gic-ownership-proof, AC-gic-06, RULE-gic-15,
 * BR-gic-11) — a prova de posse que o aioson.com emite para o gateway.
 *
 * O Play num VPS próprio não pode mandar ao gateway o token de conta do dono
 * (RULE-gic-02), e o gateway não pode acreditar no que o Play diz de si. O que
 * atravessa é um envelope Ed25519 `{version, kid, payload, signature}` — o
 * mesmo formato da evidência de produto do aioson.com —, assinado por uma
 * chave própria e endereçado a um operador (`aud`).
 *
 * Aqui só se confere a prova; quem decide se ela vira credencial é a rota de
 * emissão (`public-ai-server.ts`), que ainda compara instalação, conta e app
 * com o corpo e grava o `jti` para recusar reuso.
 */

export const AI_GATEWAY_PROOF_TYPE = 'ai_gateway_proof';
/** Folga de relógio entre o aioson.com e o gateway. */
export const PROOF_CLOCK_SKEW_SECONDS = 60;
/** O aioson.com emite com 300 s; acima disto a prova não é dele. */
export const PROOF_MAX_LIFETIME_SECONDS = 600;
const ED25519_SIGNATURE_BYTES = 64;
const ED25519_PUBLIC_KEY_BYTES = 32;
const MAX_JTI_LENGTH = 64;

export type ProofDenialReason =
  | 'proof_invalid'
  | 'proof_expired'
  | 'proof_reused'
  | 'proof_wrong_audience'
  | 'proof_mismatch';

export interface VerifiedProof {
  jti: string;
  aiosonPlayId: string;
  accountId: string;
  appSlug: string;
  audience: string;
  issuedAt: number;
  expiresAt: number;
  /** Só quando o operador de destino vende o app (D9). */
  email: string | null;
}

export type ProofKeyset = ReadonlyMap<string, KeyObject>;

export type ProofVerification = { ok: true; proof: VerifiedProof } | { ok: false; reason: ProofDenialReason };

/**
 * `HOSTING_AI_PROOF_PUBLIC_KEYS_JSON` — o mesmo formato por `kid` que o Play
 * desktop embute para a evidência de produto:
 * `{"keys":[{"kid":"…","publicKey":"<Ed25519 cru, base64url>"}]}`.
 *
 * @throws Error com uma mensagem que diz o que está errado, nunca a chave.
 */
export function parseProofKeyset(raw: string): ProofKeyset {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('must be JSON like {"keys":[{"kid":"…","publicKey":"…"}]}');
  }
  const keys = (parsed as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(keys) || keys.length === 0) throw new Error('must list at least one key under "keys"');

  const keyset = new Map<string, KeyObject>();
  for (const entry of keys) {
    const { kid, publicKey } = (entry ?? {}) as { kid?: unknown; publicKey?: unknown };
    if (typeof kid !== 'string' || kid.trim() === '' || typeof publicKey !== 'string') {
      throw new Error('every key needs a "kid" and a "publicKey"');
    }
    if (Buffer.from(publicKey, 'base64url').length !== ED25519_PUBLIC_KEY_BYTES) {
      throw new Error(`key "${kid}" is not a raw Ed25519 public key in base64url`);
    }
    keyset.set(kid, createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKey }, format: 'jwk' }));
  }
  return keyset;
}

/** A origem HTTPS de uma audiência, na forma que o aioson.com assina. */
export function normalizeProofAudience(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function verifyAiGatewayProof(
  envelope: unknown,
  options: { keyset: ProofKeyset; audience: string; now?: Date },
): ProofVerification {
  const payload = readSignedPayload(envelope, options.keyset);
  if (!payload) return { ok: false, reason: 'proof_invalid' };

  const proof = toVerifiedProof(payload);
  if (!proof) return { ok: false, reason: 'proof_invalid' };

  if (normalizeProofAudience(proof.audience) !== normalizeProofAudience(options.audience)) {
    return { ok: false, reason: 'proof_wrong_audience' };
  }

  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  if (proof.issuedAt > nowSeconds + PROOF_CLOCK_SKEW_SECONDS) return { ok: false, reason: 'proof_invalid' };
  if (nowSeconds > proof.expiresAt + PROOF_CLOCK_SKEW_SECONDS) return { ok: false, reason: 'proof_expired' };
  return { ok: true, proof };
}

/** Envelope bem formado, `kid` conhecido e assinatura que confere — senão nulo. */
function readSignedPayload(envelope: unknown, keyset: ProofKeyset): Record<string, unknown> | null {
  if (!envelope || typeof envelope !== 'object') return null;
  const { version, kid, payload, signature } = envelope as Record<string, unknown>;
  if (version !== 1 || typeof kid !== 'string' || typeof payload !== 'string' || typeof signature !== 'string') {
    return null;
  }
  const key = keyset.get(kid);
  if (!key) return null;

  const bytes = Buffer.from(payload, 'base64url');
  const signatureBytes = Buffer.from(signature, 'base64url');
  if (bytes.length === 0 || signatureBytes.length !== ED25519_SIGNATURE_BYTES) return null;
  if (!verify(null, bytes, key, signatureBytes)) return null;

  try {
    const parsed = JSON.parse(bytes.toString('utf8')) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isText = (value: unknown, max = 191): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;

function toVerifiedProof(payload: Record<string, unknown>): VerifiedProof | null {
  const { typ, jti, aioson_play_id, account_id, app_slug, aud, iat, exp, email } = payload;
  if (typ !== AI_GATEWAY_PROOF_TYPE) return null;
  if (!isText(jti, MAX_JTI_LENGTH) || !isText(aioson_play_id, 64) || !isText(account_id, 64)) return null;
  if (!isText(app_slug, 64) || !isText(aud)) return null;
  if (!Number.isInteger(iat) || !Number.isInteger(exp)) return null;
  const issuedAt = iat as number;
  const expiresAt = exp as number;
  if (expiresAt <= issuedAt || expiresAt - issuedAt > PROOF_MAX_LIFETIME_SECONDS) return null;

  return {
    jti,
    aiosonPlayId: aioson_play_id,
    accountId: account_id,
    appSlug: app_slug,
    audience: aud,
    issuedAt,
    expiresAt,
    email: isText(email) ? email : null,
  };
}

// ---- Uso único ----------------------------------------------------------------

/** Grava o `jti`; `false` quando a prova já tinha sido usada. */
export interface UsedProofStore {
  markUsed(proof: VerifiedProof, now: Date): Promise<boolean>;
}

interface UsedProofDelegate {
  create(args: { data: { jti: string; installationId: string; expiresAt: Date; usedAt: Date } }): PromiseLike<unknown>;
  deleteMany(args: { where: { expiresAt: { lt: Date } } }): PromiseLike<{ count: number }>;
}

/**
 * A chave primária em `jti` é o que garante o uso único: duas emissões
 * simultâneas com a mesma prova disputam o mesmo `INSERT`, e só uma passa.
 */
export class PrismaUsedProofStore implements UsedProofStore {
  constructor(private readonly prisma: { aiUsedProof: UsedProofDelegate }) {}

  async markUsed(proof: VerifiedProof, now: Date): Promise<boolean> {
    try {
      await this.prisma.aiUsedProof.create({
        data: {
          jti: proof.jti,
          installationId: proof.aiosonPlayId,
          expiresAt: new Date(proof.expiresAt * 1000),
          usedAt: now,
        },
      });
      return true;
    } catch (error) {
      if ((error as { code?: unknown })?.code === 'P2002') return false;
      throw error;
    }
  }

  /** Uma prova vencida já é recusada por `exp`; a linha dela pode sair. */
  async purgeExpired(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - PROOF_CLOCK_SKEW_SECONDS * 1000);
    const result = await this.prisma.aiUsedProof.deleteMany({ where: { expiresAt: { lt: cutoff } } });
    return result.count;
  }
}
