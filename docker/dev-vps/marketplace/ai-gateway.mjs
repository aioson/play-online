// gateway-ia-central Fase 3 — as duas rotas do aioson.com de que o gateway de
// IA de um operador depende, simuladas para as lanes deste repositório
// (IF-gic-06, IF-gic-07). O contrato real mora no aioson-com:
// `lib/ai-gateway-proofs.ts` e as rotas `ai-proof` e `ai-gateway/revalidate`.
//
//   POST /api/aioson-play/installations/by-id/{id}/ai-proof
//     Bearer do dono; { app_slug, audience } → 201 { proof, expires_at }.
//     Não registrada ou de outra conta → 404 installation_unavailable, igual.
//   POST /api/aioson-play/ai-gateway/revalidate
//     Bearer do operador; { items: [{ aioson_play_id, account_id }] } → status
//     por item. Modos (`/__ai-mode/{ok|lost|dead}`): `ok` responde a verdade
//     do registro, `lost` diz que toda instalação com vínculo foi removida,
//     `dead` responde 503 — o aioson.com fora do ar.
//   GET /__ai-keyset
//     A chave pública das provas, no formato de `HOSTING_AI_PROOF_PUBLIC_KEYS_JSON`.
//
// A chave de assinatura vem de `MARKETPLACE_AI_PROOF_PRIVATE_KEY` (Ed25519,
// PKCS8 DER em base64) ou nasce no boot — só serve a esta simulação.

import { createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';

const PROOF_TTL_SECONDS = 300;
const MAX_REVALIDATE_ITEMS = 200;
const AI_MODES = new Set(['ok', 'lost', 'dead']);
let aiMode = process.env.MARKETPLACE_AI_MODE ?? 'ok';

const KID = process.env.MARKETPLACE_AI_PROOF_KID ?? 'sim-ai-proof-1';
const PRIVATE_KEY = process.env.MARKETPLACE_AI_PROOF_PRIVATE_KEY
  ? createPrivateKey({ key: Buffer.from(process.env.MARKETPLACE_AI_PROOF_PRIVATE_KEY, 'base64'), format: 'der', type: 'pkcs8' })
  : generateKeyPairSync('ed25519').privateKey;
const KEYSET = {
  keys: [{ kid: KID, publicKey: createPublicKey(PRIVATE_KEY).export({ format: 'jwk' }).x }],
};

/**
 * Operadores registrados (`AI_GATEWAY_OPERATORS` do aioson.com), por audiência.
 * Sem a variável, a simulação aceita qualquer origem HTTPS e qualquer Bearer
 * na revalidação — o bastante para a bancada, sem obrigar a configurar a
 * conta do operador.
 */
const OPERATORS = parseOperators(process.env.MARKETPLACE_AI_GATEWAY_OPERATORS);

/** `aiosonPlayId audience appSlug` → { aiosonPlayId, userId, audience }. */
const links = new Map();

function parseOperators(raw) {
  if (!raw) return null;
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((entry) => typeof entry?.audience === 'string') : null;
  } catch {
    return null;
  }
}

