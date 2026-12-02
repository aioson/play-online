import { HttpAiosonComClient, parseBearerPayload, type AiosonComClient } from './aioson-com-client.js';
import { prisma } from './db.js';
import { PrismaInstallationStore } from './installation-store.js';
import { checkLoginRateLimit, PrismaLoginAttemptStore, recordLoginAttempt, type LoginAttemptStore, type RateLimitConfig } from './rate-limit.js';
import { consumeSecondFactor, type SecondFactorInstallation } from './second-factor.js';

// bancos-gerenciados (RULE-bgr-04, AC-bgr-36, BR-bgr-09, F5) — the
// reauthentication that opens the write seal, the server view and the change
// of a server's administrator password. It is the person of the session, again:
//
// - with 2FA on in this installation, the 2FA code (or a recovery code),
//   checked in the Play itself — no dependency on aioson.com;
// - without 2FA, the account password, checked at aioson.com through the
//   login's own exchange, and the user it answers must be the session's.
//
// Failures count in a window of their own (`reauth:<user>`, no IP), so five
// wrong passwords here pause this check for 15 minutes and never lock the
// login. aioson.com down is not a failure: the answer says so and suggests 2FA.

export type ReauthMode = 'totp' | 'password';

export type ReauthResult =
  | { ok: true; mode: ReauthMode }
  | { ok: false; reason: 'invalid'; mode: ReauthMode }
  | { ok: false; reason: 'limited'; until: string; mode: ReauthMode }
  | { ok: false; reason: 'aioson_com_unavailable'; mode: ReauthMode };

interface Installation extends SecondFactorInstallation {
  ownerUserId: string;
  totpEnabledAt: Date | null;
}

export interface ReauthDeps {
  installation?: () => Promise<Installation | null>;
  attempts?: LoginAttemptStore;
  aiosonClient?: AiosonComClient;
  checkSecondFactor?: (input: { installation: SecondFactorInstallation; code: string }) => Promise<boolean>;
  config?: RateLimitConfig;
  now?: () => Date;
}

const globalForAioson = globalThis as unknown as { aiosonClient?: AiosonComClient };

/** The same client (and circuit breaker) the login uses. */
function sharedAiosonClient(): AiosonComClient {
  if (!globalForAioson.aiosonClient) globalForAioson.aiosonClient = new HttpAiosonComClient({ baseURL: process.env.AIOSON_COM_URL });
  return globalForAioson.aiosonClient;
}

async function readInstallation(): Promise<Installation | null> {
  return (await new PrismaInstallationStore(prisma).get()) as Installation | null;
}

/** Which secret the dialog asks for: the 2FA code when it is on, the password otherwise. */
function modeFor(installation: Installation | null, actor?: string): ReauthMode {
  return installation?.totpEnabledAt && installation.totpSecretEncrypted && (!actor || actor === installation.ownerUserId) ? 'totp' : 'password';
}

export async function reauthMode(deps: Pick<ReauthDeps, 'installation'> = {}, actor?: string): Promise<ReauthMode> {
  const installation = await (deps.installation ?? readInstallation)();
  return modeFor(installation, actor);
}

export async function reauthenticate(input: { ownerUserId: string; bearer: string; secret: string; sixDigitCode?: boolean }, deps: ReauthDeps = {}): Promise<ReauthResult> {
  const installation = await (deps.installation ?? readInstallation)();
  const mode = modeFor(installation, input.ownerUserId);
  const attempts = deps.attempts ?? new PrismaLoginAttemptStore(prisma);
  const now = deps.now ?? (() => new Date());
  const identifier = `reauth:${input.ownerUserId}`;
  const limit = () => checkLoginRateLimit({ store: attempts, identifier, ipAddress: null, ...(deps.config ? { config: deps.config } : {}), now: now() });

  const before = await limit();
  if (!before.allowed) return limited(before.retryAfterSeconds, now(), mode);

  const verdict = await verify(input, mode, installation, deps);
  if (verdict === 'unavailable') return { ok: false, reason: 'aioson_com_unavailable', mode };
  if (verdict === 'ok') {
    await recordLoginAttempt({ store: attempts, identifier, ipAddress: null, success: true });
    return { ok: true, mode };
  }
  await recordLoginAttempt({ store: attempts, identifier, ipAddress: null, success: false });
  const after = await limit();
  return after.allowed ? { ok: false, reason: 'invalid', mode } : limited(after.retryAfterSeconds, now(), mode);
}

async function verify(
  input: { ownerUserId: string; bearer: string; secret: string; sixDigitCode?: boolean },
  mode: ReauthMode,
  installation: Installation | null,
  deps: ReauthDeps,
): Promise<'ok' | 'invalid' | 'unavailable'> {
  const secret = input.secret.trim();
  if (!secret) return 'invalid';
  if (mode === 'totp' && installation) {
    if (input.sixDigitCode && !/^\d{6}$/.test(secret)) return 'invalid';
    const check = deps.checkSecondFactor ?? consumeSecondFactor;
    return (await check({ installation, code: secret })) ? 'ok' : 'invalid';
  }
  const email = parseBearerPayload(input.bearer)?.email;
  if (!email) return 'invalid';
  const exchange = await (deps.aiosonClient ?? sharedAiosonClient()).exchangeCredentials(email, input.secret);
  if (!exchange.ok) return exchange.reason === 'invalid_credentials' ? 'invalid' : 'unavailable';
  // The password of another account never unlocks this session.
  return exchange.payload.user_id === input.ownerUserId ? 'ok' : 'invalid';
}

function limited(retryAfterSeconds: number, now: Date, mode: ReauthMode): ReauthResult {
  return { ok: false, reason: 'limited', until: new Date(now.getTime() + retryAfterSeconds * 1000).toISOString(), mode };
}
