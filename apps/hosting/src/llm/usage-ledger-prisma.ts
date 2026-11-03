/**
 * O ledger de respostas de IA sobre o Prisma do diretório do operador.
 *
 * Separado de `usage-ledger.ts` (gateway-ia-central) para que as regras de
 * saldo — reservar, cobrir uma geração, liquidar, liberar, pausar — fiquem num
 * arquivo e a tradução para o banco no outro. As regras não conhecem o banco;
 * este arquivo não conhece as regras.
 *
 * Delegates declarados à mão, como em `tenant-directory.ts`. O bloqueio de
 * linha é explícito (`FOR UPDATE`): sem ele, duas chamadas simultâneas leriam
 * o mesmo saldo e as duas achariam que há unidade sobrando (AC-08, AC-gic-12).
 */

import {
  emptyBalance,
  type AccountAppBalance,
  type LedgerEventRecord,
  type LedgerStore,
  type LedgerTransaction,
  type ReservationRecord,
} from './usage-ledger.js';

interface AccountAppRow {
  accountId: string;
  appSlug: string;
  cycleStart: Date | null;
  cycleEnd: Date | null;
  allowanceTotal: number;
  allowanceUsed: number;
  extraRemaining: number;
  subscriptionActive: boolean;
  operatorSuspendedAt: Date | null;
}

interface ReservationRow {
  reservationId: string;
  accountId: string;
  appSlug: string;
  source: string;
  cycleStart: Date | null;
  state: string;
  messageRef: string | null;
  settledAt: Date | null;
  createdAt: Date;
  generationBoundAt: Date | null;
  autoHeld: boolean;
}

type AccountAppKey = { accountId_appSlug: { accountId: string; appSlug: string } };

type ReservationLookup =
  | { accountId: string; appSlug: string; messageRef: string }
  | {
      accountId: string;
      appSlug: string;
      state: string;
      generationBoundAt: null;
      createdAt: { gte: Date };
    };

export interface LedgerTxClient {
  $executeRawUnsafe(query: string, ...values: unknown[]): PromiseLike<number>;
  aiAccountApp: {
    findUnique(args: { where: AccountAppKey }): PromiseLike<AccountAppRow | null>;
    upsert(args: {
      where: AccountAppKey;
      create: AccountAppRow;
      update: Partial<AccountAppRow>;
    }): PromiseLike<unknown>;
  };
  aiReservation: {
    findUnique(args: { where: { reservationId: string } }): PromiseLike<ReservationRow | null>;
    findFirst(args: {
      where: ReservationLookup;
      orderBy?: { createdAt: 'asc' };
    }): PromiseLike<ReservationRow | null>;
    upsert(args: {
      where: { reservationId: string };
      create: ReservationRow;
      update: Partial<ReservationRow>;
    }): PromiseLike<unknown>;
    count(args: { where: { accountId: string; appSlug: string; state: string } }): PromiseLike<number>;
  };
  aiLedgerEvent: {
    findUnique(args: { where: { eventId: string } }): PromiseLike<{ eventId: string } | null>;
    create(args: {
      data: { eventId: string; kind: string; accountId: string; appSlug: string; amount: number };
    }): PromiseLike<unknown>;
  };
}

export interface LedgerClient {
  $transaction<R>(
    fn: (tx: LedgerTxClient) => Promise<R>,
    options?: { isolationLevel?: 'ReadCommitted' },
  ): PromiseLike<R>;
}

/**
 * Garante a linha sem ler: uma escrita não abre snapshot. `ON DUPLICATE KEY`
 * em vez de `INSERT IGNORE` porque só a chave duplicada é esperada — qualquer
 * outro erro tem de aparecer.
 */
export const ENSURE_ACCOUNT_APP_SQL =
  'INSERT INTO ai_account_apps (account_id, app_slug, updated_at) VALUES (?, ?, NOW(3)) ' +
  'ON DUPLICATE KEY UPDATE account_id = account_id';

export const LOCK_ACCOUNT_APP_SQL =
  'SELECT id FROM ai_account_apps WHERE account_id = ? AND app_slug = ? FOR UPDATE';

export class PrismaLedgerStore implements LedgerStore {
  private readonly prisma: LedgerClient;

  constructor(prisma: LedgerClient) {
    this.prisma = prisma;
  }

