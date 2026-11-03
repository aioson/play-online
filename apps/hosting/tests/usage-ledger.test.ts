// play-online-service Phase 4 — o ledger de respostas de IA
// (CAP-05, AC-05, AC-07, AC-09, AC-10, AC-14..AC-20).
//
// Os números destes testes vieram dos critérios de aceite quase literalmente,
// porque é assim que eles são verificáveis: "com 1 na franquia e 500 extras,
// uma entrega deixa 0 e 500" é uma asserção, não uma frase de intenção.
//
// O que a suíte precisa provar, além das contas: concorrência não ultrapassa
// o saldo, reprocessar não duplica, e a fronteira entre ciclos não perde nem
// inventa crédito.

import { describe, expect, it } from 'vitest';

import {
  BillingEventConsumer,
  type BillingEvent,
  type BillingFeedPage,
} from '../src/llm/billing-events.js';
import { UsageLedger, emptyBalance, type AccountAppBalance } from '../src/llm/usage-ledger.js';
import {
  ENSURE_ACCOUNT_APP_SQL,
  LOCK_ACCOUNT_APP_SQL,
  PrismaLedgerStore,
  type LedgerClient,
  type LedgerTxClient,
} from '../src/llm/usage-ledger-prisma.js';
import { MemoryLedgerStore } from './helpers/memory-ledger-store.js';

const ACCOUNT = 'acc-lanchonete';
const APP = 'atendimento-pwa';
const OTHER_APP = 'agenda-pwa';
const CYCLE_1 = new Date('2026-09-01T00:00:00.000Z');
const CYCLE_1_END = new Date('2026-10-01T00:00:00.000Z');
const CYCLE_2 = new Date('2026-10-01T00:00:00.000Z');
const CYCLE_2_END = new Date('2026-11-01T00:00:00.000Z');

function makeLedger(seed: Partial<AccountAppBalance> = {}, options: { now?: () => Date } = {}) {
  const store = new MemoryLedgerStore();
  store.seed({
    accountId: ACCOUNT,
    appSlug: APP,
    subscriptionActive: true,
    cycleStart: CYCLE_1,
    cycleEnd: CYCLE_1_END,
    ...seed,
  });
  return { store, ledger: new UsageLedger({ store, ...options }) };
}

/** Reserva e entrega — o ciclo completo de uma resposta que chegou. */
async function deliver(ledger: UsageLedger, id: string, messageRef = `msg-${id}`) {
  const reserved = await ledger.reserve({
    accountId: ACCOUNT,
    appSlug: APP,
    reservationId: id,
    messageRef,
  });
  if (!reserved.ok) return reserved;
  return ledger.settle({ accountId: ACCOUNT, appSlug: APP, reservationId: id });
}

// ---- As contas dos critérios de aceite -------------------------------------

describe('ledger — franquia primeiro, extras depois (AC-05, AC-14)', () => {
  it('com 1 na franquia e 500 extras, uma entrega deixa 0 e 500; a próxima, 0 e 499', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1, allowanceUsed: 0, extraRemaining: 500 });

    await deliver(ledger, 'r1');
    let balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(0);
    expect(balance.extraRemaining).toBe(500);

    await deliver(ledger, 'r2');
    balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(0);
    expect(balance.extraRemaining).toBe(499);
  });

  it('esgotar franquia e extras pausa a IA e o painel diz isso', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1, extraRemaining: 0 });

    await deliver(ledger, 'r1');
    const denied = await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r2' });

    expect(denied).toMatchObject({ ok: false, reason: 'exhausted' });
    expect((await ledger.balance(ACCOUNT, APP)).exhausted).toBe(true);
  });
});

