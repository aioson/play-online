// A superfície pública do gateway montada de verdade — `buildPublicAiApi` com
// a política, o ledger, o limitador, o verificador de prova e as rotas de
// produção —, só com o banco em memória e o provedor gravando as chamadas.
// O log do Fastify vai para um vetor, para os testes procurarem canários nele.

import { InMemoryLlmConnectionStore, LlmConnectionService } from '../../src/llm/connections.js';
import { PrismaAiAccessPolicy } from '../../src/llm/gateway.js';
import type { UsedProofStore, VerifiedProof } from '../../src/llm/proof-verifier.js';
import { AiRateLimiter } from '../../src/llm/rate-limiter.js';
import { UsageLedger, type AccountAppBalance } from '../../src/llm/usage-ledger.js';
import { buildPublicAiApi, type PublicAiDeps } from '../../src/api/public-ai-server.js';
import { APP, ENV, MemoryHostingDb, PROVIDER_KEY, RecordingProvider } from './ai-harness.js';
import { MemoryLedgerStore } from './memory-ledger-store.js';
import { AUDIENCE, makeProofKeys } from './proof-keys.js';

export const CREDENTIAL_KEY = 'vps-credential-key-0123456789abcdef-0123';
/** O IP que o `inject` usa por padrão: a "borda" dos testes. */
export const EDGE_IP = '127.0.0.1';

export class MemoryUsedProofStore implements UsedProofStore {
  readonly used = new Set<string>();

  async markUsed(proof: VerifiedProof): Promise<boolean> {
    if (this.used.has(proof.jti)) return false;
    this.used.add(proof.jti);
    return true;
  }
}

export interface PublicAiHarnessOptions {
  servedApps?: string[];
  ipPerMinute?: number;
  issuePerHour?: number;
  /** Relógio do limitador e da verificação de prova, em milissegundos. */
  now?: () => number;
  /** Troca dependências para os testes de boot (AC-gic-33). */
  override?: Partial<PublicAiDeps>;
}

export async function makePublicAiHarness(options: PublicAiHarnessOptions = {}) {
  const store = new MemoryLedgerStore();
  const db = new MemoryHostingDb(store);
  const ledger = new UsageLedger({ store });
  const servedApps = new Set(options.servedApps ?? [APP]);
  const keys = makeProofKeys();
  const usedProofs = new MemoryUsedProofStore();
  const provider = new RecordingProvider();
  const logLines: string[] = [];

  const connections = new LlmConnectionService({ store: new InMemoryLlmConnectionStore(), env: ENV });
  await connections.create({ provider: 'openai', label: 'Conta do operador', model: 'gpt-4o-mini', apiKey: PROVIDER_KEY });

  const now = options.now;
  const deps: PublicAiDeps = {
    connections,
    provider,
    policy: new PrismaAiAccessPolicy(db, { servedApps }),
    ledger,
    limiter: new AiRateLimiter({
      pairPerMinute: 1_000,
      ipPerMinute: options.ipPerMinute ?? 1_000,
      issuePerHour: options.issuePerHour ?? 100,
      ...(now ? { now } : {}),
    }),
    registry: db,
    servedApps,
    credentialKey: CREDENTIAL_KEY,
    proofs: { keyset: keys.keyset, audience: AUDIENCE, used: usedProofs },
    trustedProxy: [EDGE_IP],
    logger: { level: 'info', stream: { write: (line: string) => void logLines.push(line) } },
    ...(now ? { now: () => new Date(now()) } : {}),
    ...options.override,
  };
  const api = buildPublicAiApi(deps);

  /** Saldo de um (conta, app): assinatura ativa e franquia de 10 por padrão. */
  const seed = (accountId: string, balance: Partial<AccountAppBalance> = {}, appSlug = APP) => {
    store.seed({
      accountId,
      appSlug,
      subscriptionActive: true,
      allowanceTotal: 10,
      cycleStart: new Date('2026-09-01T00:00:00.000Z'),
      cycleEnd: new Date('2026-10-01T00:00:00.000Z'),
      ...balance,
    });
  };

  /** POST vindo da borda, com o IP do cliente em `x-forwarded-for`. */
  const post = (url: string, payload: unknown, clientIp = '198.51.100.10') =>
    api.inject({ method: 'POST', url, payload: payload as Record<string, unknown>, headers: { 'x-forwarded-for': clientIp } });

  const nowSeconds = () => Math.floor((now ? now() : Date.now()) / 1000);

  /** Uma emissão por prova, com a prova certa para (instalação, conta, app). */
  const claim = (
    input: { installationId: string; accountId: string; appSlug?: string },
    clientIp?: string,
  ) => {
    const appSlug = input.appSlug ?? APP;
    const proof = keys.proofFor({ ...input, appSlug }, {}, nowSeconds());
    return post('/ai/credentials/claim', { proof, installationId: input.installationId, appSlug, accountId: input.accountId }, clientIp);
  };

  return { api, db, store, ledger, keys, usedProofs, provider, logLines, deps, seed, post, claim, nowSeconds };
}

export type PublicAiHarness = Awaited<ReturnType<typeof makePublicAiHarness>>;
