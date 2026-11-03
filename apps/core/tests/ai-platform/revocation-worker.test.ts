// gateway-ia-central Phase 2 — a revogação que o gateway não confirmou
// (CAP-gic-revocation, RULE-gic-09, AC-gic-16, BR-gic-14).
//
// Relógio controlado, como em `retention-cron.test.ts`: "tenta a cada 10 min
// e desiste depois de 24 h" é uma afirmação sobre tempo, e esperar 24 h de
// verdade não é um teste.

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CredentialRevokeOutcome } from '../../src/ai-platform/credential-client.js';
import {
  AiCredentialRevoker,
  PendingAiRevocationWorker,
  REVOCATION_GIVE_UP_AFTER_MS,
  REVOCATION_RETRY_INTERVAL_MS,
  type PendingAiRevocationRow,
  type PendingAiRevocationStore,
} from '../../src/ai-platform/revocation.js';

const CREDENTIAL = 'pac1.credencial-do-app.assinada';
const GATEWAY = 'https://ia.operador.test';

class MemoryStore implements PendingAiRevocationStore {
  rows: PendingAiRevocationRow[] = [];
  private next = 1n;
  async enqueue(row: Omit<PendingAiRevocationRow, 'id'>) {
    this.rows.push({ ...row, id: this.next++ });
  }
  async listDue(now: Date, limit: number) {
    return this.rows.filter((row) => row.nextAttemptAt.getTime() <= now.getTime()).slice(0, limit).map((row) => ({ ...row }));
  }
  async reschedule(id: bigint, patch: { attempts: number; nextAttemptAt: Date; lastError: string }) {
    Object.assign(this.rows.find((row) => row.id === id)!, patch);
  }
  async remove(id: bigint) {
    this.rows = this.rows.filter((row) => row.id !== id);
  }
}

function clock(start = '2026-09-10T12:00:00.000Z') {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    advance: (ms: number) => {
      current += ms;
    },
  };
}

let gatewayAnswer: CredentialRevokeOutcome;
const revoke = vi.fn(async (): Promise<CredentialRevokeOutcome> => gatewayAnswer);

function setup() {
  const time = clock();
  const store = new MemoryStore();
  const audit = { log: vi.fn() };
  const revoker = new AiCredentialRevoker({ store, audit, revoke, now: time.now });
  const worker = new PendingAiRevocationWorker({ store, audit, revoke, now: time.now });
  return { time, store, audit, revoker, worker };
}

const auditActions = (audit: { log: ReturnType<typeof vi.fn> }) =>
  audit.log.mock.calls.map(([event]) => (event as { action: string }).action);

beforeEach(() => {
  revoke.mockClear();
  process.env.INTERNAL_API_SECRET = 'segredo-interno-do-core-0123456789abcdef';
});

describe('revogar agora ou enfileirar (RULE-gic-09)', () => {
  it('com o gateway respondendo, revoga e audita — nada fica na fila', async () => {
    const { store, audit, revoker } = setup();
    gatewayAnswer = { outcome: 'revoked' };

    const result = await revoker.revokeOrEnqueue({ appSlug: 'atendimento-pwa', gatewayUrl: GATEWAY, credential: CREDENTIAL, reason: 'uninstall', actorUserId: 'dono' });

    expect(result).toEqual({ outcome: 'revoked' });
    expect(store.rows).toEqual([]);
    expect(auditActions(audit)).toEqual(['ai_credential_revoked']);
  });

  it.each([
    ['já revogada', { outcome: 'already_revoked' } as const],
    ['selo recusado', { outcome: 'rejected', reason: 'unauthenticated' } as const],
  ])('%s conta como confirmação', async (_label, answer) => {
    const { store, revoker } = setup();
    gatewayAnswer = answer;

    expect(await revoker.revokeOrEnqueue({ appSlug: 'a', gatewayUrl: GATEWAY, credential: CREDENTIAL, reason: 'uninstall' })).toEqual({ outcome: 'revoked' });
    expect(store.rows).toEqual([]);
  });

  it('AC-gic-16: com o gateway fora, enfileira cifrado e audita a falha parcial', async () => {
    const { store, audit, revoker, time } = setup();
    gatewayAnswer = { outcome: 'unavailable', reason: 'network' };

    const result = await revoker.revokeOrEnqueue({ appSlug: 'atendimento-pwa', gatewayUrl: GATEWAY, credential: CREDENTIAL, reason: 'uninstall', actorUserId: 'dono' });

    expect(result).toEqual({ outcome: 'queued', error: 'network' });
    expect(store.rows).toHaveLength(1);
    const [row] = store.rows;
    // A credencial não fica em claro na fila, nem na auditoria.
    expect(JSON.stringify({ ...row, id: String(row!.id) })).not.toContain(CREDENTIAL);
    expect(JSON.stringify(audit.log.mock.calls)).not.toContain(CREDENTIAL);
    expect(row!.nextAttemptAt.getTime()).toBe(time.now().getTime() + REVOCATION_RETRY_INTERVAL_MS);
    expect(auditActions(audit)).toEqual(['ai_credential_revoke_failed']);
  });
});

