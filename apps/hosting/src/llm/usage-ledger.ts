/**
 * play-online-service Phase 4 (CAP-05, AC-05, AC-07, AC-09, AC-14..AC-20) —
 * o ledger de respostas de IA, por conta e por app.
 *
 * A regra que organiza tudo: **reserva não é cobrança**. Antes de gerar e
 * enviar, o app reserva uma unidade; a reserva segura capacidade para que
 * chamadas concorrentes não ultrapassem o saldo, mas só a entrega comprovada
 * liquida. Falha comprovada libera; incerteza fica em reconciliação.
 *
 * Três consequências que valem estar escritas:
 *
 *   - A reserva grava **de onde** a unidade saiu (franquia ou extra) e **em
 *     que ciclo**. Uma entrega que chega depois da renovação liquida a reserva
 *     do ciclo em que nasceu, sem consumir a franquia recém-reposta (AC-18).
 *   - Liberar uma reserva de franquia de um ciclo que já passou não devolve
 *     nada: aquele ciclo acabou, e devolver daria 1.001 (AC-20). Extra volta
 *     sempre, porque extra não pertence a ciclo nenhum (AC-16).
 *   - Renovar repõe a franquia e **não** soma: 200 usados e 499 extras viram
 *     1.000 e 499, nunca 1.200 (AC-20).
 *
 * gateway-ia-central Phase 1 (CAP-gic-enforced-metering, RULE-gic-04) acrescenta
 * a regra que deixa de depender do app: **toda geração concedida fica coberta
 * por uma unidade segurada**. Com a reserva que o app referenciou, com a
 * reserva viva mais antiga dos últimos 120 s, ou com uma unidade que o próprio
 * gateway segura (`autoHeld`). Numa máquina que o operador não controla,
 * reservar não pode ser opcional.
 */

import { randomUUID } from 'node:crypto';

export interface AccountAppBalance {
  accountId: string;
  appSlug: string;
  cycleStart: Date | null;
  cycleEnd: Date | null;
  allowanceTotal: number;
  allowanceUsed: number;
  extraRemaining: number;
  subscriptionActive: boolean;
  /** Pausa do operador (D5). `null` = não pausado. */
  operatorSuspendedAt: Date | null;
}

export interface BalanceView {
  allowanceTotal: number;
  allowanceRemaining: number;
  extraRemaining: number;
  /** Reservas ainda sem prova de entrega. */
  pendingDeliveries: number;
  cycleStart: Date | null;
  cycleEnd: Date | null;
  subscriptionActive: boolean;
  /** `true` quando a IA está pausada — franquia e extras esgotados. */
  exhausted: boolean;
  /** `true` quando o operador pausou a IA deste (conta, app). */
  operatorSuspended: boolean;
}

export type ReservationSource = 'allowance' | 'extra';
export type ReservationState = 'reserved' | 'settled' | 'released';

export interface ReservationRecord {
  reservationId: string;
  accountId: string;
  appSlug: string;
  source: ReservationSource;
  cycleStart: Date | null;
  state: ReservationState;
  messageRef: string | null;
  settledAt: Date | null;
  createdAt: Date;
  /** Quando esta reserva passou a cobrir uma geração concedida. */
  generationBoundAt: Date | null;
  /** Unidade segurada pelo gateway, não pelo app. */
  autoHeld: boolean;
}

export type ReserveDenialReason =
  | 'operator_suspended'
  | 'subscription_inactive'
  | 'exhausted'
  | 'duplicate_message';

/** Por que uma geração não pôde ser coberta. `generate` recusado não segura nada. */
export type HoldDenialReason = 'operator_suspended' | 'subscription_inactive' | 'exhausted';

export type HoldResult =
  | {
      ok: true;
      reservationId: string;
      /** De onde veio a cobertura: a reserva citada, a mais antiga recente, ou uma unidade nova. */
      coverage: 'referenced' | 'recent' | 'auto_held';
    }
  | { ok: false; reason: HoldDenialReason };

/**
 * Janela em que uma reserva viva e ainda não usada cobre uma geração que não a
 * citou (OQ-4). É a sequência do atendimento já publicado: reservar, gerar sem
 * id, liquidar pelo recibo — segundos entre as duas primeiras.
 */
export const GENERATION_BIND_WINDOW_MS = 120_000;

