/**
 * gateway-ia-central Phase 1 (CAP-gic-operator-usage, AC-gic-18, AC-gic-19,
 * AC-gic-20) — o consumo por (conta, app), como o operador precisa ver.
 *
 * O saldo mora em `ai_account_apps`, as instalações em `app_ai_credentials` e
 * o e-mail no diretório de tenants. Nenhuma das três tabelas sozinha responde
 * "quem está usando o quê"; este módulo junta as três numa linha por (conta,
 * app), com as instalações dela.
 *
 * O que nunca entra aqui: prompt, resposta ou qualquer trecho de conversa
 * (RULE-gic-10). O gateway não grava esse conteúdo, e a linha é montada só de
 * contadores, datas e identificadores.
 */

import type { BalanceView } from './usage-ledger.js';

export type UsageRowState = 'active' | 'paused' | 'subscription_inactive' | 'exhausted' | 'revoked';

export interface UsageInstallationView {
  /** `hosted` = tenant do modo hospedagem; `vps` = Play em VPS próprio. */
  kind: 'hosted' | 'vps';
  /** Slug do tenant (hospedada) ou id da instalação (VPS). */
  label: string;
  lastUsedAt: Date | null;
  /** Credencial revogada, ou tenant fora do ar. */
  revoked: boolean;
}

export interface AccountAppUsageRow {
  accountId: string;
  /** Do diretório de tenants (hospedado) ou da prova (VPS, D9); `null` quando não se conhece. */
  email: string | null;
  appSlug: string;
  installations: UsageInstallationView[];
  allowanceTotal: number;
  allowanceRemaining: number;
  extraRemaining: number;
  pendingDeliveries: number;
  lastUsedAt: Date | null;
  state: UsageRowState;
}

// ---- Prisma-facing structural types -------------------------------------------
//
// Delegates à mão, como no resto de `apps/hosting`: o cliente gerado tem
// assinaturas genéricas demais para um tipo estrutural simples.

interface BalanceRow {
  accountId: string;
  appSlug: string;
  allowanceTotal: number;
  allowanceUsed: number;
  extraRemaining: number;
  subscriptionActive: boolean;
  operatorSuspendedAt: Date | null;
}

interface CredentialRow {
  accountId: string;
  tenantSlug: string | null;
  appSlug: string;
  installationId: string;
  /** Só numa credencial de VPS cuja prova trouxe o e-mail (D9). */
  accountEmail?: string | null;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
}

interface TenantRow {
  accountId: string;
  accountEmail: string;
  slug: string;
  status: string;
}

export interface UsageDirectoryClient {
  aiAccountApp: {
    findMany(args: { orderBy: { updatedAt: 'desc' } }): PromiseLike<BalanceRow[]>;
    findUnique(args: {
      where: { accountId_appSlug: { accountId: string; appSlug: string } };
    }): PromiseLike<BalanceRow | null>;
  };
  appAiCredential: {
    findMany(args: { orderBy: { issuedAt: 'desc' } }): PromiseLike<CredentialRow[]>;
    findFirst(args: { where: { accountId: string; appSlug: string } }): PromiseLike<CredentialRow | null>;
  };
  aiReservation: {
    findMany(args: { where: { state: 'reserved' } }): PromiseLike<Array<{ accountId: string; appSlug: string }>>;
  };
  tenant: {
    findMany(args: { where: { accountId: { in: string[] } } }): PromiseLike<TenantRow[]>;
  };
}

export interface AiUsageDirectoryDeps {
  prisma: UsageDirectoryClient;
  /** A pausa passa pelo ledger: é ele que a matriz consulta. */
  ledger: {
    setOperatorSuspended(input: { accountId: string; appSlug: string; suspended: boolean }): Promise<BalanceView>;
  };
  servedApps: ReadonlySet<string>;
}

export class AiUsageDirectory {
  private readonly deps: AiUsageDirectoryDeps;

  constructor(deps: AiUsageDirectoryDeps) {
    this.deps = deps;
  }

  /**
   * Uma linha por (conta, app): quem assinou e ainda não instalou aparece
   * sem instalações; quem instalou e ainda não assinou aparece com saldo zero
   * e assinatura inativa. As duas coisas são o que o operador precisa ver.
   */
  async listAccountAppUsage(): Promise<AccountAppUsageRow[]> {
    const [balances, credentials, reserved] = await Promise.all([
      this.deps.prisma.aiAccountApp.findMany({ orderBy: { updatedAt: 'desc' } }),
      this.deps.prisma.appAiCredential.findMany({ orderBy: { issuedAt: 'desc' } }),
      this.deps.prisma.aiReservation.findMany({ where: { state: 'reserved' } }),
    ]);

    const accountIds = [...new Set([...balances, ...credentials].map((row) => row.accountId))];
    const tenants =
      accountIds.length > 0
        ? await this.deps.prisma.tenant.findMany({ where: { accountId: { in: accountIds } } })
        : [];

    return assembleRows({ balances, credentials, reserved, tenants, servedApps: this.deps.servedApps });
  }