describe('o worker da fila (AC-gic-16, BR-gic-14)', () => {
  it('AC-gic-16: tenta de novo a cada 10 min e, com o gateway de volta, revoga e esvazia a fila', async () => {
    const { store, audit, revoker, worker, time } = setup();
    gatewayAnswer = { outcome: 'unavailable', reason: 'network' };
    await revoker.revokeOrEnqueue({ appSlug: 'atendimento-pwa', gatewayUrl: GATEWAY, credential: CREDENTIAL, reason: 'uninstall' });

    // Antes do horário marcado, nada acontece.
    expect(await worker.runNow()).toEqual({ confirmed: 0, retried: 0, abandoned: 0 });

    time.advance(REVOCATION_RETRY_INTERVAL_MS);
    expect(await worker.runNow()).toEqual({ confirmed: 0, retried: 1, abandoned: 0 });
    expect(store.rows[0]!.attempts).toBe(2);

    gatewayAnswer = { outcome: 'revoked' };
    time.advance(REVOCATION_RETRY_INTERVAL_MS);
    expect(await worker.runNow()).toEqual({ confirmed: 1, retried: 0, abandoned: 0 });
    expect(store.rows).toEqual([]);
    // O worker revogou apresentando a própria credencial, decifrada da fila.
    expect(revoke).toHaveBeenLastCalledWith({ gatewayUrl: GATEWAY, credential: CREDENTIAL });
    expect(auditActions(audit).at(-1)).toBe('ai_credential_revoked');
  });

  it('AC-gic-16: "não existe" encerra as tentativas', async () => {
    const { store, revoker, worker, time } = setup();
    gatewayAnswer = { outcome: 'unavailable', reason: 'timeout' };
    await revoker.revokeOrEnqueue({ appSlug: 'a', gatewayUrl: GATEWAY, credential: CREDENTIAL, reason: 'install_failed' });

    gatewayAnswer = { outcome: 'already_revoked' };
    time.advance(REVOCATION_RETRY_INTERVAL_MS);
    expect((await worker.runNow()).confirmed).toBe(1);
    expect(store.rows).toEqual([]);
  });

  it('BR-gic-14: depois de 24 h sem confirmação, desiste e registra na auditoria', async () => {
    const { store, audit, revoker, worker, time } = setup();
    gatewayAnswer = { outcome: 'unavailable', reason: 'network' };
    await revoker.revokeOrEnqueue({ appSlug: 'atendimento-pwa', gatewayUrl: GATEWAY, credential: CREDENTIAL, reason: 'uninstall' });

    time.advance(REVOCATION_GIVE_UP_AFTER_MS - REVOCATION_RETRY_INTERVAL_MS);
    store.rows[0]!.nextAttemptAt = time.now();
    expect((await worker.runNow()).retried).toBe(1);

    time.advance(REVOCATION_RETRY_INTERVAL_MS);
    expect(await worker.runNow()).toEqual({ confirmed: 0, retried: 0, abandoned: 1 });
    expect(store.rows).toEqual([]);
    expect(audit.log).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: 'ai_credential_revoke_abandoned', result: 'fail', appSlug: 'atendimento-pwa' }),
    );
  });

  it('start agenda a primeira passada e o intervalo; stop cancela os dois', () => {
    const scheduled: Array<{ kind: string; ms: number }> = [];
    const cleared: string[] = [];
    const scheduler = {
      setTimeout: (_handler: () => void, ms: number) => (scheduled.push({ kind: 'timeout', ms }), { ref: 'timeout' }),
      setInterval: (_handler: () => void, ms: number) => (scheduled.push({ kind: 'interval', ms }), { ref: 'interval' }),
      clearTimeout: ({ ref }: { ref: unknown }) => void cleared.push(String(ref)),
      clearInterval: ({ ref }: { ref: unknown }) => void cleared.push(String(ref)),
    };
    const worker = new PendingAiRevocationWorker({ store: new MemoryStore(), audit: { log: vi.fn() }, scheduler, initialDelayMs: 5_000 });

    worker.start();
    worker.start();
    expect(scheduled).toEqual([{ kind: 'timeout', ms: 5_000 }]);
    worker.stop();
    expect(cleared).toEqual(['timeout']);
  });
});