export type ReserveResult =
  | { ok: true; reservationId: string; source: ReservationSource; balance: BalanceView; reused: boolean }
  | { ok: false; reason: ReserveDenialReason; balance: BalanceView };

export type SettleResult =
  | { ok: true; alreadySettled: boolean; balance: BalanceView }
  | { ok: false; reason: 'not_found' | 'released'; balance: BalanceView | null };

export type ReleaseResult =
  | { ok: true; returned: boolean; balance: BalanceView }
  | { ok: false; reason: 'not_found' | 'already_settled'; balance: BalanceView | null };

export interface LedgerEventRecord {
  eventId: string;
  kind: string;
  accountId: string;
  appSlug: string;
  amount: number;
}

/**
 * A fronteira transacional. `transaction` serializa por conta/app — no Prisma
 * com `SELECT ... FOR UPDATE`, na memória com uma fila. É o que impede duas
 * chamadas simultâneas de reservarem a mesma última unidade (AC-08).
 */
export interface LedgerStore {
  transaction<T>(accountId: string, appSlug: string, fn: (tx: LedgerTransaction) => Promise<T>): Promise<T>;
}

export interface LedgerTransaction {
  loadBalance(accountId: string, appSlug: string): Promise<AccountAppBalance>;
  saveBalance(balance: AccountAppBalance): Promise<void>;
  findReservationById(reservationId: string): Promise<ReservationRecord | null>;
  findReservationByMessage(accountId: string, appSlug: string, messageRef: string): Promise<ReservationRecord | null>;
  saveReservation(reservation: ReservationRecord): Promise<void>;
  /** A reserva viva, sem geração vinculada, mais antiga criada desde `since`. */
  findUnboundReservation(accountId: string, appSlug: string, since: Date): Promise<ReservationRecord | null>;
  countReserved(accountId: string, appSlug: string): Promise<number>;
  /** `false` quando o evento já foi processado antes (idempotência). */
  recordEvent(event: LedgerEventRecord): Promise<boolean>;
}

/** Franquia mensal de referência da oferta inicial (PRD, CAP-05). */
export const DEFAULT_MONTHLY_ALLOWANCE = 1000;

export interface UsageLedgerDeps {
  store: LedgerStore;
  now?: () => Date;
  /** Id das unidades que o gateway segura sozinho. */
  newId?: () => string;
}

export class UsageLedger {
  private readonly store: LedgerStore;
  private readonly now: () => Date;
  private readonly newId: () => string;