describe('ledger — renovação repõe sem somar (AC-15, AC-16, AC-20)', () => {
  it('na renovação os 499 extras são preservados e a franquia volta a 1.000', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1, allowanceUsed: 1, extraRemaining: 499 });

    await ledger.applyRenewal({
      eventId: 'renew-1',
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_2,
      cycleEnd: CYCLE_2_END,
    });

    let balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(1000);
    expect(balance.extraRemaining).toBe(499);

    await deliver(ledger, 'r-pos-renovacao');
    balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(999);
    expect(balance.extraRemaining).toBe(499);
  });

  it('renovar com 200 usados e 499 extras dá 1.000 e 499, nunca 1.200', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1000, allowanceUsed: 800, extraRemaining: 499 });

    await ledger.applyRenewal({
      eventId: 'renew-2',
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_2,
      cycleEnd: CYCLE_2_END,
    });
    const first = await ledger.balance(ACCOUNT, APP);
    expect(first.allowanceRemaining).toBe(1000);
    expect(first.extraRemaining).toBe(499);

    // Reprocessar a mesma renovação não concede outra franquia (AC-18).
    const repeated = await ledger.applyRenewal({
      eventId: 'renew-2',
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_2,
      cycleEnd: CYCLE_2_END,
    });
    expect(repeated.applied).toBe(false);

    await deliver(ledger, 'r-apos-repeticao');
    const after = await ledger.balance(ACCOUNT, APP);
    expect(after.allowanceRemaining).toBe(999);
    expect(after.extraRemaining).toBe(499);
  });

  it('extras não expiram na virada e novas compras somam (AC-16, AC-10)', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1000, extraRemaining: 100 });

    await ledger.applyGrant({ eventId: 'pay-1', accountId: ACCOUNT, appSlug: APP, amount: 500 });
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(600);

    // Confirmação repetida do mesmo pagamento não duplica crédito.
    const repeated = await ledger.applyGrant({
      eventId: 'pay-1',
      accountId: ACCOUNT,
      appSlug: APP,
      amount: 500,
    });
    expect(repeated.applied).toBe(false);
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(600);

    await ledger.applyRenewal({
      eventId: 'renew-3',
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_2,
      cycleEnd: CYCLE_2_END,
    });
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(600);
  });
});

describe('ledger — só entrega comprovada debita (AC-17)', () => {
  it('gerar e enviar sem recibo não debita: a unidade fica reservada', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1', messageRef: 'wamid-1' });
    const balance = await ledger.balance(ACCOUNT, APP);

    // A capacidade está segurada — é isso que impede ultrapassar o saldo —
    // mas o painel mostra a pendência separada do consumo confirmado.
    expect(balance.pendingDeliveries).toBe(1);
    expect(balance.allowanceRemaining).toBe(9);
  });

  it('falha comprovada libera a unidade de volta', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1' });
    const released = await ledger.release({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1' });

    expect(released).toMatchObject({ ok: true, returned: true });
    const balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(10);
    expect(balance.pendingDeliveries).toBe(0);
  });

  it('recibo repetido debita uma vez só', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1', messageRef: 'wamid-1' });
    const first = await ledger.settle({ accountId: ACCOUNT, appSlug: APP, messageRef: 'wamid-1' });
    const second = await ledger.settle({ accountId: ACCOUNT, appSlug: APP, messageRef: 'wamid-1' });

    expect(first).toMatchObject({ ok: true, alreadySettled: false });
    expect(second).toMatchObject({ ok: true, alreadySettled: true });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(9);
  });

  it('a mesma mensagem não é reservada duas vezes', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1', messageRef: 'wamid-1' });
    const again = await ledger.reserve({
      accountId: ACCOUNT,
      appSlug: APP,
      reservationId: 'r2',
      messageRef: 'wamid-1',
    });

    expect(again).toMatchObject({ ok: false, reason: 'duplicate_message' });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(9);
  });

  it('reservar de novo com o mesmo id reaproveita, não segura outra unidade', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1' });
    const retry = await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1' });

    expect(retry).toMatchObject({ ok: true, reused: true });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(9);
  });
});

