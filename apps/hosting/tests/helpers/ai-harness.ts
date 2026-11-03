// O gateway de IA montado de verdade, só com o banco trocado por memória.
//
// A política (`PrismaAiAccessPolicy`), o ledger, o diretório de consumo, o
// limitador e as rotas HTTP são os de produção; o que é dublê é o cliente
// Prisma, reduzido às tabelas que o gateway toca, e o provedor de IA. É isso
// que deixa as suítes da matriz, dos limites e do consumo provarem as regras
// pelo caminho que uma instância realmente chama — `buildHostingApi` e
// `inject` — em vez de por uma política de mentira.

import type { FastifyServerOptions } from 'fastify';

import { buildHostingApi, type TenantProvisionerLike } from '../../src/api/server.js';
import { InMemoryLlmConnectionStore, LlmConnectionService } from '../../src/llm/connections.js';
import {
  AiGateway,
  PrismaAiAccessPolicy,
  credentialFingerprint,
  hostedCredentialSeal,
  issueAiCredential,
  type AiCredentialClaims,
  type ProviderClient,
  type ProviderRequest,
} from '../../src/llm/gateway.js';
import type { CredentialUpdate, CredentialWhere, InstallationKind } from '../../src/llm/ai-credential.js';
import { AiRateLimiter } from '../../src/llm/rate-limiter.js';
import { AiUsageDirectory } from '../../src/llm/usage-directory.js';
import { UsageLedger, type AccountAppBalance } from '../../src/llm/usage-ledger.js';
import type { TenantDirectoryLike, TenantRecord } from '../../src/tenant-directory.js';
import { MemoryLedgerStore } from './memory-ledger-store.js';

export const API_KEY = 'operator-key-0123456789abcdef';
export const ENCRYPTION_KEY = 'hosting-llm-encryption-key-0123456789';
export const PROVIDER_KEY = 'sk-provedor-do-operador-NUNCA-VAZA-9911';
export const APP = 'atendimento-pwa';
export const ENV = { HOSTING_LLM_ENCRYPTION_KEY: ENCRYPTION_KEY } as unknown as NodeJS.ProcessEnv;

export class RecordingProvider implements ProviderClient {
  requests: ProviderRequest[] = [];
  embeds = 0;
  failWith: Error | null = null;
  reply = 'resposta do provedor';

  async generate(request: ProviderRequest): Promise<string> {
    this.requests.push(request);
    if (this.failWith) throw this.failWith;
    return this.reply;
  }

  async embed(): Promise<number[]> {
    this.embeds += 1;
    if (this.failWith) throw this.failWith;
    return [0.1, 0.2, 0.3];
  }

  get calls(): number {
    return this.requests.length + this.embeds;
  }
}

export interface CredentialRow {
  accountId: string;
  tenantSlug: string | null;
  appSlug: string;
  installationId: string;
  installationKind: InstallationKind;
  accountEmail: string | null;
  credentialHash: string;
  revokedAt: Date | null;
  revokedReason: string | null;
  issuedAt: Date;
  lastUsedAt: Date | null;
  lastRevalidatedAt: Date | null;
}

/** O filtro de `updateMany`/`findMany` com a semântica do Prisma que o código usa. */
export function matchesCredentialWhere(row: CredentialRow, where: CredentialWhere): boolean {
  if (where.credentialHash !== undefined && row.credentialHash !== where.credentialHash) return false;
  if (where.accountId !== undefined && row.accountId !== where.accountId) return false;
  if (where.installationKind !== undefined && row.installationKind !== where.installationKind) return false;
  if (where.revokedAt === null && row.revokedAt !== null) return false;
  const installation = where.installationId;
  if (typeof installation === 'string' && row.installationId !== installation) return false;
  if (typeof installation === 'object' && !installation.in.includes(row.installationId)) return false;
  return true;
}

interface TenantRow {
  accountId: string;
  accountEmail: string;
  slug: string;
  status: string;
}

