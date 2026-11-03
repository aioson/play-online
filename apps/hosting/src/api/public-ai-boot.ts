// AIOSON Play Online — boot do gateway de IA público (`hosting-ai`).
// gateway-ia-central Phase 3 (CAP-gic-remote-access; RULE-gic-19, RULE-gic-20,
// AC-gic-33).
//
// A mesma imagem do `hosting-api`, outro processo e outro container: este não
// monta o socket do Docker, não lê `HOSTING_API_KEY` nem o bearer do operador,
// e só entra na rede da borda. Por isso ele tem o próprio carregador de
// configuração (`loadPublicAiConfig`) em vez de `loadHostingConfig`, que
// exigiria justamente os segredos que este processo não pode ter.
//
// Duas recusas de boot, as duas com o motivo no log e saída 2:
//
//   - configuração pela metade — o nome de cada variável que falta (AC-gic-33);
//   - dependência ausente — ledger, limitador, política de revogação ou
//     verificação de prova (`missingPublicAiDependencies`, RULE-gic-20).
//
// Nada de reconciliador, feed de concessões ou revalidação aqui: tudo isso usa
// a credencial do operador e continua no `hosting-api`.

import { PrismaClient } from '../../node_modules/.prisma/hosting-client/index.js';
import { HostingConfigError, loadPublicAiConfig, readEnvFile, type PublicAiConfig } from '../config.js';
import { HOSTING_AI_PUBLIC_PORT } from '../edge/routes.js';
import { LlmConnectionService, PrismaLlmConnectionStore } from '../llm/connections.js';
import { HttpProviderClient, PrismaAiAccessPolicy } from '../llm/gateway.js';
import { PrismaUsedProofStore } from '../llm/proof-verifier.js';
import { AiRateLimiter } from '../llm/rate-limiter.js';
import { UsageLedger } from '../llm/usage-ledger.js';
import { PrismaLedgerStore } from '../llm/usage-ledger-prisma.js';
import { PublicAiBootError, buildPublicAiApi } from './public-ai-server.js';

/** Provas vencidas saem da tabela de uso único de tempos em tempos. */
const USED_PROOF_PURGE_INTERVAL_MS = 10 * 60_000;

function readConfig(): PublicAiConfig {
  const envFile = process.env.HOSTING_ENV_FILE?.trim();
  const fromFile = envFile ? readEnvFile(envFile) : {};
  return loadPublicAiConfig({ ...fromFile, ...process.env });
}

async function main(): Promise<void> {
  const config = readConfig();
  const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });

  const servedApps = new Set(config.servedApps);
  if (servedApps.size === 0) {
    console.warn(
      '[hosting-ai] HOSTING_AI_SERVED_APPS esta vazio: nenhum app recebe credencial nem e atendido pela superficie publica.',
    );
  }

  const usedProofs = new PrismaUsedProofStore(prisma);
  const fastify = buildPublicAiApi({
    connections: new LlmConnectionService({
      store: new PrismaLlmConnectionStore(prisma),
      env: { ...process.env, HOSTING_LLM_ENCRYPTION_KEY: config.llmEncryptionKey },
    }),
    provider: new HttpProviderClient(),
    policy: new PrismaAiAccessPolicy(prisma, { servedApps }),
    ledger: new UsageLedger({ store: new PrismaLedgerStore(prisma) }),
    limiter: new AiRateLimiter({
      pairPerMinute: config.pairRatePerMinute,
      ipPerMinute: config.ipRatePerMinute,
      issuePerHour: config.issueRatePerHour,
    }),
    registry: prisma,
    servedApps,
    credentialKey: config.credentialKey,
    proofs: { keyset: config.proofKeyset, audience: config.audience, used: usedProofs },
    trustedProxy: config.trustedProxy,
  });

  await fastify.listen({ host: '0.0.0.0', port: HOSTING_AI_PUBLIC_PORT });
  fastify.log.info(
    { audience: config.audience, servedApps: [...servedApps], keys: [...config.proofKeyset.keys()] },
    'public AI gateway listening',
  );

  const purge = setInterval(() => {
    usedProofs.purgeExpired(new Date()).catch((error: unknown) => {
      fastify.log.warn({ err: error }, 'purging expired proofs failed');
    });
  }, USED_PROOF_PURGE_INTERVAL_MS);
  purge.unref();

  let closing = false;
  const close = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    fastify.log.info({ signal }, 'shutting down the public AI gateway');
    clearInterval(purge);
    await fastify.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.once('SIGINT', () => void close('SIGINT'));
  process.once('SIGTERM', () => void close('SIGTERM'));
}

main().catch((error: unknown) => {
  if (error instanceof HostingConfigError || error instanceof PublicAiBootError) {
    // A configuração do operador, pelo nome do que falta. Sem stack trace.
    console.error(`[hosting-ai] ${error.message}`);
    process.exit(2);
  }
  console.error('[hosting-ai] fatal:', error);
  process.exit(1);
});