describe('ledger — fronteira entre ciclos (AC-18)', () => {
  it('entrega tardia liquida a reserva do ciclo antigo sem tocar a franquia nova', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1000, allowanceUsed: 999 });

    // Reserva no ciclo 1, entrega só depois da renovação.
    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r-tardia', messageRef: 'wamid-t' });
    await ledger.applyRenewal({
      eventId: 'renew-4',
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_2,
      cycleEnd: CYCLE_2_END,
    });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(1000);

    await ledger.settle({ accountId: ACCOUNT, appSlug: APP, messageRef: 'wamid-t' });

    // A franquia recém-reposta continua intacta: a unidade foi debitada no
    // ciclo em que nasceu.
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(1000);
  });

  it('reserva de franquia de ciclo vencido não devolve sobra para o ciclo novo', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1000, allowanceUsed: 500 });

    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r-velha' });
    await ledger.applyRenewal({
      eventId: 'renew-5',
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_2,
      cycleEnd: CYCLE_2_END,
    });

    const released = await ledger.release({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r-velha' });
    expect(released).toMatchObject({ ok: true, returned: false });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(1000);
  });

  it('extra liberado volta sempre, porque extra não pertence a ciclo', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 0, extraRemaining: 5 });

    await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r-extra' });
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(4);

    await ledger.applyRenewal({
      eventId: 'renew-6',
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_2,
      cycleEnd: CYCLE_2_END,
    });
    const released = await ledger.release({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r-extra' });

    expect(released).toMatchObject({ ok: true, returned: true });
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(5);
  });
});

describe('ledger — assinatura e isolamento (AC-07, AC-19)', () => {
  it('assinatura inativa com 500 extras nega nova IA e mantém os 500', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1000, extraRemaining: 500, subscriptionActive: false });

    const denied = await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r1' });
    expect(denied).toMatchObject({ ok: false, reason: 'subscription_inactive' });
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(500);

    await ledger.setSubscriptionActive({
      eventId: 'sub-on',
      accountId: ACCOUNT,
      appSlug: APP,
      active: true,
    });
    const allowed = await ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: 'r2' });
    expect(allowed.ok).toBe(true);
    // Reativar não duplica franquia: o ciclo é o mesmo.
    expect((await ledger.balance(ACCOUNT, APP)).allowanceTotal).toBe(1000);
  });

  it('consumo do app A não reduz o saldo do app B da mesma conta', async () => {
    const { store, ledger } = makeLedger({ allowanceTotal: 10 });
    store.seed({
      accountId: ACCOUNT,
      appSlug: OTHER_APP,
      allowanceTotal: 10,
      subscriptionActive: true,
      cycleStart: CYCLE_1,
      cycleEnd: CYCLE_1_END,
    });

    await deliver(ledger, 'r1');

    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(9);
    expect((await ledger.balance(ACCOUNT, OTHER_APP)).allowanceRemaining).toBe(10);
  });
});

describe('ledger — concorrência (AC-08)', () => {
  it('dez chamadas simultâneas com 3 unidades reservam exatamente 3', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 2, extraRemaining: 1 });

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        ledger.reserve({ accountId: ACCOUNT, appSlug: APP, reservationId: `c-${index}` }),
      ),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(3);
    expect(results.filter((result) => !result.ok && result.reason === 'exhausted')).toHaveLength(7);

    const balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(0);
    expect(balance.extraRemaining).toBe(0);
    expect(balance.pendingDeliveries).toBe(3);
  });
});

// ---- gateway-ia-central: toda geração coberta por uma unidade ---------------

const owner = { accountId: ACCOUNT, appSlug: APP };