/**
 * As tabelas que o gateway lê e escreve, em memória, com a semântica do
 * Prisma que o código usa: `updateMany` devolve a contagem, `upsert` troca a
 * linha pela chave única. O saldo e as reservas são os do `MemoryLedgerStore`,
 * para o diretório de consumo ler o mesmo número que o ledger escreveu.
 */
export class MemoryHostingDb {
  readonly credentials: CredentialRow[] = [];
  readonly tenants = new Map<string, TenantRow>();

  constructor(readonly ledgerStore: MemoryLedgerStore) {}

  readonly appAiCredential = {
    findUnique: async (args: { where: { credentialHash: string } }) =>
      this.credentials.find((row) => row.credentialHash === args.where.credentialHash) ?? null,
    upsert: async (args: {
      where: { installationId_appSlug: { installationId: string; appSlug: string } };
      create: Omit<CredentialRow, 'issuedAt' | 'lastUsedAt' | 'lastRevalidatedAt'> & { issuedAt?: Date };
      update: Partial<CredentialRow>;
    }) => {
      const key = args.where.installationId_appSlug;
      const index = this.credentials.findIndex(
        (row) => row.installationId === key.installationId && row.appSlug === key.appSlug,
      );
      if (index >= 0) {
        this.credentials[index] = { ...this.credentials[index]!, ...args.update };
      } else {
        this.credentials.push({ issuedAt: new Date(), lastUsedAt: null, lastRevalidatedAt: null, ...args.create });
      }
    },
    updateMany: async (args: { where: CredentialWhere; data: CredentialUpdate }) => {
      const matches = this.credentials.filter((row) => matchesCredentialWhere(row, args.where));
      for (const row of matches) Object.assign(row, args.data);
      return { count: matches.length };
    },
    // Sem `where`, o diretório de consumo (recentes primeiro); com ele, a
    // consulta da revalidação da posse (vencidas primeiro, nulas antes).
    findMany: async (args?: {
      where?: {
        installationKind?: string;
        revokedAt?: null;
        OR?: Array<{ lastRevalidatedAt: null } | { lastRevalidatedAt: { lt: Date } }>;
      };
      orderBy?: { lastRevalidatedAt?: 'asc'; issuedAt?: 'desc' };
      take?: number;
    }) => {
      const where = args?.where;
      if (!where) return [...this.credentials].sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());
      const due = this.credentials.filter(
        (row) =>
          (where.installationKind === undefined || row.installationKind === where.installationKind) &&
          (where.revokedAt !== null || row.revokedAt === null) &&
          (!where.OR ||
            where.OR.some((clause) =>
              clause.lastRevalidatedAt === null
                ? row.lastRevalidatedAt === null
                : row.lastRevalidatedAt !== null && row.lastRevalidatedAt < clause.lastRevalidatedAt.lt,
            )),
      );
      due.sort((a, b) => (a.lastRevalidatedAt?.getTime() ?? -1) - (b.lastRevalidatedAt?.getTime() ?? -1));
      return due.slice(0, args?.take ?? due.length);
    },
    findFirst: async (args: { where: { accountId: string; appSlug: string } }) =>
      this.credentials.find(
        (row) => row.accountId === args.where.accountId && row.appSlug === args.where.appSlug,
      ) ?? null,
  };

  readonly tenant = {
    findUnique: async (args: { where: { slug: string } }) => this.tenants.get(args.where.slug) ?? null,
    findMany: async (args: { where: { accountId: { in: string[] } } }) =>
      [...this.tenants.values()].filter((tenant) => args.where.accountId.in.includes(tenant.accountId)),
  };

  readonly aiAccountApp = {
    findMany: async () => [...this.ledgerStore.balances.values()].map((balance) => ({ ...balance })),
    findUnique: async (args: { where: { accountId_appSlug: { accountId: string; appSlug: string } } }) => {
      const key = args.where.accountId_appSlug;
      const found = this.ledgerStore.balances.get(`${key.accountId}::${key.appSlug}`);
      return found ? { ...found } : null;
    },
  };

  readonly aiReservation = {
    findMany: async (args: { where: { state: 'reserved' } }) =>
      [...this.ledgerStore.reservations.values()].filter((row) => row.state === args.where.state),
  };

  credentialFor(credential: string): CredentialRow | undefined {
    return this.credentials.find((row) => row.credentialHash === credentialFingerprint(credential));
  }
}

