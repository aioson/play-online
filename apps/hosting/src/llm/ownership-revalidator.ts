/**
 * gateway-ia-central Phase 3 (CAP-gic-revocation; AC-gic-17, AC-gic-27,
 * RULE-gic-13, BR-gic-07, BR-gic-10) — a posse das instalações de VPS,
 * perguntada de novo ao aioson.com a cada janela.
 *
 * Uma credencial `pac2` nasce de uma prova que valia no momento da emissão.
 * Depois disso a instalação pode ser removida no aioson.com ou mudar de dono, e
 * nada no Play avisa o gateway. Esta passada é o que fecha essa porta: a cada
 * `HOSTING_AI_REVALIDATE_MINUTES` (padrão 60, nunca acima de 1.440), todas as
 * credenciais de VPS vivas são perguntadas em lotes de até 200.
 *
 * - `lost` revoga as credenciais daquela (instalação, conta), com o motivo
 *   `ownership_lost` — que o app recebe como `detail` de `credential_revoked`.
 * - `active` e `unknown` mantêm e carimbam `last_revalidated_at`.
 * - aioson.com fora do ar, lento ou recusando o bearer não revoga nada: a
 *   passada para e a seguinte tenta de novo (AC-gic-27). Revogar sem resposta
 *   explícita desligaria a IA de todo cliente num soluço de rede.
 *
 * Roda no `hosting-api`, que tem o bearer do operador — nunca no `hosting-ai`.
 */

import type { OwnershipStatus, RevalidateInstallationsResult } from '../aioson-com-client.js';
import { OWNERSHIP_LOST_REASON, type CredentialUpdate, type CredentialWhere } from './ai-credential.js';

export const REVALIDATION_BATCH_SIZE = 200;
/** Teto de lotes por passada: 20 mil instalações por janela antes de continuar na próxima. */
const MAX_BATCHES_PER_PASS = 100;

export interface OwnershipPair {
  installationId: string;
  accountId: string;
}

export interface RevalidationStore {
  /** Credenciais de VPS vivas ainda não conferidas desde `dueBefore`, como pares distintos. */
  listDue(input: { dueBefore: Date; limit: number }): Promise<OwnershipPair[]>;
  markRevalidated(pairs: OwnershipPair[], at: Date): Promise<void>;
  /** Revoga as credenciais vivas do par; devolve quantas. */
  revokeLost(pair: OwnershipPair, at: Date): Promise<number>;
}

export interface OwnershipCheck {
  revalidate(items: Array<{ aiosonPlayId: string; accountId: string }>): Promise<RevalidateInstallationsResult>;
}

export interface RevalidationReport {
  checked: number;
  active: number;
  lost: number;
  unknown: number;
  revoked: number;
  /** O motivo quando o aioson.com não respondeu; nada foi revogado depois dele. */
  failed: string | null;
}

export interface OwnershipRevalidatorDeps {
  store: RevalidationStore;
  check: OwnershipCheck;
  intervalMinutes: number;
  now?: () => Date;
  logger?: { info(message: string): void; warn(message: string): void };
  batchSize?: number;
}

const pairKey = (pair: OwnershipPair) => `${pair.installationId} ${pair.accountId}`;