/** Relógio controlado: a janela de 120 s de OQ-4 é medida, não esperada. */
function clock(start = '2026-09-10T12:00:00.000Z') {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('gateway-ia-central — geração sem reserva (AC-gic-08, RULE-gic-04)', () => {
  it('AC-gic-08: sem nunca reservar, concede no máximo franquia + extras e recusa a seguinte', async () => {
    const { store, ledger } = makeLedger({ allowanceTotal: 2, extraRemaining: 1 });

    const holds = [];
    for (let index = 0; index < 4; index += 1) holds.push(await ledger.holdForGeneration(owner));

    expect(holds.slice(0, 3).map((hold) => hold.ok && hold.coverage)).toEqual([
      'auto_held',
      'auto_held',
      'auto_held',
    ]);
    expect(holds[3]).toEqual({ ok: false, reason: 'exhausted' });
    expect(store.balanceOf(ACCOUNT, APP)).toMatchObject({ allowanceUsed: 2, extraRemaining: 0 });
  });

  it('a reserva citada cobre a geração sem segurar outra unidade', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ ...owner, reservationId: 'r-citada' });
    const hold = await ledger.holdForGeneration({ ...owner, reservationId: 'r-citada' });

    expect(hold).toEqual({ ok: true, reservationId: 'r-citada', coverage: 'referenced' });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(9);
  });

  it('RULE-gic-12: reservar e gerar sem citar usa a reserva recente — uma unidade, não duas', async () => {
    const time = clock();
    const { ledger } = makeLedger({ allowanceTotal: 10 }, { now: time.now });

    await ledger.reserve({ ...owner, reservationId: 'r-atendimento' });
    time.advance(5_000);
    const hold = await ledger.holdForGeneration(owner);

    expect(hold).toEqual({ ok: true, reservationId: 'r-atendimento', coverage: 'recent' });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(9);
  });

  it('reserva mais velha que 120 s não cobre geração que não a citou', async () => {
    const time = clock();
    const { ledger } = makeLedger({ allowanceTotal: 10 }, { now: time.now });

    await ledger.reserve({ ...owner, reservationId: 'r-velha' });
    time.advance(121_000);
    const hold = await ledger.holdForGeneration(owner);

    expect(hold).toMatchObject({ ok: true, coverage: 'auto_held' });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(8);
  });

  it('uma reserva cobre uma geração só: repetir o id segura unidade nova', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ ...owner, reservationId: 'r1' });
    await ledger.holdForGeneration({ ...owner, reservationId: 'r1' });
    const second = await ledger.holdForGeneration({ ...owner, reservationId: 'r1' });

    expect(second).toMatchObject({ ok: true, coverage: 'auto_held' });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(8);
  });

  it('a reserva de outra conta não cobre a geração desta', async () => {
    const { store, ledger } = makeLedger({ allowanceTotal: 10 });
    store.seed({ accountId: 'acc-outra', appSlug: APP, allowanceTotal: 10, subscriptionActive: true });

    await ledger.reserve({ accountId: 'acc-outra', appSlug: APP, reservationId: 'r-alheia' });
    const hold = await ledger.holdForGeneration({ ...owner, reservationId: 'r-alheia' });

    expect(hold).toMatchObject({ ok: true, coverage: 'auto_held' });
    expect(store.reservations.get('r-alheia')?.generationBoundAt).toBeNull();
  });

  it('RULE-gic-04: reservar → gerar → liberar em laço não devolve a unidade', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 2 });

    for (const id of ['r1', 'r2']) {
      await ledger.reserve({ ...owner, reservationId: id });
      await ledger.holdForGeneration({ ...owner, reservationId: id });
      const released = await ledger.release({ ...owner, reservationId: id });
      expect(released).toMatchObject({ ok: true, returned: false });
    }

    // Duas gerações concedidas, duas unidades gastas: a terceira não existe.
    expect(await ledger.holdForGeneration(owner)).toEqual({ ok: false, reason: 'exhausted' });
  });

  it('reserva liberada antes de gerar continua devolvendo a unidade (AC-17 da oferta)', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1 });

    await ledger.reserve({ ...owner, reservationId: 'r1' });
    expect(await ledger.release({ ...owner, reservationId: 'r1' })).toMatchObject({ returned: true });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(1);
  });
});

