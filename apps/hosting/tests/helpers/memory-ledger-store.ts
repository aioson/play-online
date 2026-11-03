// Store em memória do ledger, com a mesma promessa da de produção: serializa
// por conta/app. Sem isso, um teste de concorrência mediria a fila do
// JavaScript e não a regra do ledger.
//
// Compartilhado entre `usage-ledger.test.ts`, `llm-gateway.test.ts` e as
// suítes da matriz e do consumo, que precisam do mesmo saldo de verdade — um
// dublê por arquivo seria um jeito de cada suíte provar uma regra diferente.

import {
  emptyBalance,
  type AccountAppBalance,
  type LedgerEventRecord,
  type LedgerStore,
  type LedgerTransaction,
  type ReservationRecord,
} from '../../src/llm/usage-ledger.js';

export class MemoryLedgerStore implements LedgerStore {
  readonly balances = new Map<string, AccountAppBalance>();
  readonly reservations = new Map<string, ReservationRecord>();
  readonly events = new Map<string, LedgerEventRecord>();
  private readonly queues = new Map<string, Promise<unknown>>();

  async transaction<T>(
    accountId: string,
    appSlug: string,
    fn: (tx: LedgerTransaction) => Promise<T>,
  ): Promise<T> {
    const key = `${accountId}::${appSlug}`;
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous.then(() => fn(this.tx()));
    this.queues.set(
      key,
      next.then(
        () => undefined,
        () => undefined,
      ),
    );
    return next;
  }

  seed(balance: Partial<AccountAppBalance> & { accountId: string; appSlug: string }): void {
    const base = { ...emptyBalance(balance.accountId, balance.appSlug), ...balance };
    this.balances.set(`${base.accountId}::${base.appSlug}`, base);
  }

  balanceOf(accountId: string, appSlug: string): AccountAppBalance {
    return { ...(this.balances.get(`${accountId}::${appSlug}`) ?? emptyBalance(accountId, appSlug)) };
  }

  private tx(): LedgerTransaction {
    const store = this;
    const sameOwner = (reservation: ReservationRecord, accountId: string, appSlug: string) =>
      reservation.accountId === accountId && reservation.appSlug === appSlug;
    return {
      async loadBalance(accountId, appSlug) {
        // Cópia: quem carrega mexe no objeto antes de salvar, e mutar o mapa
        // direto esconderia um save que não aconteceu.
        return store.balanceOf(accountId, appSlug);
      },
      async saveBalance(balance) {
        store.balances.set(`${balance.accountId}::${balance.appSlug}`, { ...balance });
      },
      async findReservationById(reservationId) {
        const found = store.reservations.get(reservationId);
        return found ? { ...found } : null;
      },
      async findReservationByMessage(accountId, appSlug, messageRef) {
        for (const reservation of store.reservations.values()) {
          if (sameOwner(reservation, accountId, appSlug) && reservation.messageRef === messageRef) {
            return { ...reservation };
          }
        }
        return null;
      },
      async saveReservation(reservation) {
        store.reservations.set(reservation.reservationId, { ...reservation });
      },
      async findUnboundReservation(accountId, appSlug, since) {
        let oldest: ReservationRecord | null = null;
        for (const reservation of store.reservations.values()) {
          if (
            sameOwner(reservation, accountId, appSlug) &&
            reservation.state === 'reserved' &&
            reservation.generationBoundAt === null &&
            reservation.createdAt.getTime() >= since.getTime() &&
            (!oldest || reservation.createdAt.getTime() < oldest.createdAt.getTime())
          ) {
            oldest = reservation;
          }
        }
        return oldest ? { ...oldest } : null;
      },
      async countReserved(accountId, appSlug) {
        let total = 0;
        for (const reservation of store.reservations.values()) {
          if (sameOwner(reservation, accountId, appSlug) && reservation.state === 'reserved') total += 1;
        }
        return total;
      },
      async recordEvent(event) {
        if (store.events.has(event.eventId)) return false;
        store.events.set(event.eventId, event);
        return true;
      },
    };
  }
}
