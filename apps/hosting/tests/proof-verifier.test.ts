// gateway-ia-central Phase 3 — a prova de posse do lado do gateway
// (CAP-gic-ownership-proof, AC-gic-06, RULE-gic-15, BR-gic-11).
//
// A chave é gerada no próprio teste. Os casos de "outra conta" e "outra
// instalação" dependem do corpo da emissão e ficam em `public-ai-server.test.ts`;
// aqui estão os que a prova sozinha decide.

import { describe, expect, it } from 'vitest';

import { PrismaUsedProofStore, parseProofKeyset, verifyAiGatewayProof } from '../src/llm/proof-verifier.js';
import { AUDIENCE, makeProofKeys, tamper } from './helpers/proof-keys.js';

const NOW = new Date('2026-09-10T12:00:00.000Z');
const NOW_S = Math.floor(NOW.getTime() / 1000);
const INPUT = { installationId: 'inst-vps-1', accountId: 'usr_dono', appSlug: 'atendimento-pwa' };

describe('verifyAiGatewayProof (AC-gic-06)', () => {
  const keys = makeProofKeys();
  const verify = (envelope: unknown, audience = AUDIENCE, now = NOW) =>
    verifyAiGatewayProof(envelope, { keyset: keys.keyset, audience, now });

  it('AC-gic-06: prova válida devolve instalação, conta, app e jti', () => {
    const result = verify(keys.proofFor(INPUT, { email: 'dona@x.test' }, NOW_S));
    expect(result).toMatchObject({
      ok: true,
      proof: {
        aiosonPlayId: INPUT.installationId,
        accountId: INPUT.accountId,
        appSlug: INPUT.appSlug,
        audience: AUDIENCE,
        expiresAt: NOW_S + 300,
        email: 'dona@x.test',
      },
    });
  });

  it('AC-gic-06: vencida é proof_expired (com folga de 60 s, não mais)', () => {
    const issued = NOW_S - 400;
    const expired = keys.proofFor(INPUT, { iat: issued, exp: issued + 300 }, NOW_S);
    expect(verify(expired)).toEqual({ ok: false, reason: 'proof_expired' });

    const justInside = keys.proofFor(INPUT, { iat: NOW_S - 350, exp: NOW_S - 50 }, NOW_S);
    expect(verify(justInside).ok).toBe(true);
  });

  it('AC-gic-06: adulterada é proof_invalid', () => {
    expect(verify(tamper(keys.proofFor(INPUT, {}, NOW_S)))).toEqual({ ok: false, reason: 'proof_invalid' });
  });

  it('assinada por outra chave, ou com kid desconhecido, é proof_invalid', () => {
    const other = makeProofKeys();
    expect(verify(other.proofFor(INPUT, {}, NOW_S))).toEqual({ ok: false, reason: 'proof_invalid' });
    expect(verify({ ...keys.proofFor(INPUT, {}, NOW_S), kid: 'outra' })).toEqual({ ok: false, reason: 'proof_invalid' });
  });

  it('AC-gic-06: endereçada a outro operador é proof_wrong_audience', () => {
    const elsewhere = keys.proofFor(INPUT, { aud: 'https://ia.concorrente.test' }, NOW_S);
    expect(verify(elsewhere)).toEqual({ ok: false, reason: 'proof_wrong_audience' });
    // A barra final não é outro operador.
    expect(verify(keys.proofFor(INPUT, { aud: `${AUDIENCE}/` }, NOW_S)).ok).toBe(true);
  });

  it('tipo errado, vida longa demais, emitida no futuro ou envelope malformado são proof_invalid', () => {
    const cases: unknown[] = [
      keys.proofFor(INPUT, { typ: 'product_entitlement' }, NOW_S),
      keys.proofFor(INPUT, { iat: NOW_S, exp: NOW_S + 3_600 }, NOW_S),
      keys.proofFor(INPUT, { iat: NOW_S + 600, exp: NOW_S + 900 }, NOW_S),
      { ...keys.proofFor(INPUT, {}, NOW_S), version: 2 },
      { ...keys.proofFor(INPUT, {}, NOW_S), signature: 'curta' },
      'prova',
      null,
    ];
    for (const envelope of cases) {
      expect(verify(envelope)).toEqual({ ok: false, reason: 'proof_invalid' });
    }
  });
});

describe('uso único (AC-gic-06: já usada)', () => {
  it('o segundo INSERT do mesmo jti devolve false; outro erro do banco sobe', async () => {
    const rows = new Set<string>();
    const store = new PrismaUsedProofStore({
      aiUsedProof: {
        create: async ({ data }) => {
          if (data.jti === 'explode') throw new Error('database down');
          if (rows.has(data.jti)) throw Object.assign(new Error('Unique constraint'), { code: 'P2002' });
          rows.add(data.jti);
          return data;
        },
        deleteMany: async () => ({ count: 0 }),
      },
    });
    const proof = {
      jti: 'jti-1',
      aiosonPlayId: 'inst',
      accountId: 'acc',
      appSlug: 'app',
      audience: AUDIENCE,
      issuedAt: NOW_S,
      expiresAt: NOW_S + 300,
      email: null,
    };

    expect(await store.markUsed(proof, NOW)).toBe(true);
    expect(await store.markUsed(proof, NOW)).toBe(false);
    await expect(store.markUsed({ ...proof, jti: 'explode' }, NOW)).rejects.toThrow('database down');
  });

  it('só apaga provas vencidas há mais que a folga', async () => {
    let cutoff: Date | null = null;
    const store = new PrismaUsedProofStore({
      aiUsedProof: {
        create: async () => undefined,
        deleteMany: async ({ where }) => {
          cutoff = where.expiresAt.lt;
          return { count: 3 };
        },
      },
    });
    expect(await store.purgeExpired(NOW)).toBe(3);
    expect(cutoff).toEqual(new Date(NOW.getTime() - 60_000));
  });
});

describe('keyset (HOSTING_AI_PROOF_PUBLIC_KEYS_JSON)', () => {
  it('aceita o formato por kid do Play desktop e recusa o resto dizendo o porquê', () => {
    const keys = makeProofKeys('prod-1');
    expect([...parseProofKeyset(keys.keysetJson).keys()]).toEqual(['prod-1']);
    expect(() => parseProofKeyset('não é json')).toThrow(/JSON/);
    expect(() => parseProofKeyset('{"keys":[]}')).toThrow(/at least one key/);
    expect(() => parseProofKeyset('{"keys":[{"kid":"x","publicKey":"curta"}]}')).toThrow(/raw Ed25519/);
  });
});