  /**
   * Pausa ou retoma a IA de um (conta, app). `null` para um par que nunca
   * existiu aqui — nem saldo, nem credencial —, que a rota devolve como 404.
   */
  async setPaused(accountId: string, appSlug: string, paused: boolean): Promise<AccountAppUsageRow | null> {
    const [balance, credential] = await Promise.all([
      this.deps.prisma.aiAccountApp.findUnique({ where: { accountId_appSlug: { accountId, appSlug } } }),
      this.deps.prisma.appAiCredential.findFirst({ where: { accountId, appSlug } }),
    ]);
    if (!balance && !credential) return null;

    await this.deps.ledger.setOperatorSuspended({ accountId, appSlug, suspended: paused });
    const rows = await this.listAccountAppUsage();
    return rows.find((row) => row.accountId === accountId && row.appSlug === appSlug) ?? null;
  }
}

const pairKey = (accountId: string, appSlug: string) => `${accountId} ${appSlug}`;

function assembleRows(input: {
  balances: BalanceRow[];
  credentials: CredentialRow[];
  reserved: Array<{ accountId: string; appSlug: string }>;
  tenants: TenantRow[];
  servedApps: ReadonlySet<string>;
}): AccountAppUsageRow[] {
  const tenantByAccount = new Map(input.tenants.map((tenant) => [tenant.accountId, tenant]));
  const tenantBySlug = new Map(input.tenants.map((tenant) => [tenant.slug, tenant]));

  const pending = new Map<string, number>();
  for (const row of input.reserved) {
    const key = pairKey(row.accountId, row.appSlug);
    pending.set(key, (pending.get(key) ?? 0) + 1);
  }

  const pairs = new Map<string, { accountId: string; appSlug: string; balance: BalanceRow | null; credentials: CredentialRow[] }>();
  const pairFor = (accountId: string, appSlug: string) => {
    const key = pairKey(accountId, appSlug);
    let pair = pairs.get(key);
    if (!pair) {
      pair = { accountId, appSlug, balance: null, credentials: [] };
      pairs.set(key, pair);
    }
    return pair;
  };
  for (const balance of input.balances) pairFor(balance.accountId, balance.appSlug).balance = balance;
  for (const credential of input.credentials) pairFor(credential.accountId, credential.appSlug).credentials.push(credential);

  // O e-mail vem do tenant (hospedado) ou da prova que emitiu a credencial de
  // VPS — e só quando o operador vende o app (D9). Sem nenhum, o id da conta.
  const rows = [...pairs.values()].map((pair) =>
    toUsageRow(pair, {
      email:
        tenantByAccount.get(pair.accountId)?.accountEmail ??
        pair.credentials.find((credential) => credential.accountEmail)?.accountEmail ??
        null,
      pendingDeliveries: pending.get(pairKey(pair.accountId, pair.appSlug)) ?? 0,
      served: input.servedApps.has(pair.appSlug),
      tenantBySlug,
    }),
  );

  // Quem usou por último primeiro; quem nunca usou, por conta, no fim.
  return rows.sort((a, b) => {
    const byUse = (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0);
    if (byUse !== 0) return byUse;
    return pairKey(a.accountId, a.appSlug).localeCompare(pairKey(b.accountId, b.appSlug));
  });
}

/** Uma linha: as instalações do par, o saldo e o estado, na ordem da matriz. */
function toUsageRow(
  pair: { accountId: string; appSlug: string; balance: BalanceRow | null; credentials: CredentialRow[] },
  context: { email: string | null; pendingDeliveries: number; served: boolean; tenantBySlug: Map<string, TenantRow> },
): AccountAppUsageRow {
  const installations = pair.credentials.map((credential): UsageInstallationView => {
    const tenant = credential.tenantSlug ? context.tenantBySlug.get(credential.tenantSlug) : undefined;
    const tenantDown = credential.tenantSlug !== null && (!tenant || tenant.status !== 'active');
    return {
      kind: credential.tenantSlug ? 'hosted' : 'vps',
      label: credential.tenantSlug ?? credential.installationId,
      lastUsedAt: credential.lastUsedAt,
      revoked: credential.revokedAt !== null || tenantDown,
    };
  });

  const balance = pair.balance;
  const allowanceTotal = balance?.allowanceTotal ?? 0;
  const allowanceRemaining = Math.max(0, allowanceTotal - (balance?.allowanceUsed ?? 0));
  const extraRemaining = balance?.extraRemaining ?? 0;
  const revoked =
    !context.served || (installations.length > 0 && installations.every((installation) => installation.revoked));

  let state: UsageRowState = 'active';
  if (revoked) state = 'revoked';
  else if (balance?.operatorSuspendedAt) state = 'paused';
  else if (!balance?.subscriptionActive) state = 'subscription_inactive';
  else if (allowanceRemaining === 0 && extraRemaining === 0) state = 'exhausted';

  return {
    accountId: pair.accountId,
    email: context.email,
    appSlug: pair.appSlug,
    installations,
    allowanceTotal,
    allowanceRemaining,
    extraRemaining,
    pendingDeliveries: context.pendingDeliveries,
    lastUsedAt: latest(installations.map((installation) => installation.lastUsedAt)),
    state,
  };
}

function latest(dates: Array<Date | null>): Date | null {
  let result: Date | null = null;
  for (const date of dates) {
    if (date && (!result || date.getTime() > result.getTime())) result = date;
  }
  return result;
}