  constructor(deps: UsageLedgerDeps) {
    this.store = deps.store;
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => `auto-${randomUUID()}`);
  }

  async balance(accountId: string, appSlug: string): Promise<BalanceView> {
    return this.store.transaction(accountId, appSlug, async (tx) => {
      const balance = await tx.loadBalance(accountId, appSlug);
      return this.view(balance, await tx.countReserved(accountId, appSlug));
    });
  }

  /**
   * Segura uma unidade antes de gerar e enviar. Franquia do ciclo primeiro,
   * extras depois — a ordem é a promessa do AC-05 e do AC-14.
   */
  async reserve(input: {
    accountId: string;
    appSlug: string;
    reservationId: string;
    messageRef?: string | null;
  }): Promise<ReserveResult> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const balance = await tx.loadBalance(input.accountId, input.appSlug);

      // Repetir a mesma reserva (retry de rede, reprocessamento de fila) não
      // segura duas unidades.
      const existing = await tx.findReservationById(input.reservationId);
      if (existing) {
        return {
          ok: true as const,
          reservationId: existing.reservationId,
          source: existing.source,
          balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
          reused: true,
        };
      }

      if (input.messageRef) {
        const byMessage = await tx.findReservationByMessage(
          input.accountId,
          input.appSlug,
          input.messageRef,
        );
        if (byMessage) {
          return {
            ok: false as const,
            reason: 'duplicate_message' as const,
            balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
          };
        }
      }

      // Pausa do operador e assinatura inativa negam nova IA mesmo com extras
      // no saldo (AC-19, RULE-gic-06); a pausa vem primeiro porque assinar não
      // a desfaz.
      const blocked = blockedReason(balance);
      if (blocked) {
        return {
          ok: false as const,
          reason: blocked,
          balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
        };
      }

      const source = takeUnit(balance);
      if (!source) {
        return {
          ok: false as const,
          reason: 'exhausted' as const,
          balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
        };
      }

      await tx.saveBalance(balance);
      await tx.saveReservation({
        reservationId: input.reservationId,
        accountId: input.accountId,
        appSlug: input.appSlug,
        source,
        cycleStart: balance.cycleStart,
        state: 'reserved',
        messageRef: input.messageRef ?? null,
        settledAt: null,
        createdAt: this.now(),
        generationBoundAt: null,
        autoHeld: false,
      });

      return {
        ok: true as const,
        reservationId: input.reservationId,
        source,
        balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
        reused: false,
      };
    });
  }

  /**
   * gateway-ia-central (OQ-4, RULE-gic-04, AC-gic-08) — cobre uma geração com
   * uma unidade, antes de o provedor ser chamado.
   *
   * Três fontes, nesta ordem: a reserva viva e ainda não usada que o app citou;
   * senão a reserva viva não usada mais antiga do mesmo (conta, app) criada
   * nos últimos 120 s — é o que mantém o atendimento já publicado, que reserva
   * e gera sem citar, em exatamente uma unidade por resposta (RULE-gic-12);
   * senão uma unidade nova segurada aqui. Uma reserva cobre no máximo uma
   * geração, então repetir `generate` com o mesmo id segura outra unidade.
   *
   * Pausa e assinatura inativa recusam mesmo com reserva viva: a reserva já
   * segurou a unidade, mas não autoriza IA que a matriz desligou (RULE-gic-06).
   */
  async holdForGeneration(input: {
    accountId: string;
    appSlug: string;
    reservationId?: string | null;
  }): Promise<HoldResult> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      const blocked = blockedReason(balance);
      if (blocked) return { ok: false as const, reason: blocked };

      const now = this.now();
      const bind = async (reservation: ReservationRecord, coverage: 'referenced' | 'recent') => {
        reservation.generationBoundAt = now;
        await tx.saveReservation(reservation);
        return { ok: true as const, reservationId: reservation.reservationId, coverage };
      };

      if (input.reservationId) {
        const referenced = await tx.findReservationById(input.reservationId);
        // A reserva de outra conta ou de outro app não cobre nada aqui: o id
        // vem do corpo, e conta e app vêm da credencial.
        if (
          referenced &&
          referenced.accountId === input.accountId &&
          referenced.appSlug === input.appSlug &&
          isUnbound(referenced)
        ) {
          return bind(referenced, 'referenced');
        }
      }

      const recent = await tx.findUnboundReservation(
        input.accountId,
        input.appSlug,
        new Date(now.getTime() - GENERATION_BIND_WINDOW_MS),
      );
      if (recent) return bind(recent, 'recent');

      const source = takeUnit(balance);
      if (!source) return { ok: false as const, reason: 'exhausted' as const };

      const reservationId = this.newId();
      await tx.saveBalance(balance);
      await tx.saveReservation({
        reservationId,
        accountId: input.accountId,
        appSlug: input.appSlug,
        source,
        cycleStart: balance.cycleStart,
        state: 'reserved',
        messageRef: null,
        settledAt: null,
        createdAt: now,
        generationBoundAt: now,
        autoHeld: true,
      });
      return { ok: true as const, reservationId, coverage: 'auto_held' as const };
    });
  }

  /**
   * A geração coberta não aconteceu (provedor fora, sem conexão). Desfaz o
   * vínculo; a unidade que o gateway segurou sozinho volta ao saldo, e a
   * reserva do app volta a ser dele — quem a criou decide liquidar ou liberar
   * (RULE-gic-05: `generate` recusado não segura unidade).
   */
  async releaseGeneration(input: {
    accountId: string;
    appSlug: string;
    reservationId: string;
  }): Promise<void> {
    await this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const reservation = await tx.findReservationById(input.reservationId);
      if (
        !reservation ||
        reservation.accountId !== input.accountId ||
        reservation.appSlug !== input.appSlug ||
        reservation.state !== 'reserved'
      ) {
        return;
      }

      reservation.generationBoundAt = null;
      if (!reservation.autoHeld) {
        await tx.saveReservation(reservation);
        return;
      }

      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      if (returnUnit(balance, reservation)) await tx.saveBalance(balance);
      reservation.state = 'released';
      await tx.saveReservation(reservation);
    });
  }

  /**
   * gateway-ia-central (CAP-gic-revocation, AC-gic-18) — pausa e retomada pelo
   * operador. Não toca em franquia, extras nem reservas: pausar não confisca
   * e retomar não repõe (D8).
   */
  async setOperatorSuspended(input: {
    accountId: string;
    appSlug: string;
    suspended: boolean;
  }): Promise<BalanceView> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      balance.operatorSuspendedAt = input.suspended ? (balance.operatorSuspendedAt ?? this.now()) : null;
      await tx.saveBalance(balance);
      return this.view(balance, await tx.countReserved(input.accountId, input.appSlug));
    });
  }

  /**
   * A entrega comprovada. Não mexe em saldo — a unidade já estava segurada;
   * liquidar é transformar a retenção em débito. É isso que faz uma entrega
   * tardia não consumir da franquia recém-renovada (AC-18).
   */
  async settle(input: {
    accountId: string;
    appSlug: string;
    reservationId?: string;
    messageRef?: string;
  }): Promise<SettleResult> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const reservation = input.reservationId
        ? await tx.findReservationById(input.reservationId)
        : input.messageRef
          ? await tx.findReservationByMessage(input.accountId, input.appSlug, input.messageRef)
          : null;

      if (!reservation) return { ok: false as const, reason: 'not_found' as const, balance: null };
      if (reservation.state === 'settled') {
        // Recibo repetido: já foi cobrado uma vez, e uma vez é uma vez (AC-17).
        const balance = await tx.loadBalance(input.accountId, input.appSlug);
        return {
          ok: true as const,
          alreadySettled: true,
          balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
        };
      }
      if (reservation.state === 'released') {
        return { ok: false as const, reason: 'released' as const, balance: null };
      }

      // Correlaciona a reserva com a mensagem na primeira prova de entrega,
      // quando o envio só soube o id depois de reservar.
      if (input.messageRef && !reservation.messageRef) reservation.messageRef = input.messageRef;
      reservation.state = 'settled';
      reservation.settledAt = this.now();
      await tx.saveReservation(reservation);

      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      return {
        ok: true as const,
        alreadySettled: false,
        balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
      };
    });
  }

  /**
   * Falha comprovada. Devolve a unidade — com duas exceções deliberadas: uma
   * reserva de franquia de um ciclo que já virou não devolve nada, porque o
   * ciclo dela não existe mais e devolver daria saldo a mais; e uma reserva
   * que já cobriu uma geração concedida também não, porque reservar → gerar →
   * liberar em laço daria IA sem fim (RULE-gic-04). Ela sai como liberada e
   * nunca é liquidada: não é cobrança, mas a resposta foi entregue ao app.
   */
  async release(input: {
    accountId: string;
    appSlug: string;
    reservationId: string;
  }): Promise<ReleaseResult> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const reservation = await tx.findReservationById(input.reservationId);
      if (!reservation) return { ok: false as const, reason: 'not_found' as const, balance: null };
      if (reservation.state === 'settled') {
        return { ok: false as const, reason: 'already_settled' as const, balance: null };
      }

      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      let returned = false;

      if (reservation.state === 'reserved') {
        if (isUnbound(reservation)) returned = returnUnit(balance, reservation);
        reservation.state = 'released';
        await tx.saveReservation(reservation);
        if (returned) await tx.saveBalance(balance);
      }

      return {
        ok: true as const,
        returned,
        balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)),
      };
    });
  }

  /**
   * Renovação do ciclo, vinda do emissor da assinatura. Idempotente pelo
   * `eventId`: reprocessar não concede outra franquia (AC-18).
   */
  async applyRenewal(input: {
    eventId: string;
    accountId: string;
    appSlug: string;
    cycleStart: Date;
    cycleEnd: Date;
    allowance?: number;
  }): Promise<{ applied: boolean; balance: BalanceView }> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const fresh = await tx.recordEvent({
        eventId: input.eventId,
        kind: 'renewal',
        accountId: input.accountId,
        appSlug: input.appSlug,
        amount: input.allowance ?? DEFAULT_MONTHLY_ALLOWANCE,
      });
      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      if (!fresh) {
        return { applied: false, balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)) };
      }

      // Repõe, não soma. E não toca nos extras: eles não pertencem ao ciclo.
      balance.allowanceTotal = input.allowance ?? DEFAULT_MONTHLY_ALLOWANCE;
      balance.allowanceUsed = 0;
      balance.cycleStart = input.cycleStart;
      balance.cycleEnd = input.cycleEnd;
      balance.subscriptionActive = true;
      await tx.saveBalance(balance);

      return { applied: true, balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)) };
    });
  }

  /** Compra confirmada de extras. Idempotente pelo `eventId` (AC-10). */
  async applyGrant(input: {
    eventId: string;
    accountId: string;
    appSlug: string;
    amount: number;
  }): Promise<{ applied: boolean; balance: BalanceView }> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const fresh = await tx.recordEvent({
        eventId: input.eventId,
        kind: 'grant',
        accountId: input.accountId,
        appSlug: input.appSlug,
        amount: input.amount,
      });
      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      if (!fresh) {
        return { applied: false, balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)) };
      }

      balance.extraRemaining += Math.max(0, input.amount);
      await tx.saveBalance(balance);
      return { applied: true, balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)) };
    });
  }

  /**
   * Suspensão e reativação da assinatura. Extras ficam onde estão: o cliente
   * pagou por eles, e inativar não é confiscar (AC-19).
   */
  async setSubscriptionActive(input: {
    eventId: string;
    accountId: string;
    appSlug: string;
    active: boolean;
  }): Promise<{ applied: boolean; balance: BalanceView }> {
    return this.store.transaction(input.accountId, input.appSlug, async (tx) => {
      const fresh = await tx.recordEvent({
        eventId: input.eventId,
        kind: 'subscription_status',
        accountId: input.accountId,
        appSlug: input.appSlug,
        amount: input.active ? 1 : 0,
      });
      const balance = await tx.loadBalance(input.accountId, input.appSlug);
      if (!fresh) {
        return { applied: false, balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)) };
      }

      balance.subscriptionActive = input.active;
      await tx.saveBalance(balance);
      return { applied: true, balance: this.view(balance, await tx.countReserved(input.accountId, input.appSlug)) };
    });
  }

  private view(balance: AccountAppBalance, pendingDeliveries: number): BalanceView {
    const allowanceRemaining = Math.max(0, balance.allowanceTotal - balance.allowanceUsed);
    return {
      allowanceTotal: balance.allowanceTotal,
      allowanceRemaining,
      extraRemaining: balance.extraRemaining,
      pendingDeliveries,
      cycleStart: balance.cycleStart,
      cycleEnd: balance.cycleEnd,
      subscriptionActive: balance.subscriptionActive,
      exhausted: allowanceRemaining === 0 && balance.extraRemaining === 0,
      operatorSuspended: balance.operatorSuspendedAt !== null,
    };
  }
}