  /**
   * gateway-ia-central (AC-gic-12) — a ordem das três primeiras instruções é o
   * que o smoke contra o MariaDB real ensinou. Antes, um `upsert` do Prisma
   * (que no MySQL é leitura + escrita) abria o snapshot da transação antes do
   * `FOR UPDATE`; sob concorrência, o MariaDB 11 recusa o bloqueio de uma linha
   * que mudou depois do snapshot (erro 1020, "Record has changed since last
   * read") e a segunda geração virava 500 em vez de `exhausted`. Agora a linha
   * é garantida por escrita, travada, e só então lida — em READ COMMITTED, para
   * que nenhuma leitura dependa de um snapshot mais velho que o bloqueio.
   */
  async transaction<T>(
    accountId: string,
    appSlug: string,
    fn: (tx: LedgerTransaction) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        // A linha precisa existir antes de ser travada: `FOR UPDATE` sobre nada
        // nao trava nada, e duas criacoes simultaneas passariam juntas.
        await tx.$executeRawUnsafe(ENSURE_ACCOUNT_APP_SQL, accountId, appSlug);
        await tx.$executeRawUnsafe(LOCK_ACCOUNT_APP_SQL, accountId, appSlug);
        return fn(new PrismaLedgerTransaction(tx));
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

class PrismaLedgerTransaction implements LedgerTransaction {
  private readonly tx: LedgerTxClient;

  constructor(tx: LedgerTxClient) {
    this.tx = tx;
  }

  async loadBalance(accountId: string, appSlug: string): Promise<AccountAppBalance> {
    const row = await this.tx.aiAccountApp.findUnique({
      where: { accountId_appSlug: { accountId, appSlug } },
    });
    return row ? { ...row } : emptyBalance(accountId, appSlug);
  }

  async saveBalance(balance: AccountAppBalance): Promise<void> {
    await this.tx.aiAccountApp.upsert({
      where: { accountId_appSlug: { accountId: balance.accountId, appSlug: balance.appSlug } },
      create: { ...balance },
      update: { ...balance },
    });
  }

  async findReservationById(reservationId: string): Promise<ReservationRecord | null> {
    const row = await this.tx.aiReservation.findUnique({ where: { reservationId } });
    return row ? toReservation(row) : null;
  }

  async findReservationByMessage(
    accountId: string,
    appSlug: string,
    messageRef: string,
  ): Promise<ReservationRecord | null> {
    const row = await this.tx.aiReservation.findFirst({
      where: { accountId, appSlug, messageRef },
    });
    return row ? toReservation(row) : null;
  }

  async saveReservation(reservation: ReservationRecord): Promise<void> {
    await this.tx.aiReservation.upsert({
      where: { reservationId: reservation.reservationId },
      create: { ...reservation },
      update: { ...reservation },
    });
  }

  async findUnboundReservation(
    accountId: string,
    appSlug: string,
    since: Date,
  ): Promise<ReservationRecord | null> {
    const row = await this.tx.aiReservation.findFirst({
      where: { accountId, appSlug, state: 'reserved', generationBoundAt: null, createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
    });
    return row ? toReservation(row) : null;
  }

  countReserved(accountId: string, appSlug: string): Promise<number> {
    return Promise.resolve(
      this.tx.aiReservation.count({ where: { accountId, appSlug, state: 'reserved' } }),
    );
  }

  async recordEvent(event: LedgerEventRecord): Promise<boolean> {
    const existing = await this.tx.aiLedgerEvent.findUnique({ where: { eventId: event.eventId } });
    if (existing) return false;
    await this.tx.aiLedgerEvent.create({ data: { ...event } });
    return true;
  }
}

function toReservation(row: ReservationRow): ReservationRecord {
  return {
    reservationId: row.reservationId,
    accountId: row.accountId,
    appSlug: row.appSlug,
    source: row.source === 'extra' ? 'extra' : 'allowance',
    cycleStart: row.cycleStart,
    state: row.state === 'settled' ? 'settled' : row.state === 'released' ? 'released' : 'reserved',
    messageRef: row.messageRef,
    settledAt: row.settledAt,
    createdAt: row.createdAt,
    generationBoundAt: row.generationBoundAt,
    autoHeld: row.autoHeld,
  };
}