describe('gateway-ia-central — recusa e falha não seguram unidade (AC-gic-10, AC-gic-11)', () => {
  it('AC-gic-10: desfazer uma unidade auto-segurada devolve o saldo', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1 });

    const hold = await ledger.holdForGeneration(owner);
    if (!hold.ok) throw new Error('hold expected');
    await ledger.releaseGeneration({ ...owner, reservationId: hold.reservationId });

    const balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(1);
    expect(balance.pendingDeliveries).toBe(0);
  });

  it('AC-gic-10: desfazer o vínculo com a reserva do app devolve a reserva a ele, intacta', async () => {
    const { store, ledger } = makeLedger({ allowanceTotal: 5 });

    await ledger.reserve({ ...owner, reservationId: 'r-app' });
    await ledger.holdForGeneration({ ...owner, reservationId: 'r-app' });
    await ledger.releaseGeneration({ ...owner, reservationId: 'r-app' });

    expect(store.reservations.get('r-app')).toMatchObject({ state: 'reserved', generationBoundAt: null });
    // A reserva volta a poder cobrir a próxima tentativa, e liberar devolve.
    expect(await ledger.release({ ...owner, reservationId: 'r-app' })).toMatchObject({ returned: true });
    expect((await ledger.balance(ACCOUNT, APP)).allowanceRemaining).toBe(5);
  });

  it('AC-gic-11: unidade auto-segurada fica pendente e nunca é liquidada sozinha', async () => {
    const { store, ledger } = makeLedger({ allowanceTotal: 5 });

    const hold = await ledger.holdForGeneration(owner);
    if (!hold.ok) throw new Error('hold expected');
    // A vida segue: outras entregas, renovação, consulta de saldo.
    await deliver(ledger, 'r-outra');
    await ledger.applyRenewal({ eventId: 'renew-p', ...owner, cycleStart: CYCLE_2, cycleEnd: CYCLE_2_END });
    const balance = await ledger.balance(ACCOUNT, APP);

    expect(store.reservations.get(hold.reservationId)).toMatchObject({
      state: 'reserved',
      autoHeld: true,
      settledAt: null,
    });
    expect(balance.pendingDeliveries).toBe(1);
  });
});

describe('gateway-ia-central — pausa do operador e matriz no ledger (AC-gic-13, AC-gic-18)', () => {
  it('AC-gic-18: pausado recusa reserva e geração; retomar volta sem mexer no saldo', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10, allowanceUsed: 3, extraRemaining: 7 });

    const paused = await ledger.setOperatorSuspended({ ...owner, suspended: true });
    expect(paused.operatorSuspended).toBe(true);
    expect(await ledger.reserve({ ...owner, reservationId: 'r1' })).toMatchObject({
      ok: false,
      reason: 'operator_suspended',
    });
    expect(await ledger.holdForGeneration(owner)).toEqual({ ok: false, reason: 'operator_suspended' });

    const resumed = await ledger.setOperatorSuspended({ ...owner, suspended: false });
    expect(resumed).toMatchObject({ operatorSuspended: false, allowanceRemaining: 7, extraRemaining: 7 });
    expect(await ledger.holdForGeneration(owner)).toMatchObject({ ok: true });
  });

  it('AC-gic-18: pausado, a reserva viva ainda é liquidada — pausar não confisca recibo (D8)', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10 });

    await ledger.reserve({ ...owner, reservationId: 'r-em-voo', messageRef: 'wamid-1' });
    await ledger.setOperatorSuspended({ ...owner, suspended: true });

    expect(await ledger.settle({ ...owner, messageRef: 'wamid-1' })).toMatchObject({ ok: true });
  });

  it('AC-gic-13: assinatura inativa recusa a geração mesmo com reserva viva e mantém os extras', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10, extraRemaining: 500 });

    await ledger.reserve({ ...owner, reservationId: 'r-antes' });
    await ledger.setSubscriptionActive({ eventId: 'sub-off', ...owner, active: false });

    expect(await ledger.holdForGeneration({ ...owner, reservationId: 'r-antes' })).toEqual({
      ok: false,
      reason: 'subscription_inactive',
    });
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(500);
  });
});

