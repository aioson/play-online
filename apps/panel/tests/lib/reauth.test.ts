import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/db.js', () => ({ prisma: {} }));

import type { AiosonComClient, ExchangeResult } from '../../lib/aioson-com-client.js';
import { checkLoginRateLimit, type LoginAttemptStore } from '../../lib/rate-limit.js';
import { reauthenticate, reauthMode } from '../../lib/reauth.js';

// bancos-gerenciados (RULE-bgr-04, AC-bgr-36, BR-bgr-09, F5) — the
// reauthentication that opens the write seal: with 2FA on, the code checked in
// the Play; without it, the password checked at aioson.com for the session's
// own user; failures in a window of their own that never touches the login.

const OWNER = 'usr_owner';
const EMAIL = 'dono@exemplo.com';

function bearerFor(user: string, email: string): string {
  const payload = Buffer.from(JSON.stringify({ exp: 4_102_444_800, user_id: user, email })).toString('base64url');
  return `header.${payload}.signature`;
}

class MemoryAttempts implements LoginAttemptStore {
  rows: Array<{ identifier: string; ipAddress: string | null; success: boolean; at: number }> = [];
  constructor(private readonly now: () => Date) {}
  async countFailuresSince(input: { identifier: string; ipAddress: string | null; since: Date }) {
    const recent = this.rows.filter((row) => !row.success && row.at >= input.since.getTime());
    return {
      byIdentifier: recent.filter((row) => row.identifier === input.identifier).length,
      byIp: input.ipAddress ? recent.filter((row) => row.ipAddress === input.ipAddress).length : 0,
    };
  }
  async record(input: { identifier: string; ipAddress: string | null; success: boolean }) {
    this.rows.push({ ...input, at: this.now().getTime() });
  }
  async clearFor(identifier: string) {
    this.rows = this.rows.filter((row) => row.identifier !== identifier || row.success);
  }
}

function setup(opts: { totp?: boolean; exchange?: ExchangeResult } = {}) {
  let clock = new Date('2026-10-13T12:00:00Z');
  const now = () => clock;
  const attempts = new MemoryAttempts(now);
  const exchange = vi.fn(async () => opts.exchange ?? ({ ok: true, bearer: 'b', payload: { exp: 1, user_id: OWNER, email: EMAIL } } as ExchangeResult));
  const client = { exchangeCredentials: exchange, health: () => ({ isOpen: false, failures: 0, openedAtMs: null }) } as AiosonComClient;
  const checkSecondFactor = vi.fn(async ({ code }: { code: string }) => code === '123456');
  const installation = async () => ({
    id: 1n,
    ownerUserId: OWNER,
    totpEnabledAt: opts.totp ? new Date('2026-09-01') : null,
    totpSecretEncrypted: opts.totp ? 'enc' : null,
    totpSecretIv: opts.totp ? 'iv' : null,
    totpSecretAuthTag: opts.totp ? 'tag' : null,
  });
  const deps = { installation, attempts, aiosonClient: client, checkSecondFactor, now };
  const reauth = (secret: string, bearer = bearerFor(OWNER, EMAIL)) => reauthenticate({ ownerUserId: OWNER, bearer, secret }, deps);
  return { reauth, exchange, checkSecondFactor, attempts, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)), now };
}