function httpsOrigin(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== 'https:' || (url.pathname !== '/' && url.pathname !== '')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function knownAudience(value) {
  const origin = httpsOrigin(value);
  if (!origin) return null;
  if (!OPERATORS) return origin;
  return OPERATORS.some((entry) => httpsOrigin(entry.audience) === origin) ? origin : null;
}

function audiencesOf(account) {
  if (!OPERATORS) return null; // todas
  return OPERATORS.filter((entry) => entry.operatorUserId === account).map((entry) => httpsOrigin(entry.audience));
}

function signProof(payload) {
  const bytes = Buffer.from(JSON.stringify(payload), 'utf8');
  return { version: 1, kid: KID, payload: bytes.toString('base64url'), signature: sign(null, bytes, PRIVATE_KEY).toString('base64url') };
}

/**
 * Trata as rotas de IA; devolve `true` quando a requisição era dela.
 * `ctx`: { path, bearer, account, installations, json, withJsonBody, log }.
 */
export function handleAiGatewayRoute(req, res, ctx) {
  const { path, json } = ctx;

  if (path.startsWith('/__ai-mode/')) {
    const next = decodeURIComponent(path.slice('/__ai-mode/'.length));
    if (!AI_MODES.has(next)) {
      json(res, 400, { error: `modo de IA desconhecido: ${next}`, known: [...AI_MODES] });
      return true;
    }
    aiMode = next;
    ctx.log(`modo da revalidação de IA → ${aiMode}`);
    json(res, 200, { mode: aiMode });
    return true;
  }

  if (path === '/__ai-keyset') {
    json(res, 200, KEYSET);
    return true;
  }

  const proofRoute = path.match(/^\/api\/aioson-play\/installations\/by-id\/([^/]+)\/ai-proof$/);
  if (proofRoute && req.method === 'POST') {
    issueProof(req, res, ctx, decodeURIComponent(proofRoute[1]));
    return true;
  }

  if (path === '/api/aioson-play/ai-gateway/revalidate' && req.method === 'POST') {
    revalidate(req, res, ctx);
    return true;
  }
  return false;
}

function issueProof(req, res, ctx, aiosonPlayId) {
  const { json } = ctx;
  if (!ctx.bearer) return json(res, 401, { error: 'invalid_or_expired_token' });
  ctx.withJsonBody(req, (body) => {
    const appSlug = typeof body?.app_slug === 'string' ? body.app_slug : '';
    if (!/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/.test(appSlug)) return json(res, 400, { error: 'invalid_request' });
    const audience = knownAudience(body?.audience);
    if (!audience) return json(res, 400, { error: 'operator_unknown' });

    const installation = ctx.installations.get(aiosonPlayId);
    // Não registrada ou de outra conta: a mesma resposta (AC-gic-30).
    if (!installation || installation.ownerUserId !== ctx.account) {
      return json(res, 404, { error: 'installation_unavailable' });
    }

    const iat = Math.floor(Date.now() / 1000);
    const proof = signProof({
      typ: 'ai_gateway_proof',
      jti: randomUUID(),
      aioson_play_id: aiosonPlayId,
      account_id: ctx.account,
      app_slug: appSlug,
      aud: audience,
      iat,
      exp: iat + PROOF_TTL_SECONDS,
      ...(installation.ownerEmail ? { email: installation.ownerEmail } : {}),
    });
    links.set(`${aiosonPlayId} ${audience} ${appSlug}`, { aiosonPlayId, userId: ctx.account, audience });
    ctx.log(`prova de posse emitida — instalação ${aiosonPlayId}, app ${appSlug}, para ${audience}`);
    return json(res, 201, { proof, expires_at: new Date((iat + PROOF_TTL_SECONDS) * 1000).toISOString() });
  });
}

function revalidate(req, res, ctx) {
  const { json } = ctx;
  if (!ctx.bearer) return json(res, 401, { error: 'invalid_or_expired_token' });
  const audiences = audiencesOf(ctx.account);
  if (audiences && audiences.length === 0) return json(res, 403, { error: 'not_an_operator' });
  if (aiMode === 'dead') return json(res, 503, { error: 'database_unavailable' });

  ctx.withJsonBody(req, (body) => {
    const items = Array.isArray(body?.items) ? body.items : null;
    if (!items || items.length > MAX_REVALIDATE_ITEMS) return json(res, 400, { error: 'invalid_request' });

    const answer = items.map((item) => {
      const aiosonPlayId = String(item?.aioson_play_id ?? '');
      const accountId = String(item?.account_id ?? '');
      const linked = [...links.values()].some(
        (link) =>
          link.aiosonPlayId === aiosonPlayId &&
          link.userId === accountId &&
          (!audiences || audiences.includes(link.audience)),
      );
      if (!linked) return { aioson_play_id: aiosonPlayId, account_id: accountId, status: 'unknown' };
      if (aiMode === 'lost') return { aioson_play_id: aiosonPlayId, account_id: accountId, status: 'lost' };
      const installation = ctx.installations.get(aiosonPlayId);
      const active = installation && installation.ownerUserId === accountId;
      return { aioson_play_id: aiosonPlayId, account_id: accountId, status: active ? 'active' : 'lost' };
    });
    ctx.log(`revalidação de posse (${aiMode}): ${answer.map((item) => item.status).join(', ') || 'nada'}`);
    return json(res, 200, { items: answer });
  });
}