export class OwnershipRevalidator {
  private readonly deps: OwnershipRevalidatorDeps;
  private readonly now: () => Date;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(deps: OwnershipRevalidatorDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => new Date());
  }

  /** Uma passada inteira: lote atrás de lote até não sobrar credencial vencida. */
  async runOnce(): Promise<RevalidationReport> {
    const report: RevalidationReport = { checked: 0, active: 0, lost: 0, unknown: 0, revoked: 0, failed: null };
    const passStart = this.now();
    const limit = this.deps.batchSize ?? REVALIDATION_BATCH_SIZE;

    for (let batch = 0; batch < MAX_BATCHES_PER_PASS; batch += 1) {
      const due = await this.deps.store.listDue({ dueBefore: passStart, limit });
      if (due.length === 0) break;

      const answer = await this.deps.check.revalidate(
        due.map((pair) => ({ aiosonPlayId: pair.installationId, accountId: pair.accountId })),
      );
      if (!answer.ok) {
        report.failed = answer.reason;
        this.deps.logger?.warn(
          `revalidacao da posse adiada — ${answer.errorMessage}; nenhuma credencial foi revogada (RULE-gic-13)`,
        );
        break;
      }
      await this.applyAnswer(due, answer.items, report);
    }
    return report;
  }

  private async applyAnswer(
    due: OwnershipPair[],
    items: Array<{ aiosonPlayId: string; accountId: string; status: OwnershipStatus }>,
    report: RevalidationReport,
  ): Promise<void> {
    const statuses = new Map(
      items.map((item) => [pairKey({ installationId: item.aiosonPlayId, accountId: item.accountId }), item.status]),
    );
    const keep: OwnershipPair[] = [];
    for (const pair of due) {
      // Um par que o aioson.com não devolveu não é "perdido": é desconhecido.
      const status = statuses.get(pairKey(pair)) ?? 'unknown';
      report.checked += 1;
      if (status === 'lost') {
        report.lost += 1;
        report.revoked += await this.deps.store.revokeLost(pair, this.now());
        this.deps.logger?.info(`posse perdida: credenciais da instalacao ${pair.installationId} revogadas`);
        continue;
      }
      report[status] += 1;
      keep.push(pair);
    }
    await this.deps.store.markRevalidated(keep, this.now());
  }

  /** Uma passada agora e depois a cada janela. O timer não segura o processo. */
  start(): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.deps.intervalMinutes * 60_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const report = await this.runOnce();
      if (report.checked > 0) {
        this.deps.logger?.info(
          `revalidacao da posse: ${report.checked} conferidas, ${report.revoked} credenciais revogadas`,
        );
      }
    } catch (error) {
      this.deps.logger?.warn(`revalidacao da posse falhou: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }
}

// ---- Prisma --------------------------------------------------------------------

interface DueWhere {
  installationKind: 'vps';
  revokedAt: null;
  OR: Array<{ lastRevalidatedAt: null } | { lastRevalidatedAt: { lt: Date } }>;
}

export interface RevalidationClient {
  appAiCredential: {
    findMany(args: {
      where: DueWhere;
      orderBy: { lastRevalidatedAt: 'asc' };
      take: number;
      select: { installationId: true; accountId: true };
    }): PromiseLike<OwnershipPair[]>;
    updateMany(args: { where: CredentialWhere; data: CredentialUpdate }): PromiseLike<{ count: number }>;
  };
}

export class PrismaRevalidationStore implements RevalidationStore {
  constructor(private readonly prisma: RevalidationClient) {}

  async listDue(input: { dueBefore: Date; limit: number }): Promise<OwnershipPair[]> {
    const rows = await this.prisma.appAiCredential.findMany({
      where: {
        installationKind: 'vps',
        revokedAt: null,
        OR: [{ lastRevalidatedAt: null }, { lastRevalidatedAt: { lt: input.dueBefore } }],
      },
      orderBy: { lastRevalidatedAt: 'asc' },
      take: input.limit,
      select: { installationId: true, accountId: true },
    });
    // Uma linha por app; o aioson.com responde por (instalação, conta).
    const pairs = new Map<string, OwnershipPair>();
    for (const row of rows) pairs.set(pairKey(row), { installationId: row.installationId, accountId: row.accountId });
    return [...pairs.values()];
  }

  async markRevalidated(pairs: OwnershipPair[], at: Date): Promise<void> {
    if (pairs.length === 0) return;
    await this.prisma.appAiCredential.updateMany({
      where: { installationId: { in: pairs.map((pair) => pair.installationId) }, installationKind: 'vps', revokedAt: null },
      data: { lastRevalidatedAt: at },
    });
  }

  async revokeLost(pair: OwnershipPair, at: Date): Promise<number> {
    const result = await this.prisma.appAiCredential.updateMany({
      where: { installationId: pair.installationId, accountId: pair.accountId, installationKind: 'vps', revokedAt: null },
      data: { revokedAt: at, revokedReason: OWNERSHIP_LOST_REASON, lastRevalidatedAt: at },
    });
    return result.count;
  }
}