describe('gateway-ia-central — concorrência na última unidade (AC-gic-12)', () => {
  it('AC-gic-12: duas gerações simultâneas com uma unidade: exatamente uma concessão (memória)', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1 });

    const results = await Promise.all([ledger.holdForGeneration(owner), ledger.holdForGeneration(owner)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.reason === 'exhausted')).toHaveLength(1);
  });

  /**
   * O store Prisma de verdade, sobre um cliente que se comporta como o InnoDB
   * no que importa aqui: `SELECT … FOR UPDATE` segura a linha até o fim da
   * transação, e toda leitura cede a vez. Sem o bloqueio, as duas transações
   * leriam a mesma última unidade — é exatamente o que este teste mede.
   */
  class LockingLedgerPrisma implements LedgerClient {
    readonly accountApps = new Map<string, Record<string, unknown>>();
    readonly reservations = new Map<string, Record<string, unknown>>();
    readonly events = new Set<string>();
    /** O que cada transação fez, na ordem, para a regressão do MariaDB. */
    readonly statements: string[][] = [];
    readonly isolationLevels: Array<string | undefined> = [];
    private readonly locks = new Map<string, Promise<void>>();

    async $transaction<R>(
      fn: (tx: LedgerTxClient) => Promise<R>,
      options?: { isolationLevel?: string },
    ): Promise<R> {
      const released: Array<() => void> = [];
      const log: string[] = [];
      this.statements.push(log);
      this.isolationLevels.push(options?.isolationLevel);
      const yieldTurn = () => new Promise<void>((resolve) => setImmediate(resolve));
      const pair = (where: { accountId_appSlug: { accountId: string; appSlug: string } }) =>
        `${where.accountId_appSlug.accountId}::${where.accountId_appSlug.appSlug}`;

      const tx = {
        $executeRawUnsafe: async (query: string, accountId: unknown, appSlug: unknown) => {
          const key = `${String(accountId)}::${String(appSlug)}`;
          if (query === ENSURE_ACCOUNT_APP_SQL) {
            log.push('ensure');
            if (!this.accountApps.has(key)) {
              this.accountApps.set(key, { ...emptyBalance(String(accountId), String(appSlug)) });
            }
            return 1;
          }
          expect(query).toBe(LOCK_ACCOUNT_APP_SQL);
          log.push('lock');
          while (this.locks.has(key)) await this.locks.get(key);
          let release!: () => void;
          this.locks.set(key, new Promise<void>((resolve) => (release = resolve)));
          released.push(() => {
            this.locks.delete(key);
            release();
          });
          return 1;
        },
        aiAccountApp: {
          findUnique: async (args: { where: { accountId_appSlug: { accountId: string; appSlug: string } } }) => {
            log.push('read');
            await yieldTurn();
            const row = this.accountApps.get(pair(args.where));
            return row ? { ...row } : null;
          },
          upsert: async (args: {
            where: { accountId_appSlug: { accountId: string; appSlug: string } };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            await yieldTurn();
            const key = pair(args.where);
            const current = this.accountApps.get(key);
            this.accountApps.set(key, current ? { ...current, ...args.update } : { ...args.create });
          },
        },
        aiReservation: {
          findUnique: async (args: { where: { reservationId: string } }) => {
            await yieldTurn();
            const row = this.reservations.get(args.where.reservationId);
            return row ? { ...row } : null;
          },
          findFirst: async (args: { where: Record<string, unknown> }) => {
            await yieldTurn();
            const where = args.where;
            const rows = [...this.reservations.values()].filter(
              (row) => row.accountId === where.accountId && row.appSlug === where.appSlug,
            );
            if ('messageRef' in where) return rows.find((row) => row.messageRef === where.messageRef) ?? null;
            const since = (where.createdAt as { gte: Date }).gte.getTime();
            const unbound = rows
              .filter(
                (row) =>
                  row.state === where.state &&
                  row.generationBoundAt === null &&
                  (row.createdAt as Date).getTime() >= since,
              )
              .sort((a, b) => (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime());
            return unbound[0] ?? null;
          },
          upsert: async (args: {
            where: { reservationId: string };
            create: Record<string, unknown>;
            update: Record<string, unknown>;
          }) => {
            await yieldTurn();
            const current = this.reservations.get(args.where.reservationId);
            this.reservations.set(args.where.reservationId, current ? { ...current, ...args.update } : { ...args.create });
          },
          count: async (args: { where: { accountId: string; appSlug: string; state: string } }) =>
            [...this.reservations.values()].filter(
              (row) =>
                row.accountId === args.where.accountId &&
                row.appSlug === args.where.appSlug &&
                row.state === args.where.state,
            ).length,
        },
        aiLedgerEvent: {
          findUnique: async (args: { where: { eventId: string } }) =>
            this.events.has(args.where.eventId) ? { eventId: args.where.eventId } : null,
          create: async (args: { data: { eventId: string } }) => {
            this.events.add(args.data.eventId);
          },
        },
      } as unknown as LedgerTxClient;

      try {
        return await fn(tx);
      } finally {
        for (const release of released) release();
      }
    }
  }

  it('AC-gic-12: duas gerações simultâneas com uma unidade: exatamente uma concessão (store Prisma)', async () => {
    const prisma = new LockingLedgerPrisma();
    prisma.accountApps.set(`${ACCOUNT}::${APP}`, {
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_1,
      cycleEnd: CYCLE_1_END,
      allowanceTotal: 1,
      allowanceUsed: 0,
      extraRemaining: 0,
      subscriptionActive: true,
      operatorSuspendedAt: null,
    });
    const ledger = new UsageLedger({ store: new PrismaLedgerStore(prisma) });

    const results = await Promise.all([ledger.holdForGeneration(owner), ledger.holdForGeneration(owner)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.reason === 'exhausted')).toHaveLength(1);
    expect(prisma.accountApps.get(`${ACCOUNT}::${APP}`)).toMatchObject({ allowanceUsed: 1 });
    expect([...prisma.reservations.values()]).toHaveLength(1);
  });

  // A regressão que o smoke contra o MariaDB 11 real achou: um `upsert` antes
  // do `FOR UPDATE` abria o snapshot da transação, e sob concorrência o banco
  // recusava o bloqueio com o erro 1020 — a segunda geração virava 500.
  it('AC-gic-12: garante a linha por escrita, trava, e só então lê — em READ COMMITTED', async () => {
    const prisma = new LockingLedgerPrisma();
    const ledger = new UsageLedger({ store: new PrismaLedgerStore(prisma) });

    await ledger.holdForGeneration(owner);

    expect(prisma.isolationLevels).toEqual(['ReadCommitted']);
    expect(prisma.statements[0]!.slice(0, 3)).toEqual(['ensure', 'lock', 'read']);
    // A linha nasceu vazia — sem assinatura, a geração é recusada e nada é segurado.
    expect(prisma.accountApps.get(`${ACCOUNT}::${APP}`)).toMatchObject({ subscriptionActive: false, allowanceUsed: 0 });
  });

  it('o store Prisma liga a reserva recente pela consulta que o banco entende', async () => {
    const prisma = new LockingLedgerPrisma();
    prisma.accountApps.set(`${ACCOUNT}::${APP}`, {
      accountId: ACCOUNT,
      appSlug: APP,
      cycleStart: CYCLE_1,
      cycleEnd: CYCLE_1_END,
      allowanceTotal: 5,
      allowanceUsed: 0,
      extraRemaining: 0,
      subscriptionActive: true,
      operatorSuspendedAt: null,
    });
    const ledger = new UsageLedger({ store: new PrismaLedgerStore(prisma) });

    await ledger.reserve({ ...owner, reservationId: 'r-prisma' });
    const hold = await ledger.holdForGeneration(owner);

    expect(hold).toEqual({ ok: true, reservationId: 'r-prisma', coverage: 'recent' });
    expect(prisma.reservations.get('r-prisma')).toMatchObject({ autoHeld: false });
    expect(prisma.reservations.get('r-prisma')?.generationBoundAt).toBeInstanceOf(Date);
  });
});