function sameCycle(a: Date | null, b: Date | null): boolean {
  if (a === null || b === null) return a === b;
  return a.getTime() === b.getTime();
}

/** O que impede nova IA antes mesmo de olhar o saldo, na ordem da matriz. */
function blockedReason(balance: AccountAppBalance): 'operator_suspended' | 'subscription_inactive' | null {
  if (balance.operatorSuspendedAt) return 'operator_suspended';
  if (!balance.subscriptionActive) return 'subscription_inactive';
  return null;
}

/** Segura uma unidade no objeto: franquia do ciclo primeiro, extras depois (AC-05). */
function takeUnit(balance: AccountAppBalance): ReservationSource | null {
  if (balance.allowanceUsed < balance.allowanceTotal) {
    balance.allowanceUsed += 1;
    return 'allowance';
  }
  if (balance.extraRemaining > 0) {
    balance.extraRemaining -= 1;
    return 'extra';
  }
  return null;
}

/** Devolve a unidade de uma reserva ao objeto; `false` quando o ciclo dela já passou. */
function returnUnit(balance: AccountAppBalance, reservation: ReservationRecord): boolean {
  if (reservation.source === 'extra') {
    balance.extraRemaining += 1;
    return true;
  }
  if (sameCycle(reservation.cycleStart, balance.cycleStart)) {
    balance.allowanceUsed = Math.max(0, balance.allowanceUsed - 1);
    return true;
  }
  return false;
}

function isUnbound(reservation: ReservationRecord): boolean {
  return reservation.state === 'reserved' && reservation.generationBoundAt === null;
}

export function emptyBalance(accountId: string, appSlug: string): AccountAppBalance {
  return {
    accountId,
    appSlug,
    cycleStart: null,
    cycleEnd: null,
    allowanceTotal: 0,
    allowanceUsed: 0,
    extraRemaining: 0,
    subscriptionActive: false,
    operatorSuspendedAt: null,
  };
}