describe('reauthentication (AC-bgr-36)', () => {
  it('with 2FA on, the code is checked in the Play and aioson.com is never asked', async () => {
    const { reauth, exchange } = setup({ totp: true });
    expect(await reauth('123456')).toEqual({ ok: true, mode: 'totp' });
    expect(await reauth('000000')).toEqual({ ok: false, reason: 'invalid', mode: 'totp' });
    expect(exchange).not.toHaveBeenCalled();
    expect(await reauthMode({ installation: async () => ({ id: 1n, ownerUserId: OWNER, totpEnabledAt: new Date(), totpSecretEncrypted: 'x', totpSecretIv: 'i', totpSecretAuthTag: 't' }) })).toBe('totp');
  });

  it('without 2FA, the password is checked at aioson.com with the email of the session', async () => {
    const { reauth, exchange } = setup();
    expect(await reauth('senha-certa')).toEqual({ ok: true, mode: 'password' });
    expect(exchange).toHaveBeenCalledWith(EMAIL, 'senha-certa');
  });

  it("the password of another account never unlocks this session's seal", async () => {
    const { reauth } = setup({ exchange: { ok: true, bearer: 'b', payload: { exp: 1, user_id: 'usr_other', email: 'outro@exemplo.com' } } });
    expect(await reauth('senha-do-outro')).toEqual({ ok: false, reason: 'invalid', mode: 'password' });
  });

  it('a wrong password is invalid', async () => {
    const { reauth } = setup({ exchange: { ok: false, reason: 'invalid_credentials', errorMessage: 'invalid credentials' } });
    expect(await reauth('errada')).toEqual({ ok: false, reason: 'invalid', mode: 'password' });
  });

  it('BR-bgr-09: aioson.com down refuses with its own reason and is not counted as a failure', async () => {
    const { reauth, attempts } = setup({ exchange: { ok: false, reason: 'aioson_com_unavailable', errorMessage: 'timeout' } });
    expect(await reauth('qualquer')).toEqual({ ok: false, reason: 'aioson_com_unavailable', mode: 'password' });
    expect(attempts.rows).toEqual([]);
  });

  it('the fifth failure in 15 minutes pauses new attempts for 15 minutes, saying until when', async () => {
    const { reauth, exchange } = setup({ exchange: { ok: false, reason: 'invalid_credentials', errorMessage: 'no' } });
    for (let i = 0; i < 4; i++) expect((await reauth('errada')).ok).toBe(false);
    const fifth = await reauth('errada');
    expect(fifth).toEqual({ ok: false, reason: 'limited', until: '2026-10-13T12:15:00.000Z', mode: 'password' });
    exchange.mockClear();
    expect(await reauth('certa')).toMatchObject({ reason: 'limited' });
    expect(exchange).not.toHaveBeenCalled();
  });

  it('the pause ends by itself', async () => {
    const { reauth, advance } = setup({ totp: true });
    for (let i = 0; i < 5; i++) await reauth('000000');
    expect(await reauth('123456')).toMatchObject({ reason: 'limited' });
    advance(15 * 60 * 1000 + 1);
    expect(await reauth('123456')).toEqual({ ok: true, mode: 'totp' });
  });

  it('the failures live in a window of their own: the login of the same person is not paused', async () => {
    const { reauth, attempts, now } = setup({ exchange: { ok: false, reason: 'invalid_credentials', errorMessage: 'no' } });
    for (let i = 0; i < 5; i++) await reauth('errada');
    expect(new Set(attempts.rows.map((row) => row.identifier))).toEqual(new Set([`reauth:${OWNER}`]));
    expect(attempts.rows.every((row) => row.ipAddress === null)).toBe(true);
    const login = await checkLoginRateLimit({ store: attempts, identifier: EMAIL, ipAddress: '203.0.113.7', now: now() });
    expect(login.allowed).toBe(true);
  });

  it('a success clears the failures of the window', async () => {
    const { reauth, attempts } = setup({ totp: true });
    await reauth('000000');
    await reauth('123456');
    expect(attempts.rows.filter((row) => !row.success)).toEqual([]);
  });

  it('an empty secret is invalid without asking anyone', async () => {
    const { reauth, exchange, checkSecondFactor } = setup();
    expect(await reauth('   ')).toMatchObject({ reason: 'invalid' });
    expect(exchange).not.toHaveBeenCalled();
    expect(checkSecondFactor).not.toHaveBeenCalled();
  });
});

it('AC-vad-10: a co-administrator confirms with their own password when the installation owner enrolled an authenticator', async () => {
  const installation = async () => ({ id: 1n, ownerUserId: OWNER, totpEnabledAt: new Date(), totpSecretEncrypted: 'x', totpSecretIv: 'i', totpSecretAuthTag: 't' });
  expect(await reauthMode({ installation }, 'co-admin')).toBe('password');
  expect(await reauthMode({ installation }, OWNER)).toBe('totp');
});