// ---- Consumo do feed de concessões (IF-04) ---------------------------------

describe('billing-events — o feed do aioson.com', () => {
  class FakeFeed {
    constructor(private readonly pages: BillingFeedPage[]) {}
    calls: Array<string | null> = [];
    async fetchPage(cursor: string | null): Promise<BillingFeedPage> {
      this.calls.push(cursor);
      return this.pages.shift() ?? { items: [], nextCursor: null };
    }
  }

  class MemoryCursors {
    private value: string | null = null;
    async read(): Promise<string | null> {
      return this.value;
    }
    async write(_source: string, cursor: string | null): Promise<void> {
      this.value = cursor;
    }
  }

  function grant(eventId: string, amount: number): BillingEvent {
    return { eventId, kind: 'grant', accountId: ACCOUNT, appSlug: APP, amount };
  }

  it('aplica concessões, avança o cursor e não duplica ao reprocessar', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1000 });
    const cursors = new MemoryCursors();
    const feed = new FakeFeed([
      { items: [grant('pay-1', 500)], nextCursor: 'c1' },
      { items: [grant('pay-2', 1000)], nextCursor: null },
    ]);

    const consumer = new BillingEventConsumer({ ledger, feed, cursors });
    const first = await consumer.syncOnce();

    expect(first.applied).toBe(2);
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(1500);
    expect(await cursors.read()).toBe('c1');

    // Uma queda depois da escrita reprocessa a mesma página: o saldo não muda.
    const replay = new FakeFeed([{ items: [grant('pay-1', 500), grant('pay-2', 1000)], nextCursor: null }]);
    const again = await new BillingEventConsumer({ ledger, feed: replay, cursors }).syncOnce();

    expect(again.applied).toBe(0);
    expect(again.skipped).toBe(2);
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(1500);
  });

  it('evento sem quantidade ou sem identificação não vira saldo', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 1000 });
    const feed = new FakeFeed([
      {
        items: [
          { eventId: '', kind: 'grant', accountId: ACCOUNT, appSlug: APP, amount: 500 },
          { eventId: 'pay-x', kind: 'grant', accountId: ACCOUNT, appSlug: APP },
          { eventId: 'renew-x', kind: 'renewal', accountId: ACCOUNT, appSlug: APP },
        ],
        nextCursor: null,
      },
    ]);

    const report = await new BillingEventConsumer({ ledger, feed, cursors: new MemoryCursors() }).syncOnce();

    expect(report.applied).toBe(0);
    expect(report.invalid).toBe(3);
    expect((await ledger.balance(ACCOUNT, APP)).extraRemaining).toBe(0);
  });

  it('renovação e suspensão vindas do feed chegam ao ledger', async () => {
    const { ledger } = makeLedger({ allowanceTotal: 10, allowanceUsed: 10 });
    const feed = new FakeFeed([
      {
        items: [
          {
            eventId: 'renew-feed',
            kind: 'renewal',
            accountId: ACCOUNT,
            appSlug: APP,
            cycleStart: CYCLE_2.toISOString(),
            cycleEnd: CYCLE_2_END.toISOString(),
          },
          { eventId: 'sub-off', kind: 'subscription_status', accountId: ACCOUNT, appSlug: APP, active: false },
        ],
        nextCursor: null,
      },
    ]);

    await new BillingEventConsumer({ ledger, feed, cursors: new MemoryCursors() }).syncOnce();

    const balance = await ledger.balance(ACCOUNT, APP);
    expect(balance.allowanceRemaining).toBe(1000);
    expect(balance.subscriptionActive).toBe(false);
  });
});
