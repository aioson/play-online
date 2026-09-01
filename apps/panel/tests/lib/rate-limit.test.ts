import { beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_WINDOW_MS,
  checkLoginRateLimit,
  loadRateLimitConfig,
  normalizeIdentifier,
  recordLoginAttempt,
  type LoginAttemptStore,
} from '../../lib/rate-limit.js';

// AC-refound-05 / BR-refound-05 — exceder o limite de tentativas na janela
// retorna bloqueio TEMPORÁRIO (nunca lockout permanente). A contagem é por
// e-mail e por IP: um atacante não escapa trocando o e-mail a cada tentativa.

interface Attempt {
  identifier: string;
  ipAddress: string | null;
  success: boolean;
  attemptedAt: Date;
}

class FakeAttemptStore implements LoginAttemptStore {
  rows: Attempt[] = [];
  now = new Date('2026-09-01T12:00:00Z');

  async countFailuresSince(input: {
    identifier: string;
    ipAddress: string | null;
    since: Date;
  }): Promise<{ byIdentifier: number; byIp: number }> {
    const inWindow = this.rows.filter((r) => !r.success && r.attemptedAt >= input.since);
    return {
      byIdentifier: inWindow.filter((r) => r.identifier === input.identifier).length,
      byIp: input.ipAddress
        ? inWindow.filter((r) => r.ipAddress === input.ipAddress).length
        : 0,
    };
  }

  async record(input: { identifier: string; ipAddress: string | null; success: boolean }) {
    this.rows.push({ ...input, attemptedAt: this.now });
  }

  async clearFor(identifier: string) {
    this.rows = this.rows.filter((r) => !(r.identifier === identifier && !r.success));
  }

  seedFailures(count: number, opts: { identifier: string; ipAddress: string | null; at?: Date }) {
    for (let i = 0; i < count; i++) {
      this.rows.push({
        identifier: opts.identifier,
        ipAddress: opts.ipAddress,
        success: false,
        attemptedAt: opts.at ?? this.now,
      });
    }
  }
}

const NOW = new Date('2026-09-01T12:00:00Z');
const CONFIG = { maxAttempts: DEFAULT_MAX_ATTEMPTS, windowMs: DEFAULT_WINDOW_MS };

describe('panel login rate limit', () => {
  let store: FakeAttemptStore;

  beforeEach(() => {
    store = new FakeAttemptStore();
    store.now = NOW;
  });

  it('AC-refound-05: allows attempts below the limit', async () => {
    store.seedFailures(DEFAULT_MAX_ATTEMPTS - 1, {
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.7',
    });

    await expect(
      checkLoginRateLimit({
        store,
        identifier: 'owner@example.com',
        ipAddress: '198.51.100.7',
        config: CONFIG,
        now: NOW,
      }),
    ).resolves.toMatchObject({ allowed: true, retryAfterSeconds: 0 });
  });

  it('BR-refound-05: blocks at the limit with a finite retry-after, never permanently', async () => {
    store.seedFailures(DEFAULT_MAX_ATTEMPTS, {
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.7',
    });

    const decision = await checkLoginRateLimit({
      store,
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.7',
      config: CONFIG,
      now: NOW,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('identifier');
    expect(decision.retryAfterSeconds).toBe(DEFAULT_WINDOW_MS / 1000);
    expect(Number.isFinite(decision.retryAfterSeconds)).toBe(true);
    expect(decision.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('BR-refound-05: the window expires on its own — the same account gets in later', async () => {
    const longAgo = new Date(NOW.getTime() - DEFAULT_WINDOW_MS - 1000);
    store.seedFailures(DEFAULT_MAX_ATTEMPTS * 2, {
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.7',
      at: longAgo,
    });

    await expect(
      checkLoginRateLimit({
        store,
        identifier: 'owner@example.com',
        ipAddress: '198.51.100.7',
        config: CONFIG,
        now: NOW,
      }),
    ).resolves.toMatchObject({ allowed: true });
  });

  it('AC-refound-05: rotating the email does not bypass the limit — the IP is counted too', async () => {
    for (let i = 0; i < DEFAULT_MAX_ATTEMPTS; i++) {
      store.seedFailures(1, { identifier: `victim${i}@example.com`, ipAddress: '203.0.113.66' });
    }

    const decision = await checkLoginRateLimit({
      store,
      identifier: 'brand-new@example.com',
      ipAddress: '203.0.113.66',
      config: CONFIG,
      now: NOW,
    });

    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('ip');
  });

  it('AC-refound-05: an attacker on another IP does not lock the real owner out', async () => {
    store.seedFailures(DEFAULT_MAX_ATTEMPTS, {
      identifier: 'someone-else@example.com',
      ipAddress: '203.0.113.66',
    });

    await expect(
      checkLoginRateLimit({
        store,
        identifier: 'owner@example.com',
        ipAddress: '198.51.100.7',
        config: CONFIG,
        now: NOW,
      }),
    ).resolves.toMatchObject({ allowed: true });
  });

  it('AC-refound-05: a successful login clears the failure window for that email', async () => {
    store.seedFailures(DEFAULT_MAX_ATTEMPTS - 1, {
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.7',
    });

    await recordLoginAttempt({
      store,
      identifier: 'Owner@Example.com',
      ipAddress: '198.51.100.7',
      success: true,
    });

    const decision = await checkLoginRateLimit({
      store,
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.7',
      config: CONFIG,
      now: NOW,
    });
    expect(decision.failures.byIdentifier).toBe(0);
    expect(decision.allowed).toBe(true);
  });

  it('AC-refound-05: identifiers are normalized so casing cannot split the counter', async () => {
    expect(normalizeIdentifier('  Owner@Example.COM ')).toBe('owner@example.com');

    store.seedFailures(DEFAULT_MAX_ATTEMPTS, {
      identifier: 'owner@example.com',
      ipAddress: null,
    });

    await expect(
      checkLoginRateLimit({
        store,
        identifier: '  OWNER@EXAMPLE.COM  ',
        ipAddress: null,
        config: CONFIG,
        now: NOW,
      }),
    ).resolves.toMatchObject({ allowed: false });
  });

  it('records a failed attempt without clearing the window', async () => {
    await recordLoginAttempt({
      store,
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.7',
      success: false,
    });

    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({ identifier: 'owner@example.com', success: false });
  });

  it('falls back to safe defaults when the env limits are absent or nonsense', () => {
    expect(loadRateLimitConfig({} as NodeJS.ProcessEnv)).toEqual({
      maxAttempts: DEFAULT_MAX_ATTEMPTS,
      windowMs: DEFAULT_WINDOW_MS,
    });
    expect(
      loadRateLimitConfig({
        PANEL_LOGIN_MAX_ATTEMPTS: '0',
        PANEL_LOGIN_WINDOW_MS: '-1',
      } as unknown as NodeJS.ProcessEnv),
    ).toEqual({ maxAttempts: DEFAULT_MAX_ATTEMPTS, windowMs: DEFAULT_WINDOW_MS });
    expect(
      loadRateLimitConfig({
        PANEL_LOGIN_MAX_ATTEMPTS: '3',
        PANEL_LOGIN_WINDOW_MS: '60000',
      } as unknown as NodeJS.ProcessEnv),
    ).toEqual({ maxAttempts: 3, windowMs: 60000 });
  });
});
