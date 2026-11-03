// gateway-ia-central Phase 1 — limites de taxa (CAP-gic-abuse-limits,
// RULE-gic-07, RULE-gic-15, AC-gic-15).
//
// O relógio é controlado: "a primeira chamada da janela seguinte é atendida"
// é uma afirmação sobre tempo, e esperar 60 s de verdade num teste é o jeito
// de ninguém rodar o teste.

import { describe, expect, it } from 'vitest';

import { FixedWindowLimiter, IssuanceLimiter } from '../src/llm/rate-limiter.js';
import { APP, makeAiHarness } from './helpers/ai-harness.js';

function manualClock(start = 1_790_000_000_000) {
  let current = start;
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('janela fixa (AC-gic-15)', () => {
  it('N chamadas passam, a N+1 espera o fim da janela, a seguinte janela recomeça', () => {
    const clock = manualClock();
    const limiter = new FixedWindowLimiter({ limit: 3, windowMs: 60_000, now: clock.now });

    expect([limiter.hit('k'), limiter.hit('k'), limiter.hit('k')].every((v) => v.allowed)).toBe(true);
    clock.advance(20_000);
    expect(limiter.hit('k')).toEqual({ allowed: false, retryAfterSeconds: 40 });

    clock.advance(40_000);
    expect(limiter.hit('k').allowed).toBe(true);
  });

  it('chaves diferentes não dividem a janela', () => {
    const limiter = new FixedWindowLimiter({ limit: 1, windowMs: 60_000, now: manualClock().now });
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('b').allowed).toBe(true);
    expect(limiter.hit('a').allowed).toBe(false);
  });

  it('recusa um limite que não seja inteiro positivo', () => {
    expect(() => new FixedWindowLimiter({ limit: 0, windowMs: 60_000 })).toThrow();
  });
});

describe('emissão por instalação, com espera crescente (OQ-2, SEC-SBD-08)', () => {
  it('depois de 3 falhas seguidas espera 1 min, e cada falha a mais dobra até 60 min', () => {
    const clock = manualClock();
    const limiter = new IssuanceLimiter({ perHour: 1_000, now: clock.now });

    for (let index = 0; index < 2; index += 1) limiter.recordFailure('inst-1');
    expect(limiter.attempt('inst-1').allowed).toBe(true);

    limiter.recordFailure('inst-1');
    expect(limiter.attempt('inst-1')).toEqual({ allowed: false, retryAfterSeconds: 60 });
    clock.advance(60_000);
    expect(limiter.attempt('inst-1').allowed).toBe(true);

    limiter.recordFailure('inst-1');
    expect(limiter.attempt('inst-1')).toEqual({ allowed: false, retryAfterSeconds: 120 });

    for (let index = 0; index < 10; index += 1) limiter.recordFailure('inst-1');
    expect(limiter.attempt('inst-1')).toEqual({ allowed: false, retryAfterSeconds: 3_600 });
  });

  it('um acerto zera a sequência de falhas', () => {
    const limiter = new IssuanceLimiter({ perHour: 1_000, now: manualClock().now });
    for (let index = 0; index < 3; index += 1) limiter.recordFailure('inst-1');
    limiter.recordSuccess('inst-1');
    expect(limiter.attempt('inst-1').allowed).toBe(true);
  });

  it('respeita o teto por hora mesmo sem falhas', () => {
    const clock = manualClock();
    const limiter = new IssuanceLimiter({ perHour: 2, now: clock.now });
    expect(limiter.attempt('inst-1').allowed).toBe(true);
    expect(limiter.attempt('inst-1').allowed).toBe(true);
    expect(limiter.attempt('inst-1').allowed).toBe(false);
    clock.advance(60 * 60_000);
    expect(limiter.attempt('inst-1').allowed).toBe(true);
  });
});

describe('limite por (instalação, app) no gateway (AC-gic-15, RULE-gic-07)', () => {
  it('AC-gic-15: a N+1 é 429 sem mexer no saldo, reemitir não zera, a janela seguinte atende', async () => {
    const clock = manualClock();
    const harness = await makeAiHarness({ pairPerMinute: 3, now: clock.now });
    let { credential } = await harness.issue('cliente-taxa');
    harness.seed('acc-cliente-taxa', { allowanceTotal: 10 });
    const generate = () => harness.post('/ai/gateway', { credential, operation: 'generate', messages: [] });

    for (let index = 0; index < 3; index += 1) expect((await generate()).statusCode).toBe(200);
    const balanceBefore = harness.store.balanceOf('acc-cliente-taxa', APP);

    const limited = await generate();
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ ok: false, reason: 'rate_limited' });
    expect(harness.store.balanceOf('acc-cliente-taxa', APP)).toEqual(balanceBefore);
    expect(harness.provider.requests).toHaveLength(3);

    // Reemitir no meio da janela: a chave é a instalação, não a credencial.
    clock.advance(30_000);
    const reissued = (await harness.issue('cliente-taxa', { iat: 1_780_000_030 })).credential;
    expect(reissued).not.toBe(credential);
    credential = reissued;
    expect((await generate()).statusCode).toBe(429);

    clock.advance(30_000);
    expect((await generate()).statusCode).toBe(200);
  });

  it('a reserva conta no mesmo limite; liquidar, liberar e consultar saldo não contam', async () => {
    const harness = await makeAiHarness({ pairPerMinute: 1, now: manualClock().now });
    const { credential } = await harness.issue('cliente-taxa');
    harness.seed('acc-cliente-taxa');

    expect((await harness.post('/ai/usage/reserve', { credential, reservationId: 'r1' })).statusCode).toBe(200);
    expect((await harness.post('/ai/usage/reserve', { credential, reservationId: 'r2' })).statusCode).toBe(429);

    for (let index = 0; index < 5; index += 1) {
      expect((await harness.post('/ai/usage/balance', { credential })).statusCode).toBe(200);
    }
    expect((await harness.post('/ai/usage/settle', { credential, reservationId: 'r1' })).statusCode).toBe(200);
  });
});