export interface AiHarnessOptions {
  servedApps?: string[];
  pairPerMinute?: number;
  withConnection?: boolean;
  /** `false` monta o gateway sem ledger (RULE-gic-04). */
  withLedger?: boolean;
  adminSurface?: boolean;
  /** Relógio do limitador, em milissegundos. */
  now?: () => number;
  logger?: FastifyServerOptions['logger'];
}

export async function makeAiHarness(options: AiHarnessOptions = {}) {
  const store = new MemoryLedgerStore();
  const db = new MemoryHostingDb(store);
  const ledger = new UsageLedger({ store });
  const servedApps = new Set(options.servedApps ?? [APP]);

  const connections = new LlmConnectionService({ store: new InMemoryLlmConnectionStore(), env: ENV });
  if (options.withConnection !== false) {
    await connections.create({
      provider: 'openai',
      label: 'Conta do operador',
      model: 'gpt-4o-mini',
      apiKey: PROVIDER_KEY,
    });
  }

  const provider = new RecordingProvider();
  const limiter = new AiRateLimiter({
    pairPerMinute: options.pairPerMinute ?? 1_000,
    ipPerMinute: 1_000,
    issuePerHour: 100,
    ...(options.now ? { now: options.now } : {}),
  });
  const warnings: string[] = [];
  const policy = new PrismaAiAccessPolicy(db, { servedApps });
  const gateway = new AiGateway({
    seal: hostedCredentialSeal(API_KEY),
    connections,
    provider,
    policy,
    usage: options.withLedger === false ? null : ledger,
    limiter,
    logger: { warn: (message) => warnings.push(message) },
  });

  const directory = {
    findByAccount: async () => null,
    findBySlug: async (slug: string) => {
      const tenant = db.tenants.get(slug);
      return tenant ? ({ ...tenant, hosts: [] } as unknown as TenantRecord) : null;
    },
    findByHost: async () => null,
    listByStatus: async () => [],
    listAll: async () => [],
  } as unknown as TenantDirectoryLike;

  const api = buildHostingApi({
    apiKey: API_KEY,
    baseDomain: 'play.aioson.com',
    provisioner: {} as unknown as TenantProvisionerLike,
    directory,
    edge: { tenantUrl: (slug: string) => `https://${slug}.play.aioson.com` },
    logger: options.logger ?? false,
    ai: {
      gateway,
      connections,
      registry: db,
      adminSurface: options.adminSurface ?? true,
      env: ENV,
      ...(options.withLedger === false ? {} : { ledger }),
      servedApps,
      usageDirectory: new AiUsageDirectory({ prisma: db, ledger, servedApps }),
    },
  });

  /** Um tenant hospedado ativo, com e-mail no diretório. */
  const addTenant = (slug: string, status = 'active') => {
    db.tenants.set(slug, { slug, status, accountId: `acc-${slug}`, accountEmail: `${slug}@example.com` });
  };

  /** Emite e registra a credencial de um app, como a rota `pts1` faria. */
  const issue = async (tenantSlug: string, overrides: Partial<AiCredentialClaims> = {}) => {
    if (!db.tenants.has(tenantSlug)) addTenant(tenantSlug);
    const claims: AiCredentialClaims = {
      acc: `acc-${tenantSlug}`,
      tenant: tenantSlug,
      app: APP,
      inst: `inst-${tenantSlug}`,
      iat: 1_780_000_000,
      ...overrides,
    };
    return { claims, credential: await issueAiCredential(db, claims, API_KEY) };
  };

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

  const post = (url: string, payload: Record<string, unknown>) =>
    api.inject({ method: 'POST', url, payload });

  return { store, db, ledger, servedApps, connections, provider, limiter, policy, gateway, api, warnings, addTenant, issue, seed, post };
}

export type AiHarness = Awaited<ReturnType<typeof makeAiHarness>>;
